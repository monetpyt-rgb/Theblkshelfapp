import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { localModule } from "./module-loader.mjs";

test("signup confirmation can be resent without signing in, changing a password, or creating another account", async () => {
  const source = readFileSync(new URL("../lib/reader-auth.ts", import.meta.url), "utf8").replace('"./supabase-config"', JSON.stringify(localModule("lib/supabase-config.ts")));
  const javascript = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const auth = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`);
  const originalFetch = globalThis.fetch;
  const originalSetTimeout = globalThis.setTimeout;
  const calls = [];
  let rateLimited = false;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: new URL(url), ...init, body: JSON.parse(init.body) });
    if (rateLimited) return Response.json({ msg: "Please wait before requesting another email." }, { status: 429 });
    return Response.json({});
  };
  try {
    const redirect = "https://example.com";
    assert.equal(await auth.createReaderAccount("Reader", "reader@example.com", "test-password", redirect), null);
    await auth.resendReaderConfirmation(" reader@example.com ", redirect);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].url.pathname, "/auth/v1/signup");
    assert.equal(calls[1].url.pathname, "/auth/v1/resend");
    assert.equal(calls[1].url.searchParams.get("redirect_to"), redirect);
    assert.equal(calls[1].method, "POST");
    assert.deepEqual(calls[1].body, { type: "signup", email: "reader@example.com" });
    assert.equal(calls[1].headers["Content-Type"], "application/json");
    assert.ok(calls[1].headers.apikey);
    // Resending must never send a password, request a session, or use an admin token.
    assert.equal(calls[1].headers.Authorization, undefined);
    for (const email of ["", "no-at-symbol", "reader@", "reader @example.com"]) {
      await assert.rejects(auth.resendReaderConfirmation(email, redirect), /Enter the email address/);
    }
    assert.equal(calls.length, 2);
    rateLimited = true;
    await assert.rejects(auth.resendReaderConfirmation("reader@example.com", redirect), /Please wait/);
    assert.equal(calls.length, 3);
    assert.ok(calls.slice(1).every((call) => call.url.pathname === "/auth/v1/resend"));
    globalThis.fetch = async () => Response.json({ code: "email_address_not_authorized", message: "Email address not authorized" }, { status: 403 });
    await assert.rejects(auth.resendReaderConfirmation("reader@example.com", redirect), /isn't configured/);
    globalThis.fetch = async () => Response.json({ code: "over_email_send_rate_limit", message: "Email rate limit exceeded" }, { status: 429 });
    await assert.rejects(auth.resendReaderConfirmation("reader@example.com", redirect), /sending limit/);
    globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
    await assert.rejects(auth.resendReaderConfirmation("reader@example.com", redirect), /Couldn't connect/);
    // A stalled provider must release the UI's sending state with a useful error.
    globalThis.setTimeout = (callback) => originalSetTimeout(callback, 1);
    globalThis.fetch = (_url, init) => new Promise((_resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    });
    await assert.rejects(auth.resendReaderConfirmation("reader@example.com", redirect), /taking too long/);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.setTimeout = originalSetTimeout;
  }
});

function browser(url, saved = null) {
  const location = new URL(url);
  const entries = new Map(saved ? [["the-blk-shelf-reader-session", JSON.stringify(saved)]] : []);
  const replacements = [];
  return {
    location,
    history: {
      state: { reader: true },
      replaceState(state, _title, path) {
        replacements.push({ state, path });
        location.href = new URL(path, location).href;
      },
    },
    localStorage: {
      getItem: key => entries.get(key) || null,
      setItem: (key, value) => entries.set(key, value),
      removeItem: key => entries.delete(key),
    },
    entries,
    replacements,
  };
}

function loadAuth() {
  return import(localModule("lib/reader-auth.ts"));
}

const reader = { id: "reader-from-supabase", email: "reader@example.com", user_metadata: { display_name: "Reader" } };
const savedReader = () => ({ access_token: "saved-access", refresh_token: "saved-refresh", expires_at: Date.now() + 3600_000, user: reader });

test("confirmation links sign in with the verified reader and remove credentials, even with concurrent initialization", async () => {
  const auth = await loadAuth();
  const oldFetch = globalThis.fetch;
  const oldWindow = globalThis.window;
  const current = browser("https://app.example.com/?bookId=book-1#access_token=email-access&refresh_token=email-refresh&expires_in=3600&type=signup&user_id=untrusted");
  globalThis.window = current;
  let calls = 0;
  globalThis.fetch = async (url, init) => {
    calls++;
    assert.equal(new URL(url).pathname, "/auth/v1/user");
    assert.equal(init.headers.Authorization, "Bearer email-access");
    assert.equal(current.location.hash, "", "Remove tokens before checking the account.");
    await new Promise(resolve => setImmediate(resolve));
    return Response.json(reader);
  };
  try {
    const [first, second] = await Promise.all([auth.restoreReaderSession(), auth.restoreReaderSession()]);
    assert.equal(calls, 1);
    assert.deepEqual(first, second);
    assert.equal(first.user.id, reader.id);
    assert.equal(first.access_token, "email-access");
    assert.equal(first.refresh_token, "email-refresh");
    assert.equal(current.location.search, "?bookId=book-1");
    assert.equal(current.replacements.length, 1);
    assert.equal(JSON.parse(current.entries.get("the-blk-shelf-reader-session")).user.id, reader.id);
    // Subsequent visits restore the signed-in account without a password.
    globalThis.fetch = async () => Response.json(reader);
    assert.equal((await auth.restoreReaderSession()).user.id, reader.id);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldWindow === undefined) delete globalThis.window;
    else globalThis.window = oldWindow;
  }
});

test("expired, incomplete and rejected confirmation links never start an unverified session", async () => {
  const auth = await loadAuth();
  const oldFetch = globalThis.fetch;
  const oldWindow = globalThis.window;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ message: "Invalid token" }, { status: 401 }); };
  try {
    for (const [hash, message] of [
      ["#error=access_denied&error_code=otp_expired&error_description=Expired", /latest link/],
      ["#access_token=only-one-token", /incomplete/],
      ["#access_token=rejected&refresh_token=untrusted", /Invalid token/],
    ]) {
      globalThis.window = browser(`https://app.example.com/${hash}`);
      await assert.rejects(auth.restoreReaderSession(), message);
      assert.equal(globalThis.window.location.hash, "");
      assert.equal(globalThis.window.entries.size, 0);
    }
    assert.equal(calls, 1);
    globalThis.window = browser("https://app.example.com/#my-shelf");
    assert.equal(await auth.restoreReaderSession(), null);
    assert.equal(globalThis.window.location.hash, "#my-shelf");
  } finally {
    globalThis.fetch = oldFetch;
    if (oldWindow === undefined) delete globalThis.window;
    else globalThis.window = oldWindow;
  }
});

