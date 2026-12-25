// Разбор ответов раздела «Учёба» (custom-api кабинета edu.grsu.by). Без DOM — тестируется в node.
import { addDays, lessonStatus, parseRuDate, semesterOf } from "./logic.js";
import { groupAssessments } from "./schedule.js";

const str = (v) => String(v ?? "").replace(/\s+/g, " ").trim();

/** "СТЕПИН Ю.Г." -> "Степин Ю.Г." */
export function prettyName(s) {
  return str(s).replace(/[А-ЯЁA-Z]{2,}/g, (w) => w[0] + w.slice(1).toLowerCase());
}

/** "07.09.26" или "07.09.2026" -> Date */
export function parseShortDate(s) {
  const [d, m, y] = str(s).split(".").map(Number);
  if (!d || !m || !y) return null;
  return new Date(y < 100 ? 2000 + y : y, m - 1, d);
}

/** "9(девять)" -> 9, "зачтено" -> null */
export function gradeNumber(s) {
  const m = str(s).match(/^(10|[1-9])(?:\s*\([^)]*\))?$/);
  return m ? Number(m[1]) : null;
}

// Неизвестный ответ кабинета показываем как есть, без галочки и без долга.
export function gradeStatus(result) {
  const n = gradeNumber(result);
  if (n !== null) return n >= 4 ? "passed" : "failed";
  const s = str(result).toLowerCase().replace(/ё/g, "е").replace(/\.$/, "").replace(/^не /, "не");
  if (/^(зачтено|зачет|зач|сдан[ао]?|аттестован[ао]?)$/.test(s)) return "passed";
  if (/^не(зачтено|зачет|зач|сдан[ао]?|сдал[а]?|аттестован[ао]?|удовлетворительно)$/.test(s)) return "failed";
  if (/^(неявка|неявился|неявилась|недопущен[ао]?|недопуск|н\/[зя])$/.test(s)) return "failed";
  return "pending";
}

export function average(nums) {
  const xs = nums.filter((n) => typeof n === "number");
  return xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : null;
}

// ---------- сессия («Успеваемость», getProgress) ----------

function progressDate(value) {
  const ru = value.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})$/);
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!ru && !iso) return null;
  const [d, m, y] = (ru ? ru.slice(1) : iso.slice(1).reverse()).map(Number);
  const date = new Date(y < 100 ? 2000 + y : y, m - 1, d);
  return date.getMonth() === m - 1 && date.getDate() === d ? date : null;
}

const resultText = (value) => str(value).replace(/^[-–—]$/, "");
const normalized = (name) => str(name).toLowerCase().replace(/ё/g, "е");

export function normalizeProgress(raw) {
  if (!Array.isArray(raw)) return [];
  const items = [];
  for (const r of raw) {
    const subject = str(r?.NDISC);
    const date = progressDate(str(r?.DOCEN));
    if (!subject || !date) continue;
    const grade = resultText(r.OCENS) || resultText(r.OCEN_STROKA);
    items.push({
      date, subject, grade, kind: str(r.NPOCEN), teacher: prettyName(r.FIO_TN),
      gradeNum: gradeNumber(grade), status: gradeStatus(grade), semester: semesterOf(date),
    });
  }
  return items.sort((a, b) => b.date - a.date);
}

/** По одному результату на предмет и вид контроля. Зачёт и экзамен учитываются отдельно. */
export function progressBySemester(items) {
  const groups = new Map();
  for (const it of items) {
    const key = it.semester.key;
    if (!groups.has(key)) groups.set(key, { ...it.semester, subjects: new Map() });
    const { subjects } = groups.get(key);
    const id = JSON.stringify([normalized(it.subject), normalized(it.kind)]);
    if (!subjects.has(id)) subjects.set(id, []);
    subjects.get(id).push(it);
  }
  return [...groups.values()].sort((a, b) => b.key.localeCompare(a.key)).map(({ subjects, ...sem }) => {
    const results = [...subjects.values()].map((attempts) => {
      attempts.sort((a, b) => b.date - a.date || Number(b.status === "passed") - Number(a.status === "passed"));
      const last = attempts.find((a) => a.status !== "pending") || attempts[0];
      return { ...last, attempts };
    });
    const passed = results.filter((i) => i.status === "passed").length;
    const failed = results.filter((i) => i.status === "failed").length;
    return {
      ...sem, items: results, passed, failed, pending: results.length - passed - failed,
      avg: average(results.map((i) => i.gradeNum)),
    };
  });
}

