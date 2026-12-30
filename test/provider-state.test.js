"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { resolveProviderItems, nextLastSuccessAt } = require("../src/provider-state");

const prev = [{ label: "Weekly", remainingPercent: 42 }];

test("failed refresh keeps previous items for tray and card (#146)", () => {
  assert.equal(resolveProviderItems(prev, { status: "error", items: [] }), prev);
  assert.equal(resolveProviderItems(prev, { status: "needs-auth", items: [] }), prev);
  assert.equal(resolveProviderItems(prev, null), prev);
  assert.deepEqual(resolveProviderItems(undefined, null), []);
});

test("successful refresh replaces items and stamps last success (#147)", () => {
  const next = [{ label: "Weekly", remainingPercent: 40 }];
  assert.equal(resolveProviderItems(prev, { status: "ok", items: next }), next);
  assert.equal(nextLastSuccessAt("2026-12-30T00:00:00Z", { status: "ok" }, "2026-12-30T01:00:00Z"),
    "2026-12-30T01:00:00Z");
  assert.equal(nextLastSuccessAt("2026-12-30T00:00:00Z", { status: "error" }, "2026-12-30T01:00:00Z"),
    "2026-12-30T00:00:00Z");
  assert.equal(nextLastSuccessAt(null, null, "2026-12-30T01:00:00Z"), null);
});

test("manual and scheduled refresh share one in-flight guard (#140/#141)", () => {
  const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
  assert.ok(main.includes("if (state.isRefreshing)"));
  assert.ok(main.includes('ipcMain.handle("refresh-all", () => refreshAll(true))'));
  assert.ok(main.includes("refreshAll(false)"));
  const renderer = fs.readFileSync(path.join(__dirname, "..", "src", "renderer", "renderer.js"), "utf8");
  assert.ok(renderer.includes("refreshButton.disabled = !!state.isRefreshing"));
  assert.ok(renderer.includes("provider.lastSuccessAt"));
});

const { formatTrayTitle } = require("../src/parsers");
const { selectCookieProfile } = require("../src/chrome-profile");
const { locales } = require("../src/i18n");

test("org/workspace switch replaces old values on success (#88/#99)", () => {
  const oldItems = [{ id: "weekly-all-models", remainingPercent: 10 }];
  const newItems = [{ id: "weekly-all-models", remainingPercent: 90 }];
  assert.equal(resolveProviderItems(oldItems, { status: "ok", items: newItems }), newItems);
});

test("one side expired: tray hides it, other side still shows (#120/#129)", () => {
  const state = { providers: {
    claude: { status: "needs-auth", items: [{ id: "weekly-all-models", remainingPercent: 42 }] },
    codex: { status: "ok", items: [{ id: "weekly-limit", remainingPercent: 61 }] },
  } };
  // 過去値はカードに最終成功時刻付きで残るが、トレイには出さない
  assert.equal(formatTrayTitle(state), "C:-- / O:61%");
});

test("re-login recovers without restart: cookies re-imported each attempt (#125)", () => {
  const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
  assert.ok(main.includes("lastCookieResult = await importChromeCookies(provider);"));
  assert.ok(main.includes('ipcMain.handle("refresh-all", () => refreshAll(true))'));
  // 認証切れ→成功で items と lastSuccessAt が新しい値へ置き換わる
  const next = [{ id: "weekly-limit", remainingPercent: 77 }];
  assert.equal(resolveProviderItems(prev, { status: "ok", items: next }), next);
});

test("multiple Chrome profiles: deterministic selection (#126)", () => {
  const mk = (profilePath, n) => ({ profilePath, cookies: Array(n).fill({}) });
  assert.equal(selectCookieProfile([]), null);
  assert.equal(selectCookieProfile([mk("/Chrome/Profile 1", 5), mk("/Chrome/Default", 3)]).profilePath,
    "/Chrome/Profile 1");
  // 同数なら Default 優先、次にパス順（列挙順に依存しない）
  assert.equal(selectCookieProfile([mk("/Chrome/Profile 2", 3), mk("/Chrome/Default", 3)]).profilePath,
    "/Chrome/Default");
  assert.equal(selectCookieProfile([mk("/Chrome/Profile 2", 3), mk("/Chrome/Profile 1", 3)]).profilePath,
    "/Chrome/Profile 1");
});

test("guest and other Chromium browsers are called out in guidance (#127/#128)", () => {
  assert.match(locales.en["message.loginInChromeThenRefresh"], /guest/i);
  assert.match(locales.en["message.loginInChromeThenRefresh"], /Chromium/);
  assert.match(locales.ja["message.loginInChromeThenRefresh"], /ゲスト/);
  assert.match(locales.ja["message.loginInChromeThenRefresh"], /Chromium/);
});
