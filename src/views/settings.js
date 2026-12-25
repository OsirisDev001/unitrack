import { $, $$, esc } from "./dom.js";
const REMIND_HOURS = [18, 19, 20, 21];

export function reminders(visible, on, h) {
  $("#remind-card").classList.toggle("hidden", !visible);
  $("#remind-name").textContent = on ? `накануне в ${h}:00` : "выключены";
  $("#remind-grid").html = `<button class="pchip ${on ? "" : "on"}" data-remind="off">Выключены</button>` +
    REMIND_HOURS.map((x) => `<button class="pchip ${on && h === x ? "on" : ""}" data-remind="${x}">Накануне в ${x}:00</button>`).join("");
}
// [id, название, фон, карточка, акцент]; «Как в системе» — тёмная лиловая или светлая вслед за ОС.
export const THEMES = [
  ["system", "Как в системе"],
  ["lilac", "Лиловая", "#110f16", "#1b1823", "#c7b3ff"],
  ["amoled", "Чёрная", "#000000", "#0b0a0e", "#c7b3ff"],
  ["midnight", "Полночь", "#0e1017", "#171a24", "#a9c1ff"],
  ["ocean", "Океан", "#0c1215", "#141b1f", "#8ee3f0"],
  ["mint", "Мята", "#0d1312", "#151d1b", "#9be8cf"],
  ["sakura", "Сакура", "#140f13", "#1d161c", "#ffb7d5"],
  ["sunset", "Закат", "#151010", "#1e1716", "#ffb59a"],
  ["amber", "Янтарь", "#12100c", "#1b1813", "#ffd27a"],
  ["graphite", "Графит", "#0f0f11", "#18181b", "#e6e6ea"],
  ["light", "Светлая", "#f6f3fc", "#ffffff", "#7a55e8"],
  ["light-mint", "Светлая мята", "#f2f8f6", "#ffffff", "#1f9c78"],
  ["light-sand", "Песочная", "#f8f4ec", "#fffdf8", "#b5701c"],
];
export const CARD_STYLES = [
  ["soft", "Обычные"], ["frost", "Матовое стекло"], ["gradient", "Градиент"], ["pastel", "Пастель"], ["neon", "Неон"], ["tint", "Цветные"],
  ["pixel", "Пиксель"], ["brutal", "Брутал"], ["sticker", "Стикеры"], ["paper", "Тетрадь"], ["blueprint", "Чертёж"], ["corners", "Уголки"], ["sharp", "Строгие"],
];
export const APP_ICONS = [
  ["lilac", "Сирень"], ["night", "Ночь"], ["minimal", "Минимал"], ["mint", "Мята"], ["sunset", "Закат"], ["letter", "Буква U"], ["cap", "Выпускник"],
  ["book", "Книга"], ["owl", "Сова"], ["planet", "Планета"], ["rocket", "Ракета"], ["bulb", "Идея"], ["pencil", "Карандаш"], ["coffee", "Кофе"],
];

export function theme(settings) {
  let id = settings.theme || "lilac";
  if (id === "system") id = systemDark && !systemDark.matches ? "light" : "lilac";
  if (id === "lilac") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = id;
  const cards = settings.cards || "soft";
  if (cards === "soft") delete document.documentElement.dataset.cards;
  else document.documentElement.dataset.cards = cards;
  try { localStorage.setItem("unitrack_theme_applied", id); localStorage.setItem("unitrack_cards_applied", cards); } catch {}
  const light = id.startsWith("light");
  document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", light ? "light" : "dark");
}

const systemDark = window.matchMedia?.("(prefers-color-scheme: dark)");
// Тема из прошлого запуска — сразу, до загрузки настроек, чтобы не мигало.
try {
  const t = localStorage.getItem("unitrack_theme_applied"); if (t && t !== "lilac") document.documentElement.dataset.theme = t;
  const c = localStorage.getItem("unitrack_cards_applied"); if (c && c !== "soft") document.documentElement.dataset.cards = c;
} catch {}

export function themes(settings) {
  const cur = settings.theme || "lilac";
  $("#theme-name").textContent = THEMES.find((t) => t[0] === cur)?.[1] || "";
  $("#theme-grid").html = THEMES.map(([id, name, bg, card, acc]) => {
    const dot = id === "system"
      ? `<span class="theme-dot" style="background:linear-gradient(135deg,#110f16 50%,#f6f3fc 50%)"><i style="background:#c7b3ff"></i></span>`
      : `<span class="theme-dot" style="background:${bg}"><b style="background:${card}"></b><i style="background:${acc}"></i></span>`;
    return `<button class="theme-sw ${id === cur ? "on" : ""}" data-theme-id="${id}" aria-pressed="${id === cur}">${dot}<span>${esc(name)}</span></button>`;
  }).join("");
  const curCards = settings.cards || "soft";
  $("#cards-name").textContent = CARD_STYLES.find((c) => c[0] === curCards)?.[1] || "";
  $("#cards-grid").html = CARD_STYLES.map(([id, name]) => `<button class="pchip ${id === curCards ? "on" : ""}" data-cards-id="${id}">${esc(name)}</button>`).join("");
}

export function icons(settings) {
  document.documentElement.style.setProperty("--brand-icon", `url("icons/${settings.icon || "lilac"}.svg")`);
  const cur = settings.icon || "lilac";
  $("#icon-name").textContent = APP_ICONS.find((i) => i[0] === cur)?.[1] || "";
  $("#icon-grid").html = APP_ICONS.map(([id, name]) => `<button class="icon-sw ${id === cur ? "on" : ""}" data-icon-id="${id}" aria-pressed="${id === cur}">
    <img src="icons/${id}.svg" alt="" loading="lazy"><span>${esc(name)}</span></button>`).join("");
  $("#icon-note").textContent = /Android/i.test(navigator.userAgent)
    ? "Иконка на рабочем столе сменится через пару секунд. На некоторых телефонах ярлык придётся вынести на экран заново."
    : "На Windows меняется иконка окна и панели задач, пока приложение открыто. Ярлык в «Пуске» остаётся прежним.";
}

export function bind(actions) {
  systemDark?.addEventListener?.("change", actions.system);
  const click = (id, selector, key, handler) => {
    $(id).onclick = (e) => {
      const button = e.target.closest(selector);
      if (button) handler(button.dataset[key]);
    };
  };
  click("#remind-grid", "[data-remind]", "remind", actions.remind);
  click("#icon-grid", "[data-icon-id]", "iconId", actions.icon);
  click("#theme-grid", "[data-theme-id]", "themeId", actions.theme);
  click("#cards-grid", "[data-cards-id]", "cardsId", actions.cards);
  $$("[data-feedback]").forEach((b) => b.onclick = () => actions.feedback(b.dataset.feedback));
}
