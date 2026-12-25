/** Состояние ленты и отметка прочтения. Данные разных аккаунтов не смешиваются. */
export function notificationsPresenter({ view, store, account, visible }) {
  let log = {}, lastRead = 0, filter = "all", revision = 0;

  function render() {
    const events = log.events || [];
    const latest = events[0]?.time || 0;
    if (visible() && latest > lastRead) {
      lastRead = latest;
      store.markRead(latest);
    }
    view.unread(latest > lastRead);
    if (visible()) view.show({
      filter, checked: log.checked || {},
      selected: events.filter((event) => filter === "all" || event.source === filter),
    });
  }

  async function load() {
    const request = ++revision;
    const owner = account();
    const saved = await store.read(owner);
    if (request !== revision || account() !== owner) return;
    log = saved.log;
    lastRead = Math.max(lastRead, saved.read);
    render();
  }

  function clear() {
    revision++;
    filter = "all";
    log = {};
    lastRead = 0;
    view.unread(false);
    view.clear();
    return store.markRead(0);
  }

  view.onFilter((source) => { filter = source; render(); });
  return { load, clear, render, showAll() { filter = "all"; render(); } };
}
