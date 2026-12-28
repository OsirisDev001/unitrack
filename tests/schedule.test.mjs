import { roomLessons, roomLoader, roomKey } from "../src/rooms.js";
import test from "node:test";
import assert from "node:assert/strict";
import { normalizeSchedule } from "../src/logic.js";
import {
  groupAssessments, sessionWeek, widgetLessons, parseGroupTitle, shortGroup, groupCatalog, diffWeeks, changeText, dayTogether, whereNow,
  subjectsWithTypes, occurrences, relinkTasks, slotLabel, predictLessonNumbers, accumulateChanges,
} from "../src/schedule.js";

const L = (timeStart, timeEnd, title, type, room = "101", address = "Гаспадарчая, 23", sub = "") => ({
  timeStart, timeEnd, title, type, room, address, teacher: { id: 1, fullname: "X" },
  subgroup: sub ? { id: "9", title: sub } : { id: "0", title: "" },
});
const week = (byDate) => normalizeSchedule({ days: Object.entries(byDate).map(([date, lessons]) => ({ date, lessons })) });

test("группы: разбор названия и каталог", () => {
  assert.deepEqual(
    { ...parseGroupTitle("СДП-ПИ-251") },
    { title: "СДП-ПИ-251", prefix: "СДП", spec: "ПИ", code: "251", year: 2025 },
  );
  assert.equal(shortGroup("СДП-ПИ-251"), "ПИ-251");
  const cat = groupCatalog({
    1: [{ id: 1, title: "СДП-ПИ-261" }, { id: 2, title: "СДП-ЭУ-261" }],
    2: [{ id: 3, title: "СДП-ПИ-252" }, { id: 4, title: "СДП-ПИ-251" }],
  });
  const isit = cat.find((s) => s.spec === "ПИ");
  assert.deepEqual(isit.courses.map((c) => c.course), [1, 2]);
  assert.deepEqual(isit.courses[1].groups.map((g) => g.label), ["251", "252"]);
  assert.equal(isit.courses[1].year, 2025);
});

test("изменения: аудитория, перенос, отмена, новая пара", () => {
  const now = new Date(2026, 10, 2, 8, 0);
  const old = week({
    "2026-11-02": [L("13:30", "14:55", "ООП", "лек.", "309"), L("15:05", "16:30", "Сети", "лаб.")],
    "2026-11-03": [L("11:40", "13:05", "Физра", "практ. зан.")],
  });
  const neu = week({
    "2026-11-02": [L("13:30", "14:55", "ООП", "лек.", "204")],
    "2026-11-04": [L("15:05", "16:30", "Сети", "лаб."), L("09:00", "10:25", "Скрипты", "лаб.")],
  });
  const ch = diffWeeks(old, neu, now);
  const kinds = ch.map((c) => c.kind).sort();
  assert.deepEqual(kinds, ["added", "cancelled", "moved", "room"]);
  assert.equal(changeText(ch.find((c) => c.kind === "room")), "Аудитория: 309 → 204");
  assert.equal(changeText(ch.find((c) => c.kind === "moved")), "Перенесли: было пн 15:05 → стало ср 15:05");
  // Пустой ответ сайта — не «всё отменили».
  assert.deepEqual(diffWeeks(old, week({}), now), []);
  // Прошедшие пары не сравниваем.
  assert.deepEqual(diffWeeks(old, neu, new Date(2026, 10, 9)), []);
});