// В расписании предметы могут быть сокращены. Совпадения по части названия недостаточно.
const subjectKey = (name) => normalized(name).replace(/[^а-яa-z0-9]+/g, " ").trim()
  .replace(/информационно коммуникационных технологий/g, "икт");
const controlKind = (kind) => normalized(kind).match(/зачет|экзамен/)?.[0];

/** Только опубликованные пересдачи. Если ведомость ещё пуста, показываем событие без оценки. */
export function scheduledRetakes(items, days, now = new Date()) {
  const today = addDays(now, 0);
  const matches = new Map();
  for (const day of days) {
    if (day.forecast || day.date < today) continue;
    for (const l of groupAssessments(day.lessons)) {
      if (l.forecast || /конс/i.test(l.type) || lessonStatus(day, l, now) === "past") continue;
      const marker = /пересдача/i;
      if (![l.title, l.type, l.label].some((s) => marker.test(s))) continue;
      const subject = str(l.title.replace(/\[пересдача\]|\(пересдача\)|пересдача/i, ""));
      const key = subjectKey(subject);
      if (!key) continue;
      const kind = controlKind(l.type);
      const candidates = items.filter((i) => subjectKey(i.subject) === key &&
        (!kind || !controlKind(i.kind) || controlKind(i.kind) === kind));
      if (candidates.length > 1 || candidates[0]?.status === "passed") continue;
      const item = candidates[0];
      const id = item || JSON.stringify([key, kind]);
      const start = new Date(day.date).setMinutes(l.startMin);
      if (!Number.isFinite(start) || !Number.isFinite(l.endMin)) continue;
      if (matches.has(id) && matches.get(id).start <= start) continue;
      matches.set(id, {
        subject, item, start, date: day.date, daysLeft: Math.round((day.date - today) / 864e5),
        time: l.pairs ? `${l.start}–${l.end}` : l.start, room: l.room, address: l.address,
      });
    }
  }
  return [...matches.values()].sort((a, b) => a.start - b.start);
}

// ---------- работа за семестр («Текущая аттестация», getAttestation) ----------

export function normalizeAttestation(raw) {
  if (!Array.isArray(raw)) return [];
  const map = new Map();
  for (const r of raw) {
    const subject = str(r?.NAME_DISC);
    if (!subject) continue;
    const sem = Number(r.SEMESTR) || 0;
    const attempts = (Array.isArray(r.childs) ? r.childs : [])
      .filter(Boolean)
      .map((c, i) => ({ n: Number(c.NN) || i + 1, date: str(c.DOCEN), result: resultText(c.OCEN) }))
      .filter((a) => a.result || a.date)
      .sort((a, b) => a.n - b.n);
    const result = resultText(r.OCEN) || attempts.filter((a) => a.result).at(-1)?.result || "";
    if (!map.has(sem)) map.set(sem, { semester: sem, items: [] });
    map.get(sem).items.push({ subject, kind: str(r.NPOCEN), result, gradeNum: gradeNumber(result), attempts });
  }
  return [...map.values()].sort((a, b) => b.semester - a.semester)
    .map((s) => ({ ...s, avg: average(s.items.map((i) => i.gradeNum)) }));
}

