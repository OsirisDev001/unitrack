import { $, esc } from "./dom.js";
import { initials, shortFio, courseUrl } from "../study.js";
import { sessionSummary } from "./progress.js";
import { animateIn } from "./ui.js";

const pluralBooks = (n) => { const a = n % 100, b = n % 10; return `${n} ${a > 10 && a < 20 ? "книг" : b === 1 ? "книга" : b >= 2 && b <= 4 ? "книги" : "книг"}`; };

function studyHTML({ sessions, current, work, finals, hasRetakes, r, books, courses, sem, orders, groups, h }) {
  const parts = [];
  if (current) {
    const scores = finals.filter((g) => g.avg !== null).slice(0, 8).reverse();
    const bars = scores.map((s) => `<span class="sx-bar ${s === current.finals ? "now" : ""}" title="${esc(s.label)}">
      <i style="height:${s.avg * 10}%"></i><span>${s.avg.toFixed(1)}</span></span>`).join("");
    parts.push(`<button class="sx-card sx-hero" data-go-detail="progress">
      <span class="sx-k"><span class="ico ico-cap"></span>Успеваемость · Сессия</span>
      <span class="sx-big"><b>${current.passed} из ${current.items.length}</b><small>сдано · ${esc(current.label)}</small></span>
      <span class="sx-sub">${sessionSummary(current)}</span>
      ${scores.length > 1 ? `<span class="sx-bars" aria-label="Средний итог по семестрам">${bars}</span>` : ""}
    </button>`);
  } else if (sessions.length || work.length || hasRetakes) {
    parts.push(`<button class="sx-card sx-hero" data-go-detail="progress">
      <span class="sx-k"><span class="ico ico-cap"></span>Успеваемость</span>
      <span class="sx-row"><b>Результаты по семестрам</b><i class="sx-go">›</i></span>
      <small class="sx-sub">Итогов текущей сессии пока нет</small>
    </button>`);
  }
  const small = [];
  if (r) small.push(`<button class="sx-card" data-go-detail="rating">
      <span class="sx-k"><span class="ico ico-chart"></span>Рейтинг</span>
      <span class="sx-mid"><b data-count="${r.score}" data-ck="score">0</b>${r.letter ? `<em class="sx-letter">${esc(r.letter)}</em>` : ""}</span>
      <small class="sx-sub">баллов за год</small></button>`);
  if (books.length) {
    const soon = books.find((b) => b.daysLeft !== null);
    const hot = soon && soon.daysLeft <= 7;
    small.push(`<button class="sx-card" data-go-detail="library">
      <span class="sx-k"><span class="ico ico-shelf"></span>Библиотека</span>
      <span class="sx-mid"><b>${books.length}</b><small>${pluralBooks(books.length).split(" ")[1]}</small></span>
      <small class="sx-sub ${hot ? "hot" : ""}">${soon ? `вернуть до ${soon.due.toLocaleDateString("ru-RU", { day: "numeric", month: "short" })}` : "на руках"}</small></button>`);
  }
  if (small.length) parts.push(`<div class="sx-pair">${small.join("")}</div>`);

  if (courses.length) {
    const cur = courses.flatMap((k) => k.semesters).find((x) => x.semester === sem);
    parts.push(`<button class="sx-card sx-wide" data-go-detail="courses">
      <span class="sx-k"><span class="ico ico-layers"></span>Курсы на платформе</span>
      <span class="sx-row"><b>${cur ? cur.items.length : "—"}</b><small>${cur ? `предметов в ${sem} семестре` : "материалы предметов"}</small><i class="sx-go">›</i></span>
    </button>`);
  }

  const rows = [];
  if (orders.length) rows.push(["orders", "doc", "Приказы", `${orders.length} · последний ${orders[0].dateText}`]);
  if (groups.length) rows.push(["group", "people", "Группа", `${groups[0].name} · ${groups[0].members.length} чел.`]);
  if (h?.room) rows.push(["hostel", "home", "Общежитие", `комната ${h.room}${h.name ? ` · ${h.name}` : ""}`]);
  if (rows.length) parts.push(`<div class="sx-card sx-list">${rows.map(([key, icon, title, sub]) => `
      <button class="sx-li" data-go-detail="${key}"><span class="sx-ico"><span class="ico ico-${icon}"></span></span>
        <span><b>${esc(title)}</b><small>${esc(sub)}</small></span><i class="sx-go">›</i></button>`).join("")}</div>`);
  return parts.join("");
}

export function show(data) {
  const { p, username } = data;
  $("#profile-card").html = p
    ? `<div class="avatar">${esc(initials(p.fio))}</div>
       <div class="profile-main">
         <div class="profile-name">${esc(shortFio(p.fio))}</div>
         <div class="muted small">${esc(p.group)} · ${esc(p.course)} курс · ${esc(p.form)}</div>
       </div>
       <details class="profile-more">
         <summary aria-label="Подробнее"></summary>
         <dl>
           <div><dt>ФИО</dt><dd>${esc(p.fio)}</dd></div>
           <div><dt>Студенческий</dt><dd>${esc(p.book)}</dd></div>
           <div><dt>Специальность</dt><dd>${esc(p.speciality)}</dd></div>
           <div><dt>Факультет</dt><dd>${esc(p.faculty)}</dd></div>
         </dl>
       </details>`
    : `<div class="avatar">?</div><div class="profile-main"><div class="profile-name">${esc(username || "")}</div><div class="muted small">Данные профиля появятся после обновления</div></div>`;

  $("#study-tiles").html = studyHTML(data) || `<div class="empty">Разделы появятся после первого обновления данных.</div>`;
}

