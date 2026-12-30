const test = require("node:test");
const assert = require("node:assert/strict");
const enJson = require("../src/i18n/en.json");
const jaJson = require("../src/i18n/ja.json");
const { locales, setLanguage, t } = require("../src/i18n");

test("en.json and ja.json have the same keys and placeholders", () => {
  assert.deepEqual(Object.keys(jaJson).sort(), Object.keys(enJson).sort());
  for (const key of Object.keys(enJson)) {
    const placeholders = (text) => [...String(text).matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
    assert.deepEqual(placeholders(jaJson[key]), placeholders(enJson[key]), key);
    assert.notEqual(String(enJson[key]).trim(), "", key);
    assert.notEqual(String(jaJson[key]).trim(), "", key);
  }
});

test("main-process dictionaries match the renderer JSON dictionaries", () => {
  assert.deepEqual(locales.en, enJson);
  assert.deepEqual(locales.ja, jaJson);
});

test("t resolves interval and settings keys in both languages", () => {
  setLanguage("en");
  assert.equal(t("interval.60"), "60 min");
  assert.equal(t("interval.custom", { minutes: 45 }), "45 min");
  assert.equal(t("settingsError"), "Settings could not be saved.");
  setLanguage("ja");
  assert.equal(t("interval.60"), "60分");
  assert.equal(t("interval.custom", { minutes: 45 }), "45分");
  assert.equal(t("settingsError"), "設定を保存できませんでした。");
});
