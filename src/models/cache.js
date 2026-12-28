import { normalizeSkips, normalizeTeachers, mondayOf, addDays, isoDate } from "../logic.js";
import { STUDY_METHODS } from "./state.js";

// Ошибка чтения одного раздела не мешает восстановить остальные без сети.
async function readJson(read) {
  try {
    const raw = await read();
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

export async function loadCache(api, state, calendar, journals) {
  const cur = mondayOf(new Date());
  const weeks = [-1, 0, 1, 2, 3, 4, 5].map((k) => isoDate(addDays(cur, 7 * k)));
  const [sk, sc, tc, schedules] = await Promise.all([
    readJson(() => api.cached("getSkips")),
    readJson(() => api.cached("getStudentSchedule")),
    readJson(() => api.cachedTeachers?.()),
    Promise.all(weeks.map((iso) => readJson(() => api.cachedWeek?.(iso)))),
  ]);
  if (sk) state.skips = normalizeSkips(sk);
  if (sc) state.cabinetRaw = sc;
  if (tc) state.teachers = normalizeTeachers(tc);
  schedules.forEach((week, i) => { if (week) state.weekRaw.set(weeks[i], week); });
  calendar.rebuildDays();
  const st = await Promise.all(STUDY_METHODS.map((m) => readJson(() => api.cached(m))));
  STUDY_METHODS.forEach((m, i) => { if (st[i]) state.study[m] = st[i]; });
  journals.loadPerformance(false);
}