export function bind(actions) {
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-go-detail]");
    if (t) actions.open(t.dataset.goDetail);
    const u = e.target.closest("[data-url]");
    if (u) actions.url(u.dataset.url);
  });
}

export function detail(key, { courses, sem, r, books, h, orders, groups, p: me }) {
  const body = $("#detail-body");
  const titles = { courses: "Курсы", progress: "Успеваемость", rating: "Рейтинг", library: "Библиотека", hostel: "Общежитие", orders: "Приказы", group: "Группа" };
  $("#detail-title").textContent = titles[key] || "";

  if (key === "courses") {
    body.html = `<p class="muted small">Материалы предметов на образовательной платформе. Открываются в браузере.</p>` +
      courses.map((k) => k.semesters.map((g) => `
        <details class="sem-block" ${g.semester === sem ? "open" : ""}>
          <summary class="sem-title"><span>${g.semester} семестр · ${k.kurs} курс${g.semester === sem ? ' <i class="now-badge">сейчас</i>' : ""}</span><span>${g.items.length}</span></summary>
          <div class="list">${g.items.map((c) => `
            <button class="row-item link-row" data-url="${esc(courseUrl(c.id))}">
              <span class="course-dot" aria-hidden="true"></span>
              <div class="row-title">${esc(c.name)}</div>
              <span class="row-end ext" aria-hidden="true">↗</span>
            </button>`).join("")}</div>
        </details>`).join("")).join("");
  } else if (key === "progress") {
  } else if (key === "rating") {
    body.html = r ? `<div class="card hero-num rise">
        <div class="muted small">${esc(r.year)}${r.preliminary ? " · предварительный" : ""}</div>
        <div class="big"><span data-count="${r.score}" data-ck="score-big">0</span><small> баллов</small></div>
        ${r.letter ? `<div class="letter">категория <b>${esc(r.letter)}</b></div>` : ""}
        ${r.placeFaculty ? `<div class="muted">место на факультете: <b>${r.placeFaculty}</b></div>` : ""}
        ${r.placeUniversity ? `<div class="muted">место в университете: <b>${r.placeUniversity}</b></div>` : ""}
      </div>` : `<div class="empty">Рейтинг пока не сформирован.</div>`;
  } else if (key === "library") {
    body.html = `<div class="list">${books.map((b) => `
      <div class="row-item">
        <span class="book-ico" aria-hidden="true"></span>
        <div><div class="row-title">${esc(b.title)}</div>
          <div class="row-sub">${esc(b.author)}</div>
          <div class="row-sub">${esc(b.place)}${b.address ? ` · ${esc(b.address)}` : ""}</div></div>
        <div class="row-end ${b.daysLeft !== null && b.daysLeft <= 3 ? "danger" : b.daysLeft !== null && b.daysLeft <= 14 ? "warn" : ""}">
          ${b.due ? `до ${b.due.toLocaleDateString("ru-RU", { day: "numeric", month: "short", year: "2-digit" })}` : ""}
          ${b.daysLeft !== null ? `<small>${b.daysLeft < 0 ? `просрочено ${-b.daysLeft} дн.` : `${b.daysLeft} дн.`}</small>` : ""}
        </div>
      </div>`).join("") || `<div class="empty">Книг на руках нет.</div>`}</div>`;
  } else if (key === "hostel") {
    body.html = h ? `<div class="card stack rise">
        <div class="big-row"><span class="muted">Общежитие</span><b>${esc(h.name)}</b></div>
        <div class="big-row"><span class="muted">Комната</span><b>${esc(h.room)}</b></div>
        <div class="big-row"><span class="muted">Адрес</span><b>${esc(h.address)}</b></div>
        <div class="big-row"><span class="muted">Задолженность</span><b class="${h.debt > 0 ? "danger" : "ok"}">${h.debt > 0 ? `${h.debt.toFixed(2)} р.` : "нет"}</b></div>
        ${h.penalty > 0 ? `<div class="big-row"><span class="muted">Пеня</span><b class="danger">${h.penalty.toFixed(2)} р.</b></div>` : ""}
        ${h.lastPayment ? `<div class="big-row"><span class="muted">Последняя оплата</span><b>${esc(h.lastPayment)}</b></div>` : ""}
      </div>` : `<div class="empty">Данных нет.</div>`;
  } else if (key === "orders") {
    body.html = `<div class="list">${orders.map((o) => `
      <details class="row-item order">
        <summary><div><div class="row-title">${esc(o.type)}</div><div class="row-sub">${esc(o.number)} от ${esc(o.dateText)}</div></div></summary>
        <p class="order-text">${esc(o.text)}</p>
      </details>`).join("")}</div>`;
  } else if (key === "group") {
    body.html = groups.map((g) => `
      <div class="sem-title"><span>${esc(g.name)}</span><span>${g.members.length} чел.</span></div>
      <div class="list cols">${g.members.map((m, i) => `
        <div class="row-item ${me && m.name === me.fio ? "me" : ""}"><span class="num">${i + 1}</span><div class="row-title">${esc(m.name)}</div></div>`).join("")}</div>`).join("");
  } else {
    body.html = "";
  }

}

export const animate = () => animateIn($("#detail-body"));
