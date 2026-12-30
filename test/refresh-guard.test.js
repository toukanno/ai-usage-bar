"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { shouldRefreshOnPopupOpen } = require("../src/refresh-guard");
const { formatTrayTitle } = require("../src/parsers");

const okState = (lastUpdatedAt) => ({
  isRefreshing: false, lastUpdatedAt,
  providers: { claude: { status: "ok" }, codex: { status: "ok" } },
});

test("ポップアップ繰り返し開閉で直近成功時は再取得しない (#142)", () => {
  const now = Date.parse("2026-12-31T00:00:30Z");
  assert.equal(shouldRefreshOnPopupOpen(okState("2026-12-31T00:00:20Z"), now), false);
  assert.equal(shouldRefreshOnPopupOpen(okState("2026-12-30T23:59:00Z"), now), true);
  assert.equal(shouldRefreshOnPopupOpen({ ...okState("2026-12-31T00:00:20Z"), isRefreshing: true }, now), false);
  const errored = okState("2026-12-31T00:00:20Z");
  errored.providers.codex = { status: "error" };
  assert.equal(shouldRefreshOnPopupOpen(errored, now), true);
  assert.equal(shouldRefreshOnPopupOpen(okState(null), now), true);
});

test("週間/セッション切替直後にメニューバー値が切り替わる (#159)", () => {
  const state = { providers: {
    claude: { status: "ok", items: [
      { id: "current-session", remainingPercent: 40 },
      { id: "weekly-all-models", remainingPercent: 80 },
    ] },
    codex: { status: "ok", items: [
      { id: "5-hour-limit", remainingPercent: 30 },
      { id: "weekly-limit", remainingPercent: 70 },
    ] },
  } };
  assert.equal(formatTrayTitle(state, "weekly"), "C:80% / O:70%");
  assert.equal(formatTrayTitle(state, "session"), "C:40% / O:30%");
});

test("取得途中の終了で再予約しないガードがある (#149)", () => {
  const main = fs.readFileSync(path.join(__dirname, "../src/main.js"), "utf8");
  assert.match(main, /isQuitting = true/);
  assert.match(main, /function scheduleRefresh\(\) \{\s+if \(isQuitting\)/);
});

test("両サービス未ログイン時はログイン導線が出る (#69)", () => {
  const renderer = fs.readFileSync(path.join(__dirname, "../src/renderer/renderer.js"), "utf8");
  assert.match(renderer, /empty\.needsAuth/);
  assert.match(renderer, /provider\.status === "needs-auth" \|\| provider\.status === "error"/);
});
