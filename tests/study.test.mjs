import { academicResults, journalExam } from "../src/models/finals.js";
import test from "node:test";
import { normalizeSchedule } from "../src/logic.js";
import assert from "node:assert/strict";
import {
  prettyName, gradeNumber, gradeStatus, gradeEstimate, studyResults, scheduledRetakes, normalizeProgress, progressBySemester, normalizeAttestation, normalizeRating,
  normalizeLibrary, normalizeHostel, normalizeProfile, shortFio, initials, gradebookHtml, normalizeGroups, normalizeCourses, currentSemesterNumber, courseUrl,
} from "../src/study.js";

test("имена преподавателей и оценки", () => {
  assert.equal(prettyName("СТЕПИН Ю.Г."), "Степин Ю.Г.");
  assert.equal(gradeNumber("9(девять)"), 9);
  assert.equal(gradeNumber("зачтено"), null);
});

test("успеваемость: семестры и средний балл", () => {
  const items = normalizeProgress([
    { DOCEN: "19.06.2026", NPOCEN: "Экзамен", NDISC: "Английский", OCENS: "10(десять)", FIO_TN: "БОДРЕНКОВА А.С." },
    { DOCEN: "15.06.2026", NPOCEN: "Экзамен", NDISC: "ОАиП", OCENS: "6(шесть)", FIO_TN: "КАЛИНИНА Е.Н." },
    { DOCEN: "20.01.2026", NPOCEN: "Зачет", NDISC: "Физра", OCENS: "зачтено", FIO_TN: "" },
  ]);
  const sems = progressBySemester(items);
  assert.equal(sems.length, 2);
  assert.equal(sems[0].avg, 8);
  assert.equal(sems[0].items[0].teacher, "Бодренкова А.С.");
  assert.equal(sems[1].avg, null);
});

test("зачёт, незачёт и отсутствие результата различаются", () => {
  for (const result of ["зачтено", "Зачёт", " ЗАЧ. ", "4", "10 (десять)"]) assert.equal(gradeStatus(result), "passed", result);
  for (const result of ["не зачтено", "НЕЗАЧЁТ", "не зачёт", "н/з", "неявка", "не допущен", "3(три)", 1]) assert.equal(gradeStatus(result), "failed", result);
  for (const result of ["", null, "—", "ожидается", "допущен", "12.06.2026"]) assert.equal(gradeStatus(result), "pending", result);
  const [item] = normalizeProgress([{ NDISC: "Физика", DOCEN: "02.06.2026", OCENS: " ", OCEN_STROKA: "не зачтено" }]);
  assert.equal(item.status, "failed");
  assert.equal(item.gradeNum, null);
});

test("аттестация по семестрам", () => {
  const a = normalizeAttestation([
    { SEMESTR: "2", NAME_DISC: "Матанализ", OCEN: "3", childs: [{ NN: "1", DOCEN: "01.06.2026", OCEN: "3" }] },
    { SEMESTR: "1", NAME_DISC: "ООП", OCEN: "зачтено", childs: [] },
  ]);
  assert.deepEqual(a.map((s) => s.semester), [2, 1]);
  assert.equal(a[0].items[0].attempts[0].date, "01.06.2026");
});

test("сессия берёт итог из успеваемости, низкая текущая аттестация не создаёт долг", () => {
  const now = new Date(2026, 11, 24);
  const getProgress = [
    { NDISC: "Математика", NPOCEN: "Экзамен", DOCEN: "20.01.26", OCENS: "6" },
    { NDISC: "Физика", NPOCEN: "Зачёт", DOCEN: "2025-12-29", OCENS: "зачтено" },
  ];
  const getAttestation = [
    { SEMESTR: 1, NAME_DISC: "Математика", OCEN: "3" },
    { SEMESTR: 1, NAME_DISC: "Физика", OCEN: "не зачтено" },
  ];
  const { sessions: [s], current, work } = studyResults({ getProgress, getAttestation }, now);
  assert.equal(current, undefined);
  assert.deepEqual([s.passed, s.failed, s.avg], [2, 0, 6]);
  assert.equal(work[0].avg, 3);
  assert.equal(work[0].items[1].result, "не зачтено");
  assert.equal(work[0].items[1].status, undefined);
  assert.deepEqual(studyResults({ getAttestation }, now).sessions, []);
  assert.deepEqual(studyResults({ getProgress }, now).work, []);
});

