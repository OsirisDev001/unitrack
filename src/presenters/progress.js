import { estimateSubjects, gradeEstimate, studyResults, scheduledRetakes } from "../study.js";

export function progressPresenter(view, journals = new Map()) {
  let study = {};
  let pane = "session";

  function render(data, days, now) {
    study = data;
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
  view.onOpen(() => view.subjects(estimateSubjects(study, journals)));
  view.onCalculate((work, exam, goal) => {
    view.estimate({ work, exam, result: gradeEstimate(work, exam, goal) });
  });
  return { render, reset: () => { pane = "session"; study = {}; } };
}
