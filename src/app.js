import { openUrl, api, phone, tauri, gradeStore } from "./models/backend.js";
import { calendarModel } from "./models/calendar.js";
import { journalModel } from "./models/journals.js";
import { createState, STUDY_METHODS } from "./models/state.js";
import { storageModel } from "./models/storage.js";
import { calculatorPresenter } from "./presenters/calculator.js";
import { attendancePresenter } from "./presenters/attendance.js";
import { lifecyclePresenter } from "./presenters/lifecycle.js";
import { navigationPresenter } from "./presenters/navigation.js";
import { notificationsPresenter } from "./presenters/notifications.js";
import { phonePresenter } from "./presenters/phone.js";
import { progressPresenter } from "./presenters/progress.js";
import { refreshPresenter } from "./presenters/refresh.js";
import { roomsPresenter } from "./presenters/rooms.js";
import { schedulePresenter } from "./presenters/schedule.js";
import { searchPresenter } from "./presenters/search.js";
import { sessionPresenter } from "./presenters/session.js";
import { settingsPresenter } from "./presenters/settings.js";
import { studyPresenter } from "./presenters/study.js";
import { syncPresenter } from "./presenters/sync.js";
import { tasksPresenter } from "./presenters/tasks.js";
import { todayPresenter } from "./presenters/today.js";
import { updatesPresenter } from "./presenters/updates.js";
import { weeksPresenter } from "./presenters/weeks.js";
import { roomLoader } from "./rooms.js";
import { calculatorView } from "./views/calculator.js";
import { notificationsView } from "./views/notifications.js";
import { phoneView } from "./views/phone.js";
import { progressView } from "./views/progress.js";
import { roomsView } from "./views/rooms.js";
import { updatesView } from "./views/updates.js";

import * as shell from "./views/shell.js";
import * as ui from "./views/ui.js";
import * as attendanceView from "./views/attendance.js";
import * as scheduleView from "./views/schedule.js";
import * as searchView from "./views/search.js";
import * as todayView from "./views/today.js";
import * as tasksView from "./views/tasks.js";
import * as settingsView from "./views/settings.js";
import * as studyView from "./views/study.js";
import * as syncView from "./views/sync.js";

const state = createState();
const { toast, active, transition, scrollToCard } = ui;
const go = (name) => navigation.go(name);
const refresh = () => updates.refresh();
const renderToday = () => today.render();
const scheduleReminders = () => settings.scheduleReminders();
const openExternal = (url) => openUrl(url).catch(() => toast("Не удалось открыть ссылку. Проверь браузер по умолчанию."));

const store = storageModel({ state, api, scheduleReminders, scheduleSync: () => sync.schedule() });
const calendar = calendarModel({
  state, api, saveChanges: store.saveChanges,
  onChange: () => weeks.change(), onLoading: () => schedule.render(),
});
const journals = journalModel({
  state, api, study: store.study, calendar,
  onChange() {
    schedule.render();
    today.render();
    if (state.view === "journal") schedule.journal();
  },
});

const phoneSettings = phone.available || !tauri;
const device = phonePresenter({
  view: phoneView(settingsView.THEMES, phoneSettings, toast), phone, settings: state.settings,
  save: store.saveSettings, loggedIn: () => !!state.username, refresh, days: calendar.publishedDays,
});
const settings = settingsPresenter({
  view: { ...settingsView, transition }, api, phone, device, store, settings: state.settings,
  toast, openExternal, demo: !tauri,
});
const sync = syncPresenter({ api, view: syncView, store, renderAll, scheduleReminders, toast });
const feed = notificationsPresenter({
  view: notificationsView(phoneSettings, () => { go("settings"); scrollToCard("#phone-card"); }),
  store: gradeStore, account: () => state.username, visible: () => state.view === "notifications",
});
const updater = updatesPresenter({
  api, android: phone.available, openRelease: openExternal,
  view: updatesView(() => { go("settings"); scrollToCard("#update-msg"); }, toast),
});

const calculator = calculatorPresenter(calculatorView());
const progress = progressPresenter(progressView(ui.animateIn), calculator, state.perf);
const study = studyPresenter({ view: studyView, state, store, progress, calendar, go, openExternal, toast });
const tasks = tasksPresenter({ view: tasksView, state, store, calendar, toast, renderAll });
const attendance = attendancePresenter({ view: attendanceView, state, store, calendar, toast, renderAll });
const today = todayPresenter({ view: todayView, state, store, calendar, journals, tasks, device });
const schedule = schedulePresenter({
  view: scheduleView, state, calendar, store, journals, go, openExternal, toast, renderToday,
});
const rooms = roomsPresenter({ view: roomsView(), loadWeek: roomLoader(api), teachers: () => state.teachers });
const search = searchPresenter({ view: searchView, state, api, rooms, myProfile: store.myProfile, schedule });
const weeks = weeksPresenter({
  state, api, calendar, journals, tasks, schedule, renderToday, refreshRetakes: study.refreshRetakes,
});
const navigation = navigationPresenter({
  state, view: { ...shell, transition }, rooms, feed, schedule, search, study, journal: schedule.journal,
});

function renderAll() {
  const now = new Date();
  shell.status(state);
  today.render(now);
  schedule.render(now);
  tasks.render(now);
  attendance.render(now);
  study.render(now);
}

const updates = refreshPresenter({
  api, state, studyMethods: STUDY_METHODS, weeks: weeks.refresh, history: feed.load,
  view: {
    active, loggedIn: ui.loggedIn,
    status: () => shell.status(state), login: (error) => shell.login(error, state.username),
    content() { calendar.rebuildDays(); renderAll(); },
    study() {
      study.render();
      today.render();
      if (state.view === "detail") study.detail();
    },
    courses: () => journals.loadPerformance(true),
  },
});
const session = sessionPresenter({
  view: { ...shell, showApp: ui.showApp, ready: ui.ready }, api, state, store, calendar, journals,
  feed, device, updates, rooms, progress, renderAll, navigation, toast,
});

async function boot() {
  await store.loadLocal();
  settings.init();
  await sync.init();
  updater.init();
  shell.bind({ go, show: navigation.show, refresh, reconnect: updates.reconnect, resume: lifecycle.resume });
  await session.restore();
  lifecycle.start();
}

const lifecycle = lifecyclePresenter({
  state, active, feed, refresh, updater, sync, renderToday,
  refreshRetakes: study.refreshRetakes, refreshRooms: search.refreshRoomStatus, status: () => shell.status(state),
});

boot();
