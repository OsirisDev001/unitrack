import { $, esc, fmtDay } from "./dom.js";
import { taskBucket, relativeDue, BUCKETS, parseIsoDate } from "../logic.js";
import { KIND_TYPE } from "../models/tasks.js";
import { slotLabel, kindOf, lessonDue } from "../schedule.js";
import { typeWords } from "./lessons.js";
import { toast } from "./ui.js";

const KIND = { lab: "Лаба", hw: "Домашка", course: "Курсовой", test: "Контрольная", exam: "Экзамен", other: "" };

const NOUN = (type) => {
  const t = String(type || "").toLowerCase();
  return t.startsWith("лек") ? "лекции" : t.startsWith("лаб") ? "лабе" : t.startsWith("практ") ? "практике" : t.startsWith("сем") ? "семинару" : "паре";
};
export function taskHTML(t, now) {
  const b = taskBucket(t, now);
  const sub = [KIND[t.kind], t.subject].filter(Boolean).join(" · ");
  let due = esc(relativeDue(t.due, now));
  if (t.lesson?.pending && !t.done) {
    due = `к ${esc(NOUN(t.lesson.type))}<small class="pre">ждёт расписания</small>`;
  } else if (t.lesson && !t.done) {
    const when = `к ${NOUN(t.lesson.at || t.lesson.type)}, ${slotLabel(t.lesson.date, t.lesson.start)}`;
    due = `${esc(when)}<small class="${t.published ? "" : "pre"}">${t.published ? esc(relativeDue(t.due, now)) : "предварительно"}</small>`;
  }
  const moved = t.moved && !t.done
    ? `<div class="chg-note ${t.moved.cancelled ? "gone" : ""}">${t.moved.cancelled ? `Пару ${esc(t.moved.from)} отменили — срок перенесён на ${esc(t.moved.to)}` : `Пару перенесли: была ${esc(t.moved.from)} → стала ${esc(t.moved.to)}`}</div>`
    : "";
  return `<div class="task ${b}" data-task="${esc(t.id)}">
    <button class="check ${t.done ? "on" : ""}" data-toggle="${esc(t.id)}" aria-label="${t.done ? "Вернуть в работу" : "Отметить сделанной"}"></button>
    <div><div class="task-title">${esc(t.title)}</div>${sub ? `<div class="task-sub">${esc(sub)}</div>` : ""}${moved}</div>
    <div class="task-due">${t.done ? "" : due}</div>
  </div>`;
}

export function show({ now, groups, quick, urgent }) {
  const html = BUCKETS.filter(([k]) => groups[k].length).map(([k, title]) => {
    const items = k === "done" ? groups[k].slice(0, 15) : groups[k];
    return `<section class="bucket ${k}"><h3>${title} · ${groups[k].length}</h3>${items.map((t) => taskHTML(t, now)).join("")}</section>`;
  }).join("");
  $("#task-list").html = html || `<div class="empty">Задач пока нет. Добавь первую — лабу, курсач или зачёт.</div>`;
  $("#quick-chips").html = quick.map(({ subject, lesson: o }) => {
    // Чип называет вид пары («к след. практике») и привязывает задачу именно к нему — чтобы домашка к практике не уехала на лекцию.
    return o ? `<button class="pchip" data-quick-subj="${esc(subject)}" data-quick-type="${esc(o.type)}" title="Добавить к этой паре">к ${esc(typeWords(o.type)[1].replace(/^Следующе(й|му) /, "след. "))}: ${esc(shortSubject(subject))}<small>${esc(slotLabel(o.date, o.start))}</small></button>` : "";
  }).join("");

  $("#tasks-badge").textContent = urgent;
  $("#tasks-badge").classList.toggle("hidden", !urgent);
}

/** «Объектно-ориентир. проектиров. и программир.» → короче для чипов. */
const shortSubject = (s) => (s.length > 22 ? s.split(/\s+/).map((w, i) => (i === 0 ? w : w[0] ? `${w[0]}.` : "")).join(" ").slice(0, 24) : s);
const dlg = $("#task-dialog");
const toLocalInput = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
};

const KINDS = [["lab", "Лаба"], ["hw", "Домашка"], ["course", "Курсовой"], ["test", "Контрольная"], ["exam", "Экзамен"], ["other", "Другое"]];
const whenLabels = (type) => typeWords(type).slice(1);

export function fields(t, custom) {
  $("#task-dialog-title").textContent = t ? "Задача" : "Новая задача";
  $("#t-title").value = t?.title || "";
  $("#t-notes").value = t?.notes || "";
  $("#t-due").value = toLocalInput(t?.due);
  $("#t-delete").classList.toggle("hidden", !t);
  $("#t-subject").value = custom;
}

