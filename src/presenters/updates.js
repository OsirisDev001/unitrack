/** У проверки и установки общий флаг, чтобы повторное нажатие не меняло активный релиз. */
export function updatesPresenter({ api, view, openRelease, android }) {
  let release, busy = false;

  async function check(manual = false) {
    if (!api.checkUpdate || busy) return;
    busy = true;
    view.busy(true);
    if (manual) view.message("Проверяю…");
    try {
      release = await api.checkUpdate();
      view.release(release, manual);
    } catch (error) {
      if (manual) view.message(String(error));
    } finally {
      busy = false;
      view.busy(false);
    }
  }

  async function install() {
    if (busy || !release?.available) return;
    if (!release.asset) return openRelease(release.page);
    busy = true;
    view.busy(true);
    view.message(android ? "Подготавливаю APK. Если Android запросит разрешение, вернись после выбора."
      : "Скачиваю установщик. Приложение перезапустится само.");
    try {
      await api.installUpdate(release.asset);
      if (android) view.message("Подтверди установку в окне Android. Если закрыл его, нажми «Обновить» ещё раз.");
    } catch (error) {
      view.message(String(error));
      view.fallback();
    } finally {
      busy = false;
      view.busy(false);
    }
  }

  view.bind({
    check: () => check(true),
    install,
    fallback: () => { if (!busy && release?.available) openRelease(release.page); },
  });
  async function init() {
    if (!api.version) return view.version("демо");
    try { view.version(`версия ${await api.version()}`); } catch {}
    setTimeout(() => check(), 4000);
  }

  return { check, install, init };
}