test("когда освобождаетесь вместе", () => {
  const me = week({ "2026-11-02": [L("09:00", "10:25", "A", "лек."), L("13:30", "14:55", "B", "лек.")] })[0];
  const fr = week({ "2026-11-02": [L("11:40", "13:05", "C", "лек."), L("15:05", "16:30", "D", "лек.")] })[0];
  const r = dayTogether(me, fr);
  assert.equal(r.myEnd, "14:55");
  assert.equal(r.theirEnd, "16:30");
  assert.equal(r.together, "16:30");
  assert.equal(r.later, "them");
  assert.equal(r.wait, 95);
  // Утро до прихода друга (10:25–11:40) — не окно; посреди дня оба на парах — окон нет.
  assert.deepEqual(r.windows, []);
  const fr2 = week({ "2026-11-02": [L("09:00", "10:25", "C", "лек."), L("16:40", "18:05", "D", "лек.")] })[0];
  const r2 = dayTogether(me, fr2);
  assert.deepEqual(r2.windows.map((w) => [w.from, w.to]), [["10:25", "13:30"]]);
  assert.equal(r2.windows[0].place, "Гаспадарчая, 23");
  assert.equal(dayTogether({ lessons: [] }, { lessons: [] }).none, true);
  assert.equal(dayTogether(me, { lessons: [] }).only, "me");
});

test("где сейчас преподаватель", () => {
  const days = week({ "2026-11-02": [L("09:00", "10:25", "A", "лек.", "201"), L("11:40", "13:05", "B", "лаб.", "309")], "2026-11-03": [L("08:30", "09:55", "C", "лек.")] });
  let w = whereNow(days, new Date(2026, 10, 2, 9, 40));
  assert.equal(w.current.room, "201");
  assert.equal(w.next.room, "309");
  w = whereNow(days, new Date(2026, 10, 2, 14, 0));
  assert.equal(w.current, null);
  assert.equal(w.next.title, "C");
});

test("задачи к паре: ближайшие пары и перенос срока", () => {
  const now = new Date(2026, 10, 2, 8, 0);
  const days = week({
    "2026-11-02": [L("15:05", "16:30", "Сети", "лаб."), L("16:40", "18:05", "Сети", "лек.")],
    "2026-11-09": [L("15:05", "16:30", "Сети", "лаб.")],
  });
  const subs = subjectsWithTypes(days, now);
  assert.equal(subs[0].subject, "Сети");
  assert.deepEqual([...subs[0].types].sort(), ["лаб.", "лек."]);
  const occ = occurrences(days, "Сети", "лаб.", now, 3);
  assert.deepEqual(occ.map((o) => o.date), ["2026-11-02", "2026-11-09"]);

  // Лабу с понедельника перенесли на вторник — задача едет за ней.
  const task = { id: "t", title: "Отчёт", lesson: { subject: "Сети", type: "лаб.", date: "2026-11-02", start: "15:05" }, due: "x" };
  const moved = week({ "2026-11-03": [L("11:40", "13:05", "Сети", "лаб.")] });
  const changes = diffWeeks(days.slice(0, 1), moved, now);
  const out = relinkTasks([task], moved, changes, new Set(["2026-11-02"]), now);
  assert.equal(out.length, 1);
  assert.deepEqual(task.lesson, { subject: "Сети", type: "лаб.", date: "2026-11-03", start: "11:40" });
  assert.equal(task.moved.from, "пн 15:05");
  assert.equal(task.moved.to, "вт 11:40");
  // По прогнозу (неделя без настоящего расписания) ничего не двигаем.
  const t2 = { id: "u", lesson: { subject: "Сети", type: "лаб.", date: "2026-11-16", start: "15:05" } };
  assert.equal(relinkTasks([t2], moved, [], new Set(["2026-11-02"]), now).length, 0);
  assert.equal(slotLabel("2026-11-04", "15:05"), "ср 15:05");
  // Задача «к следующей практике», которой ещё нет в расписании, — не трогаем и не падаем.
  const t3 = { id: "w", lesson: { subject: "Сети", type: "практ. зан.", pending: true } };
  assert.equal(relinkTasks([t3], moved, changes, new Set(["2026-11-02"]), now).length, 0);
  assert.equal(t3.lesson.pending, true);
});