test("пересдача обновляет экзамен, зачёт и другие семестры остаются отдельно", () => {
  const row = { NDISC: "Математика", NPOCEN: "Экзамен" };
  const { sessions, current } = studyResults({ getProgress: [
    { ...row, DOCEN: "01.06.2026", OCENS: "5" },
    { ...row, DOCEN: "02.12.2026", NPOCEN: "Зачёт", OCENS: "зачтено" },
    { ...row, DOCEN: "20.12.2026", OCENS: "3" },
    { ...row, DOCEN: "06.01.2027", OCENS: "8" },
    { ...row, DOCEN: "06.01.2027", OCENS: "неявка" },
    { ...row, DOCEN: "09.01.2027", OCENS: "—" },
    { ...row, NDISC: "Физика", DOCEN: "07.01.2027", OCENS: "—" },
    { ...row, NDISC: "Химия", DOCEN: "07.01.2027", OCENS: "не зачтено" },
    { ...row, DOCEN: "31.11.2026", OCENS: "3" }, null,
  ] }, new Date(2027, 0, 9));
  assert.equal(sessions.length, 2);
  assert.equal(sessions[1].avg, 5);
  assert.deepEqual([current.passed, current.failed, current.pending, current.avg], [2, 1, 1, 8]);
  const exam = current.items.find((i) => i.gradeNum === 8);
  assert.equal(exam.attempts.length, 4);
});

test("рейтинг берёт год с данными", () => {
  const r = normalizeRating([
    { year: "2025/2026", general: { total_score: "112", letter: "B", preliminary: "1", place_fac: "0" } },
    { year: "2024/2025", general: false },
  ]);
  assert.equal(r.score, 112);
  assert.equal(r.letter, "B");
  assert.equal(r.preliminary, true);
  assert.equal(r.placeFaculty, null);
});

test("библиотека: срок возврата из двухзначного года", () => {
  const books = normalizeLibrary({ data: [{ N_PR: "ТВиМС", AVTOR: "Соколова", N_DATA: "07.09.26", K_DATA: "12.01.27" }] }, new Date(2027, 0, 10));
  assert.equal(books[0].due.getFullYear(), 2027);
  assert.equal(books[0].daysLeft, 2);
});

test("общежитие и профиль", () => {
  const h = normalizeHostel({ data: { N_OTDEL: "Общежитие №3", NKW: "98", itogo: "0.00", date2: "22.09.2025" } });
  assert.equal(h.room, "98");
  assert.equal(h.debt, 0);
  const p = normalizeProfile({ student: { FIO_R: "Иванов Иван Иванович", N_ZACH: "2025-0000 ", KURS: "2", N_GRYP: "СДП-ПИ-251", N_OTDEL: " экономики и управления" } });
  assert.equal(p.book, "2025-0000");
  assert.equal(p.faculty, "Факультет экономики и управления");
  assert.equal(shortFio(p.fio), "Иванов И. И.");
  assert.equal(initials(p.fio), "ИИ");
});

test("зачётка и группа", () => {
  assert.equal(gradebookHtml({ data: { title: "<p>a</p>", body: "<p>b</p>", n: 1 } }), "<p>a</p>\n<p>b</p>");
  const g = normalizeGroups([{ GROUPINFO: { N_GRYP: "СДП-ПИ-251" }, LIST: [{ FIO: "Бобров М.", N_ZACH: "2" }, { FIO: "Апалайко А.", N_ZACH: "1" }] }]);
  assert.equal(g[0].members[0].name, "Апалайко А.");
});

