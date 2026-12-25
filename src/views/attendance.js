import { $, $$, esc, fmtDay } from "./dom.js";
import { pluralHours, parseIsoDate } from "../logic.js";
import { typeWords } from "./lessons.js";

export const ringLevel = (r) => (r >= 1 ? "over" : r >= 0.75 ? "danger" : r >= 0.5 ? "warn" : "ok");
export function ringHTML(a) {
  const gs = [];
  if (a.month.limit) gs.push({ kind: "month", used: a.month.unexcused, limit: a.month.limit, cap: "за месяц" });
  if (a.limit) gs.push({ kind: "sem", used: a.semester.unexcused, limit: a.limit, cap: "за семестр" });
  if (!gs.length) return `<div class="ring lvl-ok ring-plain"><b><span data-count="${a.semester.unexcused}" data-ck="ring-s">0</span><small>ч</small></b></div>`;
  const one = (g) => `<div class="ring lvl-${ringLevel(g.used / g.limit)}" style="--p:${Math.min(100, Math.round((g.used / g.limit) * 100))}">
    <b><span data-count="${g.used}" data-ck="ring-${g.kind}-${g.limit}">0</span><small>/${g.limit}</small></b></div>`;
  if (gs.length === 1) return one(gs[0]);
  return `<div class="rings">${gs.map((g) => `<div class="ring-cap">${one(g)}<span>${esc(g.cap)}</span></div>`).join("")}</div>`;
}

/** Строки под кольцом: что есть, без советов. Цвет — только когда подошли к лимиту или прошли его. */
export function attendanceLines(a) {
  const m = a.month, s = a.semester;
  const of = (limit) => (limit ? ` из ${limit}` : "");
  // Только те лимиты, что включены. Без лимитов — просто часы за семестр.
  const lines = [];
  if (m.limit) lines.push(`<span>В ${a.monthName}: ${pluralHours(m.unexcused)}${of(m.limit)}</span>`);
  if (a.limit || !m.limit) lines.push(`<span>За семестр: ${pluralHours(s.unexcused)}${of(a.limit)}</span>`);
  const g = a.main;
  if (g && a.level === "over") lines.push(`<span class="danger">Больше лимита ${g.kind === "month" ? "за месяц" : "за семестр"} на ${pluralHours(g.used - g.limit)}</span>`);
  else if (g && a.level === "near") lines.push(`<span class="warn">Близко к лимиту ${g.kind === "month" ? "за месяц" : "за семестр"}</span>`);
  return lines.join("");
}

export function dialog({ days, date, marked }) {
  $("#sd-days").html = days.map((x) => `<button type="button" class="pchip ${x.date === date ? "on" : ""}" data-sd-day="${x.date}">${esc(fmtDay(x.d, { weekday: "short", day: "numeric", month: "short" }))}</button>`).join("")
    || `<span class="muted small">За последние две недели пар не нашлось.</span>`;
  const day = days.find((x) => x.date === date);
  $("#sd-lessons").html = (day?.lessons || []).map((l) => {
    const on = marked.has(l.start);
    return `<button type="button" class="opt sd-lesson ${on ? "on" : ""}" data-sd-start="${esc(l.start)}"><span class="t">${esc(l.start)}</span>
      <span class="s"><b>${esc(l.title)}</b><small>${esc(typeWords(l.type)[0] || "")}</small></span><span class="tick">✓</span></button>`;
  }).join("");
}

