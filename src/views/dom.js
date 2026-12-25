export const $ = (s, root = document) => root.querySelector(s);

export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const fmtDay = (d, o) => d.toLocaleDateString("ru-RU", o);