/** Единые источники для карточки и обеих вкладок. */
export function studyResults(data, now = new Date()) {
  const sessions = progressBySemester(normalizeProgress(data.getProgress));
  const current = sessions.find((s) => s.key === semesterOf(now).key);
  const work = normalizeAttestation(data.getAttestation);
  return { sessions, current, work };
}

// ---------- рейтинг ----------

export function normalizeRating(raw) {
  if (!Array.isArray(raw)) return null;
  const cur = raw.find((y) => y && y.general && typeof y.general === "object");
  if (!cur) return null;
  const g = cur.general;
  return {
    year: str(cur.year),
    score: Number(g.total_score) || 0,
    letter: str(g.letter),
    preliminary: g.preliminary === "1",
    placeFaculty: Number(g.place_fac) || null,
    placeUniversity: Number(g.place_univ) || null,
  };
}

// ---------- библиотека ----------

export function normalizeLibrary(raw, now = new Date()) {
  const list = Array.isArray(raw?.data) ? raw.data : Array.isArray(raw) ? raw : [];
  return list
    .map((b) => {
      const due = parseShortDate(b.K_DATA);
      const daysLeft = due ? Math.ceil((due - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5) : null;
      return {
        title: str(b.N_PR),
        author: str(b.AVTOR),
        issued: parseShortDate(b.N_DATA),
        due,
        daysLeft,
        place: str(b.N_SAVE),
        address: str(b.ADR_SAVE),
        inv: str(b.I_N),
      };
    })
    .filter((b) => b.title)
    .sort((a, b) => (a.due?.getTime() ?? Infinity) - (b.due?.getTime() ?? Infinity));
}

// ---------- общежитие ----------

export function normalizeHostel(raw) {
  const d = raw?.data;
  if (!d || typeof d !== "object") return null;
  return {
    name: str(d.N_OTDEL),
    address: str(d.ADRESS),
    room: str(d.NKW),
    debt: Number(String(d.itogo ?? d.SUMMA ?? "0").replace(",", ".")) || 0,
    penalty: Number(String(d.peny ?? "0").replace(",", ".")) || 0,
    lastPayment: str(d.date2),
    period: str(d.date),
  };
}

// ---------- приказы ----------

export function normalizeOrders(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((o) => ({
      number: str(o.N_PRIKAZ),
      type: str(o.NTYPE),
      date: parseRuDate(o.D_PRIKAZ),
      dateText: str(o.D_PRIKAZ),
      text: str(o.SODER),
    }))
    .sort((a, b) => b.date - a.date);
}

// ---------- группы ----------

export function normalizeGroups(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map((g) => ({
    name: str(g.GROUPINFO?.N_GRYP),
    type: str(g.GROUPINFO?.T_GRYP),
    members: (Array.isArray(g.LIST) ? g.LIST : [])
      .map((m) => ({ name: str(m.FIO), book: str(m.N_ZACH) }))
      .filter((m) => m.name)
      .sort((a, b) => a.name.localeCompare(b.name, "ru")),
  }));
}

// ---------- профиль ----------

export function normalizeProfile(raw) {
  const s = raw?.student;
  if (!s || typeof s !== "object") return null;
  const faculty = str(s.N_OTDEL);
  return {
    fio: str(s.FIO_R),
    group: str(s.N_GRYP),
    course: str(s.KURS),
    book: str(s.N_ZACH),
    speciality: str(s.NAME_SPEC),
    form: str(s.N_VOB),
    faculty: faculty ? `Факультет ${faculty}` : "",
    facultyShort: str(s.N_OTDEL_SOKR),
  };
}

export function initials(fio) {
  const p = str(fio).split(" ");
  return ((p[1]?.[0] || "") + (p[0]?.[0] || "")).toUpperCase() || "?";
}

/** Короткое ФИО: «Иванов И. И.» */
export function shortFio(fio) {
  const [last, first, mid] = str(fio).split(" ");
  if (!last) return "";
  return [last, first ? `${first[0]}.` : "", mid ? `${mid[0]}.` : ""].filter(Boolean).join(" ");
}

// ---------- зачётка ----------

/** Сайт отдаёт зачётку готовым HTML: собираем все HTML-куски из data в один документ. */
export function gradebookHtml(raw) {
  const d = raw?.data;
  if (!d) return "";
  const parts = typeof d === "string" ? [d] : Object.values(d).filter((v) => typeof v === "string");
  return parts.join("\n");
}

// ---------- курсы образовательной платформы ----------

/** Ответ getCoursesData: { "<курс>": { "<семестр>": [ {course_id, course_name_ru, ...} ] } } */
export function normalizeCourses(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
  return Object.entries(raw)
    .map(([kurs, sems]) => ({
      kurs: Number(kurs) || 0,
      semesters: Object.entries(sems && typeof sems === "object" ? sems : {})
        .map(([sem, list]) => ({
          semester: Number(sem) || 0,
          items: (Array.isArray(list) ? list : [])
            .map((c) => ({
              id: str(c.course_id),
              name: str(c.course_name_ru || c.course_name_by || c.course_name_en),
              kdisc: str(c.kdisc),
              semestr: Number(c.semestr) || Number(sem) || 0,
              year: Number(c.year) || 0,
            }))
            .filter((c) => c.id && c.name)
            .sort((a, b) => a.name.localeCompare(b.name, "ru")),
        }))
        .filter((s) => s.items.length)
        .sort((a, b) => a.semester - b.semester),
    }))
    .filter((k) => k.semesters.length)
    .sort((a, b) => a.kurs - b.kurs);
}

export const courseUrl = (id) => `https://edu.grsu.by/course/view.php?id=${encodeURIComponent(id)}`;

/** Текущий семестр по номеру курса: осенью нечётный, весной чётный. */
export function currentSemesterNumber(kurs, now = new Date()) {
  const m = now.getMonth() + 1;
  const autumn = m >= 9 || m === 1;
  return autumn ? kurs * 2 - 1 : kurs * 2;
}

// ---------- журнал предмета (учёт успеваемости и посещаемости) ----------

/** Предметы текущего семестра с id для журнала. Учебный год начинается в сентябре; осенью семестр нечётный. */
export function currentCourses(raw, now = new Date()) {
  const m = now.getMonth() + 1;
  const autumn = m >= 9 || m === 1;
  const acadYear = m >= 9 ? now.getFullYear() : now.getFullYear() - 1;
  return normalizeCourses(raw)
    .flatMap((k) => k.semesters.flatMap((g) => g.items))
    .filter((c) => c.kdisc && c.year === acadYear && c.semestr % 2 === (autumn ? 1 : 0));
}

const ENT = { nbsp: " ", amp: "&", quot: '"', "#39": "'", apos: "'", lt: "<", gt: ">", laquo: "«", raquo: "»", ndash: "–", mdash: "—" };
/** Текст темы без HTML. */
export function plainText(html) {
  return String(html ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z0-9]+);/gi, (all, e) =>
      e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()] ?? all)
    .replace(/\u00ad/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** «Практическое занятие» → «Практика». */
export function kindLabel(kind) {
  const k = String(kind || "").toLowerCase();
  if (k.startsWith("лек")) return "Лекция";
  if (k.startsWith("практ")) return "Практика";
  if (k.startsWith("лаб")) return "Лаба";
  if (k.startsWith("сем")) return "Семинар";
  return String(kind || "Пара").trim();
}

/**
 * Пары предмета по порядку, с номером по виду пары с начала семестра.
 * → [{ date: "2026-09-02", start: "16:40", kind, label, n, seq, topic, mark, absent, subject, teacher }]
 */
export function normalizePerformance(raw) {
  const rows = Array.isArray(raw) ? raw : [];
  const items = rows
    .map((r) => {
      const [date = "", time = ""] = str(r.DATE_ACADEMIC).split(" ");
      return {
        date,
        start: time.slice(0, 5),
        kind: str(r.NPOCEN),
        label: kindLabel(r.NPOCEN),
        seq: str(r.SSEQUENCE).replace(/\.$/, ""),
        topic: plainText(r.NUPCONTENT),
        mark: str(r.IMARK) || str(r.SMARK),
        absent: str(r.SABSENT),
        subject: plainText(r.NDISC),
        teacher: str(r.FIO_PREP),
      };
    })
  const dated = items
    .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.date))
    .sort((a, b) => (a.date + a.start.padStart(5, "0")).localeCompare(b.date + b.start.padStart(5, "0")));
  const count = {};
  for (const x of dated) x.n = count[x.label] = (count[x.label] || 0) + 1;
  // Занятия, которые преподаватель уже расписал по темам, но без даты, — следующие по порядку.
  // По ним досчитанной паре можно сразу показать тему, не дожидаясь, пока проставят дату.
  const seqKey = (x) => x.seq.split(".").map((p) => p.padStart(4, "0")).join(".");
  dated.planned = items
    .filter((x) => !x.date && x.topic)
    .map((x, i) => ({ ...x, i }))
    .sort((a, b) => (a.seq && b.seq ? seqKey(a).localeCompare(seqKey(b)) : 0) || a.i - b.i);
  return dated;
}