export function show({ s, sem, groups, settings, username }) {
  $("#skips-summary").html = `
    <div class="card">
      <div class="skips-hero">${ringHTML(s)}
        <div class="meter-text">
          <span class="muted small">${esc(sem.label)}</span>
          <strong style="font-size:20px">Без уважительной причины</strong>
          ${attendanceLines(s)}
          ${s.semester.pendingHours ? `<span class="muted small">${pluralHours(s.semester.pendingHours)} ещё нет на портале</span>` : ""}
        </div>
      </div>
      <div class="stats">
        ${s.month.limit ? `<div class="stat"><b>${s.month.unexcused}</b><span>ч в ${esc(s.monthName)}</span></div>` : `<div class="stat"><b>${s.semester.unexcused}</b><span>ч за семестр</span></div>`}
        <div class="stat"><b>${s.semester.excused}</b><span>ч по заявлению</span></div>
        <div class="stat"><b>${s.semester.worked}</b><span>ч отработано</span></div>
      </div>
    </div>`;

  const pend = s.semester.pending;
  const pendHTML = pend.length ? `<div class="sem-title"><span>Ещё нет на портале</span><span>${(() => { const c = pend.filter((x) => !x.ask).length, q = pend.length - c;
      return [c ? `${c} в счётчике` : "", q ? `${q} ${q === 1 ? "ждёт ответа" : "ждут ответа"}` : ""].filter(Boolean).join(" · "); })()}</span></div>
    <div class="skip-list">${pend.map((x) => `
      <div class="skip-row pend-row ${x.ask ? "ask" : ""}">
        <span>${fmtDay(parseIsoDate(x.date), { day: "numeric", month: "short", weekday: "short" })} · ${esc(x.start)}</span>
        <span class="pend-subj">${esc(x.subject)}</span>
        ${x.ask ? `<span class="pend-ask">На портале за этот день появилось ${pluralHours(x.portal)}. Это она?
            <span class="pend-acts">
              <button class="pchip on" data-pend-act="same" data-pend-id="${esc(x.id)}">Да, убрать</button>
              <button class="pchip" data-pend-act="other" data-portal="${x.portal}" data-pend-id="${esc(x.id)}">Нет, другая пара</button>
            </span></span>`
          : `<span class="pend-acts">
          <button class="pchip ${x.excused ? "on" : ""}" data-pend-act="excused" data-pend-id="${esc(x.id)}">уваж.</button>
          <button class="icon-btn sm" data-pend-act="remove" data-pend-id="${esc(x.id)}" aria-label="Удалить">×</button>
        </span>`}
      </div>`).join("")}</div>
    <p class="muted small pend-hint">Когда деканат внесёт пропуск за этот день, спрошу, та ли это пара, — и уберу запись.</p>` : "";
  $("#skips-list").html = pendHTML + (groups.length
    ? groups.map((g) => {
        const gs = g.stats;
        return `<div class="sem-title"><span>${esc(g.label)}</span><span>${gs.unexcused} ч без причины · ${gs.excused} ч по заявлению</span></div>
          <div class="skip-list">${g.items.map((x) => `
            <div class="skip-row">
              <span>${fmtDay(x.date, { day: "numeric", month: "short", weekday: "short" })}</span>
              <span class="skip-h">${x.hours} ч${x.worked ? ` <small class="muted">−${x.worked}</small>` : ""}</span>
              <span class="skip-reason ${x.unexcused ? "plain" : "good"}">${esc(x.unexcused ? "без уважительной" : x.reason || "по заявлению")}</span>
            </div>`).join("")}</div>`;
      }).join("")
    : pend.length ? "" : `<div class="empty">Пропусков нет — или данные ещё не загрузились.</div>`);

  $("#limit-input").value = settings.limit || "";
  $("#month-limit-input").value = settings.monthLimit || "";
  // Лимит включается кнопкой, число — рядом. Выключенный лимит нигде не показывается.
  for (const b of document.querySelectorAll("[data-lim]")) {
    const on = !!settings[b.dataset.lim];
    b.classList.toggle("on", on);
    b.nextElementSibling.classList.toggle("hidden", !on);
  }
  $("#account-line").textContent = username ? `Вход выполнен как ${username}` : "";
}

export const open = () => $("#skip-dialog").showModal();
export const isOpen = () => $("#skip-dialog").open;
export function bind(actions) {
  $("#skip-add-btn").onclick = actions.add;
  $("#skip-dialog").onclick = (e) => {
    const day = e.target.closest("[data-sd-day]");
    if (day) return actions.day(day.dataset.sdDay);
    const lesson = e.target.closest("[data-sd-start]");
    if (lesson) actions.mark(lesson.dataset.sdStart);
  };
  $("#skip-dialog").onclose = actions.close;
  document.addEventListener("click", (e) => {
    const button = e.target.closest("[data-pend-act]");
    if (button) actions.pending(button.dataset);
  });
  for (const b of $$("[data-lim]")) b.onclick = () => actions.toggle(b.dataset.lim);
  for (const [id, key] of [["#limit-input", "limit"], ["#month-limit-input", "monthLimit"]]) {
    $(id).onchange = (e) => { e.target.value = actions.limit(key, e.target.value) || ""; };
  }
}
