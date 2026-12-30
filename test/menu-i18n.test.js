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
  // API経路の項目もパーサ経路と同じ labelKey を持つ。
  for (const key of ["label.currentSession", "label.allModels", "label.sonnetOnly"]) {
    assert.ok(main.includes(`labelKey: "${key}"`), key);
  }
  assert.ok(!main.includes("Resets: ${"), "no hardcoded reset label");
});
