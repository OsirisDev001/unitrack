import test from "node:test";
import assert from "node:assert/strict";
import { syncPresenter } from "../src/presenters/sync.js";

function phone(saved) {
  const calls = [];
  let actions, latest;
  const api = {
    syncInfo: async () => ({ role: "client" }),
    load: async () => saved,
    save: async (key, value) => { assert.equal(key, "sync"); saved = value; },
    syncNow: async (addr, pin) => {
      calls.push({ addr, pin });
      if (pin !== "012345") throw new Error("Неверный код");
      return { address: "192.168.1.23:47321" };
    },
  };
  const sync = syncPresenter({
    api, view: { bind(a) { actions = a; }, show(s) { latest = structuredClone(s); } },
    store: { async reloadShared() {} }, renderAll() {}, scheduleReminders() {},
  });
  return { sync, api, actions, calls, state: () => latest, saved: () => saved };
}

test("После перезапуска телефон использует сохранённый код, даже если сеть недоступна", async () => {
  const first = phone();
  await first.sync.init();
  await first.actions.submit("012345");
  const saved = first.saved();
  const next = phone(saved);
  const online = next.api.syncNow;
  next.api.syncNow = async () => { throw new Error("Нет сети"); };
  await next.sync.init();
  await new Promise(setImmediate);
  assert.equal(next.state().cfg.pin, "012345");
  assert.ok(next.state().cfg.last);
  assert.equal(next.saved(), saved);
  next.api.syncNow = online;
  await next.actions.submit();
  assert.deepEqual(next.calls, [{ addr: "192.168.1.23:47321", pin: "012345" }]);
  assert.equal(next.state().status, "");
});

test("Ошибка нового кода и ошибка записи не затирают привязку", async () => {
  const app = phone();
  await app.sync.init();
  await app.actions.submit("012345");
  const original = app.saved();
  app.actions.edit(true);
  await app.actions.submit("111111");
  assert.equal(app.saved(), original);
  assert.equal(app.calls.at(-1).addr, null);
  assert.match(app.state().status, /Неверный код/);
  app.api.syncNow = async () => ({ address: "192.168.1.45:47321" });
  app.api.save = async () => { throw new Error("Нет места"); };
  await app.actions.submit("222222");
  assert.match(app.state().status, /сохранить/);
  assert.equal(app.state().cfg.pin, "012345");
  assert.equal(app.saved(), original);
});

test("Отключение автообмена сохраняет привязку и ручную синхронизацию", async () => {
  const app = phone();
  await app.sync.init();
  await app.actions.submit("012345");
  await app.actions.auto(false);
  const reopened = phone(app.saved());
  await reopened.sync.init();
  await reopened.sync.run(true);
  assert.equal(reopened.calls.length, 0);
  await reopened.actions.submit();
  assert.equal(reopened.calls[0].pin, "012345");
  assert.equal(JSON.parse(reopened.saved()).auto, false);
});
