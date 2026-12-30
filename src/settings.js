const fs = require("fs");

// 設定の既定値と正規化（Electron非依存の純粋ロジック）。
// 不正な設定ファイル（非数値の更新間隔・壊れたJSON等）でも既定値へ復旧する。
function createDefaultSettings(defaultLanguage) {
  return {
    trayMode: "weekly",
    refreshIntervalMinutes: 5,
    launchAtLogin: true,
    language: defaultLanguage,
  };
}

function sanitizeRefreshInterval(value, defaultMinutes = 5) {
  const parsed = typeof value === "number" || (typeof value === "string" && value.trim())
    ? Number(value)
    : NaN;
  if (!Number.isFinite(parsed)) {
    return defaultMinutes;
  }
  return Math.min(60, Math.max(1, Math.round(parsed)));
}

function normalizeSettings(raw, { supportedLanguages = [], defaultLanguage } = {}) {
  const defaults = createDefaultSettings(defaultLanguage);
  const settings = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  return {
    trayMode: settings.trayMode === "session" ? "session" : defaults.trayMode,
    refreshIntervalMinutes: sanitizeRefreshInterval(
      settings.refreshIntervalMinutes,
      defaults.refreshIntervalMinutes,
    ),
    launchAtLogin:
      typeof settings.launchAtLogin === "boolean" ? settings.launchAtLogin : defaults.launchAtLogin,
    language: supportedLanguages.includes(settings.language) ? settings.language : defaults.language,
  };
}

function loadSettingsFromFile(settingsPath, options = {}) {
  try {
    return normalizeSettings(JSON.parse(fs.readFileSync(settingsPath, "utf8")), options);
  } catch {
    return createDefaultSettings(options.defaultLanguage);
  }
}

module.exports = {
  createDefaultSettings,
  sanitizeRefreshInterval,
  normalizeSettings,
  loadSettingsFromFile,
};