// Для расчёта нужен отдельный балл за экзамен. Итог из getProgress выводим для справки.
export function estimateSubjects(data, journals, now = new Date()) {
  const { work, current } = studyResults(data, now);
  const courses = currentCourses(data.getCoursesData, now);
  const course = Number(normalizeProfile(data.getChoosenCourses)?.course);
  const terms = new Set(courses.map((c) => c.semestr));
  const term = course ? currentSemesterNumber(course, now) : terms.size === 1 ? [...terms][0] : null;
  const subjects = new Map();
  function find(name) {
    const key = normalized(name);
    if (!subjects.has(key)) subjects.set(key, { name, work: null, exam: null, official: null });
    return subjects.get(key);
  }

  const rows = work.find((g) => g.semester === term)?.items || [];
  for (const row of rows) {
    const item = find(row.subject);
    const marks = new Set(rows.filter((other) => normalized(other.subject) === normalized(row.subject))
      .map((other) => other.gradeNum).filter((n) => n !== null));
    if (marks.size === 1) item.work = [...marks][0];
  }
  for (const row of current?.items || []) {
    if (controlKind(row.kind) === "экзамен") find(row.subject).official = row.gradeNum;
  }
  for (const c of courses) {
    if (term && c.semestr !== term) continue;
    const item = find(c.name);
    const journal = journals.get(c.kdisc);
    if (!journal || journal.course.year !== c.year || journal.course.semestr !== c.semestr) continue;
    const exam = journal.items.filter((l) => /^экзамен(?:$|[ (])/i.test(l.kind)
      && semesterOf(new Date(l.date + "T00:00:00")).key === semesterOf(now).key
      && gradeNumber(l.mark) !== null).at(-1);
    if (exam) item.exam = gradeNumber(exam.mark);
  }
  return [...subjects.values()].sort((a, b) => Number(b.work !== null) - Number(a.work !== null)
    || a.name.localeCompare(b.name, "ru"));
}

// Ориентировочный расчёт по весам 40/60, отдельно от результатов портала.
export function gradeEstimate(work, exam, goal) {
  const valid = (n) => Number.isInteger(n) && n >= 1 && n <= 10;
  if (!valid(work) || !valid(goal) || goal < 4 || (exam !== null && !valid(exam))) return null;
  const total = (n) => (work * 4 + n * 6) / 10;
  const minimum = [4, 5, 6, 7, 8, 9, 10].find((n) => Math.round(total(n)) >= goal) ?? null;
  const raw = exam === null ? null : total(exam);
  return { raw, rounded: raw === null ? null : Math.round(raw), minimum };
}
