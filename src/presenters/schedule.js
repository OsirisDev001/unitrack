import { mondayOf, isoDate, sameDay, weekLessons, addDays, parseIsoDate } from "../logic.js";
import { favId, favToWho } from "../models/favorites.js";
import { whereNow, dayTogether } from "../schedule.js";
import { shortFio } from "../study.js";

export function schedulePresenter({ state, view, calendar, store, journals, go, openExternal, toast, renderToday }) {
  const { currentMonday, weekDays, loadWeek, publishedAhead, weekChanges, whoKey, rawWeek } = calendar;
  const { touch, liveFavs, saveFavorites, isFav, saveChanges, myProfile } = store;
  function toggleFavorite(who) {
    const id = favId(who);
    const f = state.favorites.find((x) => x.id === id);
    if (f && !f.deleted) { f.deleted = true; touch(f); toast("Убрано из избранного"); }
    else if (f) { Object.assign(f, { deleted: false, title: who.title, sub: who.sub }); touch(f); toast("Добавлено в избранное"); }
    else { state.favorites.push(touch({ id, kind: who.kind, refId: who.id, title: who.title, sub: who.sub || "", created: Date.now() })); toast("Добавлено в избранное"); }
    saveFavorites();
    renderSchedule();
  }
  const MAX_BACK_WEEKS = 60;
  function renderSchedule(now = new Date()) {
    const cur = mondayOf(now);
    if (!state.weekStart) state.weekStart = cur;
    const monday = state.weekStart;
    const days = weekDays(monday);
    const forecast = days.some((d) => d.forecast);

    renderWhoBar(now);
    const changes = state.viewing ? [] : weekChanges(monday);
    const changedDates = new Set(changes.map((c) => (c.after || c.before).date).concat(changes.filter((c) => c.before).map((c) => c.before.date)));
    const record = state.changes[isoDate(monday)];
    if (changes.length && state.view === "schedule" && record && !record.seen) {
      record.seen = true;
      saveChanges();
      renderToday();
    }
    // Воскресенье показываем, только если в него есть пары.
    const shown = days.filter((d, i) => i < 6 || d.lessons.length);
    if (!shown.some((d) => +d.date === state.selectedDay)) {
      const t = shown.find((d) => sameDay(d.date, now)) || shown.find((d) => d.date > now && d.lessons.length) || shown.find((d) => d.lessons.length) || shown[0];
      state.selectedDay = +t.date;
    }
    const day = shown.find((d) => +d.date === state.selectedDay);
    const loading = state.weekLoading === whoKey(state.viewing, monday) && !weekLessons(days);
    view.show({
      now, cur, monday, forecast, changes, changedDates, shown, day, loading,
      selectedDay: state.selectedDay, mine: !state.viewing,
      lessons: { teachers: state.teachers, perfFor: journals.perfFor },
      canGoBack: monday > addDays(cur, -7 * MAX_BACK_WEEKS),
      canGoForward: monday < addDays(cur, 7 * (publishedAhead(state.viewing) + 1)),
    });
  }

  function renderWhoBar(now = new Date()) {
    const v = state.viewing;
    const favs = liveFavs();
    const t = v?.kind === "teacher" ? state.teachers.get(v.id) : null;
    const cur = currentMonday();
    const w = v?.kind === "teacher" ? whereNow([...weekDays(cur, v, false), ...weekDays(addDays(cur, 7), v, false)], now) : null;
    view.who({ now, v, favs, group: myProfile()?.group, favorite: v && isFav(v), t, w });
  }

  /** Открыть чьё-то расписание (или своё — who = null). */
  function openPerson(who) {
    state.viewing = who;
    state.selectedDay = null;
    state.weekStart = currentMonday();
    if (state.view !== "schedule") go("schedule");
    renderSchedule();
    loadWeek(state.weekStart, who);
    if (who) loadWeek(addDays(state.weekStart, 7), who);
  }

  function openWeek(monday) {
    state.weekStart = monday;
    state.selectedDay = null;
    renderSchedule();
    loadWeek(monday);
  }

  function windows({ load = true } = {}) {
    const favs = liveFavs().filter((f) => f.kind !== "teacher");
    const who = state.windowsWith || favToWho(favs[0] || {});
    if (!who.id) return view.windows({ who, favs });
    const monday = state.weekStart || currentMonday();
    if (load && !rawWeek(who, monday)) loadWeek(monday, who);
    const mine = weekDays(monday, null), theirs = weekDays(monday, who);
    const forecast = mine.some((d) => d.forecast) || theirs.some((d) => d.forecast);
    view.windows({ who, favs, monday, mine, forecast, together: mine.map((d, i) => dayTogether(d, theirs[i])) });
  }

  function enter(previous) {
    if (state.weekStart && +state.weekStart !== +currentMonday() && !["search", "windows", "journal"].includes(previous)) {
      openWeek(currentMonday());
    } else renderSchedule();
  }

  function teacher(id) {
    const info = state.teachers.get(id);
    if (info) openPerson({ kind: "teacher", id: info.id, title: shortFio(info.name), sub: info.post });
  }

  view.bind({
    teacher, showWho: renderWhoBar, search: () => go("search"),
    choose(id) {
      if (id === "me") return openPerson(null);
      const f = liveFavs().find((x) => x.id === id);
      if (f) openPerson(favToWho(f));
    },
    favorite: () => toggleFavorite(state.viewing),
    mail: (email) => openExternal(`mailto:${email}`),
    compare() { state.windowsWith = state.viewing; go("windows"); },
    journal(kdisc, at) { state.journal = { kdisc, at }; go("journal"); },
    changes(week) {
      state.viewing = null;
      go("schedule");
      if (week) openWeek(parseIsoDate(week));
    },
    day(date) { state.selectedDay = date; renderSchedule(); },
    week(offset) { openWeek(offset ? addDays(state.weekStart, offset) : currentMonday()); },
    friend(id) {
      const f = liveFavs().find((x) => x.id === id);
      if (f) { state.windowsWith = favToWho(f); windows(); }
    },
    moveComparison(offset) {
      state.weekStart = addDays(state.weekStart || currentMonday(), offset);
      windows();
      loadWeek(state.weekStart, null);
    },
  });

  return { render: renderSchedule, openPerson, teacher, windows, enter, journal: () => view.journal(journals.journal()) };
}
