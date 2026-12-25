import { $, $$, esc, fmtDay } from "./dom.js";

function semesterLabel(n) {
  return n ? `${n}-й семестр · ${Math.ceil(n / 2)}-й курс` : "Семестр не указан";
}

export function sessionSummary(s) {
  return [
    s.failed && `<span class="danger">Не сдано ${s.failed}</span>`,
    s.pending && `Без итога ${s.pending}`,
    s.avg !== null && `Средний балл ${s.avg.toFixed(2)}`,
  ].filter(Boolean).join(" · ") || "Всё сдано";
}

function gradeHTML(status, num) {
  const cls = num !== null ? `g${num}` : status;
  const symbol = num ?? (status === "passed" ? "✓" : status === "failed" ? "×" : "—");
  return `<div class="grade ${cls}">${symbol}</div>`;
}

export const examWhen = (n) => (n === 0 ? "сегодня" : n === 1 ? "завтра" : `через ${n} ${n % 10 === 1 && n % 100 !== 11 ? "день" : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? "дня" : "дней"}`);

function retakeHTML(retake) {
  if (!retake) return "";
  const where = [retake.room && `ауд. ${retake.room}`, retake.address].filter(Boolean).join(", ");
  return `<div class="row-end retake"><small>Пересдача</small>
    <b>${fmtDay(retake.date, { day: "numeric", month: "short" })}${retake.time ? " · " + esc(retake.time) : ""}</b>
    <small>${examWhen(retake.daysLeft)}</small></div>
    ${where ? `<div class="retake-place muted small">${esc(where)}</div>` : ""}`;
}

function sessionRow(i, retake) {
  const result = i.gradeNum === null ? i.grade || "Нет результата" : i.status === "failed" ? "Не сдано" : "Сдано";
  const info = [i.kind, result, fmtDay(i.date, { day: "numeric", month: "short" }), i.teacher];
  return `<div class="row-item result-row">
    ${gradeHTML(i.status, i.gradeNum)}
    <div><div class="row-title">${esc(i.subject)}</div>
      <div class="row-sub">${esc(info.filter(Boolean).join(" · "))}</div>
      ${i.attempts.length > 1 ? `<details class="row-sub attempts"><summary>Попытки (${i.attempts.length})</summary>
        ${i.attempts.map((a) => `<div>${fmtDay(a.date)} · ${esc(a.grade || "Нет результата")}</div>`).join("")}</details>` : ""}
    </div>
    ${retakeHTML(retake)}
  </div>`;
}

function workRow(i) {
  const showHistory = i.attempts.length > 1 || (i.attempts.length === 1 && i.attempts[0].result !== i.result);
  const info = [i.kind, i.gradeNum === null && (i.result || "Нет оценки"), !showHistory && i.attempts[0]?.date];
  return `<div class="row-item result-row">
    <div class="grade">${i.gradeNum ?? "·"}</div>
    <div><div class="row-title">${esc(i.subject)}</div>
      <div class="row-sub">${esc(info.filter(Boolean).join(" · "))}</div>
      ${showHistory ? `<details class="row-sub attempts"><summary>Записи аттестации</summary>
        ${i.attempts.map((a) => `<div>${esc([a.n + "-я", a.date, a.result].filter(Boolean).join(" · "))}</div>`).join("")}</details>` : ""}
    </div>
  </div>`;
}