test("курсы платформы по семестрам", () => {
  const c = normalizeCourses({ "1": { "2": [{ course_id: "2", course_name_ru: "Б" }], "1": [{ course_id: "1", course_name_ru: "А" }] }, "2": { "3": [] } });
  assert.equal(c.length, 1);
  assert.deepEqual(c[0].semesters.map((s) => s.semester), [1, 2]);
  assert.equal(courseUrl("38584"), "https://edu.grsu.by/course/view.php?id=38584");
  assert.equal(currentSemesterNumber(2, new Date(2026, 9, 25)), 3);
  assert.equal(currentSemesterNumber(2, new Date(2027, 2, 1)), 4);
});

test("журнал предмета: темы, номера по видам пар, текущий семестр", async () => {
  const { normalizePerformance, currentCourses, plainText } = await import("../src/study.js");
  const rows = [
    { DATE_ACADEMIC: "2026-09-09 16:40:00", NPOCEN: "Лекция", SSEQUENCE: "1.2.", NUPCONTENT: "<p>Рынок&nbsp;и фирма</p>", IMARK: "", SABSENT: " ", NDISC: "Экономика организаций" },
    { DATE_ACADEMIC: "2026-09-02 16:40:00", NPOCEN: "Лекция", SSEQUENCE: "1.1.", NUPCONTENT: "<p>Организация как система</p>", IMARK: "", SABSENT: " " },
    { DATE_ACADEMIC: "2026-09-03 13:30:00", NPOCEN: "Практическое занятие", SSEQUENCE: "1.1.", NUPCONTENT: "", IMARK: "8", SABSENT: " " },
    { DATE_ACADEMIC: "2026-09-10 13:30:00", NPOCEN: "Практическое занятие", SSEQUENCE: "1.2.", NUPCONTENT: "", IMARK: "", SABSENT: "н" },
  ];
  const p = normalizePerformance(rows);
  assert.deepEqual(p.map((x) => `${x.label} ${x.n}`), ["Лекция 1", "Практика 1", "Лекция 2", "Практика 2"]);
  assert.equal(p[0].topic, "Организация как система");
  assert.equal(p[2].topic, "Рынок и фирма");
  assert.equal(p[0].start, "16:40");
  assert.equal(p[1].mark, "8");
  assert.equal(p[3].absent, "н");
  assert.equal(plainText("a&#1072;\u00adb"), "aаb");

  const courses = { 2: {
    3: [{ course_id: "1", kdisc: "14739", semestr: "3", year: "2026", course_name_ru: "Экономика" }],
    4: [{ course_id: "2", kdisc: "18", semestr: "4", year: "2026", course_name_ru: "Базы данных" }],
  } };
  assert.deepEqual(currentCourses(courses, new Date(2026, 10, 4)).map((c) => c.kdisc), ["14739"]);
  assert.deepEqual(currentCourses(courses, new Date(2027, 2, 1)).map((c) => c.kdisc), ["18"]);
});

test("пересдача с сокращением ИКТ в личном расписании после Нового года", () => {
  const now = new Date(2026, 11, 24, 12);
  const title = "Управление проектами в сфере информационно-коммуникационных технологий";
  const { current } = studyResults({ getProgress: [
    { DOCEN: "22.12.2026", NDISC: title, NPOCEN: "Зачёт", OCENS: "не зачтено" },
  ] }, now);
  const lesson = { title: "Управление проектами в сфере ИКТ [пересдача]", type: "Зачет (письменно)", timeStart: "11:40", timeEnd: "13:05", room: "101" };
  const days = normalizeSchedule({ days: [{ date: "2027-01-06", lessons: [lesson] }] });
  const [r] = scheduledRetakes(current.items, days, now);
  assert.deepEqual([r.item, r.daysLeft, r.time, r.room], [current.items[0], 13, "11:40", "101"]);
  assert.equal(scheduledRetakes([], days, now)[0].item, undefined);
  assert.equal(scheduledRetakes([], days, new Date(2027, 0, 6, 12))[0].daysLeft, 0);
  assert.deepEqual(scheduledRetakes(current.items, days, new Date(2027, 0, 6, 13, 5)), []);
  assert.deepEqual(scheduledRetakes(current.items, [{ ...days[0], forecast: true }], now), []);
  assert.deepEqual(scheduledRetakes([{...current.items[0], status: "passed"}], days, now), []);
  assert.deepEqual(scheduledRetakes([...current.items, ...current.items], days, now), []);
  days[0].lessons[0].title = title;
  assert.deepEqual(scheduledRetakes(current.items, days, now), []);
});

