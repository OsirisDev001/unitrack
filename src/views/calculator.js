import { $, $$ } from "./dom.js";

export function calculatorView() {
  const panel = $("#calc-panel");
  const goal = $("#calc-goal");
  const work = $("#calc-work"), exam = $("#calc-exam"), kind = $("#calc-kind");
  const out = $("#calc-out"), minimum = $("#calc-min"), note = $("#calc-note");
  const score = (field) => field.value === "" && !field.validity.badInput ? null : field.valueAsNumber;
  let trigger, journalMark;
  for (let n = 4; n <= 10; n++) goal.add(new Option(String(n), String(n)));

  return {
    bind({ calculate }) {
      const update = () => calculate(score(work), score(exam), Number(goal.value));
      work.oninput = exam.oninput = goal.onchange = update;
    },
    fill(item) {
      work.value = item.work ?? "";
      exam.value = item.exam ?? "";
      goal.value = String(item.goal);
      kind.textContent = item.kind;
      journalMark = item.journal ? item.exam : null;
    },
    place(id) {
      const button = $$("[data-calc]", $("#detail-body")).find((b) => b.dataset.calc === id && !b.closest("[data-pane].hidden"));
      if (!button) return false;
      const host = button.closest(".result-row, .grade-tools") || button;
      if (panel.previousElementSibling !== host) host.after(panel);
      trigger = button;
      trigger.setAttribute("aria-expanded", "true");
      panel.classList.remove("hidden");
      return true;
    },
    close() {
      trigger?.setAttribute("aria-expanded", "false");
      trigger = null;
      panel.remove();
    },
    estimate({ work: mark, exam: answer, weight: share, result }) {
      work.disabled = share === 0;
      out.textContent = result?.rounded ?? "—";
      const notes = [];
      if (answer !== null && answer === journalMark) notes.push("Ответ из журнала.");
      if (answer === 1) notes.push("При ответе на 1 итог всегда 1.");
      if (share && mark !== null && mark < 4) notes.push("Допуск решает кафедра.");
      note.textContent = notes.join(" ");
      if (!result) minimum.textContent = "Нужны целые баллы от 1 до 10";
      else if (mark === null && share) minimum.textContent = "Введи балл за семестр";
      else {
        const subject = kind.textContent === "Дифзачёт" ? "дифзачёт" : "экзамен";
        minimum.textContent = result.minimum
          ? `Чтобы получить ${goal.value} в итоге, за ${subject} нужно минимум ${result.minimum}.`
          : `Даже с 10 за ${subject} итог будет ниже ${goal.value}.`;
      }
    },
  };
}