test("номера пар, которых ещё нет в журнале", () => {
  const days = week({
    "2026-10-26": [L("13:30", "14:55", "Сети", "практ. зан."), L("15:05", "16:30", "Сети", "лек.")],
    "2026-10-30": [L("13:30", "14:55", "Сети", "практ. зан.")],
    "2026-11-02": [L("13:30", "14:55", "Сети", "практ. зан."), L("15:05", "16:30", "Сети", "лек.")],
    "2026-11-06": [L("13:30", "14:55", "Сети", "практ. зан.")],
  });
  const lessons = days.flatMap((d) => d.lessons.map((l) => ({ l, date: d.date.toISOString ? `${d.date.getFullYear()}-${String(d.date.getMonth() + 1).padStart(2, "0")}-${String(d.date.getDate()).padStart(2, "0")}` : d.date })));
  // В журнале заполнены пары только по 26 октября включительно.
  const journal = new Map([["777", [
    { date: "2026-10-26", start: "13:30", label: "Практика", n: 7 },
    { date: "2026-10-26", start: "15:05", label: "Лекция", n: 5 },
  ]]]);
  const p = predictLessonNumbers(lessons, journal);
  assert.equal(p.get("2026-10-30|13:30").item.n, 8);
  assert.equal(p.get("2026-11-02|13:30").item.n, 9);
  assert.equal(p.get("2026-11-02|15:05").item.label, "Лекция");
  assert.equal(p.get("2026-11-02|15:05").item.n, 6);
  assert.equal(p.get("2026-11-06|13:30").item.n, 10);
  assert.equal(p.has("2026-10-26|13:30"), false); // уже в журнале
  // Предмета без совпавших пар не досчитываем.
  assert.equal(predictLessonNumbers(lessons, new Map()).size, 0);
});

test("изменения считаются только после понедельника 6:00", () => {
  const monday = new Date(2026, 10, 9); // пн 9 нояб
  const half = week({ "2026-11-09": [L("09:00", "10:25", "Сети", "лек.")] });
  const full = week({
    "2026-11-09": [L("09:00", "10:25", "Сети", "лек.")],
    "2026-11-11": [L("11:40", "13:05", "Право", "лек."), L("13:30", "14:55", "Базы", "лаб.")],
  });
  const moved = week({
    "2026-11-09": [L("09:00", "10:25", "Сети", "лек.")],
    "2026-11-11": [L("11:40", "13:05", "Право", "лек.")],
    "2026-11-12": [L("13:30", "14:55", "Базы", "лаб.")],
  });
  const sat = +new Date(2026, 10, 7, 12), mon8 = new Date(2026, 10, 9, 8), mon8ms = +mon8;

  // Главный случай: в субботу неделя была выложена наполовину, приложение открыли только в понедельник в 8:00.
  // Дозаполненные пары — не изменения, хотя заметили их уже после 6:00.
  let r = accumulateChanges({ monday, oldDays: half, newDays: full, baseAt: sat, now: mon8 });
  assert.equal(r.loud, 0);
  assert.equal(r.list.length, 2);
  assert.ok(r.list.every((c) => c.quiet));

  // Теперь снимок понедельничный — перенос после него показываем.
  r = accumulateChanges({ monday, oldDays: full, newDays: moved, prev: r.list, baseAt: mon8ms, now: new Date(2026, 10, 10, 9) });
  assert.equal(r.loud, 1);
  const shown = r.list.filter((c) => !c.quiet);
  assert.deepEqual(shown.map((c) => c.kind), ["moved"]);

  // То же изменение при следующей проверке второй раз не считаем.
  r = accumulateChanges({ monday, oldDays: moved, newDays: moved, prev: r.list, baseAt: mon8ms + 1, now: new Date(2026, 10, 10, 10) });
  assert.equal(r.loud, 0);
  assert.equal(r.list.filter((c) => !c.quiet).length, 1);

  // Перенос откатили — пометка исчезает.
  r = accumulateChanges({ monday, oldDays: moved, newDays: full, prev: r.list, baseAt: mon8ms + 2, now: new Date(2026, 10, 10, 11) });
  assert.equal(r.list.filter((c) => !c.quiet && c.kind === "moved" && c.after.date === "2026-11-12").length, 0);

  // Время прошлого снимка неизвестно (обновились со старой версии) — молчим.
  r = accumulateChanges({ monday, oldDays: half, newDays: full, baseAt: null, now: mon8 });
  assert.equal(r.loud, 0);

  // Следующая неделя до своего понедельника — всегда тихо, даже если прошлый снимок свежий.
  const next = new Date(2026, 10, 16);
  const nh = week({ "2026-11-16": [L("09:00", "10:25", "Сети", "лек.")] });
  const nf = week({ "2026-11-16": [L("09:00", "10:25", "Сети", "лек.")], "2026-11-17": [L("09:00", "10:25", "Право", "лек.")] });
  r = accumulateChanges({ monday: next, oldDays: nh, newDays: nf, baseAt: +new Date(2026, 10, 12, 10), now: new Date(2026, 10, 13, 10) });
  assert.equal(r.loud, 0);

  // Первого снимка нет вовсе — сравнивать не с чем.
  r = accumulateChanges({ monday, oldDays: null, newDays: full, baseAt: null, now: mon8 });
  assert.deepEqual(r.list, []);
});

