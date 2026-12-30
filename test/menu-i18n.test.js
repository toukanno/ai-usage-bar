"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const enJson = require("../src/i18n/en.json");
const jaJson = require("../src/i18n/ja.json");
const { locales, setLanguage, t } = require("../src/i18n");

test("context menu labels follow the selected language (#184)", () => {
  setLanguage("en");
  assert.equal(t("menu.refreshNow"), "Refresh now");
  assert.equal(t("menu.openLogFile"), "Open log file");
  assert.equal(t("quit"), "Quit");
  setLanguage("ja");
  assert.equal(t("menu.refreshNow"), "今すぐ更新");
  assert.equal(t("menu.openLogFile"), "ログファイルを開く");
  assert.equal(t("quit"), "終了");
  assert.deepEqual(locales.en, enJson);
  assert.deepEqual(locales.ja, jaJson);
  const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
  assert.ok(main.includes('label: t("menu.refreshNow")'));
  assert.ok(main.includes('label: t("menu.openLogFile")'));
  assert.ok(main.includes('label: t("quit")'));
});

test("web content is isolated from settings operations (#219)", () => {
  const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
  const prefs = [...main.matchAll(/webPreferences: \{([^}]*)\}/gs)].map((m) => m[1]);
  assert.ok(prefs.length >= 2, `webPreferences blocks: ${prefs.length}`);
  for (const block of prefs) {
    assert.ok(/contextIsolation: true/.test(block), block);
    assert.ok(/nodeIntegration: false/.test(block), block);
    assert.ok(/sandbox: true/.test(block), block);
  }
  // 外部ページ用ウィンドウには preload を渡さない。
  const hidden = prefs.find((b) => b.includes("partition:"));
  assert.ok(hidden && !/preload\s*:/.test(hidden), hidden);
});

test("reset and used-percent labels are translated (#185)", () => {
  setLanguage("en");
  assert.equal(t("label.resets", { time: "1/2 3:04" }), "Resets: 1/2 3:04");
  assert.equal(t("label.percentUsed", { value: 42 }), "42% used");
  setLanguage("ja");
  assert.equal(t("label.resets", { time: "1/2 3:04" }), "リセット: 1/2 3:04");
  assert.equal(t("label.percentUsed", { value: 42 }), "42% 使用済み");
  assert.deepEqual(locales.en, enJson);
  assert.deepEqual(locales.ja, jaJson);
  const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
  const claudeUsage = fs.readFileSync(path.join(__dirname, "..", "src", "claude-usage.js"), "utf8");
  // API経路の項目もパーサ経路と同じ labelKey を持つ。
  for (const key of ["label.currentSession", "label.allModels", "label.sonnetOnly"]) {
    assert.ok(claudeUsage.includes(`labelKey: "${key}"`), key);
  }
  assert.ok(!main.includes("Resets: ${"), "no hardcoded reset label");
});

test("provider messages follow the selected language (#182/#183/#188)", () => {
  setLanguage("ja");
  assert.equal(t("message.refreshingManual"), "更新中...");
  assert.equal(t("message.needsLogin", { provider: "Claude" }), "Claude のログインが必要です");
  assert.equal(t("message.chromeAuthFailed", { provider: "Codex" }),
    "Chrome のセッションで Codex を認証できませんでした。再度ログインしてください。");
  setLanguage("en");
  assert.equal(t("message.refreshingManual"), "Refreshing...");
  assert.equal(t("message.needsLogin", { provider: "Claude" }), "Claude needs login");
  assert.deepEqual(locales.en, enJson);
  assert.deepEqual(locales.ja, jaJson);
  const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
  assert.ok(!main.includes("needs login`"), "no hardcoded needs-login message");
  assert.ok(!main.includes('"Refreshing..."'), "no hardcoded refreshing message");
  assert.ok(main.includes('messageKey: "message.needsLogin"'));
  assert.ok(fs.readFileSync(path.join(__dirname, "..", "src", "claude-usage.js"), "utf8").includes("resetAt: data.resets_at"));
  const renderer = fs.readFileSync(
    path.join(__dirname, "..", "src", "renderer", "renderer.js"), "utf8");
  // 言語切替・ポップアップ再表示時に、生成済み文言ではなくキーから描画する。
  assert.ok(renderer.includes("provider.messageKey ? t(provider.messageKey"));
  assert.ok(renderer.includes("state.settings?.language"));
  assert.ok(renderer.includes('t("label.resets", { time })'));
});
