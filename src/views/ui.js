import { $ } from "./dom.js";

// el.html = "…" перерисовывает элемент только если разметка поменялась —
// так карточки не мигают и анимации не перезапускаются при каждом тике таймера.
Object.defineProperty(Element.prototype, "html", {
  set(v) {
    if (this._html === v) return;
    this._html = v;
    this.innerHTML = v;
    countUp(this);
  },
  get() { return this.innerHTML; },
});
export const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

export function movePill() {
  const nav = $(".nav");
  const active = $(".nav-btn.active");
  const pill = $(".nav-pill");
  if (!nav || !active || !pill) return;
  const n = nav.getBoundingClientRect();
  const a = active.getBoundingClientRect();
  pill.style.transform = `translate(${a.left - n.left}px, ${a.top - n.top}px)`;
  pill.style.width = `${a.width}px`;
  pill.style.height = `${a.height}px`;
  pill.style.opacity = "1";
}
addEventListener("resize", movePill);

/** Карточки появляются волной. */
export function animateIn(root) {
  if (!root || reduceMotion) return;
  root.querySelectorAll(".rise, .task, .tile, .lesson, .skip-row, .row-item").forEach((el, i) => {
    el.style.animation = "none";
    void el.offsetWidth;
    el.style.animation = "";
    el.style.animationDelay = `${Math.min(i, 14) * 35}ms`;
  });
}

/** Число докручивается до значения, как баланс в банковском приложении. */
const shownNumbers = new Map();
function countUp(root = document) {
  root.querySelectorAll("[data-count]").forEach((el) => {
    const to = Number(el.dataset.count);
    const key = el.dataset.ck || null;
    const from = key && shownNumbers.has(key) ? shownNumbers.get(key) : 0;
    if (key) shownNumbers.set(key, to);
    if (reduceMotion || from === to) { el.textContent = el.dataset.fmt ? to.toFixed(2) : String(to); return; }
    const t0 = performance.now();
    const dur = 700;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - k, 3);
      const v = from + (to - from) * e;
      el.textContent = el.dataset.fmt ? v.toFixed(2) : String(Math.round(v));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

export function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.add("hidden"), 2600);
}

export function transition(apply) {
  if (document.startViewTransition && !reduceMotion) document.startViewTransition(apply);
  else apply();
}

export const active = () => !document.hidden;
export const loggedIn = () => $("#login").classList.contains("hidden");
export const scrollToCard = (selector) => requestAnimationFrame(() => $(selector).scrollIntoView({ block: "center" }));
export function showApp() {
  $("#login-pass").value = "";
  $("#login").classList.add("hidden");
  $("#app").classList.remove("hidden");
}
export function ready() {
  requestAnimationFrame(() => { movePill(); animateIn($(".view.active")); });
}
// ---------- без масштабирования ----------
// Щипок на тачпаде и Ctrl+колёсико приходят в WebView как wheel с ctrlKey; Ctrl +/−/0 — клавишами.
window.addEventListener("wheel", (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
window.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && ["+", "=", "-", "_", "0"].includes(e.key)) e.preventDefault();
});
for (const ev of ["gesturestart", "gesturechange"]) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
document.addEventListener("touchmove", (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