test("тема следующей пары — из расписанных без даты занятий журнала", async () => {
  const { normalizePerformance } = await import("../src/study.js");
  const row = (d, kind, seq, topic) => ({ DATE_ACADEMIC: d, NPOCEN: kind, SSEQUENCE: seq, NUPCONTENT: topic, NDISC: "Экономика", SABSENT: "" });
  const items = normalizePerformance([
    row("2026-11-02 15:05:00", "Лекция", "1.", "Предмет экономики"),
    row("2026-11-09 15:05:00", "Лекция", "2.", "Спрос и предложение"),
    row("", "Практическое занятие", "3.", "Задачи на спрос и предложение"),
    row("", "Лекция", "4.", "Эластичность"),
    row("", "Практическое занятие", "5.", "Эластичность: задачи"),
    row(null, "Лекция", "6.", ""), // без темы — не нужна
  ]);
  assert.equal(items.length, 2);
  assert.deepEqual(items.planned.map((x) => `${x.label} ${x.topic}`), ["Практика Задачи на спрос и предложение", "Лекция Эластичность", "Практика Эластичность: задачи"]);

  const les = (date, start, type) => ({ date, l: { start, title: "Экономика", type } });
  const lessons = [
    les("2026-11-02", "15:05", "лек."), les("2026-11-09", "15:05", "лек."),
    les("2026-11-12", "13:30", "практ. зан."), // первая практика — в журнале с датой её ещё нет
    les("2026-11-16", "15:05", "лек."),
    les("2026-11-19", "13:30", "практ. зан."),
  ];
  const p = predictLessonNumbers(lessons, new Map([["77", items]]));
  const pr1 = p.get("2026-11-12|13:30").item;
  assert.equal(pr1.label, "Практика");
  assert.equal(pr1.n, 1);
  assert.equal(pr1.topic, "Задачи на спрос и предложение");
  assert.equal(pr1.topicPlanned, true);
  assert.equal(p.get("2026-11-16|15:05").item.n, 3);
  assert.equal(p.get("2026-11-16|15:05").item.topic, "Эластичность");
  assert.equal(p.get("2026-11-19|13:30").item.n, 2);
  assert.equal(p.get("2026-11-19|13:30").item.topic, "Эластичность: задачи");
  // Темы кончились — номер есть, темы нет.
  const more = predictLessonNumbers([...lessons, les("2026-11-26", "13:30", "практ. зан.")], new Map([["77", items]]));
  assert.equal(more.get("2026-11-26|13:30").item.n, 3);
  assert.equal(more.get("2026-11-26|13:30").item.topic, "");
});


