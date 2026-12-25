import { semesterOf } from "../logic.js";
import { activeTerm, average, controlKind, gradeStatus, studyResults, subjectKey, weightedGrade } from "../study.js";

// Успеваемость привязана к дате, текущая аттестация — к номеру семестра.
// Январь и предшествующий ему декабрь имеют один ключ.
function termIndex(key) {
  const [year, half] = key.split("-").map(Number);
  return year * 2 + half;
}

function assessment(item) {
  const kind = controlKind(item.kind);
  if (kind === "экзамен") return "Экзамен";
  if (kind === "дифзачет" || (kind === "зачет" && item.gradeNum !== null)) return "Дифзачёт";
  return null;
}

function workScore(items, kind) {
  const marks = new Set(items.filter((i) => !controlKind(i.kind) || assessment(i) === kind)
    .map((i) => i.gradeNum).filter((n) => n !== null));
  return marks.size === 1 ? [...marks][0] : null;
}

function isCommission(item) {
  if (/комисси/i.test(item.kind)) return true;
  // Пустые ведомости, неявки и дубликаты за одну дату не считаем ответами.
  const earlier = item.attempts.filter((a) => a.date < item.date && a.gradeNum !== null);
  return new Set(earlier.map((a) => +a.date)).size === 2;
}

function termGrades(session, work) {
  const rows = [];
  const subjects = new Set();
  const bySubject = new Map();
  for (const item of work) {
    const key = subjectKey(item.subject);
    if (!bySubject.has(key)) bySubject.set(key, []);
    bySubject.get(key).push(item);
  }

  function add(name, kind, item) {
    const key = subjectKey(name);
    const score = workScore(bySubject.get(key) || [], kind);
    const exam = item?.gradeNum ?? null;
    const weight = item && isCommission(item) ? 0 : 4;
    const raw = weightedGrade(score, exam, weight);
    const final = raw === null ? null : Math.round(raw);
    const row = { name, kind, work: score, exam, weight, final };
    rows.push(row);
    if (item) {
      item.calculation = row;
      if (exam !== null) {
        // Без аттестации ставим статус только если он одинаков при любом её балле.
        const low = Math.round(weightedGrade(1, exam));
        const high = Math.round(weightedGrade(10, exam));
        item.status = final !== null ? gradeStatus(final)
          : gradeStatus(low) === gradeStatus(high) ? gradeStatus(low) : "pending";
      }
    }
  }

  for (const item of session?.items || []) {
    const kind = assessment(item);
    subjects.add(subjectKey(item.subject));
    if (kind) add(item.subject, kind, item);
  }
  for (const [key, items] of bySubject) {
    if (subjects.has(key)) continue;
    const kind = items.map(assessment).find(Boolean);
    if (kind || items.some((i) => !controlKind(i.kind) && i.gradeNum !== null)) add(items[0].subject, kind || "Экзамен");
  }
  return rows;
}

// Дополняем свежеразобранные строки сессии, исходные ответы портала не меняем.
export function academicResults(data, now = new Date()) {
  const results = studyResults(data, now);
  const current = activeTerm(data, now);
  const index = termIndex(semesterOf(now).key);
  const byTerm = new Map(results.work.filter((w) => w.semester > 0).map((w) => [w.semester, w.items]));
  const finals = [];
  function add(number, session) {
    const rows = termGrades(session, byTerm.get(number) || []);
    byTerm.delete(number);
    if (!rows.length) return;
    const scores = rows.map((row) => row.final).filter((score) => score !== null);
    const term = { number, key: session?.key, label: session?.label, rows, counted: scores.length, avg: average(scores) };
    finals.push(term);
    if (session) {
      session.finals = term;
      session.passed = session.items.filter((i) => i.status === "passed").length;
      session.failed = session.items.filter((i) => i.status === "failed").length;
      session.pending = session.items.length - session.failed - session.passed;
    }
  }
  for (const session of results.sessions) {
    const number = current && current + termIndex(session.key) - index;
    add(number > 0 ? number : null, session);
  }
  for (const number of byTerm.keys()) add(number);
  finals.sort((a, b) => (b.number || 0) - (a.number || 0));
  return { ...results, finals };
}
