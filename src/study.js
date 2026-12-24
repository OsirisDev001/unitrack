// Разбор ответов раздела «Учёба» (custom-api кабинета edu.grsu.by). Без DOM — тестируется в node.
import { addDays, parseRuDate, semesterOf } from "./logic.js";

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

// ---------- работа за семестр ----------

export function normalizeProgress(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(Boolean)
    .map((r) => {
      const date = parseRuDate(r.DOCEN);
      const grade = str(r.OCENS) || str(r.OCEN_STROKA);
      return {
        date,
        kind: str(r.NPOCEN),
        subject: str(r.NDISC),
        grade,
        gradeNum: gradeNumber(grade),
        status: gradeStatus(grade),
        teacher: prettyName(r.FIO_TN),
        semester: semesterOf(date),
      };
    })
    .filter((x) => x.subject && !Number.isNaN(x.date.getTime()))
    .sort((a, b) => b.date - a.date);
}

/** Работа по семестрам, новые сверху, со средним баллом. */
export function progressBySemester(items) {
  const map = new Map();
  for (const it of items) {
    if (!map.has(it.semester.key)) map.set(it.semester.key, { ...it.semester, items: [] });
    map.get(it.semester.key).items.push(it);
  }
  return [...map.values()]
    .sort((a, b) => (a.key < b.key ? 1 : -1))
    .map((g) => ({ ...g, avg: average(g.items.map((i) => i.gradeNum)) }));
}

// ---------- сессия (аттестация) ----------

function attemptDate(value) {
  const ru = value.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})$/);
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!ru && !iso) return null;
  const [d, m, y] = (ru ? ru.slice(1) : iso.slice(1).reverse()).map(Number);
  const date = new Date(y < 100 ? 2000 + y : y, m - 1, d);
  return date.getMonth() === m - 1 && date.getDate() === d ? date : null;
}

const resultText = (value) => str(value).replace(/^[-–—]$/, "");

export function normalizeAttestation(raw, now = new Date()) {
  if (!Array.isArray(raw)) return [];
  const today = addDays(now, 0);
  const map = new Map();
  for (const r of raw) {
    const subject = str(r?.NAME_DISC);
    if (!subject) continue;
    const sem = Number(r.SEMESTR) || 0;
    const attempts = (Array.isArray(r.childs) ? r.childs : [])
      .filter(Boolean)
      .map((c, i) => ({ n: Number(c.NN) || i + 1, date: str(c.DOCEN), result: resultText(c.OCEN) }))
      .sort((a, b) => a.n - b.n);
    // Итог ведомости главнее отдельных попыток. Пустая следующая попытка не стирает результат.
    const history = attempts.filter((a) => a.result);
    const last = history.at(-1);
    const result = resultText(r.OCEN) || last?.result || "";
    const status = gradeStatus(result);
    let retake = null;
    if (status === "failed") {
      for (const a of attempts) {
        if (a.result || a.n <= (last?.n ?? 1)) continue;
        const date = attemptDate(a.date);
        if (!date || date < today || (retake && date >= retake.date)) continue;
        retake = { date, daysLeft: Math.round((date - today) / 864e5) };
      }
    }
    if (!map.has(sem)) map.set(sem, { semester: sem, items: [] });
    map.get(sem).items.push({
      subject, kind: str(r.NPOCEN), result, gradeNum: gradeNumber(result), status, attempts, history, retake,
    });
  }
  return [...map.values()].sort((a, b) => b.semester - a.semester).map((s) => {
    const passed = s.items.filter((i) => i.status === "passed").length;
    const failed = s.items.filter((i) => i.status === "failed").length;
    const avg = average(s.items.map((i) => i.gradeNum));
    return { ...s, passed, failed, pending: s.items.length - passed - failed, avg };
  });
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
