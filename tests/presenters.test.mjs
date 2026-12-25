import { navigationPresenter } from "../src/presenters/navigation.js";
import { settingsPresenter } from "../src/presenters/settings.js";
import test from "node:test";
import assert from "node:assert/strict";
import { notificationsPresenter } from "../src/presenters/notifications.js";
import { phonePresenter } from "../src/presenters/phone.js";
import { progressPresenter } from "../src/presenters/progress.js";
import { roomsPresenter } from "../src/presenters/rooms.js";

test("уведомления помечаются прочитанными при просмотре, фильтр разделяет источники", async () => {
  let visible = false, unread, selected, filter, read = 0;
  const events = [{ time: 70, source: "getProgress" }, { time: 40, source: "getAttestation" }];
  const feed = notificationsPresenter({
    view: {
      onFilter(fn) { filter = fn; },
      unread(on) { unread = on; },
      show(data) { selected = data.selected; },
    },
    store: { read: async () => ({ log: { events }, read }), markRead: (time) => { read = time; } },
    account: () => "demo", visible: () => visible,
  });
  await feed.load();
  assert.equal(unread, true);
  assert.equal(read, 0);
  visible = true;
  feed.render();
  assert.equal(unread, false);
  assert.equal(read, 70);
  filter("getAttestation");
  assert.deepEqual(selected, [events[1]]);
  filter("getProgress");
  assert.deepEqual(selected, [events[0]]);
});

test("выход во время загрузки не возвращает оценки предыдущего пользователя", async () => {
  let show = 0;
  const feed = notificationsPresenter({
    view: { onFilter() {}, unread() {}, clear() {}, show() { show++; } },
    store: { read: async () => ({ log: { events: [{time:100}] }, read:0 }), markRead() {} },
    account: () => "demo", visible: () => true,
  });
  const pending = feed.load();
  await feed.clear();
  await pending;
  assert.equal(show, 0);
});

test("если Android запретил уведомления, настройка остаётся выключенной", async () => {
  let toggle, error;
  const settings = { gradeNotify: false };
  phonePresenter({
    view: { onChange(fn) { toggle = fn; }, show() {}, busy() {}, error(e) { error = e; } },
    phone: { async requestNotifications() { throw new Error("нет разрешения"); }, async send() {} },
    settings, save: assert.fail, loggedIn: () => true,
  });
  await toggle("gradeNotify", true);
  assert.match(error, /нет разрешения/);
  assert.equal(settings.gradeNotify, false);
});

test("обновление сохраняет выбранную вкладку", () => {
  let select, selected, result;
  const p = progressPresenter({
    onSelect(fn) { select = fn; },
    show(data) { result = data; }, select(pane) { selected = pane; },
  });
  const now = new Date(2026, 11, 24);
  const study = { getProgress: [{ NDISC: "Тест", DOCEN: "22.12.2026", OCENS: "6" }] };
  p.render(study, [], now);
  select("work");
  p.render(study, [], now);
  assert.equal(selected, "work");
  assert.equal(result.current.avg, 6);
});

test("ответ отменённого поиска кабинета не затирает новый", async () => {
  let search, resolveFirst, hits = [];
  const first = new Promise((resolve) => { resolveFirst = resolve; });
  const p = roomsPresenter({
    view: {
      bind(actions) { search = actions.search; }, busy() {}, error: assert.fail,
      show(data) { hits.push(data.number); },
    },
    teachers: () => new Map(),
    loadWeek: async (id) => id === "1" ? first : { schedules: [] },
  });
  const old = search("1", new Date(), "101");
  p.cancel();
  await search("2", new Date(), "202");
  resolveFirst({ schedules: [] });
  await old;
  assert.deepEqual(hits, ["202"]);
});

test("сбой пропусков не блокирует оценки, повтор после восстановления связи снимает ошибку", async () => {
  const { refreshPresenter } = await import("../src/presenters/refresh.js");
  const state = { username: "demo", study: {}, skips: ["cache"] };
  let online = false;
  const api = {
    async fetch(method) {
      if (!online && method === "getSkips") throw new Error("Сеть недоступна");
      return method === "getProgress" ? '[{"OCENS":"7"}]' : "[]";
    },
    save() {},
  };
  const view = {
    content() {}, status() {}, study() {}, courses() {}, active: () => true, loggedIn: () => true,
  };
  const updates = refreshPresenter({ state, api, view, history() {}, studyMethods: [], weeks: async () => true });
  try {
    await updates.refresh();
    assert.deepEqual(state.skips, ["cache"]);
    assert.equal(state.study.getProgress[0].OCENS, "7");
    assert.match(state.syncError, /Сеть/);
    assert.ok(!state.lastSync);
    online = true;
    await updates.reconnect();
    assert.equal(state.syncError, null);
    assert.ok(state.lastSync);
  } finally { updates.stop(); }
});

test("установка APK не зависит от браузера, двойное нажатие не запускает вторую загрузку", async () => {
  const { updatesPresenter } = await import("../src/presenters/updates.js");
  let clicks, calls = 0, checks = 0, resume, fallback = false, busy;
  const urls = [];
  const page = "https://github.com/OsirisDev001/unitrack/releases/latest";
  const api = {
    async checkUpdate() { checks++; return { available: true, asset: "release.apk", page }; },
    installUpdate() {
      calls++;
      if (calls === 1) return new Promise((resolve) => { resume = resolve; });
      if (calls === 2) throw new Error("Нет разрешения");
    },
  };
  const view = {
    bind(actions) { clicks = actions; }, busy(value) { busy = value; }, release() {},
    message() {}, fallback() { fallback = true; },
  };
  const updater = updatesPresenter({ api, view, android: true, openRelease: (url) => urls.push(url) });
  await updater.check();
  const waiting = clicks.install();
  await clicks.install();
  await updater.check();
  assert.deepEqual([calls,checks,busy],[1,1,true]);
  resume();
  await waiting;
  assert.equal(busy,false);
  await clicks.install();
  assert.equal(fallback,true);
  assert.deepEqual(urls,[]);
  await clicks.install();
  assert.equal(calls,3);
  clicks.fallback();
  assert.deepEqual(urls,[page]);
});

