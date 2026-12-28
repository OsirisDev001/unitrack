import { loadCache } from "../models/cache.js";

export function sessionPresenter({ view, api, state, store, calendar, journals, feed, device, updates, rooms, progress, renderAll, navigation, toast }) {

  async function clear() {
    updates.stop();
    rooms.cancel();
    progress.reset();
    state.username = null;
    await device.clear().catch(() => {});
    await Promise.all([feed.clear(), store.saveSettings(), store.clearAccount()]);
    device.render();
    view.reset();
    view.home();
    navigation.show("today");
  }

  async function logout() {
    await clear();
    await api.logout();
    view.login();
  }

  async function setup() {
    device.render();
    await device.setup().catch((err) => toast(String(err)));
  }

  async function login(username, password) {
    await api.login(username, password);
    if (state.username && state.username !== username) await clear();
    state.username = username;
    await setup();
    await feed.load();
    view.showApp();
    renderAll();
    updates.refresh();
  }

  async function restore() {
    state.username = await api.savedUsername();
    await setup();
    navigation.show("today");
    if (!state.username) return view.login();
    view.showApp();
    await Promise.all([loadCache(api, state, calendar, journals), feed.load().catch(() => {})]);
    renderAll();
    view.ready();
    updates.refresh();
  }

  view.bindLogin(login, logout);

  return { restore };
}
