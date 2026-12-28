import { widgetLessons } from "../schedule.js";

export function phonePresenter({ view, phone, settings, save, loggedIn, refresh, days }) {
  let widgetTimer, lastWidget;

  function setup() {
    return phone.send("setup", {
      live: !!settings.lessonLive && loggedIn(),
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
      if (value && (key === "gradeNotify" || key === "lessonLive")) await phone.requestNotifications();
      settings[key] = value;
      await setup();
      await save();
      if (key === "lessonLive") {
        render();
        if (value) updateWidget();
      }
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
      // Пока расписание не прочитано, оставляем Android последнюю сохранённую копию.
      const published = days(now);
      if (!published) return;
      const payload = { ...view.palette(), lessons: widgetLessons(published, now) };
      const json = JSON.stringify(payload);
      if (lastWidget === json) return;
      try {
        await phone.send("widget", payload);
        lastWidget = json;
      } catch { /* Повтор при следующем обновлении. */ }
    }, 400);
  }

  function resume() {
    // Перепроверяем разрешения и время после возврата из настроек Android.
    if (!settings.lessonLive || !loggedIn()) return;
    lastWidget = null;
    updateWidget();
  }

  function clear() {
    clearTimeout(widgetTimer);
    lastWidget = null;
    settings.gradeNotify = false;
    settings.lessonLive = false;
    return phone.send("clear");
  }

  const configure = (action) => () => phone.send(action).catch(() => view.error("Открой настройки UniTrack в Android"));
  view.onChange(change, configure("liveSettings"), configure("alarmSettings"));
  return { render, clear, setup, updateWidget, resume };
}
