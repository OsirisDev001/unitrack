import { $, $$, esc } from "./dom.js";
import { movePill, animateIn } from "./ui.js";

export function login(error, username) {
  $("#app").classList.add("hidden");
  $("#login").classList.remove("hidden");
  $("#login-error").classList.toggle("hidden", !error);
  $("#login-error").textContent = error || "";
  if (username) $("#login-user").value = username;
  setTimeout(() => ($("#login-user").value ? $("#login-pass") : $("#login-user")).focus(), 30);
}

export function bindLogin(submit, logout) {
  $("#logout-btn").onclick = logout;
  $("#login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("#login-btn");
    btn.disabled = true;
    btn.textContent = "Входим…";
    $("#login-error").classList.add("hidden");
    try {
      await submit($("#login-user").value.trim(), $("#login-pass").value);
    } catch (err) {
      $("#login-error").textContent = String(err);
      $("#login-error").classList.remove("hidden");
    } finally {
      btn.disabled = false;
      btn.textContent = "Войти";
    }
  });

}

export function reset() {
  $("#detail-body").html = "";
  $("#search-input").value = "";
  $("#journal-body").html = "";
  $("#login-user").value = "";
}

export function status(state) {
  const el = $("#sync-status");
  el.classList.toggle("err", !!state.syncError);
  if (state.syncing) el.textContent = "Обновляю…";
  else if (state.lastSync) {
    const m = Math.round((Date.now() - state.lastSync) / 6e4);
    el.textContent = m < 1 ? "Обновлено только что" : m < 60 ? `Обновлено ${m} мин назад` : `Обновлено ${new Date(state.lastSync).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`;
  } else el.textContent = "Ещё не обновлялось";
  $("#refresh-btn").disabled = state.syncing;

  const banner = $("#banner");
  banner.classList.toggle("hidden", !state.syncError);
  const last = state.lastSync ? " Последнее обновление " + new Date(state.lastSync).toLocaleString("ru-RU", { day:"numeric", month:"short", hour:"2-digit", minute:"2-digit" }) + "." : "";
  banner.html = state.syncError ? `${esc(state.syncError)} Данные могли устареть.${esc(last)}
    <button class="link" data-retry ${state.syncing ? "disabled" : ""}>${state.syncing ? "Обновляю…" : "Повторить"}</button>` : "";
}

export function show(view, navView) {
  $$(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === navView));
  $$(".view").forEach((v) => v.classList.toggle("active", v.dataset.view === view));
  $("#who-fab").classList.toggle("hidden", view !== "schedule");
  $("#who-sheet").classList.add("hidden");
  movePill();
  window.scrollTo({ top: 0 });
}

export function animate(view) { animateIn($(`.view[data-view="${view}"]`)); }

export function navigate(view, show) {
  if (view === "today") {
    if (history.state?.view && history.state.view !== "today") history.back();
    else show("today");
    return;
  }
  if (history.state?.view && history.state.view !== "today") history.replaceState({ view }, "");
  else history.pushState({ view }, "");
  show(view);
}

export function bindAndroid(open) {
  window.addEventListener("unitrack-open", (event) => {
    if (!$("dialog[open]")) open(event.detail);
  });
}

export function bind({ go, show, refresh, reconnect, resume }) {
  history.replaceState({ view: "today" }, "");
  window.addEventListener("popstate", (e) => show(e.state?.view || "today"));
  window.addEventListener("online", reconnect);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) resume(); });
  $("#banner").addEventListener("click", (e) => {
    if (e.target.closest("[data-retry]")) reconnect();
  });
  $$(".nav-btn").forEach((b) => b.addEventListener("click", () => go(b.dataset.view)));
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-go]");
    if (t) go(t.dataset.go);
  });
  $("#refresh-btn").addEventListener("click", refresh);
}
export const home = () => history.replaceState({ view: "today" }, "");
