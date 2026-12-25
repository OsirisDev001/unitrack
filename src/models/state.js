import { DEFAULT_LIMIT } from "../logic.js";

export const STUDY_METHODS = ["getCoursesData", "getChoosenCourses", "getProgress", "getAttestation", "getStatistics", "getLibrary", "getHostel", "getStudentOrders", "getGroups"];

export function createState() {
  return {
    view: "today",
    username: null,
    skips: [],
    days: [],            // текущая + следующая неделя — для «Сегодня» и подсказок
    cabinetRaw: null,    // расписание из кабинета (запасной источник)
    weekRaw: new Map(),  // понедельник → ответ публичного API
    weekFetched: new Set(),
    teachers: new Map(),
    weekStart: null,     // какая неделя открыта в «Расписании»
    viewing: null,       // чьё расписание открыто: null — моё, иначе { kind, id, title, sub }
    otherRaw: new Map(), // чужие недели: "kind:id:понедельник" → ответ API
    favorites: [],       // синхронизируется между устройствами, как задачи
    skipMarks: [],       // свои записи о пропусках, пока деканат не внёс; тоже синхронизируются
    changes: {},         // понедельник → { list, seen } — что поменялось в моём расписании
    weekSeen: {},        // понедельник → когда скачан сохранённый снимок недели (чтобы отличить «дозаполнили» от «изменили»)
    search: { tab: "group", faculties: null, catalogs: {}, openFaculty: null, openSpec: null, query: "", student: null, studentErr: "", busy: false },
    windowsWith: null,
    perf: new Map(),      // kdisc → { course, items } — журнал предмета
    perfIndex: new Map(), // "дата|время" → { kdisc, item } — чтобы найти номер и тему пары в расписании
    perfNext: new Map(),  // "дата|время" → { kdisc, item } — досчитанные номера пар, которых ещё нет в журнале
    journal: null,        // какой журнал открыт
    tasks: [],
    settings: { limit: DEFAULT_LIMIT },
    selectedDay: null,
    lastSync: null,
    syncing: false,
    syncError: null,
    editingId: null,
    study: {},
    detail: null,
  };
}
