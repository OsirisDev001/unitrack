export function syncPresenter({ api, view, store, renderAll, scheduleReminders, toast }) {
  const sync = { role: null, cfg: {}, timer: null, busy: false, editing: false, status: "" };

  function scheduleSync() {
    if (sync.role !== "client" || !sync.cfg.pin || sync.cfg.auto === false) return;
    clearTimeout(sync.timer);
    sync.timer = setTimeout(() => runSync(true), 1500);
  }

  async function runSync(silent, pin = sync.cfg.pin) {
    if (sync.role !== "client" || !pin || sync.busy || (silent && (sync.editing || sync.cfg.auto === false))) return;
    sync.busy = true;
    sync.status = silent ? "" : "Ищу ноутбук…";
    view.show(sync);
    try {
      const addr = pin === sync.cfg.pin ? sync.cfg.addr : null;
      const res = await api.syncNow(addr || null, pin);
      const next = { pin, auto: sync.cfg.auto !== false, addr: res.address, last: Date.now() };
      // Меняем привязку только после ответа ноутбука и успешной записи на диск.
      try {
        await api.save("sync", JSON.stringify(next));
        sync.cfg = next;
        sync.status = "";
        sync.editing = false;
      } catch {
        sync.status = "Данные обновлены, но сохранить привязку не удалось.";
      }
      await store.reloadShared();
      scheduleReminders();
      renderAll();
    } catch (err) {
      sync.status = silent ? "Не удалось связаться с ноутбуком." : String(err);
    } finally {
      sync.busy = false;
      view.show(sync);
    }
  }

  view.bind({
    submit: (pin) => runSync(false, pin),
    async auto(value) {
      if (sync.busy) return;
      const next = { ...sync.cfg, auto: value };
      sync.busy = true;
      sync.status = "";
      try {
        if (next.pin) await api.save("sync", JSON.stringify(next));
        sync.cfg = next;
      } catch {
        sync.status = "Не удалось сохранить настройку.";
      } finally {
        sync.busy = false;
        view.show(sync);
      }
    },
    edit(value) {
      if (sync.busy) return;
      sync.editing = value;
      sync.status = "";
      view.show(sync);
      if (!value) scheduleSync();
    },
  });

  async function initSync() {
    try {
      const saved = JSON.parse(await api.load("sync") || "{}");
      if (/^[0-9]{6}$/.test(saved?.pin)) sync.cfg = saved;
    } catch { sync.status = "Не удалось прочитать настройки синхронизации."; }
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
