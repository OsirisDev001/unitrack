import { isoDate, nextLesson, sameDay } from "../logic.js";
import { isExam, kindOf } from "../schedule.js";

export function todayPresenter({ view, state, store, calendar, journals, tasks, device }) {
  const { publishedDays, unseenChanges, shownChanges } = calendar;
  function exams(now) {
    const list = publishedDays(now)
      .flatMap((d) => d.lessons.filter((l) => isExam(l.type) && kindOf(l.type) !== "конс").map((l) => ({ d, l })))
      .filter(({ d, l }) => new Date(`${isoDate(d.date)}T${l.end.padStart(5, "0")}`) > now)
      // Карточка — только за неделю до зачёта: раньше он виден в расписании, а на главной лишь мешал бы.
      .filter(({ d }) => d.date - new Date(now.getFullYear(), now.getMonth(), now.getDate()) <= 7 * 864e5);
    return list;
  }

  function render(now = new Date()) {
    const unseen = unseenChanges();
    const changes = unseen.length ? { week: unseen[0][0], list: unseen.flatMap(([, v]) => shownChanges(v)) } : null;
    view.show({
      now, changes, n: nextLesson(state.days, now), loaded: state.days.length > 0,
      exams: exams(now), s: store.currentStats(now), hot: tasks.hot(now),
      today: state.days.find((d) => sameDay(d.date, now)),
      lessons: { teachers: state.teachers, perfFor: journals.perfFor },
      books: store.libraryBooks(now).filter((b) => b.daysLeft !== null && b.daysLeft <= 14),
    });
    device.updateWidget();
  }

  return { render };
}
