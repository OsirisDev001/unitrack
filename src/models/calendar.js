import { mondayOf, isoDate, normalizeSchedule, buildWeek, weekLessons, forecastWeek, addDays, parseIsoDate, sameDay, lessonStatus } from "../logic.js";
import { accumulateChanges, kindOf } from "../schedule.js";

export function calendarModel({ state, api, saveChanges, onChange, onLoading }) {
  const currentMonday = () => mondayOf(new Date());
  const WEEK_MS = 7 * 864e5;
  const whoKey = (who, monday) => (who ? `${who.kind}:${who.id}:` : "") + isoDate(monday);
  const sameWho = (a, b) => (a?.kind ?? null) === (b?.kind ?? null) && (a?.id ?? null) === (b?.id ?? null);
  const rawWeek = (who, monday) => (who ? state.otherRaw : state.weekRaw).get(whoKey(who, monday));

  /** Дни недели. Моё: публичное расписание → кабинет. Будущая пустая неделя — прогноз по текущей. */
  function weekDays(monday, who = state.viewing, allowForecast = true) {
    const raw = rawWeek(who, monday);
    const pub = raw ? normalizeSchedule(raw, state.teachers) : null;
    const cab = !who && state.cabinetRaw ? normalizeSchedule(state.cabinetRaw, state.teachers) : null;
    const days = buildWeek(monday, pub, cab);
    const cur = currentMonday();
    if (allowForecast && weekLessons(days) === 0 && monday > cur) {
      const base = weekDays(cur, who, false);
      if (weekLessons(base) > 0) return forecastWeek(base, Math.round((monday - cur) / WEEK_MS));
    }
    return days;
  }

  function rebuildDays() {
    const cur = currentMonday();
    state.days = [...weekDays(cur, null), ...weekDays(addDays(cur, 7), null)];
  }

  /** Сколько недель вперёд от текущей уже выложено на сайте (последняя неделя с парами). */
  function publishedAhead(who = null) {
    let n = 0;
    for (let k = 1; k <= 5; k++) if (weekLessons(weekDays(addDays(currentMonday(), 7 * k), who, false))) n = k;
    return n;
  }

  /** Моё расписание на 6 недель вперёд (с прогнозом) — для сроков задач «к паре». */
  const planDays = () => [0, 1, 2, 3, 4, 5].flatMap((k) => weekDays(addDays(currentMonday(), 7 * k), null));

  /** Неделю показываем сразу из сохранённого, а с сайта обновляем: свежие — всегда, старые — если ещё не скачаны. */
  async function loadWeek(monday, who = state.viewing) {
    if (!api.fetchWeek) return;
    const account = state.username;
    const map = who ? state.otherRaw : state.weekRaw;
    const key = whoKey(who, monday);
    const iso = isoDate(monday), sunday = isoDate(addDays(monday, 6));
    if (!map.has(key)) {
      const raw = await (who ? api.cachedSchedule(who.kind, who.id, iso) : api.cachedWeek(iso));
      if (account !== state.username) return;
      if (raw) try { map.set(key, JSON.parse(raw)); onChange(); } catch {}
    }
    const recent = monday >= addDays(currentMonday(), -7);
    if (state.weekFetched.has(key) || (!recent && map.has(key))) return;
    state.weekFetched.add(key);
    state.weekLoading = key;
    if (sameWho(who, state.viewing) && +monday === +state.weekStart) onLoading();
    try {
      const fresh = JSON.parse(await (who ? api.fetchSchedule(who.kind, who.id, iso, sunday) : api.fetchWeek(iso, sunday)));
      if (account !== state.username) return;
      if (!who) {
        noteChanges(monday, map.get(key), fresh);
        state.weekSeen[key] = Date.now();
        api.save("week_seen", JSON.stringify(state.weekSeen));
      }
      map.set(key, fresh);
    } catch {
      if (account === state.username) state.weekFetched.delete(key); // нет сети — попробуем в следующий раз
    } finally {
      if (account === state.username) {
        if (state.weekLoading === key) state.weekLoading = null;
        onChange();
      }
    }
  }

  /** Сравниваем сохранённую неделю с новой и копим изменения (A). Что считать изменением — в accumulateChanges. */
  function noteChanges(monday, oldRaw, newRaw) {
    const key = isoDate(monday);
    const norm = (r) => buildWeek(monday, normalizeSchedule(r, state.teachers));
    const prev = state.changes[key];
    const { list, loud } = accumulateChanges({
      monday, oldDays: oldRaw ? norm(oldRaw) : null, newDays: norm(newRaw), prev: prev?.list || [], baseAt: state.weekSeen[key] ?? null,
    });
    if (!list.length) { if (prev) { delete state.changes[key]; saveChanges(); } return; }
    state.changes[key] = { list, seen: loud ? false : prev?.seen ?? !list.some((c) => !c.quiet) };
    saveChanges();
  }

  /** Изменения, которые показываем: только случившиеся после понедельника 6:00 своей недели. */
  const shownChanges = (v) => (v?.list || []).filter((c) => !c.quiet);
  const weekChanges = (monday) => shownChanges(state.changes[isoDate(monday)]);
  const unseenChanges = () => Object.entries(state.changes).filter(([, v]) => !v.seen && shownChanges(v).length);
  const publishedDays = (now) => [0, 1, 2, 3, 4, 5].flatMap((k) => weekDays(addDays(mondayOf(now), 7 * k), null, false));
  function widgetDays(now) {
    const current = rawWeek(null, mondayOf(now));
    if (!Array.isArray(current?.days) && !Array.isArray(state.cabinetRaw?.days)) return null;
    return publishedDays(now);
  }
  /** Неделя с настоящим расписанием (а не прогнозом). */
  const isRealDate = (iso) => weekLessons(weekDays(mondayOf(parseIsoDate(iso)), null, false)) > 0;
  /** Прошедшие дни (2 недели) с моими парами — самые свежие первыми. */
  function skipDays(now = new Date()) {
    const out = [];
    for (let k = 0; k <= 14; k++) {
      const d = addDays(now, -k);
      const day = weekDays(mondayOf(d), null, false).find((x) => sameDay(x.date, d));
      const lessons = (day?.lessons || []).filter((l) => k > 0 || lessonStatus(day, l, now) !== "upcoming");
      if (lessons.length) out.push({ date: isoDate(d), d, lessons });
    }
    return out;
  }
  /**
   * Какие виды пар у предмета бывали: в расписании (загруженные недели и прогноз) и в журнале за семестр.
   * → Set из «лек» / «практ» / «лаб» / «сем».
   */
  function subjectKinds(subject, planTypes) {
    const kinds = new Set([...planTypes].map(kindOf));
    const kdiscs = new Set();
    for (const key of state.weekRaw.keys()) {
      for (const d of weekDays(parseIsoDate(key), null, false)) for (const l of d.lessons) {
        if (l.title !== subject) continue;
        kinds.add(kindOf(l.type));
        const pf = state.perfIndex.get(`${isoDate(d.date)}|${l.start}`);
        if (pf) kdiscs.add(pf.kdisc);
      }
    }
    const name = subject.toLowerCase();
    for (const [kdisc, p] of state.perf) {
      if (!kdiscs.has(kdisc) && !p.items.some((x) => x.subject.toLowerCase() === name)) continue;
      for (const x of p.items) kinds.add(kindOf(x.kind));
    }
    return kinds;
  }

  return { currentMonday, weekDays, loadWeek, whoKey, rawWeek, publishedAhead, planDays, publishedDays, widgetDays,
    weekChanges, unseenChanges, shownChanges, rebuildDays, isRealDate, skipDays, subjectKinds };
}
