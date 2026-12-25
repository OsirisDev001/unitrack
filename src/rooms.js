import { addDays, isoDate, mondayOf, normalizeSchedule, lessonStatus, sameDay } from "./logic.js";

// В справочнике встречаются «114 (Спортивный зал)», «410а» и текстовые названия.
export function roomKey(value) {
  return String(value ?? "").toLowerCase().trim().replace(/^(?:аудитория|ауд\.?|каб(?:инет)?\.?)\s*(?=\d)/, "")
    .replace(/^(\d+[а-яa-z]?)\s*\([^()]*\)$/u, "$1").replace(/\s+/g, "");
}

/** Объединяем общие лекции нескольких групп только в пределах одного адреса. */
export function roomLessons(schedules, date, room, now = new Date()) {
  const key = roomKey(room);
  const lessons = new Map();
  if (!key) return [];
  for (const { group, days } of schedules) {
    for (const day of days) {
      if (day.forecast || !sameDay(date, day.date)) continue;
      for (const l of day.lessons) {
        if (l.forecast || roomKey(l.room) !== key) continue;
        const address = l.address.trim();
        const id = JSON.stringify([address.toLowerCase(), l.start, l.end, l.title, l.type, l.teacherId, l.teacher, l.label]);
        if (!lessons.has(id)) lessons.set(id, {
          ...l, address, groups: new Set(), status: lessonStatus(day, l, now),
        });
        const name = l.subgroup ? (l.subgroup.startsWith(group) ? l.subgroup : group + " · " + l.subgroup) : group;
        lessons.get(id).groups.add(name);
      }
    }
  }
  return [...lessons.values()].sort((a, b) => a.startMin - b.startMin || a.address.localeCompare(b.address))
    .map((l) => ({ ...l, groups: [...l.groups].sort() }));
}

async function pool(items, signal, visit) {
  let index = 0;
  async function worker() {
    while (!signal.aborted && index < items.length) await visit(items[index++]);
  }
  await Promise.all(Array.from({ length: Math.min(3, items.length) }, worker));
}

// Держим одну неделю факультета. Смена даты или номера в пределах недели не требует сети.
export function roomLoader(api) {
  let cache;
  return async function load(faculty, date, teachers, signal, progress) {
    const start = mondayOf(date);
    const monday = isoDate(start), sunday = isoDate(addDays(start, 6));
    const key = faculty + ":" + monday;
    if (cache?.key !== key || Date.now() - cache.time > 10 * 60_000) {
      cache = { key, time: Date.now(), courses: new Map(), weeks: new Map() };
    }
    const { courses, weeks } = cache;
    await pool([1, 2, 3, 4, 5, 6], signal, async (course) => {
      if (courses.has(course)) return;
      try {
        const { items } = JSON.parse(await api.fetchGroups(faculty, course));
        if (Array.isArray(items)) courses.set(course, items);
      } catch { /* Отмечаем неполную выдачу ниже. */ }
    });
    const groups = new Map();
    for (const items of courses.values()) {
      for (const g of items) if (g?.id && g.title) groups.set(String(g.id), g.title);
    }
    const schedules = [];
    let done = 0, stale = 0;
    await pool([...groups], signal, async ([id, group]) => {
      let raw = weeks.get(id);
      if (!raw) {
        try {
          raw = JSON.parse(await api.fetchSchedule("group", id, monday, sunday));
          if (!Array.isArray(raw?.days)) throw new Error("Нет расписания");
          weeks.set(id, raw);
        } catch {
          raw = null;
          try {
            raw = JSON.parse(await api.cachedSchedule("group", id, monday));
            if (Array.isArray(raw?.days)) stale++;
          } catch { /* Нет сохранённой недели. */ }
        }
      }
      if (signal.aborted) return;
      if (Array.isArray(raw?.days)) schedules.push({ group, days: normalizeSchedule(raw, teachers) });
      progress(++done, groups.size, schedules);
    });
    return { schedules, stale, incomplete: courses.size < 6 || schedules.length < groups.size };
  };
}
