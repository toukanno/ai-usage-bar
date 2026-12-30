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
