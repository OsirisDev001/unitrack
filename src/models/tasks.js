import { subjectsFrom } from "../logic.js";
import { lessonDue } from "../schedule.js";

export function linkTask(t, o, type) {
  t.lesson = { subject: o.title, type: type || null, at: o.type, date: o.date, start: o.start };
  t.due = lessonDue(o);
  delete t.moved;
  return t;
}

export function guessKind(title) {
  const t = title.toLowerCase();
  if (/лаб/.test(t)) return "lab";
  if (/курсов|курсач/.test(t)) return "course";
  if (/экзам/.test(t)) return "exam";
  if (/зач[её]т|контрол|кр\b|тест/.test(t)) return "test";
  if (/дз|домаш/.test(t)) return "hw";
  return "other";
}

export function guessSubject(title, days) {
  const t = title.toLowerCase();
  const subjects = subjectsFrom(days);
  return subjects.find((s) => s.toLowerCase().split(/[\s.]+/).filter((w) => w.length > 4).some((w) => t.includes(w.slice(0, 5)))) || "";
}

export const KIND_TYPE = { "лек": "лек.", "практ": "практ. зан.", "лаб": "лаб.", "сем": "сем." };

// В демо по HTTP и в старом WebView у crypto может не быть randomUUID.
export function taskId(source = globalThis.crypto) {
  if (source.randomUUID) return source.randomUUID();
  const bytes = source.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
