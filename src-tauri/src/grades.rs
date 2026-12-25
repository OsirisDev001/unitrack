//! Один журнал для обычного обновления и фоновой задачи Android.
//! Пустые оценки и исчезнувшие строки не отменяют уже полученную оценку.
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::BTreeMap,
    fs,
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};

pub const SOURCES: [&str; 2] = ["getProgress", "getAttestation"];
const FILE: &str = "data_grade_history.json";

#[derive(Default, Serialize, Deserialize)]
struct History {
    owner: String,
    marks: BTreeMap<String, String>,
    checked: BTreeMap<String, u64>,
    events: Vec<Event>,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Event {
    time: u64,
    source: String,
    subject: String,
    kind: String,
    old: Option<String>,
    grade: String,
}

fn field(row: &Value, key: &str) -> String {
    match &row[key] {
        Value::String(s) => s.split_whitespace().collect::<Vec<_>>().join(" "),
        Value::Number(n) => n.to_string(),
        _ => String::new(),
    }
}

fn mark(s: String) -> Option<String> {
    if matches!(s.as_str(), "" | "-" | "—" | "–") {
        return None;
    }
    let num = s
        .split('(')
        .next()?
        .trim()
        .parse::<u8>()
        .ok()
        .filter(|n| (1..=10).contains(n));
    Some(num.map(|n| n.to_string()).unwrap_or(s))
}

fn date_key(date: &str) -> Option<(u32, u32, u32)> {
    let v = date
        .split(['.', '-'])
        .map(str::parse::<u32>)
        .collect::<Result<Vec<_>, _>>()
        .ok()?;
    let &[a, m, b] = v.as_slice() else {
        return None;
    };
    let (year, day) = if a >= 1000 {
        (a, b)
    } else {
        (if b < 100 { b + 2000 } else { b }, a)
    };
    ((1..=31).contains(&day) && (1..=12).contains(&m)).then_some((year, m, day))
}

impl History {
    fn apply(&mut self, source: &str, data: &Value, time: u64) -> Result<Vec<Event>, String> {
        let rows = data.as_array().ok_or("Нет списка оценок")?;
        let session = source == "getProgress";
        let mut latest = BTreeMap::new();
        let mut recognized = rows.is_empty();
        for row in rows {
            let subject = field(row, if session { "NDISC" } else { "NAME_DISC" });
            if subject.is_empty() {
                continue;
            }
            let kind = field(row, "NPOCEN");
            let (sem, date, grade) = if session {
                let Some(date @ (y, m, _)) = date_key(&field(row, "DOCEN")) else {
                    continue;
                };
                let term = if m == 1 {
                    (y.saturating_sub(1), 2)
                } else {
                    (y, if m >= 9 { 2 } else { 1 })
                };
                (
                    format!("{}-{}", term.0, term.1),
                    date,
                    mark(field(row, "OCENS")).or_else(|| mark(field(row, "OCEN_STROKA"))),
                )
            } else {
                let grade = mark(field(row, "OCEN")).or_else(|| {
                    row["childs"]
                        .as_array()?
                        .iter()
                        .filter_map(|c| {
                            Some((
                                field(c, "NN").parse::<u32>().unwrap_or(0),
                                mark(field(c, "OCEN"))?,
                            ))
                        })
                        .max_by_key(|v| v.0)
                        .map(|v| v.1)
                });
                (field(row, "SEMESTR"), (0, 0, 0), grade)
            };
            recognized = true;
            let Some(grade) = grade else { continue };
            let key = format!("{source}|{sem}|{kind}|{subject}")
                .to_lowercase()
                .replace('ё', "е");
            let passed = grade.parse::<u8>().is_ok_and(|n| n >= 4)
                || matches!(grade.to_lowercase().as_str(), "зачтено" | "зачёт" | "зачет");
            let rank = (date, passed);
            if latest.get(&key).is_some_and(|(prev, _)| *prev >= rank) {
                continue;
            }
            latest.insert(
                key,
                (
                    rank,
                    Event {
                        time,
                        source: source.into(),
                        subject,
                        kind,
                        old: None,
                        grade,
                    },
                ),
            );
        }
        if !recognized {
            return Err("Не удалось разобрать оценки".into());
        }
        let baseline = self.checked.insert(source.into(), time).is_none();
        let mut changes = Vec::new();
        for (key, (_, mut event)) in latest {
            event.old = self.marks.insert(key, event.grade.clone());
            if !baseline
                && event
                    .old
                    .as_ref()
                    .is_none_or(|old| !old.to_lowercase().eq(&event.grade.to_lowercase()))
            {
                changes.push(event);
            }
        }
        self.events.splice(..0, changes.clone());
        self.events.truncate(100);
        Ok(changes)
    }
}

pub fn clear(dir: &Path) {
    let _ = fs::remove_file(dir.join(FILE));
    let _ = fs::remove_file(dir.join(FILE).with_extension("tmp"));
}

// Вызывается под блокировкой записи кэша. Первый ответ каждого раздела — исходное состояние.
pub fn record(dir: &Path, owner: &str, source: &str, raw: &str) -> Result<Vec<Event>, String> {
    let file = dir.join(FILE);
    let mut history: History = fs::read(&file)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .filter(|h: &History| h.owner == owner)
        .unwrap_or_else(|| History {
            owner: owner.into(),
            ..History::default()
        });
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;
    let changes = history.apply(
        source,
        &serde_json::from_str(raw).map_err(|_| "Ошибка формата оценок")?,
        now,
    )?;
    let tmp = file.with_extension("tmp");
    fs::write(
        &tmp,
        serde_json::to_vec(&history).map_err(|e| e.to_string())?,
    )
    .and_then(|_| fs::rename(tmp, file))
    .map_err(|e| e.to_string())?;
    Ok(changes)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn baseline_changes_and_empty_responses() {
        let mut h = History::default();
        let work = |grade: &str| json!([{"SEMESTR":3,"NAME_DISC":"Тест","OCEN":grade}]);
        let s = SOURCES[1];
        assert!(h.apply(s, &work("3"), 1).unwrap().is_empty());
        assert!(h.apply(s, &work("—"), 2).unwrap().is_empty());
        assert!(h.apply(s, &json!([]), 3).unwrap().is_empty());
        assert!(h.apply(s, &json!({"error":true}), 4).is_err());
        assert_eq!(h.checked[s], 3);
        let changes = h.apply(s, &work("7"), 5).unwrap();
        assert_eq!(changes[0].old.as_deref(), Some("3"));
        assert!(h.apply(s, &work("7(семь)"), 6).unwrap().is_empty());
        assert_eq!(h.events.len(), 1);
    }
    #[test]
    fn exam_and_credit_after_retake() {
        let mut h = History::default();
        let s = SOURCES[0];
        let first = json!({"DOCEN":"25.12.2026","NDISC":"Тест","NPOCEN":"Экзамен","OCENS":"3"});
        let second = json!({"DOCEN":"06.01.27","NDISC":"Тест","NPOCEN":"Экзамен","OCENS":"8"});
        h.apply(s, &json!([first]), 1).unwrap();
        let rows = json!([second,first,{"DOCEN":"22.12.2026","NDISC":"Тест","NPOCEN":"Зачёт","OCEN_STROKA":"зачтено"}]);
        let events = h.apply(s, &rows, 2).unwrap();
        assert_eq!(events.len(), 2);
        assert!(events
            .iter()
            .any(|e| e.grade == "8" && e.old.as_deref() == Some("3")));
        assert!(h.apply(s, &rows, 3).unwrap().is_empty());
    }

    #[test]
    fn history_survives_restart_but_not_account_change() {
        let path = std::env::temp_dir().join(format!("unitrack-grades-{}", std::process::id()));
        fs::create_dir_all(&path).unwrap();
        clear(&path);
        let work = |grade: &str| {
            json!([{"SEMESTR":2,"NAME_DISC":"Тест","childs":[{"NN":1,"OCEN":grade}]}]).to_string()
        };
        let write =
            |owner: &str, grade: &str| record(&path, owner, SOURCES[1], &work(grade)).unwrap();
        assert!(write("one", "3").is_empty());
        assert_eq!(write("one", "6").len(), 1);
        assert!(write("one", "6").is_empty());
        assert!(write("two", "7").is_empty());
        let saved: History = serde_json::from_slice(&fs::read(path.join(FILE)).unwrap()).unwrap();
        assert_eq!(saved.owner, "two");
        assert!(saved.events.is_empty());
        clear(&path);
        assert!(!path.join(FILE).exists());
        fs::remove_dir(path).unwrap();
    }
}
