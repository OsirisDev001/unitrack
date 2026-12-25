import { isoDate, addDays, mondayOf, attendanceSummary, pendingSkips } from "../logic.js";
import { normalizeProfile, normalizeLibrary } from "../study.js";
import { favId } from "./favorites.js";
import { createState } from "./state.js";

export function storageModel({ api, state, scheduleSync, scheduleReminders }) {
  async function loadLocal() {
    try { state.tasks = JSON.parse((await api.load("tasks")) || "[]"); } catch { state.tasks = []; }
    try { Object.assign(state.settings, JSON.parse((await api.load("settings")) || "{}")); } catch {}
    try { state.lastSync = Number(await api.load("last_sync")) || null; } catch {}
    try { state.favorites = JSON.parse((await api.load("favorites")) || "[]"); } catch { state.favorites = []; }
    try { state.skipMarks = JSON.parse((await api.load("skip_marks")) || "[]"); } catch { state.skipMarks = []; }
    // 0.3.1: новый ключ — старые пометки копились и с выходных, пока неделю только заполняли; начинаем с чистого листа.
    try { state.changes = JSON.parse((await api.load("sched_changes2")) || "{}"); } catch { state.changes = {}; }
    try { state.weekSeen = JSON.parse((await api.load("week_seen")) || "{}"); } catch { state.weekSeen = {}; }
    const old = isoDate(addDays(mondayOf(new Date()), -7));
    for (const k of Object.keys(state.changes)) if (k < old) delete state.changes[k];
    for (const k of Object.keys(state.weekSeen)) if (k < old) delete state.weekSeen[k];
  }
  // Удалённые задачи остаются «надгробиями» (deleted: true), чтобы удаление доехало до другого устройства.
  const liveTasks = () => state.tasks.filter((t) => !t.deleted);
  const touch = (t) => { t.updated = Date.now(); return t; };
  async function saveTasks() {
    await api.save("tasks", JSON.stringify(state.tasks));
    scheduleSync();
    scheduleReminders();
  }
  const saveSettings = () => api.save("settings", JSON.stringify(state.settings));
  const saveChanges = () => api.save("sched_changes2", JSON.stringify(state.changes));

  // ---------- избранное ----------

  const liveFavs = () => state.favorites.filter((f) => !f.deleted);
  const isFav = (who) => liveFavs().some((f) => f.id === favId(who));
  async function saveFavorites() {
    await api.save("favorites", JSON.stringify(state.favorites));
    scheduleSync();
  }
  const study = (m) => state.study[m];
  const myProfile = () => normalizeProfile(study("getChoosenCourses"));
  const libraryBooks = (now = new Date()) => normalizeLibrary(study("getLibrary"), now);
  async function saveSkipMarks() {
    await api.save("skip_marks", JSON.stringify(state.skipMarks));
    scheduleSync();
  }
  function setSkipMark(date, l, patch) {
    const id = `${date}|${l.start}`;
    let m = state.skipMarks.find((x) => x.id === id);
    if (!m) state.skipMarks.push((m = { id, date, start: l.start, subject: l.title || l.subject, type: l.type || "", created: Date.now() }));
    Object.assign(m, patch);
    touch(m);
    saveSkipMarks();
  }
  function currentStats(now = new Date()) {
    const summary = attendanceSummary({
      skips: state.skips, pending: pendingSkips(state.skipMarks, state.skips), now,
      semesterLimit: state.settings.limit || 0, monthLimit: state.settings.monthLimit || 0,
    });
    return { ...summary, limit: state.settings.limit };
  }

  async function reloadShared() {
    try { state.tasks = JSON.parse((await api.load("tasks")) || "[]"); } catch {}
    try { state.favorites = JSON.parse((await api.load("favorites")) || "[]"); } catch {}
    try { state.skipMarks = JSON.parse((await api.load("skip_marks")) || "[]"); } catch {}
  }

  async function clearAccount() {
    const clean = createState();
    // Настройки устройства и локальные задачи сохраняются между входами.
    state.perf.clear();
    Object.assign(state, clean, { tasks: state.tasks, settings: state.settings, perf: state.perf });
    await Promise.all([api.save("favorites", "[]"), saveChanges(), api.save("skip_marks", "[]"),
      api.save("week_seen", "{}"), api.save("last_sync", "")]);
  }

  return { loadLocal, reloadShared, clearAccount, liveTasks, touch, saveTasks, saveSettings, saveChanges,
    liveFavs, isFav, saveFavorites, study, myProfile, libraryBooks, setSkipMark, saveSkipMarks, currentStats };
}
