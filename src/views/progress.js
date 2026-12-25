import { $, $$, esc, fmtDay } from "./dom.js";

const decimal = (n) => n === null ? "—" : n.toFixed(2).replace(".", ",");

function semesterLabel(n) {
  return n ? `${n}-й семестр · ${Math.ceil(n / 2)}-й курс` : "Семестр не указан";
}

export function sessionSummary(s) {
  return [
    s.failed && `<span class="danger">Не сдано ${s.failed}</span>`,
    s.pending && `Без итога ${s.pending}`,
    s.finals?.counted && `Средний итог ${decimal(s.finals.avg)}`,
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
  const result = i.gradeNum === null ? i.grade || "Нет результата" : "";
  const calc = i.calculation;
  const info = [i.kind, result, fmtDay(i.date, { day: "numeric", month: "short" }), i.teacher];
  return `<div class="row-item result-row">
    ${calc && i.gradeNum !== null ? `<div class="grade">${i.gradeNum}</div>` : gradeHTML(i.status, i.gradeNum)}
    <div><div class="row-title">${esc(i.subject)}</div>
      <div class="row-sub">${esc(info.filter(Boolean).join(" · "))}</div>
      ${calc ? `<button class="link calc-link" data-calc="${esc(calc.id)}" aria-expanded="false">${calc.final === null ? "Рассчитать итог" : "Итог " + calc.final} ›</button>` : ""}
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

function finalRow(row) {
  const subtitle = row.weight ? `Семестр ${row.work ?? "—"} · ${row.kind.toLowerCase()} ${row.exam ?? "—"}` : "Пересдача с комиссией";
  return `<button class="row-item result-row final-row" data-calc="${esc(row.id)}" aria-expanded="false">
    <span><span class="row-title">${esc(row.name)}</span><span class="row-sub">${subtitle}</span></span>
    <span class="grade ${row.final !== null ? "g" + row.final : ""}">${row.final ?? "—"}</span>
    <span class="calc-chevron" aria-hidden="true"></span>
  </button>`;
}

function finalTerm(term) {
  return `<div class="final-heading">
    <div><b>${term.number ? term.number + "-й семестр" : esc(term.label)}</b>
      <span class="row-sub">Учтено ${term.counted} из ${term.rows.length}</span></div>
    <div class="row-end"><small>Средний балл</small><b>${decimal(term.avg)}</b></div>
  </div>
  <div class="list">${term.rows.map(finalRow).join("")}</div>`;
}

function progressHTML({ sessions, current, work, finals, retakes, upcoming }) {
  return `<div class="seg progress-tabs" role="group" aria-label="Успеваемость">
      <button class="seg-btn" data-seg="session">Сессия</button>
      <button class="seg-btn" data-seg="work">За семестр</button>
      <button class="seg-btn" data-seg="finals">Итоги</button>
    </div>
    <div class="grade-tools">
      <button class="link" data-calc="manual" aria-expanded="false">Калькулятор</button>
      <button class="link" data-go="notifications">История оценок ›</button>
    </div>
    <div data-pane="session">
      <p class="muted small">Зачёты и баллы за ответ из «Успеваемости» ГрГУ. Расчёт с учётом семестра — в «Итогах».</p>
      ${upcoming.length ? `<div class="sem-title">Пересдачи в расписании</div>
        <div class="list">${upcoming.map((r) => `<div class="row-item result-row">
          <div class="grade">·</div><div class="row-title">${esc(r.subject)}</div>${retakeHTML(r)}
        </div>`).join("")}</div>` : ""}
      ${!current && !upcoming.length ? '<p class="muted small">Оценок за текущую сессию пока нет.</p>' : ""}
      ${sessions.map((s) => `
        <div class="sem-title"><span>${esc(s.label)}</span>
          ${s === current ? `<span>Сдано ${s.passed} из ${s.items.length}</span>` : ""}
        </div>
        ${s === current ? `<div class="session-summary muted small">${sessionSummary(s)}</div>`
          : ""}
        <div class="list">${s.items.map((i) => sessionRow(i, retakes.find((r) => r.item === i))).join("")}</div>`).join("")}
    </div>
    <div data-pane="work">
      <p class="muted small">Работа за семестр из раздела «Текущая аттестация» ГрГУ.</p>
      ${work.map((g) => `
        <div class="sem-title"><span>${semesterLabel(g.semester)}</span>${g.avg !== null ? `<span>средний <b class="accent">${decimal(g.avg)}</b></span>` : ""}</div>
        <div class="list">${g.items.map(workRow).join("")}</div>`).join("") || '<div class="empty">Оценок за семестр пока нет.</div>'}
    </div>
    <div data-pane="finals">
      <p class="muted small">Семестр 40% · ответ 60%. Нажми на предмет, чтобы рассчитать оценку.</p>
      ${finals.map(finalTerm).join("") || '<div class="empty">Баллов для расчёта пока нет.</div>'}
      ${finals.length ? '<p class="muted small">Средний балл рассчитан по округлённым итогам экзаменов и дифзачётов. Прочерк означает, что данных пока не хватает.</p>' : ""}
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
        const button = e.target.closest("[data-calc]");
        if (button) handler(button.dataset.calc);
      });
    },
  };
}
