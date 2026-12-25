import { groupBySemester, semesterStats, semesterOf, addDays } from "../logic.js";

export function attendancePresenter({ state, store, calendar, view, toast, renderAll }) {
  const { touch, saveSettings, saveSkipMarks, setSkipMark, currentStats } = store;
  const { skipDays, loadWeek, currentMonday } = calendar;
  // Лимит 0 — выключен.
  const LIM_DEFAULT = { limit: 36, monthLimit: 20 };
  const limOff = {}; // последнее число выключенного лимита — чтобы при включении вернуть его
  let selectedDate = null;
  function renderSkipDialog() {
    const days = skipDays();
    if (!days.some((x) => x.date === selectedDate)) selectedDate = days[0]?.date || null;
    const marked = new Set(state.skipMarks.filter((m) => m.date === selectedDate && !m.deleted).map((m) => m.start));
    view.dialog({ days, date: selectedDate, marked });
  }

  function render(now = new Date()) {
    const groups = groupBySemester(state.skips).map((g) => ({
      ...g, stats: semesterStats(state.skips, g.key, state.settings.limit),
    }));
    view.show({ s: currentStats(now), sem: semesterOf(now), groups, settings: state.settings, username: state.username });
  }

  view.bind({
    close: renderAll,
    add() {
      selectedDate = null;
      loadWeek(addDays(currentMonday(), -7), null).then(() => { if (view.isOpen()) renderSkipDialog(); }).catch(() => {});
      renderSkipDialog();
      view.open();
    },
    day(date) { selectedDate = date; renderSkipDialog(); },
    mark(start) {
      const day = skipDays().find((x) => x.date === selectedDate);
      const l = day?.lessons.find((x) => x.start === start);
      if (!l) return;
      const on = state.skipMarks.some((m) => m.id === `${selectedDate}|${l.start}` && !m.deleted);
      setSkipMark(selectedDate, l, on ? { deleted: true } : { deleted: false, excused: false });
      renderSkipDialog();
    },
    pending(data) {
      const m = state.skipMarks.find((x) => x.id === data.pendId);
      if (!m) return;
      if (data.pendAct === "excused") m.excused = !m.excused;
      else if (data.pendAct === "other") m.other = Number(data.portal) || 0; // на портале другая пара — моя запись остаётся
      else { m.deleted = true; toast(data.pendAct === "same" ? "Убрал: пропуск уже на портале" : "Запись удалена"); }
      touch(m);
      saveSkipMarks();
      renderAll();
    },
    toggle(k) {
      if (state.settings[k]) { limOff[k] = state.settings[k]; state.settings[k] = 0; }
      else state.settings[k] = limOff[k] || LIM_DEFAULT[k];
      saveSettings(); renderAll();
    },
    limit(key, value) {
      const v = Math.round(Number(value));
      if (v >= 1 && v <= 200) { state.settings[key] = v; saveSettings(); renderAll(); }
      return state.settings[key];
    },
  });

  return { render };
}
