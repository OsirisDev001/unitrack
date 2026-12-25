import { demoBackend } from "../demo.js";

export const tauri = window.__TAURI__?.core;
export const api = tauri
  ? {
      savedUsername: () => tauri.invoke("saved_username"),
      login: (username, password) => tauri.invoke("login", { username, password }),
      logout: () => tauri.invoke("logout"),
      fetch: (method) => tauri.invoke("fetch_api", { method }),
      cached: (method) => tauri.invoke("cached_api", { method }),
      load: (key) => tauri.invoke("load_data", { key }),
      save: (key, value) => tauri.invoke("save_data", { key, value }),
      syncInfo: () => tauri.invoke("sync_info"),
      syncNow: (lastAddress, pin) => tauri.invoke("sync_now", { lastAddress, pin }),
      onTasksUpdated: (cb) => window.__TAURI__.event.listen("tasks-updated", cb),
      checkUpdate: () => tauri.invoke("check_update"),
      installUpdate: (url) => tauri.invoke("install_update", { url }),
      version: () => window.__TAURI__.app.getVersion(),
      fetchWeek: (monday, sunday) => tauri.invoke("fetch_week", { monday, sunday }),
      cachedWeek: (monday) => tauri.invoke("cached_week", { monday }),
      fetchTeachers: () => tauri.invoke("fetch_teachers"),
      cachedTeachers: () => tauri.invoke("cached_teachers"),
      lookupStudent: (login) => tauri.invoke("lookup_student", { login }),
      fetchSchedule: (kind, id, monday, sunday) => tauri.invoke("fetch_schedule", { kind, id, monday, sunday }),
      cachedSchedule: (kind, id, monday) => tauri.invoke("cached_schedule", { kind, id, monday }),
      fetchFaculties: () => tauri.invoke("fetch_faculties"),
      fetchGroups: (faculty, course) => tauri.invoke("fetch_groups", { faculty, course }),
      fetchPerformance: (kdisc, semester, year, lang) => tauri.invoke("fetch_performance", { kdisc, semester, year, lang }),
      cachedPerformance: (kdisc, semester, year) => tauri.invoke("cached_performance", { kdisc, semester, year }),
      setAppIcon: (name) => tauri.invoke("set_app_icon", { name }),
      // Локальные уведомления (только Android): плагин уведомлений Tauri.
      notify: (cmd, args) => tauri.invoke(`plugin:notification|${cmd}`, args),
    }
  : demoBackend();

export const phone = {
  available: !!tauri && /Android/i.test(navigator.userAgent),
  send(action, data = {}) {
    return this.available ? tauri.invoke("phone", { action, data }) : Promise.resolve();
  },
  async requestNotifications() {
    if (!this.available || await api.notify("is_permission_granted") === true) return;
    if (await api.notify("request_permission") !== "granted") {
      throw new Error("Разреши уведомления в настройках телефона");
    }
  },
};

export const gradeStore = {
  async read(account) {
    const [history, read] = await Promise.all([api.load("grade_history"), api.load("grade_read")]);
    let log;
    try { log = JSON.parse(history); } catch { /* Начать с пустой ленты. */ }
    return { log: log?.owner === account && Array.isArray(log?.events) ? log : {}, read: Number(read) || 0 };
  },
  markRead: (time) => api.save("grade_read", String(time)),
};

export async function openUrl(url) {
  if (tauri) await tauri.invoke("plugin:opener|open_url", { url });
  else window.open(url, "_blank", "noopener");
}