test("положение ГрГУ, приложение на стр. 5 — все итоги и минимальный ответ для каждой цели", () => {
  // Строки — текущая аттестация, столбцы — ответ. A обозначает 10.
  const tables = {
    3: ["1223455677","1233456678","1234456778","1334556788","1344566789",
        "1345567789","1445667889","1455677899","145667889A","145677899A"],
    4: ["1223345566","1233445667","1234455677","1334556678","1344566778",
        "1445567788","1455667889","1456677899","155677889A","156678899A"],
    5: ["1223344556","1233445566","1334455667","1344556677","1445566778",
        "1455667788","1556677889","1566778899","166778899A","16778899AA"],
  };
  for (const weight of [3, 4, 5]) {
    tables[weight].forEach((row, i) => {
      const grades = [...row].map((c) => parseInt(c, 16));
      grades.forEach((value, j) => {
        assert.equal(gradeEstimate(i + 1, j + 1, 4, weight).rounded, value, [weight, i+1, j+1].join("/"));
      });
      for (let goal = 4; goal <= 10; goal++) {
        const expected = grades.findIndex((n) => n >= goal) + 1 || null;
        assert.equal(gradeEstimate(i + 1, null, goal, weight).minimum, expected);
      }
    });
  }
  assert.deepEqual(gradeEstimate(7, 8, 8), { raw: 7.6, rounded: 8, minimum: 8 });
  assert.equal(gradeEstimate(0, 5, 5), null);
  assert.equal(gradeEstimate(10, 1, 4).rounded, 1);
  assert.equal(gradeEstimate(null, 1, 4).rounded, 1);
  assert.deepEqual(gradeEstimate(null, 5, 7, 0), { raw: 5, rounded: 5, minimum: 7 });
});

test("средний учитывает округлённые итоги экзамена и дифзачёта, но не обычный зачёт", () => {
  const data = {
    getChoosenCourses: { student: { KURS: 2 } },
    getAttestation: [
      { NAME_DISC: "Сети", SEMESTR: 3, OCEN: "7" },
      { NAME_DISC: "Физика", SEMESTR: 3, OCEN: "9", NPOCEN: "Диф. зачёт" },
      { NAME_DISC: "История", SEMESTR: 3, OCEN: "зачтено" },
      { NAME_DISC: "Сети", SEMESTR: 1, OCEN: "4" },
    ],
    getProgress: [
      { NDISC: "Сети", NPOCEN: "Экзамен", DOCEN: "10.01.27", OCENS: "3" },
      { NDISC: "Физика", NPOCEN: "Дифференцированный зачет", DOCEN: "22.12.26", OCENS: "8" },
      { NDISC: "История", NPOCEN: "Зачёт", DOCEN: "22.12.26", OCENS: "зачтено" },
      { NDISC: "Сети", NPOCEN: "Экзамен", DOCEN: "10.01.26", OCENS: "8" },
    ],
  };
  const now = new Date(2027, 0, 12);
  const { finals, current } = academicResults(data, now);
  assert.deepEqual(finals.map((t) => [t.number, t.counted, t.avg]), [[3, 2, 6.5], [1, 1, 6]]);
  assert.deepEqual(finals[0].rows.map((r) => r.final), [5, 8]);
  assert.deepEqual([current.passed, current.failed], [3, 0]);
  assert.equal(current.items[0].gradeNum, 3);
  assert.equal(current.items[0].calculation.final, 5);
  delete data.getChoosenCourses;
  assert.ok(academicResults(data, now).sessions.every((s) => s.finals.avg === null));
});

