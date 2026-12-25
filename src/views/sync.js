import { $ } from "./dom.js";

export function show({ role, info, cfg, busy, editing, status }) {
  $("#sync-card").classList.toggle("hidden", !role);
  $("#sync-server").classList.toggle("hidden", role !== "server");
  $("#sync-client").classList.toggle("hidden", role !== "client");
  if (role === "server") $("#sync-pin").textContent = info.pin || "——————";
  if (role !== "client") return;

  const paired = !!cfg.pin && !editing;
  $("#sync-label").textContent = cfg.last ? "Ноутбук привязан" : "Код сохранён";
  $("#sync-paired").classList.toggle("hidden", !paired);
  $("#sync-entry").classList.toggle("hidden", paired);
  $("#sync-cancel").classList.toggle("hidden", !editing);
  $("#sync-submit").textContent = paired ? "Синхронизировать" : "Подключить";
  for (const button of $("#sync-client").querySelectorAll("button")) button.disabled = busy;
  $("#sync-auto").disabled = busy;
  $("#sync-auto").checked = cfg.auto !== false;
  $("#sync-code").disabled = paired || busy;
  if (paired) $("#sync-code").value = "";
  const last = cfg.last && new Date(cfg.last).toLocaleString("ru-RU", {
    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  });
  $("#sync-msg").textContent = [status, last && !editing ? "Обновлено " + last : ""].filter(Boolean).join(" ");
}

export function bind({ submit, edit, auto }) {
  $("#sync-auto").onchange = (e) => auto(e.target.checked);
  $("#sync-client").onsubmit = (e) => {
    e.preventDefault();
    submit($("#sync-code").disabled ? undefined : $("#sync-code").value.trim());
  };
  $("#sync-change").onclick = () => { edit(true); $("#sync-code").focus(); };
  $("#sync-cancel").onclick = () => edit(false);
}
