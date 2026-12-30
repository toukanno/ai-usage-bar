const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const {
  createDefaultSettings,
  sanitizeRefreshInterval,
  normalizeSettings,
  loadSettingsFromFile,
  saveSettingsToFile,
} = require("../src/settings");

const options = { supportedLanguages: ["ja", "en"], defaultLanguage: "ja" };

test("defaults: 5分間隔・起動時ログイン有効・weekly (#170)", () => {
  assert.deepEqual(createDefaultSettings("ja"), {
    trayMode: "weekly",
    refreshIntervalMinutes: 5,
    launchAtLogin: true,
    language: "ja",
  });
  assert.deepEqual(normalizeSettings(undefined, options), createDefaultSettings("ja"));
  assert.deepEqual(normalizeSettings(null, options), createDefaultSettings("ja"));
});

test("non-numeric refresh interval falls back to default (#173)", () => {
  for (const bad of ["abc", "", "  ", null, undefined, true, {}, [], NaN, Infinity]) {
    assert.equal(sanitizeRefreshInterval(bad), 5, String(bad));
  }
  assert.equal(normalizeSettings({ refreshIntervalMinutes: "abc" }, options).refreshIntervalMinutes, 5);
});

test("refresh interval is rounded and clamped to 1-60", () => {
  assert.equal(sanitizeRefreshInterval(0), 1);
  assert.equal(sanitizeRefreshInterval(-10), 1);
  assert.equal(sanitizeRefreshInterval(999), 60);
  assert.equal(sanitizeRefreshInterval(7.6), 8);
  assert.equal(sanitizeRefreshInterval("15"), 15);
});

test("invalid JSON / missing file recovers to defaults (#174)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aub-settings-"));
  try {
    const broken = path.join(dir, "settings.json");
    fs.writeFileSync(broken, "{not json,,,");
    assert.deepEqual(loadSettingsFromFile(broken, options), createDefaultSettings("ja"));
    assert.deepEqual(
      loadSettingsFromFile(path.join(dir, "missing.json"), options),
      createDefaultSettings("ja"),
    );
    const arrayJson = path.join(dir, "array.json");
    fs.writeFileSync(arrayJson, "[1,2,3]");
    assert.deepEqual(loadSettingsFromFile(arrayJson, options), createDefaultSettings("ja"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("valid settings are preserved, unknown values normalized", () => {
  assert.deepEqual(
    normalizeSettings(
      { trayMode: "session", refreshIntervalMinutes: 10, launchAtLogin: false, language: "en" },
      options,
    ),
    { trayMode: "session", refreshIntervalMinutes: 10, launchAtLogin: false, language: "en" },
  );
  assert.deepEqual(
    normalizeSettings(
      { trayMode: "bogus", refreshIntervalMinutes: 10, launchAtLogin: "yes", language: "fr" },
      options,
    ),
    { trayMode: "weekly", refreshIntervalMinutes: 10, launchAtLogin: true, language: "ja" },
  );
});

test("interrupted save keeps previous settings file intact (#176)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aub-settings-"));
  try {
    const file = path.join(dir, "settings.json");
    saveSettingsToFile(file, { trayMode: "session", refreshIntervalMinutes: 10, launchAtLogin: false, language: "en" });
    // 保存途中で終了した状態を再現: 一時ファイルだけ残り本体は旧内容。
    fs.writeFileSync(`${file}.${process.pid}.tmp`, "{partial");
    assert.equal(loadSettingsFromFile(file, options).trayMode, "session");
    saveSettingsToFile(file, createDefaultSettings("ja"));
    assert.deepEqual(loadSettingsFromFile(file, options), createDefaultSettings("ja"));
    assert.equal(fs.existsSync(`${file}.${process.pid}.tmp`), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("unwritable settings path throws so UI can notify (#175)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aub-settings-"));
  try {
    const blocker = path.join(dir, "blocker");
    fs.writeFileSync(blocker, "file, not a directory");
    assert.throws(() => saveSettingsToFile(path.join(blocker, "settings.json"), createDefaultSettings("ja")));
    const renderer = fs.readFileSync(path.join(__dirname, "..", "src", "renderer", "renderer.js"), "utf8");
    assert.ok(renderer.includes('settingsError.textContent = t("settingsError")'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("legacy settings with missing/extra fields load compatibly (#177)", () => {
  assert.deepEqual(normalizeSettings({ trayMode: "session" }, options),
    { trayMode: "session", refreshIntervalMinutes: 5, launchAtLogin: true, language: "ja" });
  assert.deepEqual(
    normalizeSettings({ refreshIntervalMinutes: "15", removedLegacyKey: true, language: "en" }, options),
    { trayMode: "weekly", refreshIntervalMinutes: 15, launchAtLogin: true, language: "en" });
});
