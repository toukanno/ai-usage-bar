const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { looksLikeAuthPage, looksLikeChallengePage, parseClaudeUsage, parseCodexUsage } = require("../src/parsers");
const { locales } = require("../src/i18n");

test("login redirect URLs are detected, lookalike paths are not (#121)", () => {
  assert.equal(looksLikeAuthPage("", "https://claude.ai/login"), true);
  assert.equal(looksLikeAuthPage("", "https://chatgpt.com/auth/login"), true);
  assert.equal(looksLikeAuthPage("", "https://accounts.google.com/signin"), true);
  assert.equal(looksLikeAuthPage("使用状況 残り 50%", "https://claude.ai/settings/usage?author=me"), false);
  assert.equal(looksLikeAuthPage("Page not found", "https://claude.ai/settings/usage"), false);
});

test("CAPTCHA / additional verification is distinguished from login (#122)", () => {
  assert.equal(looksLikeChallengePage("Verify you are human", "https://claude.ai/settings/usage"), true);
  assert.equal(looksLikeChallengePage("人間であることを確認してください", ""), true);
  assert.equal(looksLikeChallengePage("現在のセッション 50% 使用済み", "https://claude.ai/settings/usage"), false);
  assert.ok(locales.en["message.challengeRequired"] && locales.ja["message.challengeRequired"]);
  const main = fs.readFileSync(path.join(__dirname, "../src/main.js"), "utf8");
  assert.match(main, /looksLikeChallengePage\(snapshot\.text, snapshot\.url\)/);
  assert.match(fs.readFileSync(path.join(__dirname, "../src/reset-time.js"), "utf8"), /Number\.isNaN\(date\.getTime\(\)\)/);
});

test("duplicate Sonnet headings do not duplicate or mix weekly frames (#80)", () => {
  const items = parseClaudeUsage([
    "すべてのモデル", "40% 使用済み", "リセット: 月曜",
    "Claude Sonnet 4.5", "モデル紹介",
    "Sonnet のみ", "70% 使用済み", "リセット: 火曜",
  ].join("\n"));
  assert.deepEqual(items.map((i) => [i.id, i.remainingPercent]), [
    ["weekly-all-models", 60],
    ["weekly-sonnet", 30],
  ]);
});

test("Japanese-only Codex card titles still get a non-empty id", () => {
  const items = parseCodexUsage("モデル固有の制限\n残り 25%\nリセット: 明日");
  assert.equal(items.length, 1);
  assert.ok(items[0].id.length > 0);
  assert.equal(items[0].remainingPercent, 25);
});
