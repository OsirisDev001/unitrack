export function lifecyclePresenter({ state, active, feed, device, refresh, updater, sync, renderToday, refreshRetakes, refreshRooms, status }) {
  function resume() {
    if (state.username) renderToday();
    device.resume();
    refreshRetakes();
    refreshRooms();
    if (state.username) feed.load();
    sync.run(true);
    if (state.username && (state.syncError || !state.lastSync || Date.now() - state.lastSync > 15 * 60_000)) refresh();
  }

  function start() {
    setInterval(() => {
      if (!active()) return;
      renderToday();
      status();
      refreshRetakes();
      refreshRooms();
    }, 30_000);
    setInterval(() => { if (active() && state.username) refresh(); }, 30 * 60_000);
    setInterval(() => { if (active()) sync.run(true); }, 5 * 60_000);
    setInterval(() => { if (active()) updater.check(); }, 6 * 3600_000);
  }

  return { start, resume };
}
