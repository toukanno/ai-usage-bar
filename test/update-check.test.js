"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const enJson = require("../src/i18n/en.json");
const jaJson = require("../src/i18n/ja.json");
const { locales, setLanguage, t } = require("../src/i18n");

test("manual update check is reachable from the tray menu (#201)", () => {
  setLanguage("ja");
  assert.equal(t("menu.checkForUpdates"), "アップデートを確認...");
  assert.equal(t("update.upToDate", { version: "1.2.3" }), "最新バージョンです (1.2.3)。");
  setLanguage("en");
  assert.equal(t("menu.checkForUpdates"), "Check for updates...");
  assert.equal(t("update.available", { version: "1.2.4" }),
    "A new version (1.2.4) is available and will be downloaded.");
  assert.deepEqual(locales.en, enJson);
  assert.deepEqual(locales.ja, jaJson);
  const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
  assert.ok(main.includes('label: t("menu.checkForUpdates")'));
  assert.ok(main.includes("click: () => checkForUpdatesManually()"));
  assert.ok(main.includes("await autoUpdater.checkForUpdates()"));
  // 二重実行と開発ビルドでの誤動作を防ぐ。
  assert.ok(main.includes("if (isCheckingForUpdates)"));
  assert.ok(main.includes('t("update.devUnavailable")'));
});

test("update check retries periodically and shows target version (#202/#205)", () => {
  const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
  // 起動時＋6時間ごとの定期確認で、一時障害後も再試行される。
  assert.ok(main.includes("const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;"));
  assert.ok(main.includes("setInterval(runUpdateCheck, UPDATE_CHECK_INTERVAL_MS)"));
  assert.ok(main.includes("runUpdateCheck();"));
  // 失敗しても例外で落ちず、現行版のまま継続する。
  assert.ok(main.includes('log("warn", "Auto-update check failed"'));
  assert.ok(main.includes('autoUpdater.on("error"'));
  // 検出時は対象バージョンがログと手動確認ダイアログの両方で分かる。
  assert.ok(main.includes('log("info", "Update available:", info.version)'));
  assert.ok(main.includes('t("update.available", { version })'));
});