test("temporary connection failures retain the reader login; concurrent renewal rotates a refresh token once", async () => {
  const auth = await loadAuth();
  const oldFetch = globalThis.fetch;
  const oldWindow = globalThis.window;
  globalThis.window = browser("https://app.example.com/", savedReader());
  try {
    for (const response of [
      async () => { throw new TypeError("Network unavailable"); },
      async () => Response.json({ message: "Try later" }, { status: 503 }),
      async () => Response.json({ message: "Rate limited" }, { status: 429 }),
    ]) {
      globalThis.fetch = response;
      await assert.rejects(auth.restoreReaderSession());
      assert.equal(JSON.parse(globalThis.window.entries.get("the-blk-shelf-reader-session")).refresh_token, "saved-refresh");
    }
    const expired = { ...savedReader(), expires_at: Date.now() - 1000 };
    globalThis.window = browser("https://app.example.com/", expired);
    let refreshes = 0;
    globalThis.fetch = async (url, init) => {
      assert.equal(new URL(url).searchParams.get("grant_type"), "refresh_token");
      assert.deepEqual(JSON.parse(init.body), { refresh_token: "saved-refresh" });
      refreshes++;
      await new Promise(resolve => setImmediate(resolve));
      return Response.json({ access_token: "renewed-access", refresh_token: "rotated-refresh", expires_in: 3600, user: reader });
    };
    const sessions = await Promise.all([auth.restoreReaderSession(), auth.restoreReaderSession()]);
    assert.equal(refreshes, 1);
    assert.ok(sessions.every(session => session.refresh_token === "rotated-refresh"));
    globalThis.fetch = async () => Response.json({ message: "Session revoked" }, { status: 401 });
    assert.equal(await auth.restoreReaderSession(), null);
    assert.equal(globalThis.window.entries.size, 0);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldWindow === undefined) delete globalThis.window;
    else globalThis.window = oldWindow;
  }
});

