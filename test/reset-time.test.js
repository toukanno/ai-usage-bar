"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const { formatResetTime, formatRelativeReset, nextRefreshDelayMs } = require("../src/reset-time");

test("JST date crossing and ISO offsets convert to local time (#110/#113)", () => {
  // 2026-12-30T15:30Z = 2026-12-31 00:30 JST
  assert.equal(formatResetTime("2026-12-30T15:30:00Z", { timeZone: "Asia/Tokyo" }), "12/31 0:30");
  // 同じ絶対時刻を別オフセットで書いても同じ表示
  assert.equal(formatResetTime("2026-12-31T00:30:00+09:00", { timeZone: "Asia/Tokyo" }), "12/31 0:30");
  assert.equal(formatResetTime("2026-12-30T10:30:00-05:00", { timeZone: "Asia/Tokyo" }), "12/31 0:30");
});

test("overseas time zones show local time (#111)", () => {
  assert.equal(formatResetTime("2026-12-30T15:30:00Z", { timeZone: "America/Los_Angeles" }), "12/30 7:30");
  assert.equal(formatResetTime("2026-12-30T15:30:00Z", { timeZone: "Europe/London" }), "12/30 15:30");
});

test("DST transition day converts correctly (#112)", () => {
  // 2026-03-08 米国夏時間開始: 07:00Z = 03:00 EDT (02:00台は存在しない)
  assert.equal(formatResetTime("2026-03-08T06:30:00Z", { timeZone: "America/New_York" }), "3/8 1:30");
  assert.equal(formatResetTime("2026-03-08T07:30:00Z", { timeZone: "America/New_York" }), "3/8 3:30");
  // 終了日 2026-11-01: 06:30Z = 01:30 EST
  assert.equal(formatResetTime("2026-11-01T06:30:00Z", { timeZone: "America/New_York" }), "11/1 1:30");
});

test("invalid or missing reset times are null, per-service times stay separate (#116)", () => {
  assert.equal(formatResetTime(null), null);
  assert.equal(formatResetTime("not-a-date"), null);
  const claude = formatResetTime("2026-12-31T00:00:00Z", { timeZone: "Asia/Tokyo" });
  const codex = formatResetTime("2026-12-31T12:00:00Z", { timeZone: "Asia/Tokyo" });
  assert.equal(claude, "12/31 9:00");
  assert.equal(codex, "12/31 21:00");
});

test("refresh is expedited to just after the next reset (#114)", () => {
  const now = Date.parse("2026-12-30T00:00:00Z");
  const interval = 30 * 60 * 1000;
  // 10分後にリセット -> 10分+5秒後
  assert.equal(nextRefreshDelayMs(interval, ["2026-12-30T00:10:00Z"], now), 10 * 60 * 1000 + 5000);
  // 間隔より先のリセット・過去のリセット・不正値は間隔どおり
  assert.equal(nextRefreshDelayMs(interval, ["2026-12-30T02:00:00Z"], now), interval);
  assert.equal(nextRefreshDelayMs(interval, ["2026-12-29T23:00:00Z"], now), interval);
  assert.equal(nextRefreshDelayMs(interval, [null, "junk"], now), interval);
  // 複数枠では最も早い未来リセット
  assert.equal(
    nextRefreshDelayMs(interval, ["2026-12-30T00:20:00Z", "2026-12-30T00:05:00Z"], now),
    5 * 60 * 1000 + 5000,
  );
});

test("manual clock change does not shift the absolute reset display (#119)", () => {
  // 表示は絶対時刻 resetAt から毎回計算するため、時計変更の影響を受けない
  const iso = "2026-12-31T00:30:00+09:00";
  assert.equal(formatResetTime(iso, { timeZone: "Asia/Tokyo" }), "12/31 0:30");
  // 時計を進めてリセットを過ぎた状態でも再取得間隔は通常どおり（ループしない）
  const after = Date.parse("2026-12-31T01:00:00+09:00");
  assert.equal(nextRefreshDelayMs(30 * 60 * 1000, [iso], after), 30 * 60 * 1000);
});

test("日本語は午前/午後、英語はAM/PM付きで表示する (#117/#118)", () => {
  assert.equal(formatResetTime("2026-12-31T00:30:00+09:00", { timeZone: "Asia/Tokyo", language: "ja" }), "12/31 午前12:30");
  assert.equal(formatResetTime("2026-12-31T13:05:00+09:00", { timeZone: "Asia/Tokyo", language: "ja" }), "12/31 午後1:05");
  assert.equal(formatResetTime("2026-12-31T00:30:00+09:00", { timeZone: "Asia/Tokyo", language: "en" }), "12/31 12:30 AM");
  assert.equal(formatResetTime("2026-12-31T13:05:00+09:00", { timeZone: "Asia/Tokyo", language: "en" }), "12/31 1:05 PM");
  assert.equal(formatResetTime("2026-12-31T12:00:00+09:00", { timeZone: "Asia/Tokyo", language: "ja" }), "12/31 午後12:00");
});

test("相対表記は未来のみ日/時間/分で返す (#118)", () => {
  const now = Date.parse("2026-12-31T00:00:00Z");
  assert.equal(formatRelativeReset("2026-12-31T00:45:00Z", now, "en"), "in 45m");
  assert.equal(formatRelativeReset("2026-12-31T02:30:00Z", now, "en"), "in 2h 30m");
  assert.equal(formatRelativeReset("2027-01-02T03:00:00Z", now, "ja"), "あと2日3時間");
  assert.equal(formatRelativeReset("2026-12-30T23:00:00Z", now, "en"), null);
  assert.equal(formatRelativeReset("bad", now, "en"), null);
});
