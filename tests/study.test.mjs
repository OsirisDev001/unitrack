import test from "node:test";
import assert from "node:assert/strict";
import {
  prettyName, gradeNumber, gradeStatus, normalizeProgress, progressBySemester, normalizeAttestation, normalizeRating,
  normalizeLibrary, normalizeHostel, normalizeProfile, shortFio, initials, gradebookHtml, normalizeGroups, normalizeCourses, currentSemesterNumber, courseUrl,
} from "../src/study.js";

test("имена преподавателей и оценки", () => {
  assert.equal(prettyName("СТЕПИН Ю.Г."), "Степин Ю.Г.");
  assert.equal(gradeNumber("9(девять)"), 9);
  assert.equal(gradeNumber("зачтено"), null);
});

test("работа за семестр: семестры и средний балл", () => {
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
  const [work] = normalizeProgress([{ NDISC: "Физика", DOCEN: "02.06.2026", OCENS: " ", OCEN_STROKA: "не зачтено" }]);
  assert.equal(work.status, "failed");
  assert.equal(work.gradeNum, null);
});

test("аттестация по семестрам", () => {
  const a = normalizeAttestation([
    { SEMESTR: "2", NAME_DISC: "Матанализ", OCEN: "3", childs: [{ NN: "1", DOCEN: "01.06.2026", OCEN: "3" }] },
    { SEMESTR: "1", NAME_DISC: "ООП", OCEN: "зачтено", childs: [] },
  ]);
  assert.deepEqual(a.map((s) => s.semester), [2, 1]);
  assert.equal(a[0].items[0].attempts[0].date, "01.06.2026");
});

test("в итогах сессии учитывается один результат, средний считается только по числовым итогам", () => {
  const [s] = normalizeAttestation([
    { SEMESTR: "3", NAME_DISC: "Математика", OCEN: "8", childs: [{ NN: 1, OCEN: "3" }, { NN: 2, OCEN: "8" }] },
    { SEMESTR: "3", NAME_DISC: "Программирование", OCEN: "4" },
    { SEMESTR: "3", NAME_DISC: "Физкультура", OCEN: "зачтено" },
    { SEMESTR: "3", NAME_DISC: "Физика", OCEN: "не зачтено" },
    { SEMESTR: "3", NAME_DISC: "Английский", OCEN: null },
    null,
  ]);
  assert.deepEqual([s.passed, s.failed, s.pending, s.avg], [3, 1, 1, 6]);
  assert.equal(s.items[0].history.length, 2);
  assert.equal(s.items[3].retake, null);
});

test("пересдача берётся из ближайшей незаполненной попытки после несдачи, по календарным дням", () => {
  const row = { SEMESTR: 3, NAME_DISC: "Физика", OCEN: "—", childs: [
    { NN: 4, DOCEN: "2027-01-03", OCEN: null },
    { NN: 2, DOCEN: "29.12.2026", OCEN: "не зачтено" },
    { NN: 3, DOCEN: "01.01.27", OCEN: "" },
    { NN: 1, DOCEN: "25.12.2026", OCEN: "неявка" },
  ] };
  const item = (now) => normalizeAttestation([row], now)[0].items[0];
  const before = item(new Date(2026, 11, 30, 23, 59));
  assert.equal(before.result, "не зачтено");
  assert.deepEqual(before.retake, { date: new Date(2027, 0, 1), daysLeft: 2 });
  assert.equal(item(new Date(2027, 0, 1, 15)).retake.daysLeft, 0);
  assert.equal(item(new Date(2027, 0, 2)).retake.daysLeft, 1);
  assert.equal(item(new Date(2027, 0, 4)).retake, null);
});

test("пересдачу не подменяют первой попыткой, прошедшей датой или уже выставленным результатом", () => {
  const now = new Date(2026, 5, 15);
  const item = (OCEN, childs) => normalizeAttestation([{ NAME_DISC: "Физика", OCEN, childs }], now)[0].items[0];
  const next = { NN: 2, DOCEN: "17.06.2026" };
  assert.equal(item("3", [{ NN: 1, DOCEN: "17.06.2026" }, { NN: 2, DOCEN: "14.06.2026" }, { NN: 3, DOCEN: "31.06.2026" }]).retake, null);
  assert.equal(item("3", [next]).retake.daysLeft, 2);
  assert.equal(item("зачтено", [{ NN: 1, OCEN: "не зачтено" }, next]).retake, null);
  assert.equal(item("", [next]).retake, null);
  const passed = item("", [{ NN: 1, OCEN: "2" }, { NN: 2, OCEN: "6" }, { NN: 3, DOCEN: "18.06.2026" }]);
  assert.equal(passed.status, "passed");
  assert.equal(passed.retake, null);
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
