import { lessonStatus, isoDate } from "../logic.js";
import { kindOf, isExam, shortGroup, changeText, slotKey, slotLabel } from "../schedule.js";
import { esc } from "./dom.js";

export const examWord = (type) => {
  const k = kindOf(type), t = String(type).toLowerCase();
  const base = k === "зач" ? (t.includes("диф") ? "диф. зачёт" : "зачёт") : k === "экз" ? "экзамен" : "консультация";
  return base + (t.includes("устн") ? " · устно" : t.includes("письм") ? " · письменно" : "");
};
export const typeShort = (type) => String(type || "").replace(/\s*зан\.?/, "").replace(/\./g, "").trim();

export function typeTag(type, pf = null) {
  if (!type) return "";
  const t = type.toLowerCase();
  const cls = t.startsWith("лек") ? "lec" : t.startsWith("лаб") ? "lab" : t.startsWith("практ") ? "prac" : t.startsWith("сем") ? "sem" : isExam(type) ? "exam" : "";
  if (isExam(type)) return `<span class="tag tag-exam" title="${esc(type)}">${esc(examWord(type))}</span>`;
  if (!pf) return `<span class="tag tag-${cls}">${esc(typeShort(type))}</span>`;
  return `<button class="tag tag-${cls} tag-num" data-journal="${esc(pf.kdisc)}" data-at="${esc(`${pf.item.date}|${pf.item.start}`)}" title="${esc(pf.item.label)} №${pf.item.n}">${esc(typeShort(type))}<span class="n">${pf.item.n}</span></button>`;
}

const lowerFirst = (t) => t.charAt(0).toLowerCase() + t.slice(1);
/** Вид пары словами: название и варианты «к какой сдавать». */
export const typeWords = (type) => {
  const t = String(type || "").toLowerCase();
  if (t.startsWith("лек")) return ["Лекция", "Следующей лекции", "Через одну лекцию", "Через две лекции"];
  if (t.startsWith("лаб")) return ["Лаба", "Следующей лабе", "Через одну лабу", "Через две лабы"];
  if (t.startsWith("практ")) return ["Практика", "Следующей практике", "Через одну практику", "Через две практики"];
  if (t.startsWith("сем")) return ["Семинар", "Следующему семинару", "Через один семинар", "Через два семинара"];
  return [typeShort(type), "Следующей паре", "Через одну пару", "Через две пары"];
};

export function lessonTemplates({ perfFor, teachers }) {
  function lessonHTML(day, l, now, change = null, mine = true) {
    const pf = mine ? perfFor(day, l) : null;
    // Номер — в метке вида пары («практ | 10»); тема — плашкой снизу, только когда её внесли в журнал.
    const marks = pf ? `${pf.item.absent ? `<i class="mark absent">${esc(pf.item.absent)}</i>` : ""}${pf.item.mark ? `<i class="mark">${esc(pf.item.mark)}</i>` : ""}` : "";
    const journal = pf?.item.topic
      ? `<button class="lesson-num" data-journal="${esc(pf.kdisc)}" data-at="${esc(`${pf.item.date}|${pf.item.start}`)}"><span>${esc(pf.item.topic)}</span>${pf.item.topicPlanned ? `<small class="plan">по плану</small>` : ""}${marks}</button>`
      : "";
    const st = change?.kind === "cancelled" ? "cancelled" : lessonStatus(day, l, now);
    const room = l.room ? `ауд. ${change?.kind === "room" ? `<s>${esc(change.before.room)}</s> → <b class="chg">${esc(l.room)}</b>` : esc(l.room)}${l.address ? `, ${esc(l.address)}` : ""}` : "";
    const who = l.groups?.length
      ? `<span class="sub">${esc(l.groups.map(shortGroup).join(", "))}</span>`
      : l.teacher
        ? `<span class="${l.teacherId && teachers.has(l.teacherId) ? "t-link" : ""}" ${l.teacherId && teachers.has(l.teacherId) ? `data-teacher="${esc(l.teacherId)}"` : ""}>${esc(l.teacher)}${l.teacherPost ? `<em class="post">, ${esc(lowerFirst(l.teacherPost))}</em>` : ""}</span>`
        : "";
    return `<div class="lesson ${st} ${l.forecast ? "forecast" : ""} ${change && change.kind !== "cancelled" ? "changed" : ""} ${isExam(l.type) ? "exam" : ""}">
      <div class="lesson-time">${esc(l.start)}<span>${esc(l.end)}</span></div>
      <div>
        <div class="lesson-title">${typeTag(l.type, pf)}${pf && !pf.item.topic && marks ? `<span class="num-side">${marks}</span>` : ""}${esc(l.title)}</div>
        <div class="lesson-meta">
          ${room ? `<span>${room}</span>` : ""}
          ${who}
          ${l.subgroup ? `<span class="sub">подгр. ${esc(l.subgroup.split(".").slice(-2).join("."))}</span>` : ""}
        </div>
        ${journal}
        ${change ? `<div class="chg-note ${change.kind === "cancelled" && !change.ghostText ? "gone" : ""}">${esc(change.ghostText || changeText(change))}</div>` : ""}
      </div>
    </div>`;
  }

  /** Пары дня вместе с изменениями: подсветка на месте и «призраки» отменённых. */
  function dayLessonsHTML(day, now, changes, mine) {
    const d = isoDate(day.date);
    const byAfter = new Map(changes.filter((c) => c.after && c.after.date === d).map((c) => [slotKey(d, c.after), c]));
    const rows = day.lessons.map((l) => [l.startMin, lessonHTML(day, l, now, byAfter.get(slotKey(d, l)), mine)]);
    for (const c of changes) {
      if (c.kind === "cancelled" && c.before.date === d) rows.push([c.before.startMin, lessonHTML(day, c.before, now, c)]);
      // На старом месте перенесённой пары — бледная строка «перенесли на …».
      if (c.kind === "moved" && c.before.date === d && c.after.date !== d) {
        rows.push([c.before.startMin, lessonHTML(day, c.before, now, { kind: "cancelled", ghostText: `Перенесли на ${slotLabel(c.after.date, c.after.start)}` })]);
      }
    }
    return rows.sort((a, b) => a[0] - b[0]).map((r) => r[1]).join("");
  }
  return { lessonHTML, dayLessonsHTML };
}
