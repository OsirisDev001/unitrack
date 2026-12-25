import { taskReminders } from "../logic.js";

export function settingsPresenter({ view, api, phone, device, store, settings, toast, openExternal, demo }) {
  const { saveSettings, liveTasks } = store;
  const canRemind = () => phone.available && !!api.notify;
  let remindTimer = null;
  function scheduleReminders() {
    if (!canRemind()) return;
    clearTimeout(remindTimer);
    remindTimer = setTimeout(syncReminders, 800);
  }
  async function syncReminders() {
    if (!canRemind()) return;
    try {
      await api.notify("cancel", {});
      if (!settings.remind) return;
      for (const r of taskReminders(liveTasks(), new Date(), settings.remindHour || 19)) {
        await api.notify("notify", { options: {
          id: r.id, title: r.title, body: r.body, largeBody: r.body, icon: "ic_stat_unitrack", autoCancel: true,
          schedule: { at: { date: r.at.toISOString(), repeating: false, allowWhileIdle: true } },
        } });
      }
    } catch (err) { console.warn("reminders", err); }
  }

  function renderReminders() {
    view.reminders(canRemind() || demo, !!settings.remind, settings.remindHour || 19);
  }

  async function remind(value) {
    if (value === "off") settings.remind = false;
    else {
      try { await phone.requestNotifications(); }
      catch (error) { toast(String(error)); return; }
      settings.remind = true;
      settings.remindHour = Number(value);
    }
    saveSettings();
    renderReminders();
    syncReminders();
  }

  function feedback(type) {
    const bug = type === "bug";
    const draft = new URLSearchParams({
      title: bug ? "Ошибка — " : "Отзыв о UniTrack",
      body: bug ? "Устройство и версия UniTrack\n\nКак повторить\n\nЧто ожидалось\n\nЧто произошло\n"
        : "Моя оценка от 1 до 5 — \n\nЧто удобно\n\nЧто можно улучшить\n",
    });
    openExternal("https://github.com/OsirisDev001/unitrack/issues/new?" + draft);
  }

  function applyTheme() {
    view.theme(settings);
    view.themes(settings);
    device.updateWidget();
  }

  function change(key, value) {
    settings[key] = value;
    saveSettings();
    view.transition(applyTheme);
  }

  let switching = false;
  async function icon(id) {
    const prev = settings.icon || "orbit";
    if (switching || id === prev) return;
    switching = true;
    settings.icon = id;
    view.icons(settings);
    try {
      await api.setAppIcon?.(id);
      await saveSettings();
    } catch (error) {
      await api.setAppIcon?.(prev).catch(() => {});
      settings.icon = prev;
      view.icons(settings);
      toast(String(error));
    } finally { switching = false; }
  }

  function init() {
    const resetCards = settings.cards && !view.CARD_STYLES.some(([id]) => id === settings.cards);
    if (resetCards) settings.cards = "soft";
    const resetIcon = settings.icon && !view.APP_ICONS.some(([id]) => id === settings.icon);
    if (resetIcon) {
      settings.icon = "orbit";
    }
    if (resetCards || resetIcon) saveSettings();
    applyTheme();
    view.icons(settings);
    renderReminders();
    syncReminders();
    if (settings.icon && settings.icon !== "orbit" && !phone.available) api.setAppIcon?.(settings.icon).catch(() => {});
  }

  view.bind({
    feedback, remind, icon,
    system: () => { if (settings.theme === "system") applyTheme(); },
    cards: (id) => change("cards", id),
    theme: (id) => change("theme", id),
  });

  return { init, scheduleReminders };
}
