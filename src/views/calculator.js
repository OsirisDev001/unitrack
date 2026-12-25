import { $, $$ } from "./dom.js";

export function calculatorView() {
  const panel = $("#calc-panel");
  const goal = $("#calc-goal"), weight = $("#calc-weight");
  const work = $("#calc-work"), exam = $("#calc-exam"), kind = $("#calc-kind");
  const out = $("#calc-out"), minimum = $("#calc-min"), note = $("#calc-note");
  const score = (field) => field.value === "" && !field.validity.badInput ? null : field.valueAsNumber;
  let trigger, journalMark;
  for (let n = 4; n <= 10; n++) goal.add(new Option(String(n), String(n)));

  return {
    bind({ calculate, close }) {
      const update = () => calculate(score(work), score(exam), Number(goal.value), Number(weight.value));
      work.oninput = exam.oninput = goal.onchange = weight.onchange = update;
      $("#calc-close").onclick = () => { trigger?.focus({ preventScroll: true }); close(); };
    },
    fill(item) {
      work.value = item.work ?? "";
      exam.value = item.exam ?? "";
      weight.value = String(item.weight);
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
      else if (!result.minimum) minimum.textContent = "Даже 10 не хватит";
      else minimum.textContent = (kind.textContent === "Дифзачёт" ? "За дифзачёт" : "За экзамен") + " от " + result.minimum;
    },
  };
}
