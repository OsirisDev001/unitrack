import { $, $$, esc } from "./dom.js";

export function notificationsView(showSettings, openSettings) {
  $("#feed-settings").classList.toggle("hidden", !showSettings);
  $("#feed-settings").onclick = openSettings;
  return {
    clear() { $("#grade-feed").html = ""; $("#grade-checked").textContent = ""; },
    unread(on) { $("#grade-dot").classList.toggle("hidden", !on); },
    onFilter(handler) {
      $("#grade-tabs").onclick = (event) => {
        const button = event.target.closest("[data-feed]");
        if (button) handler(button.dataset.feed);
      };
    },
    show({ filter, checked, selected }) {
      $$("[data-feed]").forEach((el) => {
        el.classList.toggle("active", el.dataset.feed === filter);
        el.setAttribute("aria-pressed", String(el.dataset.feed === filter));
      });
      const stamp = (time) => new Date(time).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
      $("#grade-feed").html = selected.length ? `<div class="list">${selected.map((e) => {
        const source = e.source === "getProgress" ? ["Сессия", e.kind].filter(Boolean).join(" · ") : "Работа за семестр";
        return `<div class="row-item"><div>
          <div class="row-sub">${esc(source)}</div><div class="row-title">${esc(e.subject)}</div>
          <div class="row-sub">${stamp(e.time)}</div></div>
          <b class="grade-new">${e.old ? `<span class="muted">${esc(e.old)} → </span>` : ""}${esc(e.grade)}</b></div>`;
      }).join("")}</div>` : '<div class="empty">Новых оценок нет</div>';
      const both = checked.getAttestation && checked.getProgress && stamp(checked.getAttestation) === stamp(checked.getProgress);
      $("#grade-checked").textContent = both ? "Проверено " + stamp(checked.getProgress) : [["getAttestation","Семестр проверен"],["getProgress","Сессия проверена"]]
        .filter(([k]) => checked[k]).map(([k,label]) => label + " " + stamp(checked[k])).join(" · ");
    },
  };
}
