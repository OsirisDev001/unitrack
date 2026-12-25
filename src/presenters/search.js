import { groupCatalog, shortGroup } from "../schedule.js";
import { shortFio } from "../study.js";

export function searchPresenter({ state, api, view, rooms, myProfile, schedule }) {
  function refreshRoomStatus() {
    if (state.view === "search" && state.search.tab === "room") rooms.render();
  }

  async function loadFaculties() {
    const search = state.search;
    if (search.faculties || search.loadingFaculties || !api.fetchFaculties) return;
    search.loadingFaculties = true;
    search.error = "";
    try {
      search.faculties = (JSON.parse(await api.fetchFaculties()).items || []).filter((f) => f.id !== "1");
      if (state.search !== search) return;
      // Свой факультет — сразу раскрыт.
      const mine = myProfile()?.faculty?.toLowerCase();
      const f = mine && search.faculties.find((x) => x.title.toLowerCase() === mine);
      if (search.tab === "group" && f && !search.openFaculty) openFaculty(f.id);
    } catch (e) { search.error = String(e); }
    search.loadingFaculties = false;
    if (state.search === search) renderSearch();
  }

  async function openFaculty(id) {
    const search = state.search;
    search.openFaculty = search.openFaculty === id ? null : id;
    renderSearch();
    if (!search.openFaculty || search.catalogs[id]) return;
    const res = await Promise.allSettled([1, 2, 3, 4, 5].map((c) => api.fetchGroups(id, c)));
    const byCourse = {};
    res.forEach((r, i) => { if (r.status === "fulfilled") try { byCourse[i + 1] = JSON.parse(r.value).items || []; } catch {} });
    if (state.search !== search) return;
    search.catalogs[id] = groupCatalog(byCourse);
    renderSearch();
  }

  function renderSearch() {
    const search = state.search;
    const isRoom = search.tab === "room";
    const q = search.query.trim().toLowerCase();
    const loadingTeachers = !state.teachers.size;
    const words = q.split(/\s+/);
    const found = search.tab === "teacher" && q.length >= 2
      ? [...state.teachers.values()].filter((t) => words.every((w) => t.name.toLowerCase().includes(w))).slice(0, 40)
      : [];
    const hits = search.tab === "group" && q.length >= 2 && search.faculties
      ? Object.entries(search.catalogs).flatMap(([fid, cat]) => cat.flatMap((sp) => sp.courses.flatMap((c) => c.groups
        .filter((g) => g.title.toLowerCase().includes(q) || `${sp.spec}-${g.code}`.toLowerCase().includes(q))
        .map((g) => ({ g, c, fac: search.faculties.find((f) => f.id === fid)?.title || "" })))))
      : [];
    view.show({ search, q, loadingTeachers, found, hits, myGroup: myProfile()?.group });
    if ((isRoom || search.tab === "group") && !search.faculties && !search.error) loadFaculties();
    if (isRoom && search.faculties) rooms.open(search.faculties, myProfile()?.faculty);
  }

  async function submit() {
    const search = state.search;
    if (search.tab !== "student") return;
    const login = search.query.trim();
    if (search.busy || !login || !api.lookupStudent) return;
    Object.assign(search, { busy: true, student: null, studentErr: "" });
    renderSearch();
    try { search.student = JSON.parse(await api.lookupStudent(login)); }
    catch (err) { search.studentErr = String(err); }
    search.busy = false;
    if (search === state.search) renderSearch();
  }

  view.bind({
    submit,
    tab(tab) {
      if (state.search.tab === tab) return false;
      rooms.cancel();
      state.search.tab = tab;
      state.search.query = "";
      renderSearch();
      return true;
    },
    query(text) {
      state.search.query = text;
      if (state.search.tab !== "student") renderSearch();
    },
    select({ retryFaculties, faculty, spec, openGroup, title, course, openTeacher, openStudent }) {
      const search = state.search;
      if (retryFaculties !== undefined) { search.error = ""; return renderSearch(); }
      if (faculty) return openFaculty(faculty);
      if (spec) { search.openSpec = search.openSpec === spec ? null : spec; return renderSearch(); }
      if (openGroup) return schedule.openPerson({ kind: "group", id: openGroup, title: shortGroup(title), sub: `Группа ${title} · ${course} курс` });
      if (openTeacher) return schedule.teacher(openTeacher);
      if (openStudent !== undefined && search.student) {
        const st = search.student;
        schedule.openPerson({ kind: "student", id: String(st.id), title: shortFio(st.fullname), sub: `${st.fullname} · ${st.grouptitle}` });
      }
    },
  });

  return { render: renderSearch, refreshRoomStatus };
}
