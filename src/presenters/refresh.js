import { normalizeSkips } from "../logic.js";

const grades = ["getProgress", "getAttestation"];
const retryDelays = [15_000, 60_000, 180_000];

// Разделы кабинета обновляются независимо. Ошибка сети оставляет последнюю успешную копию.
export function refreshPresenter({ api, state, view, studyMethods, weeks, history }) {
  const otherMethods = studyMethods.filter((m) => !grades.includes(m));
  let timer, attempts = 0, queued = false, revision = 0;

  async function study(methods, request) {
    const results = await Promise.allSettled(methods.map((method) => api.fetch(method)));
    if (request !== revision) return [];
    const errors = [];
    results.forEach((result, index) => {
      if (result.status === "rejected") errors.push(String(result.reason));
      else {
        try { state.study[methods[index]] = JSON.parse(result.value); }
        catch { errors.push("Ошибка данных ГрГУ"); }
      }
    });
    view.study();
    if (methods === grades) await history();
    else view.courses();
    return errors;
  }

  function retry() {
    if (attempts >= retryDelays.length) return;
    timer = setTimeout(() => {
      if (view.active()) refresh();
    }, retryDelays[attempts++]);
  }

  async function refresh() {
    if (!state.username || !view.loggedIn()) return;
    if (state.syncing) { queued = true; return; }
    const request = ++revision;
    clearTimeout(timer);
    state.syncing = true;
    view.status();
    const errors = [];
    try {
      const [skips, schedule, marks] = await Promise.allSettled([
        api.fetch("getSkips"), api.fetch("getStudentSchedule"), study(grades, request),
      ]);
      if (request !== revision) return;
      if (skips.status === "fulfilled") state.skips = normalizeSkips(JSON.parse(skips.value));
      else errors.push(String(skips.reason));
      if (schedule.status === "fulfilled") state.cabinetRaw = JSON.parse(schedule.value);
      else errors.push(String(schedule.reason));
      if (marks.status === "fulfilled") errors.push(...marks.value);
      else errors.push(String(marks.reason));
      const auth = errors.find((e) => e.includes("Нужно войти") || e.includes("Неверный логин"));
      if (auth) { view.login(auth); return; }
      state.syncError = errors[0] || null;
      view.content();
      if (skips.status === "fulfilled" || schedule.status === "fulfilled") study(otherMethods, request);
      if (!await weeks()) errors.push("Расписание обновилось не полностью.");
    } catch (e) {
      errors.push(String(e));
    } finally {
      if (request === revision) {
        state.syncing = false;
        if (view.loggedIn()) {
          state.syncError = errors[0] || null;
          if (!errors.length) {
            attempts = 0;
            state.lastSync = Date.now();
            api.save("last_sync", String(state.lastSync));
          } else retry();
          view.status();
          if (queued) { queued = false; refresh(); }
        }
      }
    }
  }

  function stop() {
    revision++;
    clearTimeout(timer);
    attempts = 0;
    state.syncError = null;
    queued = state.syncing = false;
  }

  return {
    refresh, stop,
    reconnect() {
      attempts = 0;
      if (view.active()) return refresh();
    },
  };
}
