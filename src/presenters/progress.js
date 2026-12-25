import { estimateSubjects, studyResults, scheduledRetakes } from "../study.js";

export function progressPresenter(view, calculator, journals = new Map()) {
  let study = {};
  let asOf;
  let pane = "session";

  function render(data, days, now) {
    study = data;
    asOf = now;
    const { sessions, current, work } = studyResults(data, now);
    const retakes = scheduledRetakes(current?.items || [], days, now);
    const upcoming = retakes.filter((r) => !r.item);
    view.show({ sessions, current, work, upcoming, retakes });
    view.select(pane);
  }

  view.onSelect((name) => {
    pane = name;
    view.select(pane);
  });
  view.onOpen(() => calculator.open(estimateSubjects(study, journals, asOf)));
  return { render, reset: () => { pane = "session"; study = {}; } };
}
