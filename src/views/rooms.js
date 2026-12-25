import { $, esc } from "./dom.js";
import { isoDate, parseIsoDate } from "../logic.js";

export function roomsView() {
  const body = $("#search-body");
  const form = $("#room-form");
  const faculty = $("#room-faculty");
  const date = $("#room-date");
  return {
    bind({ reset, search, toggle }) {
      form.oninput = reset;
      form.onsubmit = (e) => {
        e.preventDefault();
        search(faculty.value, parseIsoDate(date.value), $("#room-number").value.trim());
      };
      body.addEventListener("click", (e) => {
        const time = e.target.closest("[data-room-time]");
        if (time) toggle(time.dataset.roomTime === "now");
      });
    },
    form(faculties, mine) {
      faculty.html = '<option value="">Выбери факультет</option>' + faculties.map((f) =>
        `<option value="${esc(f.id)}"${mine === f.title.toLowerCase() ? " selected" : ""}>${esc(f.title)}</option>`).join("");
      if (!date.value) date.value = isoDate(new Date());
    },
    busy(on) {
      $("#room-form button").disabled = on;
      if (on) body.html = '<div class="empty">Загружаю группы…</div>';
    },
    clear() { body.html = ""; },
    error() { body.html = '<div class="empty">Не удалось загрузить расписание. Попробуй ещё раз.</div>'; },
    show({ addresses, today, onlyNow, showToggle, schedules, incomplete, stale, progress, teachers }) {
      const toggle = showToggle ? `<div class="seg seg-wide" role="group" aria-label="Время занятия">
        <button class="seg-btn ${onlyNow ? "" : "active"}" data-room-time="all" aria-pressed="${!onlyNow}">Весь день</button>
        <button class="seg-btn ${onlyNow ? "active" : ""}" data-room-time="now" aria-pressed="${!!onlyNow}">Сейчас</button>
      </div>` : "";
      const warnings = [
        incomplete && "Часть расписаний не загрузилась. Список может быть неполным.",
        stale && "Есть сохранённые расписания. Данные могли измениться.",
      ].filter(Boolean);
      const empty = onlyNow ? "Сейчас в этом расписании пары нет." : warnings.length ? "В доступных данных пар не найдено."
        : schedules.length ? "На эту дату в расписании факультета пар здесь нет." : "Нет дневных групп для поиска.";
      const loading = progress ? `<p class="muted small" role="status">Проверяю расписание групп · ${progress}</p>` : "";
      body.html = loading + toggle + warnings.map((msg) => `<p class="warn small">${msg}</p>`).join("") +
        (!addresses.size ? (loading ? "" : `<div class="empty">${empty}</div>`) : [...addresses].map(([address, slots]) => {
          const next = today && slots.find((l) => l.status === "later");
          return `<div class="sem-title"><span>${esc(address || "Адрес не указан")}</span><span>ауд. ${esc(slots[0].room)}</span></div>
            <div class="list">${slots.map((l) => {
              const teacher = esc(l.teacher || "Преподаватель не указан");
              const status = l.status === "now" ? '<span class="ok">Сейчас</span>' : l === next ? '<span class="accent">Следующая</span>' : "";
              return `<article class="room-slot ${l.status}">
                <div class="room-time">${esc(l.start)}–${esc(l.end)}${status}</div>
                <div class="row-title">${esc(l.title)}</div>
                <div class="row-sub">${esc([l.type, ...l.groups].filter(Boolean).join(" · "))}</div>
                ${teachers.has(l.teacherId) ? `<button data-open-teacher="${esc(l.teacherId)}" class="small">${teacher} ›</button>` : `<span class="small">${teacher}</span>`}
              </article>`;
            }).join("")}</div>`;
        }).join(""));
    },
  };
}