test("пересдача с комиссией, пустые ведомости и дубликаты оценок", () => {
  const now = new Date(2027, 0, 12);
  const attempt = (day, score, kind = "Экзамен") =>
    ({ NDISC: "Сети", NPOCEN: kind, DOCEN: day + ".01.27", OCENS: score });
  const data = {
    getChoosenCourses: { student: { KURS: 2 } },
    getAttestation: [{ NAME_DISC: "Сети", SEMESTR: 3, OCEN: "4" }],
    getProgress: [attempt(1, "1"), attempt(1, "1"), attempt(2, "—"), attempt(3, "8", "Экзамен (пересдача)")],
  };
  const result = () => academicResults(data, now).finals[0];
  assert.equal(result().avg, 6);
  data.getProgress[3].OCENS = "2";
  data.getProgress.push(attempt(4, "8"));
  assert.equal(result().avg, 8);
  data.getProgress = [attempt(4, "7", "Экзамен с комиссией")];
  delete data.getAttestation;
  assert.equal(result().avg, 7);
});

test("нет пары оценок или они неоднозначны — без итога и ложного долга", () => {
  const now = new Date(2027, 0, 12);
  const data = {
    getChoosenCourses: { student: { KURS: 2 } },
    getAttestation: [
      { NAME_DISC: "Математика", SEMESTR: 2, OCEN: "4" },
      { NAME_DISC: "Математика", SEMESTR: 3, OCEN: "7" },
      { NAME_DISC: "Математика", SEMESTR: 3, OCEN: "6" },
      { NAME_DISC: "Физика", SEMESTR: 3, OCEN: "9" },
      { NAME_DISC: "История", SEMESTR: 3, OCEN: "зачтено" },
    ],
    getProgress: [{ NDISC: "Математика", NPOCEN: "Экзамен", DOCEN: "10.01.27", OCENS: "3" }],
  };
  const { current, finals } = academicResults(data, now);
  assert.deepEqual([current.failed, current.pending], [0, 1]);
  assert.deepEqual(finals[0].rows.map((r) => [r.work, r.exam, r.final]), [[null, 3, null], [9, null, null]]);
  assert.equal(finals[0].avg, null);
  assert.equal(finals[1].rows[0].exam, null);
});

test("для прогноза подходит только отдельная оценка за экзамен из журнала этого семестра", () => {
  const now = new Date(2027, 0, 12);
  const course = { kdisc: "10", year: 2026, semestr: 3 };
  const data = {
    getChoosenCourses: { student: { KURS: 2 } },
    getCoursesData: { 2: { 3: [{ ...course, course_name_ru: "Математика", course_id: "99" }] } },
  };
  const journals = new Map([["10", { course, items: [
    { kind:"Экзамен", date:"2026-06-08", mark:"4" },
    { kind:"Экзамен (письменно)", date:"2027-01-10", mark:"9" },
    { kind:"Практика", date:"2027-01-11", mark:"5" },
  ] }]]);
  assert.equal(journalExam(data, journals, now, "Математика"), 9);
  assert.equal(journalExam(data, journals, now, "Дискретная математика"), null);
  journals.get("10").items.splice(1, 1);
  assert.equal(journalExam(data, journals, now, "Математика"), null);
});

test("во время второй пары пересдачи видно исходное время начала и общий конец", () => {
  const lesson = { title: "Сети [пересдача]", type: "Зачёт", room: "101" };
  const days = normalizeSchedule({ days: [{ date: "2027-01-06", lessons: [
    { ...lesson, timeStart: "11:40", timeEnd: "13:05" },
    { ...lesson, timeStart: "13:30", timeEnd: "14:55" },
  ] }] });
  assert.equal(scheduledRetakes([], days, new Date(2027, 0, 6, 14))[0].time, "11:40–14:55");
  assert.deepEqual(scheduledRetakes([], days, new Date(2027, 0, 6, 14, 55)), []);
});