test("аудитории: точный номер, корпус, общая пара и время её окончания", () => {
  const today = new Date(2026, 11, 23);
  assert.equal(roomKey("ауд. 114 (Спортивный зал)"), "114");
  assert.equal(roomKey("410 А"), "410а");
  const lesson = L("11:40", "13:05", "Физика", "лек.", "410");
  const schedules = [
    { group: "А", days: week({ "2026-12-23": [
      lesson, { ...lesson, room: "410а" }, { ...lesson, room: "1410" },
      { ...lesson, address: "Другой корпус" },
      L("09:00", "10:25", "Логика", "лаб.", "410", "Корпус", "А.1"),
    ] }) },
    { group: "Б", days: week({ "2026-12-23": [lesson, lesson], "2026-12-24": [lesson] }) },
  ];
  schedules[0].days[0].lessons.push({ ...schedules[0].days[0].lessons[0], forecast: true, title: "Прогноз" });
  const hits = roomLessons(schedules, today, "ауд. 410", new Date(2026, 11, 23, 11, 40));
  assert.equal(hits.length, 3);
  assert.equal(hits[0].status, "past");
  assert.deepEqual(hits[0].groups, ["А.1"]);
  assert.deepEqual(hits.find((l) => l.address === lesson.address).groups, ["А", "Б"]);
  assert.equal(hits.filter((l) => l.status === "now").length, 2);
  assert.ok(roomLessons(schedules, today, "410", new Date(2026, 11, 23, 13, 5)).every((l) => l.status === "past"));
});

test("поиск аудиторий повторяет только неудачные запросы, ограничивает параллельность и учитывает отмену", async () => {
  let calls = 0, active = 0, max = 0;
  const controller = new AbortController();
  const raw = JSON.stringify({ days: [] });
  const load = roomLoader({
    fetchGroups: async (_, course) => JSON.stringify({ items: [{ id: course, title: "А" + course }] }),
    fetchSchedule: async (_, id) => {
      calls++;
      max = Math.max(max, ++active);
      await new Promise((resolve) => setTimeout(resolve, 2));
      active--;
      if (calls <= 6 && (id === "1" || id === "2")) throw new Error();
      return raw;
    },
    cachedSchedule: async (_, id) => id === "1" ? raw : null,
  });
  const run = (day, cb = () => {}) => load("3", new Date(2026, 11, day), new Map(), controller.signal, cb);
  const first = await run(21);
  assert.deepEqual([first.stale, first.incomplete, first.schedules.length], [1, true, 5]);
  assert.equal(max, 3);
  assert.equal((await run(23)).incomplete, false);
  await run(24);
  assert.equal(calls, 8);
  await run(28, () => controller.abort());
  assert.equal(calls, 11);
});

test("виджет показывает текущую и будущие пары без прогнозов и персональных данных", () => {
  const days = week({"2026-12-23":[L("09:00","10:25","Прошла","лек."),L("11:40","13:05","Идёт","лаб.")],
    "2026-12-24":[L("09:00","10:25","Прогноз","лек.")]});
  days[1].forecast = true;
  const items = widgetLessons(days,new Date(2026,11,23,12));
  assert.deepEqual(items.map((l)=>l.title),["Идёт"]);
  assert.equal(items[0].teacher,undefined);
  assert.equal(items[0].room,"101");
  assert.equal(items[0].place,"ауд. 101 · Гаспадарчая, 23");
});

test("три пары экзамена с переменами идут одним событием до его фактического конца", () => {
  const days = week({ "2026-12-23": [
    L("10:05", "11:30", "Сети", "Экзамен"),
    L("11:40", "13:05", "Сети", "Экзамен"),
    L("13:30", "14:55", "Сети", "Экзамен"),
  ] });
  const original = structuredClone(days);
  for (const [hour, min] of [[9, 0], [11, 35], [12, 0], [13, 15], [14, 54]]) {
    const now = new Date(2026, 11, 23, hour, min);
    const [{ exams }] = sessionWeek(days, now);
    assert.deepEqual(exams.map((l) => [l.start, l.end, l.pairs]), [["10:05", "14:55", 3]]);
    assert.deepEqual(widgetLessons(days, now).map((l) => l.time), ["10:05–14:55"]);
  }
  assert.deepEqual(sessionWeek(days, new Date(2026, 11, 23, 14, 55)), []);
  assert.deepEqual(days, original);
});

