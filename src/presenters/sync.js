export function syncPresenter({ api, view, store, renderAll, scheduleReminders, toast }) {
  const sync = { role: null, cfg: {}, timer: null, busy: false };

  function scheduleSync() {
    if (sync.role !== "client" || !sync.cfg.pin) return;
    clearTimeout(sync.timer);
    sync.timer = setTimeout(() => runSync(true), 1500);
  }

  async function runSync(silent) {
    if (sync.role !== "client" || !sync.cfg.pin || sync.busy) return;
    sync.busy = true;
    if (!silent) view.message("Ищу ноутбук в сети…");
    try {
      const res = await api.syncNow(sync.cfg.addr || null, sync.cfg.pin);
      await store.reloadShared();
      scheduleReminders();
      Object.assign(sync.cfg, { addr: res.address, last: Date.now() });
      api.save("sync", JSON.stringify(sync.cfg));
      view.message(`Синхронизировано: ${res.count} задач. Последний раз — ${new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}.`);
      if (!silent) toast("Задачи синхронизированы");
      renderAll();
    } catch (err) {
      if (!silent) view.message(String(err));
    } finally {
      sync.busy = false;
      view.show(sync);
    }
  }

  view.bind((pin) => {
    sync.cfg.pin = pin;
    api.save("sync", JSON.stringify(sync.cfg));
    runSync(false);
  });

  async function initSync() {
    try { sync.cfg = JSON.parse((await api.load("sync")) || "{}"); } catch { sync.cfg = {}; }
    try {
      sync.info = await api.syncInfo();
      sync.role = sync.info.role;
    } catch { sync.role = null; }
    if (sync.role === "server" && api.onTasksUpdated) {
      api.onTasksUpdated(async () => {
        await store.reloadShared();
        renderAll();
        toast("Обновлено с телефона");
      });
    }
    view.show(sync);
    runSync(true);
  }

  return { init: initSync, run: runSync, schedule: scheduleSync };
}
