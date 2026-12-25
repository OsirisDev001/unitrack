import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { createState } from "../src/models/state.js";
import { calendarModel } from "../src/models/calendar.js";
import { storageModel } from "../src/models/storage.js";
import { taskId } from "../src/models/tasks.js";
import { tasksPresenter } from "../src/presenters/tasks.js";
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

test("итоги по предметам и средний балл обновляются вместе с ведомостью", () => {
  let summary;
  const progress = progressPresenter({
    onSelect() {}, select() {}, show(data) { summary = data.finals[0]; },
  });
  const study = {
    getChoosenCourses: { student: { KURS: 2 } },
    getAttestation: [{ NAME_DISC: "Сети", SEMESTR: 3, OCEN: "9" }],
    getProgress: [{ NDISC: "Сети", NPOCEN: "Экзамен", DOCEN: "10.01.27", OCENS: "8" }],
  };
  progress.render(study, [], new Date(2027, 0, 12));
  assert.equal(summary.avg, 8);
  study.getProgress[0].OCENS = "10";
  progress.render(study, [], new Date(2027, 0, 12));
  assert.equal(summary.rows[0].final, 10);
  assert.equal(summary.avg, 10);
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

test("У каждой иконки есть ресурсы и регистрация для Android и Windows", async () => {
  const read = (file) => readFile(new URL("../" + file, import.meta.url), "utf8");
  const android = "src-tauri/plugins/apk-installer/android/src/main/";
  const catalog = (await read("src/views/settings.js")).split("export const APP_ICONS = [")[1].split("];")[0];
  const ids = [...catalog.matchAll(/\["([a-z]+)",/g)].map(([, id]) => id);
  const manifest = await read(android + "AndroidManifest.xml");
  const kotlin = (await read(android + "java/ApkInstallerPlugin.kt")).split("private val ICONS = ")[1].split("\n")[0];
  const rust = await read("src-tauri/src/lib.rs");
  assert.deepEqual(ids, ["orbit", "ribbon", "track"]);
  assert.equal(manifest.match(/<activity-alias/g)?.length, ids.length);
  assert.equal(manifest.match(/android:enabled="true"/g)?.length, 1);
  assert.equal(manifest.match(/@xml\/unitrack_shortcuts/g)?.length, ids.length);
  for (const id of ids) {
    assert.ok(kotlin.includes('"' + id + '"'), id);
    assert.ok(rust.split("const APP_ICONS:")[1].split(";")[0].includes('"' + id + '"'), id);
    assert.ok(rust.includes('include_bytes!("../icons/alt/' + id + '.png")'), id);
    assert.match(await read("src/icons/" + id + ".svg"), /<svg/);
    const png = await readFile(new URL("../src-tauri/icons/alt/" + id + ".png", import.meta.url));
    assert.equal(png.toString("ascii", 1, 4), "PNG");
    const alias = "Icon" + id[0].toUpperCase() + id.slice(1);
    const entry = manifest.split("</activity-alias>").find((item) => item.includes("." + alias + '"'));
    assert.ok(entry?.includes("@mipmap/ic_alt_" + id + '"'), id);
    const path = android + "res/";
    assert.match(await read(path + "mipmap-xxxhdpi/ic_alt_" + id + ".webp"), /^RIFF/);
    assert.match(await read(path + "mipmap-anydpi-v26/ic_alt_" + id + ".xml"), /<adaptive-icon/);
  }
});
