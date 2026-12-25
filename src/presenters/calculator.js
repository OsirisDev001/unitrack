import { gradeEstimate } from "../study.js";

// Черновик живёт только в диалоге. Пересчёт не изменяет данные портала.
export function calculatorPresenter(view) {
  let subjects = [];
  let goal = 8;

  function calculate(work, exam, target) {
    goal = target;
    view.estimate({ work, exam, result: gradeEstimate(work, exam, goal) });
  }

  function select(index) {
    const item = subjects[index];
    const work = item?.work ?? null;
    const exam = item?.exam ?? null;
    view.fill({ work, exam, official: item?.official ?? null });
    calculate(work, exam, goal);
  }

  view.bind({ select, calculate });

  function open(items) {
    subjects = items;
    view.subjects(items.map((item) => item.name), goal);
    select(items.length ? 0 : "manual");
    view.open();
  }

  return { open };
}
