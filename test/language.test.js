"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { resolveDefaultLanguage, SUPPORTED_LANGUAGES } = require("../src/i18n");
const { loadSettingsFromFile, normalizeSettings } = require("../src/settings");

test("default language follows the system language (#187)", () => {
  assert.equal(resolveDefaultLanguage("ja-JP"), "ja");
  assert.equal(resolveDefaultLanguage("ja"), "ja");
  assert.equal(resolveDefaultLanguage("en-US"), "en");
  // 日本語・英語以外は英語へフォールバックする。
  assert.equal(resolveDefaultLanguage("fr-FR"), "en");
  assert.equal(resolveDefaultLanguage("zh-Hans-CN"), "en");
  assert.equal(resolveDefaultLanguage(["de-DE", "ja-JP"]), "en");
  // 取得できない場合は従来の既定 (ja) を維持する。
  assert.equal(resolveDefaultLanguage(""), "ja");
  assert.equal(resolveDefaultLanguage(null), "ja");
  assert.equal(resolveDefaultLanguage(undefined), "ja");
});

test("selected language is kept across restarts (#189)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aub-lang-"));
  const settingsPath = path.join(dir, "settings.json");
  try {
    fs.writeFileSync(settingsPath, JSON.stringify({ language: "en" }));
    const options = { supportedLanguages: SUPPORTED_LANGUAGES, defaultLanguage: "ja" };
    // 再起動相当: ファイルから読み直しても選択言語が残る。
    assert.equal(loadSettingsFromFile(settingsPath, options).language, "en");
    // 保存済み言語はシステム既定より優先される。
    assert.equal(normalizeSettings({ language: "ja" },
      { supportedLanguages: SUPPORTED_LANGUAGES, defaultLanguage: "en" }).language, "ja");
    // 対応外・欠落はシステム既定へ戻る。
    assert.equal(normalizeSettings({ language: "fr" },
      { supportedLanguages: SUPPORTED_LANGUAGES, defaultLanguage: "en" }).language, "en");
    assert.equal(normalizeSettings({},
      { supportedLanguages: SUPPORTED_LANGUAGES, defaultLanguage: "en" }).language, "en");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
  assert.ok(main.includes("resolveDefaultLanguage(detectSystemLanguage())"));
  assert.ok(main.includes('updateSettings({ language: lang })'));
});
