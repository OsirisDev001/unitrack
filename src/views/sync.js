import { $ } from "./dom.js";

export function show(sync) {
  $("#sync-server").classList.toggle("hidden", sync.role !== "server");
  $("#sync-client").classList.toggle("hidden", sync.role !== "client");
  if (sync.role === "server") $("#sync-pin").textContent = sync.info?.pin || "——————";
  else if (document.activeElement !== $("#sync-code")) $("#sync-code").value = sync.cfg.pin || "";
}

export function message(text) { $("#sync-msg").textContent = text; }

export function bind(submit) {
  $("#sync-client").onsubmit = (e) => {
    e.preventDefault();
    submit($("#sync-code").value.trim());
  };
}
