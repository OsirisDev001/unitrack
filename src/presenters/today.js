import { nextLesson, sameDay } from "../logic.js";
import { groupAssessments, sessionWeek } from "../schedule.js";

export function todayPresenter({ view, state, store, calendar, journals, tasks, device }) {
  const { publishedDays, unseenChanges, shownChanges } = calendar;

  function render(now = new Date()) {
    if (state.username && !state.days.some((d) => sameDay(d.date, now))) calendar.rebuildDays();
    const unseen = unseenChanges();
    const changes = unseen.length ? { week: unseen[0][0], list: unseen.flatMap(([, v]) => shownChanges(v)) } : null;
    const days = state.days.map((d) => ({ ...d, lessons: groupAssessments(d.lessons) }));
    view.show({
      now, changes, n: nextLesson(days, now), loaded: days.length > 0,
      exams: sessionWeek(publishedDays(now), now), s: store.currentStats(now), hot: tasks.hot(now),
      today: days.find((d) => sameDay(d.date, now)),
      lessons: { teachers: state.teachers, perfFor: journals.perfFor },
      books: store.libraryBooks(now).filter((b) => b.daysLeft !== null && b.daysLeft <= 14),
    });
    device.updateWidget();
  }

  return { render };
}
