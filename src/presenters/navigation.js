export function navigationPresenter({ state, view, rooms, feed, schedule, search, study, journal }) {
  function show(next) {
    const previous = state.view;
    const apply = () => {
      if (previous === "search" && next !== "search") rooms.cancel();
      state.view = next;
      const nav = { notifications: "today", detail: "study", search: "schedule", windows: "schedule", journal: "schedule" };
      view.show(next, nav[next] || next);
      if (next === "detail") study.detail();
      if (next === "notifications") { feed.render(); feed.load(); }
      if (next === "schedule") schedule.enter(previous);
      if (next === "search") search.render();
      if (next === "journal") journal();
      if (next === "windows") schedule.windows();
      view.animate(next);
    };
    if (previous === next) apply();
    else view.transition(apply);
  }

  function go(next) {
    if (next !== state.view) view.navigate(next, show);
  }

  return { go, show };
}
