import { $$, $, esc } from "./dom.js";
import { initials } from "../study.js";

export function show({ search, q, loadingTeachers, found, hits, myGroup }) {
  $$("#search-tabs .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === search.tab));
  const isRoom = search.tab === "room";
  $("#search-form").classList.toggle("hidden", isRoom);
  $("#room-form").classList.toggle("hidden", !isRoom || !search.faculties);
  if ((isRoom || search.tab === "group") && !search.faculties) {
    $("#search-body").html = search.error
      ? '<div class="empty">Не удалось загрузить факультеты. <button class="btn" data-retry-faculties>Повторить</button></div>'
      : '<div class="empty">Загружаю факультеты…</div>';
    return;
  }
  if (isRoom) return;
  const input = $("#search-input");
  input.placeholder = { student: "Логин, например Ivanov_II_25", group: "Группа, например ЭУ-24", teacher: "Фамилия преподавателя" }[search.tab];
  const body = $("#search-body");

  if (search.tab === "student") {
    const st = search.student;
    body.html = search.busy ? `<div class="empty">Ищу…</div>`
      : search.studentErr ? `<div class="empty">${esc(search.studentErr)}</div>`
      : st ? `<article class="card row-card" data-open-student>
          <div class="avatar">${esc(initials(st.fullname))}</div>
          <div><div class="row-title">${esc(st.fullname)}</div><div class="row-sub">${esc(st.grouptitle)} · ${esc(st.studenttype || "студент")}</div></div>
          <span class="muted">›</span></article>`
      : `<p class="muted small">Введи логин человека с образовательного портала и нажми Enter. Пароль не нужен — расписание открытое, как в MyGRSU.</p>`;
    return;
  }

  if (search.tab === "teacher") {
    if (loadingTeachers) { body.html = `<div class="empty">Список преподавателей ещё загружается…</div>`; return; }
    if (q.length < 2) { body.html = `<p class="muted small">Начни вводить фамилию — например «Иванов».</p>`; return; }
    body.html = found.length
      ? `<div class="card list-card">${found.map((t) => `<button class="row-btn" data-open-teacher="${esc(t.id)}">
          <span class="avatar sm">${esc(initials(t.name))}</span><span><b>${esc(t.name)}</b><small>${esc(t.post)}</small></span><span class="muted">›</span></button>`).join("")}</div>`
      : `<div class="empty">Никого не нашёл.</div>`;
    return;
  }

  // Группы: факультет → специальность → курс → группа
  const groupBtn = (g, course) => `<button class="grp-btn ${g.title === myGroup ? "mine" : ""}" data-open-group="${esc(g.id)}" data-title="${esc(g.title)}" data-course="${course}">${esc(g.label)}${g.title === myGroup ? " · моя" : ""}</button>`;
  if (q.length >= 2) {
    body.html = hits.length
      ? `<div class="card list-card">${hits.slice(0, 50).map(({ g, c, fac }) => `<button class="row-btn" data-open-group="${esc(g.id)}" data-title="${esc(g.title)}" data-course="${c.course}">
          <span><b>${esc(g.title)}</b><small>${c.course} курс · ${esc(fac)}</small></span><span class="muted">›</span></button>`).join("")}</div>`
      : `<div class="empty">Не нашёл. Поиск идёт по открытым факультетам — раскрой нужный ниже.</div>` + facultyList();
    return;
  }
  body.html = facultyList();

  function facultyList() {
    return `<div class="card cat-card">${search.faculties.map((f) => {
      const open = search.openFaculty === f.id;
      const cat = search.catalogs[f.id];
      return `<button class="cat-row ${open ? "open" : ""}" data-faculty="${esc(f.id)}"><span>${esc(f.title)}</span><i>${open ? "⌄" : "›"}</i></button>` +
        (open ? `<div class="cat-body">${!cat ? `<div class="muted small" style="padding:8px 0">Загружаю группы…</div>`
          : !cat.length ? `<div class="muted small" style="padding:8px 0">Групп дневной формы нет.</div>`
          : cat.map((sp) => {
            const so = search.openSpec === `${f.id}:${sp.spec}`;
            return `<button class="spec-row ${so ? "open" : ""}" data-spec="${esc(`${f.id}:${sp.spec}`)}"><b>${esc(sp.spec)}</b><small>${sp.courses.map((c) => `${c.course} к.`).join(" · ")}</small><i>${so ? "⌄" : "›"}</i></button>` +
              (so ? `<div class="years">${sp.courses.map((c) => `<div class="year"><span>${c.course} курс${c.year ? ` · набор ${c.year}` : ""}</span><div class="grp">${c.groups.map((g) => groupBtn(g, c.course)).join("")}</div></div>`).join("")}</div>` : "");
          }).join("")}</div>` : "");
    }).join("")}</div>`;
  }
}

export function bind(actions) {
  $("#search-tabs").onclick = (e) => {
    const button = e.target.closest("[data-tab]");
    if (button && actions.tab(button.dataset.tab)) $("#search-input").value = "";
  };
  $("#search-input").oninput = (e) => actions.query(e.target.value);
  $("#search-form").onsubmit = (e) => { e.preventDefault(); actions.submit(); };
  $("#search-body").addEventListener("click", (e) => {
    const item = e.target.closest("button, [data-open-student]");
    if (item) actions.select(item.dataset);
  });
}
