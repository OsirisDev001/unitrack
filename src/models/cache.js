import { normalizeSkips, normalizeTeachers, mondayOf, addDays, isoDate } from "../logic.js";
import { STUDY_METHODS } from "./state.js";

export async function loadCache(api, state, calendar, journals) {
  const [sk, sc] = await Promise.all([api.cached("getSkips"), api.cached("getStudentSchedule")]);
  if (sk) try { state.skips = normalizeSkips(JSON.parse(sk)); } catch {}
  if (sc) try { state.cabinetRaw = JSON.parse(sc); } catch {}
  const tc = await api.cachedTeachers?.();
  if (tc) try { state.teachers = normalizeTeachers(JSON.parse(tc)); } catch {}
  const cur = mondayOf(new Date());
  await Promise.all([-1, 0, 1, 2, 3, 4, 5].map((k) => addDays(cur, 7 * k)).map(async (m) => {
    const raw = await api.cachedWeek?.(isoDate(m));
    if (raw) try { state.weekRaw.set(isoDate(m), JSON.parse(raw)); } catch {}
  }));
  calendar.rebuildDays();
  const st = await Promise.all(STUDY_METHODS.map((m) => api.cached(m)));
  STUDY_METHODS.forEach((m, i) => { if (st[i]) try { state.study[m] = JSON.parse(st[i]); } catch {} });
  journals.loadPerformance(false);
}
