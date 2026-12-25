import { scheduledRetakes } from "../study.js";
import { academicResults } from "../models/finals.js";

export function progressPresenter(view) {
  let pane = "session";

  function render(data, days, now = new Date()) {
    const results = academicResults(data, now);
    const retakes = scheduledRetakes(results.current?.items || [], days, now);
    const upcoming = retakes.filter((r) => !r.item);
    view.show({ ...results, upcoming, retakes });
    view.select(pane);
  }

  view.onSelect((name) => {
    pane = name;
    view.select(pane);
  });
  return { render, reset() { pane = "session"; } };
}
