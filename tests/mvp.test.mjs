import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { createState } from "../src/models/state.js";
import { calendarModel } from "../src/models/calendar.js";
import { storageModel } from "../src/models/storage.js";
import { taskId } from "../src/models/tasks.js";
import { tasksPresenter } from "../src/presenters/tasks.js";
import { calculatorPresenter } from "../src/presenters/calculator.js";
import { progressPresenter } from "../src/presenters/progress.js";
import { addDays, isoDate } from "../src/logic.js";

test("модели и презентеры загружаются без браузера, представления не обращаются к Tauri", async () => {
  for (const layer of ["models", "presenters", "views"]) {
    const dir = new URL("../src/" + layer + "/", import.meta.url);
    for (const file of await readdir(dir)) {
      if (!file.endsWith(".js") || (layer === "models" && file === "backend.js")) continue;
      const url = new URL(file, dir);
      const code = await readFile(url, "utf8");
      assert.doesNotMatch(code, /__TAURI__|from ["'].*(?:backend|app)\.js["']/, file);
      if (layer === "views") {
        assert.doesNotMatch(code, /from ["'].*presenters\//, file);
      } else {
        assert.doesNotMatch(code, /\b(?:document|window|navigator)\s*\.|from ["'].*views\//, file);
        if (layer === "models") assert.doesNotMatch(code, /from ["'].*presenters\//, file);
        await import(url);
      }
    }
  }
});

test("калькулятор открывается под предметом, прогноз не меняет средний балл", () => {
  let actions, fields, output, open, summary, anchor;
  const calculator = calculatorPresenter({
    bind(a) { actions = a; }, place(id) { anchor = id; return true; }, close() { anchor = null; },
    fill(item) { fields = item; }, estimate(data) { output = data; },
  });
  const progress = progressPresenter({
    onSelect() {}, select() {}, show(data) { summary = data.finals[0]; }, onOpen(fn) { open = fn; },
  }, calculator);
  const study = {
    getChoosenCourses: { student: { KURS: 2 } },
    getAttestation: [{ NAME_DISC: "Сети", SEMESTR: 3, OCEN: "9" }],
    getProgress: [{ NDISC: "Сети", NPOCEN: "Экзамен", DOCEN: "10.01.27", OCENS: "8" }],
  };
  progress.render(study, [], new Date(2027, 0, 12));
  const id = summary.rows[0].id;
  open(id);
  assert.equal(anchor, id);
  assert.deepEqual([fields.work, fields.exam, fields.goal], [9, 8, 8]);
  assert.equal(output.result.minimum, 7);
  actions.calculate(9, 3, 8);
  assert.equal(output.result.rounded, 5);
  assert.equal(summary.avg, 8);
  progress.render(study, [], new Date(2027, 0, 12));
  assert.equal(anchor, id);
  assert.equal(output.result.rounded, 5);
  open(id);
  assert.equal(anchor, null);
  open("manual");
  assert.deepEqual([fields.work, fields.exam], [null, null]);
  actions.calculate(5, 8, 7);
  assert.deepEqual(output.result, { raw: 6.8, rounded: 7, minimum: 8 });
  open(id);
  assert.deepEqual([fields.work, fields.exam, fields.goal], [9, 8, 7]);
  calculator.open("commission", { work: 9, exam: 6, weight: 0 });
  actions.calculate(9, 5, 7);
  assert.equal(output.result.rounded, 5);
  open("manual");
  actions.calculate(9, 5, 7);
  assert.equal(output.result.rounded, 7);
  progress.reset();
  assert.equal(anchor, null);
});

test("при переносе пары срок сохраняется один раз и передаётся в синхронизацию", async () => {
  const state = createState();
  const saved = [];
  let synced = 0, reminders = 0;
  const api = { save: async (key, json) => saved.push([key, JSON.parse(json)]) };
  const store = storageModel({ state, api, scheduleSync: () => synced++, scheduleReminders: () => reminders++ });
  const calendar = calendarModel({ state, api });
  const monday = addDays(calendar.currentMonday(), 7);
  const key = isoDate(monday), date = isoDate(addDays(monday, 1));
  const lesson = { subject: "Сети", type: "лаб.", date: key, start: "15:05" };
  state.tasks.push({ id: "1", title: "Отчёт", lesson });
  state.weekRaw.set(key, { days: [{ date, lessons: [
    { timeStart: "11:40", timeEnd: "13:05", title: "Сети", type: "лаб." },
  ] }] });
  state.changes[key] = { list: [{ kind: "moved", title: "Сети", before: lesson, after: { date, start: "11:40" } }] };
  const tasks = tasksPresenter({ state, store, calendar, view: { bind() {} }, toast() {} });
  tasks.relinkMine();
  tasks.relinkMine();
  await Promise.resolve();
  assert.equal(saved.length, 1);
  assert.equal(saved[0][0], "tasks");
  assert.equal(saved[0][1][0].lesson.date, date);
  assert.equal(saved[0][1][0].lesson.start, "11:40");
  assert.equal(synced, 1);
  assert.equal(reminders, 1);
});

test("выход очищает журналы, выбор студента и старые недели, оставляет локальные задачи", async () => {
  const state = createState();
  const journals = state.perf;
  state.username = "student";
  state.tasks.push({ id: "1" });
  state.perf.set("10", {});
  state.perfNext.set("next", {});
  state.search.student = { id: 2 };
  state.settings.theme = "mint";
  const api = { save: async () => {} };
  const store = storageModel({ api, state });
  const calendar = calendarModel({ api, state, onChange: () => assert.fail("устаревший ответ") });
  api.fetchWeek = async () => '{"days":[]}';
  api.cachedWeek = async () => null;
  const loading = calendar.loadWeek(calendar.currentMonday());
  await store.clearAccount();
  await loading;
  assert.equal(state.username, null);
  assert.equal(state.perf, journals);
  assert.equal(state.perf.size + state.perfNext.size + state.weekRaw.size, 0);
  assert.equal(state.search.student, null);
  assert.equal(state.tasks.length, 1);
  assert.equal(state.settings.theme, "mint");
});

test("идентификатор задачи создаётся в WebView без randomUUID", () => {
  const fallback = { getRandomValues: (bytes) => crypto.getRandomValues(bytes) };
  const id = taskId(fallback);
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(id, taskId(fallback));
});