test("a reader database sync failure does not report a successful password login as failed", async () => {
  const source = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  const file = ts.createSourceFile("page.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let target;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === "finishSignIn") target = node.getText(file);
    ts.forEachChild(node, visit);
  }
  visit(file);
  assert.ok(target);
  const javascript = ts.transpileModule(target, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const state = {};
  const deps = {
    setReaderSession: value => state.session = value,
    setAuthReady: value => state.ready = value,
    pendingShelfAction: null,
    pendingAuthorAction: null,
    setPendingAuthorAction: () => {},
    setPendingShelfAction: () => {},
    setAuthDialogOpen: value => state.dialog = value,
    setAuthPassword: value => state.password = value,
    shelfRequest: async () => { throw new Error("Reader tables not configured"); },
    applyShelfData: () => assert.fail("No shelf data was returned"),
    toast: { error: message => state.notice = message, success: () => {} },
    persistAuthorFavorite: async () => {},
    persistShelfAction: async () => {},
  };
  const finishSignIn = Function(...Object.keys(deps), `${javascript}\nreturn finishSignIn;`)(...Object.values(deps));
  const session = savedReader();
  await finishSignIn(session);
  assert.equal(state.session, session);
  assert.equal(state.ready, true);
  assert.equal(state.dialog, false);
  assert.equal(state.password, "");
  assert.match(state.notice, /You're logged in/);
});

test("password recovery requests a reset email without sharing passwords or starting a session", async () => {
  const auth = await loadAuth();
  const oldFetch = globalThis.fetch;
  const oldWindow = globalThis.window;
  globalThis.window = browser("https://app.example.com/");
  let calls = 0;
  globalThis.fetch = async (url, init) => {
    calls++;
    assert.equal(new URL(url).pathname, "/auth/v1/recover");
    assert.equal(new URL(url).searchParams.get("redirect_to"), "https://app.example.com");
    assert.equal(init.method, "POST");
    assert.deepEqual(JSON.parse(init.body), { email: "reader@example.com" });
    assert.equal(init.headers.Authorization, undefined);
    return Response.json({});
  };
  try {
    await assert.rejects(auth.requestReaderPasswordReset("invalid", "https://app.example.com"), /Enter the email/);
    await auth.requestReaderPasswordReset(" reader@example.com ", "https://app.example.com");
    assert.equal(calls, 1);
    assert.equal(globalThis.window.entries.size, 0);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldWindow === undefined) delete globalThis.window;
    else globalThis.window = oldWindow;
  }
});

test("verified recovery is temporary, updates only the authenticated account, and clears the token", async () => {
  const auth = await loadAuth();
  const oldFetch = globalThis.fetch;
  const oldWindow = globalThis.window;
  const current = browser("https://app.example.com/#access_token=recovery-access&refresh_token=recovery-refresh&type=recovery&user_id=untrusted", savedReader());
  globalThis.window = current;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push([new URL(url).pathname, init.method || "GET"]);
    assert.equal(current.location.hash, "");
    assert.equal(init.headers.Authorization, "Bearer recovery-access");
    assert.equal(current.entries.size, 0);
    if (init.method === "PUT") assert.deepEqual(JSON.parse(init.body), {password:"new-password"});
    if (new URL(url).pathname === "/auth/v1/logout") assert.equal(new URL(url).searchParams.get("scope"), "local");
    return Response.json(reader);
  };
  try {
    const [session, duplicate] = await Promise.all([auth.restoreReaderSession(), auth.restoreReaderSession()]);
    assert.deepEqual(session, duplicate);
    assert.equal(session.recovery, true);
    assert.equal(session.user.id, reader.id);
    assert.equal(current.entries.size, 0);
    await assert.rejects(auth.resetReaderPassword(savedReader(), "new-password"), /expired/);
    await assert.rejects(auth.resetReaderPassword(session, "short"), /8 characters/);
    await assert.rejects(auth.resetReaderPassword({...session, expires_at: Date.now() - 1000}, "new-password"), /expired/);
    await auth.resetReaderPassword(session, "new-password");
    assert.deepEqual(calls, [["/auth/v1/user", "GET"], ["/auth/v1/user", "PUT"], ["/auth/v1/logout", "POST"]]);
    assert.equal(current.entries.size, 0);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldWindow === undefined) delete globalThis.window;
    else globalThis.window = oldWindow;
  }
});

test("invalid recovery links cannot establish an account session", async () => {
  const auth = await loadAuth();
  const oldFetch = globalThis.fetch;
  const oldWindow = globalThis.window;
  globalThis.fetch = async () => Response.json({message:"Invalid token"}, {status:401});
  try {
    for (const hash of ["#type=recovery&error_code=otp_expired", "#type=recovery&access_token=token", "#type=recovery&access_token=bad&refresh_token=bad"]) {
      globalThis.window = browser("https://app.example.com/" + hash);
      await assert.rejects(auth.restoreReaderSession());
      assert.equal(globalThis.window.entries.size, 0);
      assert.equal(globalThis.window.location.hash, "");
    }
  } finally {
    globalThis.fetch = oldFetch;
    if (oldWindow === undefined) delete globalThis.window;
    else globalThis.window = oldWindow;
  }
});
