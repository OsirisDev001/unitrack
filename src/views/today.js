import { $, esc, fmtDay } from "./dom.js";
import { lessonPhase, HALF, BREAK, sameDay, pluralHours } from "../logic.js";
import { slotLabel } from "../schedule.js";
import { ringLevel, ringHTML, attendanceLines } from "./attendance.js";
import { examWord, lessonTemplates, typeTag } from "./lessons.js";
import { examWhen } from "./progress.js";
import { taskHTML } from "./tasks.js";

export function bookDueHTML(b) {
  const cls = b.daysLeft < 0 ? "overdue" : b.daysLeft <= 3 ? "today" : "week";
  const when = b.daysLeft < 0 ? `просрочено на ${-b.daysLeft} дн.` : b.daysLeft === 0 ? "вернуть сегодня" : `вернуть через ${b.daysLeft} дн.`;
  return `<div class="task ${cls} book-due" data-go-detail="library">
    <span class="book-ico" aria-hidden="true"></span>
    <div><div class="task-title">${esc(b.title)}</div><div class="task-sub">Библиотека · ${esc(b.place)}</div></div>
    <div class="task-due">${esc(when)}</div>
  </div>`;
}

function renderExams(list, now) {
  const card = $("#exams-card");
  card.classList.toggle("hidden", !list.length);
  if (!list.length) return;
  const days = (d) => Math.round((new Date(d.date.getFullYear(), d.date.getMonth(), d.date.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
  const row = ({ d, l }) => `<div class="exam-row">
      <div class="exam-when"><b>${esc(fmtDay(d.date, { day: "numeric", month: "short" }))}</b><span>${esc(examWhen(days(d)))}</span></div>
      <div class="exam-what"><b>${esc(l.title)}</b><span class="muted small">${esc(examWord(l.type))} · ${esc(l.start)}${l.room ? ` · ауд. ${esc(l.room)}` : ""}${l.teacher ? ` · ${esc(l.teacher)}` : ""}</span></div>
    </div>`;
  const expanded = card.querySelector("details")?.open;
  card.html = `<div class="card-head"><h2>Сессия</h2><button class="link" data-go-detail="progress">Итоги →</button></div>
    ${row(list[0])}
    ${list.length > 1 ? `<details class="exam-more"><summary>Ещё на неделе · ${list.length-1}</summary>
    <div class="exam-list">${list.slice(1).map(row).join("")}</div></details>` : ""}`;
  if (expanded && card.querySelector("details")) card.querySelector("details").open = true;
}

export function show({ now, changes, n, exams, s, loaded, today, lessons, hot, books }) {
  const { lessonHTML } = lessonTemplates(lessons);
  renderExams(exams, now);
  $("#today-date").textContent = fmtDay(now, { weekday: "long", day: "numeric", month: "long" });
  const h = now.getHours();
  $("#today-title").textContent = h < 5 ? "Доброй ночи" : h < 12 ? "Доброе утро" : h < 18 ? "Добрый день" : "Добрый вечер";

  // изменения в расписании
  const cb = $("#chg-banner-today");
  cb.classList.toggle("hidden", !changes);
  if (changes) {
    const { list, week } = changes;
    const days = [...new Set(list.map((c) => slotLabel((c.after || c.before).date, "").trim()))].join(", ");
    cb.dataset.week = week;
    cb.html = `<b>Расписание изменилось</b><span>${list.length} ${list.length === 1 ? "изменение" : list.length < 5 ? "изменения" : "изменений"} · ${esc(days)} — посмотреть</span>`;
  }

  const nc = $("#next-card");
  if (!n) {
    nc.html = `<div class="next-label">Пары</div><div class="next-title">${loaded ? "На ближайшие дни пар нет" : "Расписание ещё не загружено"}</div>`;
  } else {
    const { day, lesson: l, isNow } = n;
    const cur = now.getHours() * 60 + now.getMinutes();
    let label, big = "", bar = "";
    if (isNow) {
      const { phase } = lessonPhase(l, cur);
      const len = l.endMin - l.startMin;
      const left = l.endMin - cur;
      const pct = Math.round(((cur - l.startMin) / len) * 100);
      const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
      const hint = {
        first: " · 1-я полупара",
        break: ` · перерыв до ${hhmm(l.startMin + HALF + BREAK)}`,
        second: " · 2-я полупара",
        whole: "",
      }[phase];
      label = `<div class="next-label live">Идёт сейчас</div>`;
      big = `<div class="countdown">${left} мин</div><div class="muted small">до конца пары${hint}</div>`;
      const gap = phase === "whole" ? "" :
        `<b class="progress-gap" style="left:${(HALF / len) * 100}%;width:${(BREAK / len) * 100}%"></b>`;
      bar = `<div class="progress"><i style="width:${pct}%"></i>${gap}</div>`;
    } else if (sameDay(day.date, now)) {
      const until = l.startMin - cur;
      label = `<div class="next-label">Следующая пара</div>`;
      big = until <= 180
        ? `<div class="countdown">${until >= 60 ? `${Math.floor(until / 60)} ч ${until % 60} мин` : `${until} мин`}</div><div class="muted small">до начала, в ${esc(l.start)}</div>`
        : `<div class="countdown">${esc(l.start)}</div>`;
    } else {
      label = `<div class="next-label">Следующая пара${l.forecast ? ` · <span class="pre">предварительно</span>` : ""}</div>`;
      big = `<div class="countdown">${esc(l.start)}</div><div class="muted small">${fmtDay(day.date, { weekday: "long", day: "numeric", month: "long" })}</div>`;
    }
    nc.html = `${label}
      <div class="next-title">${typeTag(l.type)}${esc(l.title)}</div>
      <div class="next-meta">
        ${l.room ? `<span>ауд. ${esc(l.room)} · ${esc(l.address)}</span>` : ""}
        ${l.teacher ? `<span>${esc(l.teacher)}</span>` : ""}
      </div>
      ${big}${bar}`;
  }

  // пропуски
  const extra = `<span class="muted small">${s.semester.pendingHours ? `${pluralHours(s.semester.pendingHours)} ещё нет на портале. ` : ""}По заявлению: ${pluralHours(s.semester.excused)}</span>`;
  // Оба лимита: две аккуратные строки «кольцо + подпись» вместо двух колец и повтора тех же цифр текстом.
  if (s.month.limit && s.limit) {
    const row = (used, limit, title, key) => `<div class="meter-row">
      <div class="ring lvl-${ringLevel(used / limit)}" style="--p:${Math.min(100, Math.round((used / limit) * 100))}"></div>
      <div><span class="muted small">${title}</span><b>${used} из ${limit} ч</b></div></div>`;
    const g = s.main;
    $("#meter-card").html = `
      <div class="card-head"><h2>Посещаемость</h2><button class="link" data-go="skips">Подробнее →</button></div>
      <strong class="meter-title">Без уважительной причины</strong>
      <div class="meter-rows">
        ${row(s.month.unexcused, s.month.limit, `За ${esc(now.toLocaleString("ru-RU", { month: "long" }))}`, `rm-${s.month.limit}`)}
        ${row(s.semester.unexcused, s.limit, "За семестр", `rs-${s.limit}`)}
      </div>
      ${g && s.level === "over" ? `<span class="danger small">Больше лимита ${g.kind === "month" ? "за месяц" : "за семестр"} на ${pluralHours(g.used - g.limit)}</span>`
        : g && s.level === "near" ? `<span class="warn small">Близко к лимиту ${g.kind === "month" ? "за месяц" : "за семестр"}</span>` : ""}
      ${extra}`;
  } else $("#meter-card").html = `
    <div class="card-head"><h2>Посещаемость</h2><button class="link" data-go="skips">Подробнее →</button></div>
    <div class="meter">${ringHTML(s)}
      <div class="meter-text">
        <strong>Без уважительной причины</strong>
        ${attendanceLines(s)}
        <span class="muted small">${s.semester.pendingHours ? `${pluralHours(s.semester.pendingHours)} ещё нет на портале. ` : ""}По заявлению: ${pluralHours(s.semester.excused)}</span>
      </div>
    </div>`;

  // пары сегодня
  $("#today-lessons").html = today?.lessons.length
    ? today.lessons.map((l) => lessonHTML(today, l, now)).join("")
    : `<div class="empty">Сегодня пар нет${now.getDay() === 0 ? " — воскресенье" : ""}.</div>`;

  $("#today-tasks").html = hot.length || books.length
    ? hot.map((t) => taskHTML(t, now)).join("") + books.map(bookDueHTML).join("")
    : `<div class="empty">Ничего не горит на неделе. <button class="link" id="today-add">Добавить задачу</button></div>`;
}
