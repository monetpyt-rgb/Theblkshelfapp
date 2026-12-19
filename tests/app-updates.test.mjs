import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";

function setup() {
  const document = Object.assign(new EventTarget(), { visibilityState: "visible" });
  const navigator = { onLine: true };
  const navigations = [];
  const window = Object.assign(new EventTarget(), {
    location: { href: "https://example.com/?bookId=book-a#details", replace: (url) => navigations.push(url) },
  });
  const state = { version: "release-a", ready: true, refreshes: 0, requests: [], offline: false, notices: [], statuses: [] };
  const timers = new Map();
  let id = 0;
  const exports = {};
  const source = readFileSync(new URL("../lib/app-updates.ts", import.meta.url), "utf8");
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports, require: () => ({ APP_RELEASE: "release-a" }), document, window, navigator, URL, Date, AbortController,
    setTimeout(fn, delay) { const handle = ++id; timers.set(handle, { fn, delay }); return handle; },
    clearTimeout(handle) { timers.delete(handle); },
    setInterval(fn, delay) { const handle = ++id; timers.set(handle, { fn, delay }); return handle; },
    clearInterval(handle) { timers.delete(handle); },
    async fetch(url, options) {
      state.requests.push({ url, options });
      if (state.offline) throw new TypeError("Network unavailable");
      return Response.json({ version: state.version });
    },
  });
  const stop = exports.watchAppUpdates({ canRefresh: () => state.ready, refreshContent: () => state.refreshes++, onAvailable: version => state.notices.push(version), onStatus: status => state.statuses.push(status) });
  return { document, navigator, window, state, timers, navigations, stop };
}

async function settle() { for (let i = 0; i < 12; i++) await Promise.resolve(); }
function reopen(app) {
  app.document.visibilityState = "hidden";
  app.document.dispatchEvent(new Event("visibilitychange"));
  app.document.visibilityState = "visible";
  app.document.dispatchEvent(new Event("visibilitychange"));
}

test("reopening refreshes data on the same release and loads a new published release without reinstalling", async () => {
  const app = setup();
  await settle();
  assert.equal(app.state.requests.length, 1);
  assert.equal(app.state.refreshes, 0);
  reopen(app); await settle();
  assert.equal(app.state.refreshes, 1);
  assert.equal(app.navigations.length, 0);
  app.state.version = "release-b";
  reopen(app); await settle();
  assert.equal(app.navigations.length, 1);
  const destination = new URL(app.navigations[0]);
  assert.equal(destination.searchParams.get("_app_release"), "release-b");
  assert.equal(destination.searchParams.get("bookId"), "book-a");
  assert.equal(destination.hash, "#details");
  assert.ok(app.state.requests.every(({ options }) => options.cache === "no-store"));
  app.stop();
  assert.equal(app.timers.size, 0);
});

test("account forms and reviews detect new releases immediately but defer automatic replacement until safe", async () => {
  const app = setup(); await settle();
  app.state.ready = false;
  app.state.version = "release-b";
  reopen(app); await settle();
  assert.equal(app.state.requests.length, 2);
  assert.equal(app.navigations.length, 0);
  assert.deepEqual(app.state.notices, ["release-b"]);
  app.state.ready = true;
  const retry = [...app.timers.entries()].find(([, timer]) => timer.delay === 1500);
  app.timers.delete(retry[0]); retry[1].fn(); await settle();
  assert.equal(app.navigations.length, 1);
  app.stop();
});

test("offline or failed checks keep the app open and reconnecting retries; cleanup stops future checks", async () => {
  const app = setup(); await settle();
  app.navigator.onLine = false;
  reopen(app); await settle();
  assert.equal(app.state.requests.length, 1);
  app.navigator.onLine = true;
  app.state.offline = true;
  app.window.dispatchEvent(new Event("online")); await settle();
  assert.equal(app.navigations.length, 0);
  app.state.offline = false;
  app.window.dispatchEvent(new Event("online")); await settle();
  assert.equal(app.state.refreshes, 1);
  app.stop();
  const count = app.state.requests.length;
  reopen(app); app.window.dispatchEvent(new Event("online")); await settle();
  assert.equal(app.state.requests.length, count);
});


test("foreground polling catches an update without reopening or changing tabs", async () => {
  const app=setup(); await settle();
  app.state.version="release-c";
  const poll=[...app.timers.values()].find(timer=>timer.delay===30000);
  assert.ok(poll);
  poll.fn(); await settle();
  assert.equal(app.navigations.length,1);
  assert.equal(new URL(app.navigations[0]).searchParams.get("_app_release"),"release-c");
  app.stop();
});

test("manual update makes a fresh navigation even if a form blocks automatic replacement", async () => {
  const app=setup(); await settle();
  app.state.ready=false;
  app.state.version="release-c";
  await app.stop.checkNow(); await settle();
  assert.deepEqual(app.state.statuses,["checking","available"]);
  assert.deepEqual(app.state.notices,["release-c"]);
  assert.equal(app.navigations.length,0);
  assert.equal(app.stop.applyUpdate(),true);
  const destination=new URL(app.navigations[0]);
  assert.equal(destination.searchParams.get("_app_release"),"release-c");
  assert.ok(destination.searchParams.get("_app_reload"));
  assert.equal(destination.searchParams.get("bookId"),"book-a");
  assert.equal(destination.hash,"#details");
  app.stop();
});

test("manual check reports current and offline instead of reloading or signing out", async () => {
  const app=setup(); await settle();
  await app.stop.checkNow();
  assert.deepEqual(app.state.statuses,["checking","current"]);
  app.navigator.onLine=false;
  await app.stop.checkNow();
  assert.equal(app.state.statuses.at(-1),"offline");
  assert.equal(app.navigations.length,0);
  app.stop();
});

test("an already attempted release does not create a reload loop", async () => {
  const app=setup(); await settle();
  app.window.location.href="https://example.com/?_app_release=release-b";
  app.state.version="release-b";
  app.window.dispatchEvent(new Event("focus")); await settle();
  assert.equal(app.navigations.length,0);
  assert.deepEqual(app.state.notices,["release-b"]);
  assert.equal(app.stop.applyUpdate(),true);
  assert.ok(new URL(app.navigations[0]).searchParams.get("_app_reload"));
  app.stop();
});