test("два разных предмета в один день, зачёт на две пары и граница недели", () => {
  const first = L("08:30", "09:55", "Сети", "Зачёт (устно)");
  const second = L("10:05", "11:30", "Сети", "Зачет (устно)");
  const days = week({
    "2026-12-23": [first, first, second, L("11:40", "13:05", "Физика", "Экзамен")],
    "2026-12-24": [L("08:30", "09:55", "Сети", "Консультация")],
    "2026-12-25": [first],
    "2026-12-26": [first],
    "2026-12-30": [first],
    "2026-12-31": [first],
  });
  days[2].forecast = true;
  days[3].lessons[0].forecast = true;
  const list = sessionWeek(days, new Date(2026, 11, 23, 7));
  assert.deepEqual(list.map((d) => d.daysLeft), [0, 7]);
  assert.deepEqual(list[0].exams.map((l) => [l.title, l.pairs || 1]), [["Сети", 2], ["Физика", 1]]);
});

test("разные условия сдачи, пересдачи, обычные занятия и окна остаются отдельными", () => {
  const [{ lessons: [a, b] }] = week({ "2026-12-23": [
    L("08:30", "09:55", "Сети", "Зачёт"),
    L("10:05", "11:30", "Сети", "Зачёт"),
  ] });
  for (const patch of [
    { type: "Экзамен" }, { room: "102" }, { address: "Другой корпус" },
    { teacherId: "2" }, { subgroup: "2" }, { label: "пересдача" },
    { start: "11:40", startMin: 700, end: "13:05", endMin: 785 },
  ]) assert.equal(groupAssessments([a, { ...b, ...patch }]).length, 2);
  for (const type of ["лек.", "практ.", "Консультация"]) {
    assert.equal(groupAssessments([{ ...a, type }, { ...b, type }]).length, 2);
  }
  assert.equal(groupAssessments([a, { ...a, type: "лек." }, b]).length, 3);
});

test("офлайн из кеша недели восстанавливаются перерыв пары и непрерывный зачёт", async () => {
  const { loadCache } = await import("../src/models/cache.js");
  const { createState } = await import("../src/models/state.js");
  const { calendarModel } = await import("../src/models/calendar.js");
  const { isoDate, mondayOf } = await import("../src/logic.js");
  const state = createState();
  const calendar = calendarModel({ state });
  const monday = mondayOf(new Date());
  const offline = async () => { throw new Error("offline"); };
  const api = {
    cached: offline, cachedTeachers: offline, fetchWeek: offline,
    async cachedWeek(date) {
      if (date !== isoDate(monday)) return offline();
      return JSON.stringify({ days: [{ date, lessons: [
        L("09:00", "10:25", "Сети", "лек."),
        L("11:40", "13:05", "Физика", "Зачёт"),
      ] }] });
    },
  };
  assert.equal(calendar.widgetDays(monday), null);
  await loadCache(api, state, calendar, { loadPerformance() {} });
  const [lesson, exam] = widgetLessons(calendar.widgetDays(monday), monday);
  assert.equal(lesson.breakStart, lesson.start + 40 * 60000);
  assert.equal(lesson.breakEnd, lesson.start + 45 * 60000);
  assert.equal(exam.breakStart, undefined);
  assert.equal(exam.breakEnd, undefined);
});

test("обновление виджета на перемене сохраняет время окончания и аудиторию прошлой пары", () => {
  const days = week({ "2026-12-23": [
    L("10:05", "11:30", "Сети", "лек.", "418"),
    L("11:40", "13:05", "Физика", "лаб.", "305"),
  ] });
  const during = widgetLessons(days, new Date(2026, 11, 23, 11, 28));
  const gap = widgetLessons(days, new Date(2026, 11, 23, 11, 31));
  assert.deepEqual(gap, [during[1]]);
  assert.equal(gap[0].previousEnd, during[0].end);
  assert.equal(gap[0].previousRoom, "418");
});