test("если в релизе ещё нет APK, открыть страницу релиза только по нажатию", async () => {
  const { updatesPresenter } = await import("../src/presenters/updates.js");
  const page = "https://github.com/OsirisDev001/unitrack/releases/latest";
  const urls = [];
  let release = { available: true, asset: null, page };
  const updater = updatesPresenter({
    api: { checkUpdate: async () => release },
    view: { bind() {}, busy() {}, release() {}, message() {} },
    android: true,
    openRelease: (url) => urls.push(url),
  });
  await updater.check();
  assert.deepEqual(urls, []);
  await updater.install();
  assert.deepEqual(urls, [page]);
  release = { available: false, asset: null, page };
  await updater.check();
  await updater.install();
  assert.deepEqual(urls, [page]);
});

test("удалённый стиль заменяется стандартным один раз, тема и иконка сохраняются", () => {
  const settings = { cards: "neon", theme: "midnight", icon: "track" };
  const saved = [];
  const presenter = settingsPresenter({
    settings, phone: { available: false }, api: {}, device: { updateWidget() {} },
    store: { saveSettings() { saved.push({ ...settings }); } },
    view: {
      CARD_STYLES: [["soft"], ["quiet"], ["dense"], ["frost"]], APP_ICONS: [["track"]],
      bind() {}, theme() {}, themes() {}, icons() {}, reminders() {},
    },
  });
  presenter.init();
  presenter.init();
  assert.deepEqual(saved, [{ cards: "soft", theme: "midnight", icon: "track" }]);
  settings.cards = "frost";
  presenter.init();
  assert.equal(settings.cards, "frost");
  assert.equal(saved.length, 1);
});

test("таймер пары включается отдельно от оценок и отключается при выходе", async () => {
  let toggle, configure, requests = 0, loggedIn = true;
  const calls = [];
  const settings = { gradeNotify: false, directNetwork: true };
  const device = phonePresenter({
    view: { onChange(fn, open) { toggle = fn; configure = open; }, show() {}, busy() {}, error: assert.fail },
    phone: {
      async requestNotifications() { requests++; },
      async send(action, data) { calls.push([action, data]); },
    },
    settings, save() {}, loggedIn: () => loggedIn,
  });
  await toggle("lessonLive", true);
  assert.equal(requests, 1);
  assert.deepEqual(calls.at(-1), ["setup", { live: true, notify: false, direct: true }]);
  await configure();
  assert.equal(calls.at(-1)[0], "liveSettings");
  await toggle("lessonLive", false);
  assert.equal(requests, 1);
  assert.equal(calls.at(-1)[1].live, false);
  await toggle("lessonLive", true);
  loggedIn = false;
  await device.setup();
  assert.equal(calls.at(-1)[1].live, false);
  await device.clear();
  assert.equal(settings.lessonLive, false);
  assert.equal(calls.at(-1)[0], "clear");
});

test("запрет уведомлений для таймера не меняет настройку оценок", async () => {
  let toggle, error, options;
  const settings = { gradeNotify: true, lessonLive: false };
  phonePresenter({
    view: { onChange(fn) { toggle = fn; }, show() {}, busy() {}, error(e) { error = e; } },
    phone: {
      async requestNotifications() { throw new Error("нет разрешения"); },
      async send(_, data) { options = data; },
    },
    settings, save: assert.fail, loggedIn: () => true,
  });
  await toggle("lessonLive", true);
  assert.match(error, /нет разрешения/);
  assert.equal(settings.lessonLive, false);
  assert.equal(options.live, false);
  assert.equal(options.notify, true);
});

test("Старые иконки заменяются Орбитой без изменения темы", () => {
  const settings = { cards: "soft", theme: "midnight", icon: "night" };
  let saved = 0;
  const presenter = settingsPresenter({
    settings, phone: { available: true }, api: {}, device: { updateWidget() {} },
    store: { saveSettings() { saved++; } },
    view: {
      CARD_STYLES: [["soft"]], APP_ICONS: [["orbit"], ["ribbon"], ["track"]],
      bind() {}, theme() {}, themes() {}, icons() {}, reminders() {},
    },
  });
  presenter.init();
  presenter.init();
  assert.equal(saved, 1);
  assert.deepEqual(settings, { cards: "soft", theme: "midnight", icon: "orbit" });
});

test("Ярлыки Android открывают личное расписание, новую задачу, аудитории и общую ленту", () => {
  const state = { view: "today", search: { tab: "teacher" } };
  const calls = [];
  const { shortcut } = navigationPresenter({
    state,
    view: { navigate(next, show) { show(next); }, transition(fn) { fn(); }, show() {}, animate() {} },
    rooms: { cancel() {} }, tasks: { create() { calls.push("task"); } },
    search: { render() { calls.push(state.search.tab); } },
    schedule: { openPerson(who) { calls.push(who); } },
    feed: { showAll() { calls.push("all"); }, render() {}, load() { calls.push("loaded"); } },
  });
  shortcut("task");
  assert.equal(state.view, "today");
  state.username = "student";
  shortcut("schedule");
  shortcut("task");
  assert.equal(state.view, "tasks");
  shortcut("room");
  assert.equal(state.view, "search");
  shortcut("grades");
  assert.equal(state.view, "notifications");
  shortcut("unknown");
  assert.deepEqual(calls, [null, "task", "room", "all", "loaded"]);
});