function progressHTML({ sessions, current, work, retakes, upcoming }) {
  return `<div class="seg progress-tabs" role="group" aria-label="Успеваемость">
      <button class="seg-btn" data-seg="session">Сессия</button>
      <button class="seg-btn" data-seg="work">Работа за семестр</button>
    </div>
    <div class="grade-tools">
      <button class="link" data-calc>Рассчитать оценку</button>
      <button class="link" data-go="notifications">История оценок ›</button>
    </div>
    <div data-pane="session">
      <p class="muted small">Зачёты и экзамены из раздела «Успеваемость» ГрГУ.</p>
      ${upcoming.length ? `<div class="sem-title">Пересдачи в расписании</div>
        <div class="list">${upcoming.map((r) => `<div class="row-item result-row">
          <div class="grade">·</div><div class="row-title">${esc(r.subject)}</div>${retakeHTML(r)}
        </div>`).join("")}</div>` : ""}
      ${!current && !upcoming.length ? '<p class="muted small">Итогов текущей сессии пока нет.</p>' : ""}
      ${sessions.map((s) => `
        <div class="sem-title"><span>${esc(s.label)}</span>
          ${s === current ? `<span>Сдано ${s.passed} из ${s.items.length}</span>` : ""}
        </div>
        ${s === current ? `<div class="session-summary muted small">${sessionSummary(s)}</div>`
          : s.avg !== null ? `<div class="session-summary muted small">Средний балл ${s.avg.toFixed(2)}</div>` : ""}
        <div class="list">${s.items.map((i) => sessionRow(i, retakes.find((r) => r.item === i))).join("")}</div>`).join("")}
    </div>
    <div data-pane="work">
      <p class="muted small">«Текущая аттестация» ГрГУ. Эти оценки не входят в сводку сессии.</p>
      ${work.map((g) => `
        <div class="sem-title"><span>${semesterLabel(g.semester)}</span>${g.avg !== null ? `<span>средний <b class="accent">${g.avg.toFixed(2)}</b></span>` : ""}</div>
        <div class="list">${g.items.map(workRow).join("")}</div>`).join("") || '<div class="empty">Оценок за семестр пока нет.</div>'}
    </div>`;
}

function select(pane) {
  const root = $("#detail-body");
  $$("[data-seg]", root).forEach((button) => {
    const active = button.dataset.seg === pane;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  $$("[data-pane]", root).forEach((p) => p.classList.toggle("hidden", p.dataset.pane !== pane));
}

export function progressView(animate) {
  const dialog = $("#calc-dialog");
  const subject = $("#calc-subject"), work = $("#calc-work"), exam = $("#calc-exam"), goal = $("#calc-goal");
  const known = $("#calc-known");
  for (let n = 4; n <= 10; n++) goal.add(new Option(String(n), String(n)));
  goal.value = "8";

  return {
    select,
    show(data) { $("#detail-body").html = progressHTML(data); },
    onSelect(handler) {
      $("#detail-body").addEventListener("click", (e) => {
        const button = e.target.closest("[data-seg]");
        if (!button) return;
        handler(button.dataset.seg);
        animate($(`[data-pane="${button.dataset.seg}"]`));
      });
    },
    onOpen(handler) {
      $("#detail-body").addEventListener("click", (e) => {
        if (!e.target.closest("[data-calc]")) return;
        handler();
        dialog.showModal();
      });
    },
    subjects(items) {
      subject.replaceChildren(...items.map((item, index) => new Option(item.name, String(index))));
      subject.add(new Option("Ввести вручную", "manual"));
      subject.onchange = () => {
        const item = items[subject.value];
        work.value = item?.work ?? "";
        exam.value = item?.exam ?? "";
        known.textContent = [
          item?.work && "За семестр по аттестации — " + item.work,
          item?.exam && "Экзамен по журналу — " + item.exam,
          item?.official && "Итог ГрГУ — " + item.official,
        ].filter(Boolean).join(". ");
        known.classList.toggle("hidden", !known.textContent);
        work.dispatchEvent(new Event("input", { bubbles: true }));
      };
      subject.onchange();
    },
    onCalculate(handler) {
      dialog.addEventListener("input", () => handler(
        work.value === "" ? null : work.valueAsNumber,
        exam.value === "" ? null : exam.valueAsNumber,
        Number(goal.value),
      ));
    },
    estimate({ work, exam, result }) {
      const out = $("#calc-out");
      const minimum = $("#calc-min");
      minimum.textContent = "";
      if (!result) {
        out.html = work === null ? "Введи оценку за семестр" : "Нужны целые баллы от 1 до 10";
        return;
      }
      out.html = (exam === null ? "Введи балл за экзамен для расчёта итога" :
        `<b>Примерный итог · ${result.rounded}</b><span>${work} × 0,4 + ${exam} × 0,6 = ${result.raw.toFixed(1).replace(".", ",")}</span>`) +
        (exam !== null && exam < 4 ? '<small class="warn">Экзамен ниже 4. Расчёт не означает сдачу.</small>' : "") +
        (work < 4 ? '<small class="warn">Уточни допуск у преподавателя.</small>' : "");
      minimum.textContent = result.minimum ? "На экзамене нужно минимум " + result.minimum : "Даже с 10 за экзамен этого итога не достичь.";
    },
  };
}
