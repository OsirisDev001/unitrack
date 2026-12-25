import { $, esc, fmtDay } from "./dom.js";
import { weekLabel, sameDay, pluralPairs, isoDate, parseIsoDate } from "../logic.js";
import { favId } from "../models/favorites.js";
import { shortGroup, durationText } from "../schedule.js";
import { initials } from "../study.js";
import { lessonTemplates } from "./lessons.js";

function weekSub(monday, cur) {
  const diff = Math.round((monday - cur) / (7 * 86400_000));
  if (diff === 0) return "эта неделя";
  if (diff === 1) return "следующая неделя";
  if (diff === -1) return "прошлая неделя";
  const n = Math.abs(diff);
  const w = `${n} ${n % 10 === 1 && n % 100 !== 11 ? "неделю" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "недели" : "недель"}`;
  return diff > 0 ? `через ${w}` : `${w} назад`;
}

export function show({ now, cur, monday, forecast, changes, changedDates, shown, selectedDay, day,
  canGoBack, canGoForward, loading, mine, lessons }) {
  const { dayLessonsHTML } = lessonTemplates(lessons);
  const sb = $("#chg-banner");
  sb.classList.toggle("hidden", !changes.length);
  if (changes.length) {
    sb.html = `<b>Расписание изменилось</b><span>${changes.length} ${changes.length === 1 ? "изменение" : changes.length < 5 ? "изменения" : "изменений"} на этой неделе</span>`;
  }
  $("#week-label").textContent = weekLabel(monday);
  $("#week-sub").html = esc(weekSub(monday, cur)) + (forecast ? ` · <span class="pre">предварительно</span>` : "");
  $("#week-prev").disabled = !canGoBack;
  $("#week-next").disabled = !canGoForward;
  $("#week-today").classList.toggle("hidden", +monday === +cur);
  const strip = $("#day-strip");
  strip.style.setProperty("--cols", shown.length);
  strip.html = shown.map((d) => `
    <button class="day-chip ${sameDay(d.date, now) ? "today" : ""} ${+d.date === selectedDay ? "active" : ""} ${d.lessons.length ? "" : "empty-day"} ${d.forecast ? "forecast" : ""}"
      role="tab" aria-selected="${+d.date === selectedDay}" data-day="${+d.date}">
      <small>${fmtDay(d.date, { weekday: "short" })}</small><b>${d.date.getDate()}</b><small>${d.lessons.length ? pluralPairs(d.lessons.length) : "выходной"}</small>
      ${changedDates.has(isoDate(d.date)) ? `<i class="chg-dot"></i>` : ""}
    </button>`).join("");
  $("#day-lessons").html = loading
    ? `<div class="empty">Загружаю неделю…</div>`
    : (day.forecast ? `<div class="pre-note">Предварительно: сайт ещё не выложил эту неделю, показана копия текущей.</div>` : "") +
      (day.lessons.length || changes.some((c) => c.before && c.before.date === isoDate(day.date))
        ? dayLessonsHTML(day, now, changes, mine)
        : `<div class="empty">В этот день пар нет.</div>`);
}

