import { mondayOf, parseIsoDate, addDays, isoDate } from "../logic.js";
import { predictLessonNumbers } from "../schedule.js";
import { currentCourses, normalizePerformance } from "../study.js";

export function journalModel({ state, api, study, calendar, onChange }) {
  const { currentMonday, weekDays, loadWeek } = calendar;
  // ---------- журнал предмета: номера и темы пар ----------

  function rebuildPerfIndex() {
    state.perfIndex.clear();
    for (const [kdisc, p] of state.perf) for (const item of p.items) state.perfIndex.set(`${item.date}|${item.start}`, { kdisc, item });
    rebuildPerfNext();
  }

  /** С какой недели нужно расписание, чтобы досчитать номера: с последней заполненной пары журнала (не дальше 8 недель назад). */
  function perfFromMonday() {
    const cur = currentMonday();
    let from = cur;
    for (const p of state.perf.values()) {
      const last = p.items.at(-1);
      if (last) { const m = mondayOf(parseIsoDate(last.date)); if (m < from) from = m; }
    }
    return from < addDays(cur, -56) ? addDays(cur, -56) : from;
  }

  /** Досчитанные номера пар этой и следующей недели, которых ещё нет в журнале. */
  function rebuildPerfNext() {
    state.perfNext.clear();
    if (!state.perf.size) return;
    const lessons = [];
    for (let m = perfFromMonday(); m <= addDays(currentMonday(), 7); m = addDays(m, 7)) {
      for (const d of weekDays(m, null)) for (const l of d.lessons) lessons.push({ l, date: isoDate(d.date) });
    }
    state.perfNext = predictLessonNumbers(lessons, new Map([...state.perf].map(([k, p]) => [k, p.items])));
  }

  /** Пара из моего расписания → строка журнала (по дате и времени), а если её ещё не внесли — досчитанный номер. */
  const perfFor = (day, l) => state.perfIndex.get(`${isoDate(day.date)}|${l.start}`) || state.perfNext.get(`${isoDate(day.date)}|${l.start}`);

  /** Журналы предметов текущего семестра: сразу из сохранённого, потом с сайта (по 3 запроса за раз). */
  async function loadPerformance(fetchFresh) {
    if (!api.cachedPerformance) return;
    const account = state.username;
    const courses = currentCourses(study("getCoursesData"));
    const lang = study("getChoosenCourses")?.student?.K_LANGVICHEDU;
    for (const c of courses) {
      if (state.perf.has(c.kdisc)) continue;
      let raw;
      try { raw = await api.cachedPerformance(c.kdisc, c.semestr, c.year); }
      catch { continue; }
      if (account !== state.username) return;
      if (raw) try { state.perf.set(c.kdisc, { course: c, items: normalizePerformance(JSON.parse(raw)) }); } catch {}
    }
    rebuildPerfIndex();
    if (!fetchFresh) return onChange();
    const queue = [...courses];
    const worker = async () => {
      for (let c; (c = queue.shift());) {
        try {
          const raw = await api.fetchPerformance(c.kdisc, c.semestr, c.year, lang ? String(lang) : null);
          if (account !== state.username) return;
          state.perf.set(c.kdisc, { course: c, items: normalizePerformance(JSON.parse(raw)) });
        } catch {}
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    if (account !== state.username) return;
    rebuildPerfIndex();
    // Для досчёта номеров нужно расписание с последней заполненной пары — подгружаем эти недели (они кэшируются).
    for (let m = perfFromMonday(); m < currentMonday(); m = addDays(m, 7)) loadWeek(m, null);
    onChange();
  }

  function journal() {
    const j = state.journal && state.perf.get(state.journal.kdisc);
    if (!j) return null;
    const now = new Date();
    const today = isoDate(now);
    const kinds = [...new Set(j.items.map((x) => x.label))];
    const absents = j.items.filter((x) => x.absent).length;
    const marks = j.items.map((x) => Number(String(x.mark).replace(",", "."))).filter((x) => x > 0);
    const avg = marks.length ? (marks.reduce((a, b) => a + b, 0) / marks.length).toFixed(1) : null;
    const upcoming = [...state.perfNext.values()].filter((x) => x.kdisc === state.journal.kdisc).map((x) => x.item);
    const rowsAll = [...j.items, ...upcoming];
    return { j, today, kinds, absents, avg, rowsAll, at: state.journal.at };
  }

  return { journal, perfFor, loadPerformance, rebuildPerfNext };
}
