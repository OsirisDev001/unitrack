import { gradeEstimate } from "../study.js";

// Черновик не меняет ни оценки портала, ни средний балл.
export function calculatorPresenter(view) {
  let selected = null;
  let goal = 8;

  function calculate(work, exam, target, weight) {
    goal = target;
    view.estimate({ work, exam, weight, result: gradeEstimate(work, exam, goal, weight) });
  }

  function close() {
    if (selected !== null) view.close();
    selected = null;
  }

  function sync() {
    if (selected !== null && !view.place(selected)) close();
  }

  function open(id, item = {}) {
    const same = selected === id;
    close();
    if (same) return;
    selected = id;
    const { work = null, exam = null, weight = 4, kind = "Экзамен", journal = false } = item;
    view.fill({ work, exam, weight, kind, journal, goal });
    calculate(work, exam, goal, weight);
    sync();
  }

  view.bind({ calculate, close });
  return { open, close, sync };
}