export function open(focus) {
  dlg.showModal();
  if (focus) $("#t-title").focus();
}

export const close = () => dlg.close();

export function form({ now, draft, shown, subs, known, rest, shownKinds, canWait }) {
  $("#t-subjects").html = shown.map((x) => `<button type="button" class="pchip ${!draft.custom && x.subject === draft.subject ? "on" : ""}" data-subj="${esc(x.subject)}" title="${esc(x.subject)}">${esc(shortSubject(x.subject))}</button>`).join("") +
    (subs.length > shown.length ? `<button type="button" class="pchip more" data-subj-more>ещё…</button>` : "") +
    `<button type="button" class="pchip more ${draft.custom ? "on" : ""}" data-subj-custom>Другой…</button>`;
  $("#t-subject").classList.toggle("hidden", !draft.custom);

  $("#t-types-wrap").classList.toggle("hidden", !known || draft.custom);
  $("#t-types").html = `<button type="button" class="pchip ${!draft.type ? "on" : ""}" data-type="">Любая</button>` +
    shownKinds.map((k) => `<button type="button" class="pchip ${draft.type && kindOf(draft.type) === k ? "on" : ""}" data-type="${esc(KIND_TYPE[k])}">${esc(typeWords(KIND_TYPE[k])[0])}</button>`).join("") +
    (rest.length && !draft.moreKinds ? `<button type="button" class="pchip more" data-kinds-more title="Если такой пары у предмета ещё не было">Другая…</button>` : "");

  const optHTML = (key, title, line, note, pre) => `<button type="button" class="opt ${draft.when === key ? "on" : ""}" data-when="${key}"><b>${title}</b>${line ? `<span>${line}</span>` : ""}${note ? `<em class="${pre ? "pre" : ""}">${note}</em>` : ""}</button>`;
  const fmtO = (o) => `${esc(fmtDay(parseIsoDate(o.date), { weekday: "short", day: "numeric", month: "short" }))} · ${esc(o.start)}${o.room ? ` · ауд. ${esc(o.room)}` : ""}`;
  $("#t-when").html = draft.occ.map((o, i) => optHTML(i, whenLabels(draft.type)[i], fmtO(o), o.forecast ? "предварительно" : esc(relativeDue(lessonDue(o), now)), o.forecast)).join("") +
    (canWait ? optHTML("wait", whenLabels(draft.type)[0], "пока нет в расписании", "срок появится сам") : "") +
    (draft.when === "keep" ? optHTML("keep", "Как было", `${esc(slotLabel(draft.keep.date, draft.keep.start))}`, "") : "") +
    optHTML("custom", "Своя дата…", "", "") + optHTML("none", "Без срока", "", "");
  $("#t-due").classList.toggle("hidden", draft.when !== "custom");

  $("#t-kinds").html = KINDS.map(([k, label]) => `<button type="button" class="pchip ${k === draft.kind ? "on" : ""}" data-kind="${k}">${label}</button>`).join("");
}

export function bind(actions) {
  document.addEventListener("click", (e) => {
    const toggle = e.target.closest("[data-toggle]");
    if (toggle) return actions.toggle(toggle.dataset.toggle);
    const row = e.target.closest("[data-task]");
    if (row) actions.edit(row.dataset.task);
    if (e.target.id === "today-add") actions.edit(null);
  });

  const title = $("#quick-title");
  const add = (button) => {
    const text = title.value.trim();
    if (!text) {
      if (button) toast("Сначала напиши, что сделать");
      return title.focus();
    }
    if (actions.add(text, button?.dataset.quickSubj, button?.dataset.quickType)) title.value = "";
  };
  $("#quick-add").onsubmit = (e) => { e.preventDefault(); add(); };
  $("#quick-chips").onclick = (e) => {
    const button = e.target.closest("[data-quick-subj]");
    if (button) add(button);
  };

  dlg.onclick = (e) => {
    const option = e.target.closest("[data-subj],[data-subj-more],[data-subj-custom],[data-kinds-more],[data-type],[data-when],[data-kind]");
    if (!option) return;
    actions.select(option.dataset, $("#t-subject").value.trim());
    if (option.hasAttribute("data-subj-custom")) $("#t-subject").focus();
  };
  $("#t-title").oninput = (e) => actions.title(e.target.value);
  $("#task-add-btn").onclick = () => actions.edit(null);
  $("#t-cancel").onclick = close;
  $("#t-delete").onclick = actions.remove;
  $("#task-form").onsubmit = (e) => {
    e.preventDefault();
    actions.submit({
      title: $("#t-title").value.trim(), subject: $("#t-subject").value.trim(),
      notes: $("#t-notes").value.trim(), due: $("#t-due").value,
    });
  };
}
