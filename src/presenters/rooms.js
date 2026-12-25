import { sameDay } from "../logic.js";
import { roomLessons } from "../rooms.js";

export function roomsPresenter({ view, loadWeek, teachers }) {
  let request, result;

  function cancel() {
    request?.abort();
    request = null;
    if (result?.progress) result = null;
    view.busy(false);
  }

  function render(now = new Date()) {
    if (!result) return;
    const { date, number, schedules } = result;
    const today = sameDay(date, now);
    const onlyNow = today && result.onlyNow;
    const all = roomLessons(schedules, date, number, now);
    const lessons = onlyNow ? all.filter((l) => l.status === "now") : all;
    const addresses = new Map();
    for (const lesson of lessons) {
      if (!addresses.has(lesson.address)) addresses.set(lesson.address, []);
      addresses.get(lesson.address).push(lesson);
    }
    view.show({
      ...result, today, onlyNow, addresses, teachers: teachers(),
      showToggle: today && all.length && !request,
    });
  }

  async function search(faculty, date, number) {
    if (!number || request) return;
    result = null;
    request = new AbortController();
    const { signal } = request;
    view.busy(true);
    try {
      const loaded = await loadWeek(faculty, date, teachers(), signal, (n, total, schedules) => {
        if (signal.aborted) return;
        result = { date, number, schedules, progress: n + " из " + total };
        render();
      });
      if (!signal.aborted) result = { ...loaded, date, number };
    } catch {
      if (!signal.aborted) { result = null; view.error(); }
    } finally {
      if (!signal.aborted) {
        request = null;
        view.busy(false);
        render();
      }
    }
  }

  view.bind({
    search,
    reset() { cancel(); result = null; view.clear(); },
    toggle(onlyNow) { if (result) { result.onlyNow = onlyNow; render(); } },
  });
  return {
    cancel, render,
    open(faculties, mine) {
      view.form(faculties, mine?.toLowerCase());
      if (result) render();
      else if (!request) view.clear();
    },
  };
}