export function who({ now, v, favs, group, favorite, t, w }) {
  // Кнопка внизу под большим пальцем: чьё расписание сейчас открыто.
  $("#who-fab").html = `<span class="who-dot ${v ? v.kind : "me"}"></span><b>${esc(v ? v.title : "Моё")}</b><i>▾</i>`;
  const kindName = { student: "студент", group: "группа", teacher: "преподаватель" };
  $("#who-list").html = `<button class="who-row ${!v ? "on" : ""}" data-who="me"><span class="who-dot me"></span><span><b>Моё расписание</b><small>${esc(group ? shortGroup(group) : "")}</small></span>${!v ? "<i>✓</i>" : ""}</button>` +
    favs.map((f) => `<button class="who-row ${v && favId(v) === f.id ? "on" : ""}" data-who="${esc(f.id)}"><span class="who-dot ${f.kind}"></span><span><b>${esc(f.title)}</b><small>${esc(kindName[f.kind] || "")}</small></span>${v && favId(v) === f.id ? "<i>✓</i>" : ""}</button>`).join("") +
    (v && !favorite ? `<button class="who-row on" data-who="current"><span class="who-dot ${v.kind}"></span><span><b>${esc(v.title)}</b><small>открыто сейчас, не в избранном</small></span><i>✓</i></button>` : "") +
    (!favs.length ? `<p class="muted small" style="margin:8px 0 0">Добавь кого-нибудь в избранное — он появится здесь.</p>` : "");
  const card = $("#who-card");
  card.classList.toggle("hidden", !v);
  if (!v) { card.html = ""; return; }
  const buttons = [
    `<button class="btn btn-sm ${favorite ? "" : "btn-primary"}" data-fav>${favorite ? "★ В избранном" : "☆ В избранное"}</button>`,
    t?.email ? `<button class="btn btn-sm" data-mail="${esc(t.email)}">✉ Написать</button>` : "",
    v.kind === "teacher" ? "" : `<button class="btn btn-sm" data-windows>Когда освобождаетесь</button>`,
  ].join("");
  let where = "";
  if (v.kind === "teacher") {
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const place = (l) => `ауд. ${esc(l.room || "—")}`;
    const nextLine = w.next
      ? `<div class="where-next"><span class="muted small">${w.current ? "Дальше" : "Следующая пара"}</span><b>${sameDay(w.next.date, now) ? "" : `${esc(fmtDay(w.next.date, { weekday: "short", day: "numeric", month: "short" }))} · `}${esc(w.next.start)} · ${place(w.next)}</b><span class="muted small">${esc(w.next.address || "")} · ${esc(w.next.title)}${w.next.groups.length ? `, ${esc(w.next.groups.map(shortGroup).join(", "))}` : ""}</span></div>`
      : "";
    where = w.current
      ? `<article class="card where"><div class="next-label live">Где сейчас</div>
          <div class="where-room">${place(w.current)}</div>
          <div class="muted">${esc(w.current.address || "")} · до ${esc(w.current.end)}</div>
          <div class="small" style="margin-top:6px">${esc(w.current.title)}${w.current.groups.length ? ` · ${esc(w.current.groups.map(shortGroup).join(", "))}` : ""}</div>
          <div class="progress" style="margin-top:12px"><i style="width:${Math.round(((nowMin - w.current.startMin) / (w.current.endMin - w.current.startMin)) * 100)}%"></i></div>
          ${nextLine}</article>`
      : `<article class="card where idle"><div class="next-label">Где сейчас</div><div class="where-room small-room">Сейчас без пары</div>${nextLine}</article>`;
  }
  card.html = `<article class="card t-card">
      <div class="avatar">${esc(initials(v.title))}</div>
      <div><div class="profile-name">${esc(t?.name || v.title)}</div><div class="muted small">${esc(t?.post || v.sub || "")}</div></div>
      <div class="btn-row" style="grid-column:1/-1">${buttons}</div>
    </article>${where}`;
}

export function journal(data) {
  const { j, today, kinds, absents, avg, rowsAll, at } = data || {};
  const body = $("#journal-body");
  if (!j) { $("#journal-title").textContent = "Журнал"; body.html = `<div class="empty">Журнал ещё загружается…</div>`; return; }
  $("#journal-title").textContent = j.course.name;
  body.html = `<div class="stats journal-stats">
      ${kinds.map((k) => `<div class="stat"><b>${j.items.filter((x) => x.label === k && x.date <= today).length}</b><span>${esc({ Лекция: "лекций", Практика: "практик", Лаба: "лаб", Семинар: "семинаров" }[k] || k.toLowerCase())} прошло</span></div>`).join("")}
      <div class="stat"><b>${absents}</b><span>пропусков</span></div>
      ${avg ? `<div class="stat"><b>${avg}</b><span>средняя</span></div>` : ""}
    </div>
    <div class="card" style="padding:4px 18px">${rowsAll.map((x) => `
      <div class="j-row ${x.date > today ? "future" : ""} ${at === `${x.date}|${x.start}` ? "hl" : ""}" data-row="${esc(`${x.date}|${x.start}`)}">
        <div class="j-date">${esc(fmtDay(parseIsoDate(x.date), { day: "numeric", month: "short" }))}<span>${esc(fmtDay(parseIsoDate(x.date), { weekday: "short" }))} ${esc(x.start)}</span></div>
        <div><div class="j-title"><b>${esc(x.label)} №${x.n}</b>${x.seq ? `<small>тема ${esc(x.seq)}</small>` : ""}</div>
          ${x.topic ? `<div class="j-topic">${esc(x.topic)}${x.topicPlanned ? ` <small class="plan">по плану</small>` : ""}</div>` : x.next ? `<div class="j-topic">тема появится, когда пару внесут в журнал</div>` : ""}</div>
        <div class="j-marks">${x.absent ? `<i class="mark absent">${esc(x.absent)}</i>` : ""}${x.mark ? `<i class="mark">${esc(x.mark)}</i>` : ""}</div>
      </div>`).join("") || `<div class="empty">В журнале пока пусто.</div>`}</div>`;
  const hl = body.querySelector(".j-row.hl");
  if (hl) setTimeout(() => hl.scrollIntoView({ block: "center" }), 60);
}

