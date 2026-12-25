import { normalizeTeachers, addDays, isoDate, weekLessons } from "../logic.js";

export function weeksPresenter({ state, api, calendar, journals, tasks, schedule, renderToday, refreshRetakes }) {
  const { currentMonday, weekDays, loadWeek, rebuildDays } = calendar;
  function renderWeekChange() {
    rebuildDays();
    journals.rebuildPerfNext();
    tasks.relinkMine();
    schedule.render();
    renderToday();
    if (state.view === "windows") schedule.windows({ load: false });
    if (state.view === "tasks") tasks.render();
    refreshRetakes();
  }

  async function refreshWeeks() {
    const account = state.username;
    if (!api.fetchTeachers) return true;
    try {
      const teachers = await api.fetchTeachers();
      if (account !== state.username) return false;
      state.teachers = normalizeTeachers(JSON.parse(teachers));
    } catch {}
    if (account !== state.username) return false;
    state.weekFetched.clear();
    const cur = currentMonday();
    await Promise.all([cur, addDays(cur, 7)].map((m) => loadWeek(m, null)));
    if (account !== state.username || ![cur, addDays(cur, 7)].every((m) => state.weekFetched.has(isoDate(m)))) return false;
    // Между сессией и пересдачей бывает пустая неделя, например на каникулах.
    let emptyWeeks = 0;
    for (let k = 2; k <= 5; k++) {
      await loadWeek(addDays(cur, 7 * k), null);
      if (account !== state.username) return false;
      emptyWeeks = weekLessons(weekDays(addDays(cur, 7 * k), null, false)) ? 0 : emptyWeeks + 1;
      if (emptyWeeks >= 2) break;
    }
    if (state.viewing || (state.weekStart && ![+cur, +addDays(cur, 7)].includes(+state.weekStart))) loadWeek(state.weekStart || cur);
    renderWeekChange();
    return true;
  }

  return { change: renderWeekChange, refresh: refreshWeeks };
}
