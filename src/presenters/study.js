import { normalizeRating, normalizeCourses, currentSemesterNumber, normalizeOrders, normalizeGroups, normalizeHostel, scheduledRetakes } from "../study.js";
import { academicResults } from "../models/finals.js";

export function studyPresenter({ view, state, store, progress, calendar, go, openExternal, toast }) {
  const { study, libraryBooks, myProfile } = store;

  function data(now) {
    const p = myProfile();
    return {
      p, username: state.username, r: normalizeRating(study("getStatistics")),
      books: libraryBooks(now), courses: normalizeCourses(study("getCoursesData")),
      sem: p ? currentSemesterNumber(Number(p.course) || 1, now) : null,
      orders: normalizeOrders(study("getStudentOrders")), groups: normalizeGroups(study("getGroups")),
      h: normalizeHostel(study("getHostel")),
    };
  }

  function render(now = new Date()) {
    const results = academicResults(state.study, now);
    const hasRetakes = !results.current && scheduledRetakes([], calendar.publishedDays(now), now).length > 0;
    view.show({ ...data(now), ...results, hasRetakes });
  }

  function refreshRetakes(now = new Date()) {
    if (state.view === "detail" && state.detail === "progress") progress.render(state.study, calendar.publishedDays(now), now);
  }

  function detail(now = new Date()) {
    view.detail(state.detail, state.detail === "progress" ? {} : data(now));
    refreshRetakes(now);
    view.animate();
  }

  view.bind({
    open(key) {
      state.detail = key;
      if (key === "progress") progress.reset();
      if (state.view === "detail") detail();
      else go("detail");
    },
    url(url) { openExternal(url); toast("Открываю в браузере…"); },
  });

  return { render, detail, refreshRetakes };
}
