import { activeTerm, scheduledRetakes } from "../study.js";
import { academicResults, journalExam } from "../models/finals.js";

export function progressPresenter(view, calculator, journals = new Map()) {
  let pane = "session";
  const subjects = new Map();

  function render(data, days, now = new Date()) {
    const results = academicResults(data, now);
    const retakes = scheduledRetakes(results.current?.items || [], days, now);
    const upcoming = retakes.filter((r) => !r.item);
    subjects.clear();
    const current = activeTerm(data, now);
    for (const term of results.finals) {
      for (const row of term.rows) {
        const fallback = term.number && term.number === current && row.kind === "Экзамен" && row.exam === null
          ? journalExam(data, journals, now, row.name) : null;
        subjects.set(row.id, fallback ? { ...row, exam: fallback, journal: true } : row);
      }
    }
    view.show({ ...results, upcoming, retakes });
    view.select(pane);
    calculator.sync();
  }

  view.onSelect((name) => {
    if (pane !== name) calculator.close();
    pane = name;
    view.select(pane);
  });
  view.onOpen((id) => calculator.open(id, subjects.get(id)));
  return { render, reset() { calculator.close(); pane = "session"; subjects.clear(); } };
}
