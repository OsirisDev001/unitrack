import { $ } from "./dom.js";

export function calculatorView() {
  const dialog = $("#calc-dialog");
  const subject = $("#calc-subject"), goal = $("#calc-goal"), known = $("#calc-known");
  const work = $("#calc-work"), exam = $("#calc-exam");
  const score = (field) => field.value === "" ? null : field.valueAsNumber;
  for (let n = 4; n <= 10; n++) goal.add(new Option(String(n), String(n)));

  return {
    bind({ select, calculate }) {
      subject.onchange = () => select(subject.value);
      const update = () => calculate(score(work), score(exam), Number(goal.value));
      work.oninput = exam.oninput = goal.onchange = update;
    },
    subjects(names, target) {
      subject.replaceChildren(...names.map((name, index) => new Option(name, String(index))));
      subject.add(new Option("Ввести вручную", "manual"));
      goal.value = String(target);
    },
    fill(item) {
      work.value = item.work ?? "";
      exam.value = item.exam ?? "";
      known.textContent = [
        item.work && "За семестр по аттестации — " + item.work,
        item.exam && "Экзамен по журналу — " + item.exam,
        item.official && "Итог ГрГУ — " + item.official,
      ].filter(Boolean).join(". ");
      known.classList.toggle("hidden", !known.textContent);
    },
    open() { dialog.showModal(); },
    estimate({ work, exam, result }) {
      const out = $("#calc-out");
      const minimum = $("#calc-min");
      minimum.textContent = "";
      if (!result) {
        out.innerHTML = work === null ? "Введи оценку за семестр" : "Нужны целые баллы от 1 до 10";
        return;
      }
      out.innerHTML = (exam === null ? "Введи балл за экзамен для расчёта итога" :
        `<b>Примерный итог · ${result.rounded}</b><span>${work} × 0,4 + ${exam} × 0,6 = ${result.raw.toFixed(1).replace(".", ",")}</span>`) +
        (exam !== null && exam < 4 ? '<small class="warn">Экзамен ниже 4. Расчёт не означает сдачу.</small>' : "") +
        (work < 4 ? '<small class="warn">Уточни допуск у преподавателя.</small>' : "");
      minimum.textContent = result.minimum ? "На экзамене нужно минимум " + result.minimum : "Даже с 10 за экзамен этого итога не достичь.";
    },
  };
}
