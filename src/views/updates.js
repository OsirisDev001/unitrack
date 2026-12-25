import { $, esc } from "./dom.js";

export function updatesView(openSettings, toast) {
  const banner = $("#upd-banner"), check = $("#update-check"), install = $("#update-install");
  const message = $("#update-msg"), fallback = $("#update-fallback");
  return {
    version(text) { $("#app-version").textContent = text; },
    bind(actions) {
      check.onclick = actions.check;
      install.onclick = actions.install;
      fallback.onclick = actions.fallback;
      banner.onclick = () => {
        openSettings();
        actions.install();
      };
    },
    busy(on) { check.disabled = install.disabled = banner.disabled = fallback.disabled = on; },
    message(text) { message.textContent = text; },
    fallback() { fallback.classList.remove("hidden"); },
    release(info, manual) {
      const has = info.available;
      install.classList.toggle("hidden", !has);
      fallback.classList.add("hidden");
      for (const id of ["#update-dot", "#update-dot-m"]) $(id).classList.toggle("hidden", !has);
      banner.classList.toggle("hidden", !has);
      if (has) {
        const action = info.asset ? "Обновить" : "На GitHub";
        banner.html = `<span><b>Доступна версия ${esc(info.latest)}</b><small>Установлена ${esc(info.current)}</small></span><i>${action}</i>`;
        install.textContent = action;
        message.textContent = info.asset ? `Доступна версия ${info.latest}.` : "Установщик ещё не опубликован. Можно проверить страницу релиза.";
        if (!manual) toast(`Вышла версия ${info.latest}`);
      } else {
        message.textContent = info.latest ? `У тебя последняя версия (${info.current}).` : "Релизов пока нет.";
      }
    },
  };
}