export function windows({ who, favs, monday, mine, together, forecast }) {
  const body = $("#win-body");
  $("#win-pick").html = `<span class="who me">Ты</span><span class="plus">+</span>` +
    (favs.length || who?.id
      ? [...(who?.id && !favs.some((f) => f.id === favId(who)) ? [{ id: favId(who), title: who.title }] : []), ...favs]
        .map((f) => `<button class="who friend ${who?.id && f.id === favId(who) ? "on" : ""}" data-win="${esc(f.id)}">${esc(f.title)}</button>`).join("")
      : `<span class="muted small">Добавь кого-нибудь в избранное</span>`);
  if (!who?.id) { body.html = `<div class="empty">Открой расписание друга или группы и нажми «Когда освобождаетесь».</div>`; return; }
  $("#win-label").textContent = weekLabel(monday);
  const name = who.title;
  const now = new Date();
  const rows = [];
  for (let i = 0; i < 7; i++) {
    const r = together[i];
    if (r.none && i >= 5) continue;
    const day = fmtDay(mine[i].date, { weekday: "short", day: "numeric", month: "short" });
    const past = mine[i].date < new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let main, sub = "";
    if (r.none) main = `<span class="muted">пар нет ни у кого</span>`;
    else if (r.only === "me") main = `<b>свободны с ${r.end}</b>`, sub = `у ${esc(name)} пар нет, ты до ${r.end}`;
    else if (r.only === "them") main = `<b>свободны с ${r.end}</b>`, sub = `у тебя пар нет, ${esc(name)} до ${r.end}`;
    else if (r.later === "both") main = `<b>освобождаетесь вместе в ${r.together}</b>`;
    else {
      main = `<b>вместе с ${r.together}</b>`;
      sub = `ты до ${r.myEnd} · ${esc(name)} до ${r.theirEnd} · ${r.later === "them" ? "тебе" : esc(name)} ждать ${durationText(r.wait)}`;
    }
    const mids = (r.windows || []).map((w) => `окно ${w.from}–${w.to} (${durationText(w.minutes)})${w.place ? `, оба на ${esc(w.place)}` : ""}`);
    rows.push(`<div class="win ${past ? "past" : ""} ${sameDay(mine[i].date, now) ? "today" : ""}">
      <div class="win-day">${esc(day)}</div>
      <div><div class="win-main">${main}</div>${sub ? `<div class="muted small">${sub}</div>` : ""}
      ${mids.length ? `<div class="win-mid">${mids.join("<br>")}</div>` : ""}</div></div>`);
  }
  body.html = `${forecast ? `<div class="pre-note">Предварительно: часть недели — прогноз по текущей.</div>` : ""}
    <div class="card" style="padding:4px 18px">${rows.join("")}</div>`;
}

export function bind(actions) {
  const whoSheet = $("#who-sheet");
  const closeWhoSheet = () => whoSheet.classList.add("hidden");
  $("#who-fab").addEventListener("click", () => { actions.showWho(); whoSheet.classList.remove("hidden"); });
  whoSheet.addEventListener("click", (e) => {
    if (e.target.closest("[data-close]")) return closeWhoSheet();
    if (e.target.closest("[data-sheet-search]")) { closeWhoSheet(); return actions.search(); }
    const b = e.target.closest("[data-who]");
    if (!b) return;
    closeWhoSheet();
    actions.choose(b.dataset.who);
  });
  $("#who-card").onclick = (e) => {
    if (e.target.closest("[data-fav]")) actions.favorite();
    const mail = e.target.closest("[data-mail]");
    if (mail) actions.mail(mail.dataset.mail);
    if (e.target.closest("[data-windows]")) actions.compare();
  };
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-teacher]");
    if (t) actions.teacher(t.dataset.teacher);
    const j = e.target.closest("[data-journal]");
    if (j) actions.journal(j.dataset.journal, j.dataset.at);
  });
  $("#chg-banner-today").onclick = (e) => actions.changes(e.currentTarget.dataset.week);
  $("#day-strip").onclick = (e) => {
    const b = e.target.closest("[data-day]");
    if (b) actions.day(Number(b.dataset.day));
  };
  $("#week-prev").onclick = () => actions.week(-7);
  $("#week-next").onclick = () => actions.week(7);
  $("#week-today").onclick = () => actions.week(0);
  $("#win-pick").onclick = (e) => {
    const b = e.target.closest("[data-win]");
    if (b) actions.friend(b.dataset.win);
  };
  $("#win-prev").onclick = () => actions.moveComparison(-7);
  $("#win-next").onclick = () => actions.moveComparison(7);
}
