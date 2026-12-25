import { widgetLessons } from "../schedule.js";

export function phonePresenter({ view, phone, settings, save, loggedIn, refresh, days }) {
  let widgetTimer, lastWidget;

  function setup() {
    return phone.send("setup", {
      notify: !!settings.gradeNotify && loggedIn(),
      direct: !!settings.directNetwork,
    });
  }

  function render() {
    view.show(settings);
  }

  async function change(key, value) {
    const previous = settings[key];
    view.busy(true);
    try {
      if (key === "gradeNotify" && value) await phone.requestNotifications();
      settings[key] = value;
      await setup();
      await save();
      if (key === "directNetwork") refresh();
    } catch (error) {
      settings[key] = previous;
      await setup().catch(() => {});
      render();
      view.error(String(error));
    } finally { view.busy(false); }
  }

  function updateWidget() {
    if (!phone.available || !loggedIn()) return;
    clearTimeout(widgetTimer);
    widgetTimer = setTimeout(async () => {
      if (!loggedIn()) return;
      const now = new Date();
      const payload = { ...view.palette(), lessons: widgetLessons(days(now), now) };
      const json = JSON.stringify(payload);
      if (lastWidget === json) return;
      try {
        await phone.send("widget", payload);
        lastWidget = json;
      } catch { /* Повтор при следующем обновлении. */ }
    }, 400);
  }

  function clear() {
    clearTimeout(widgetTimer);
    lastWidget = null;
    settings.gradeNotify = false;
    return phone.send("clear");
  }

  view.onChange(change);
  return { render, clear, setup, updateWidget };
}
