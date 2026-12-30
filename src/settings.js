const fs = require("fs");
const path = require("path");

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

// 設定保存は一時ファイルへ書いてから rename する原子的な置換 (#176)。
// 保存途中で終了しても既存ファイルは壊れず、残った一時ファイルは
// 読み込み対象にならない。書き込み権限を失った場合は例外を投げ、
// 呼び出し側 (renderer の settingsError 表示) で通知する (#175)。
function saveSettingsToFile(settingsPath, settings) {
  const pendingPath = `${settingsPath}.${process.pid}.tmp`;
  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  try {
    fs.writeFileSync(pendingPath, JSON.stringify(settings, null, 2), { mode: 0o600 });
    fs.renameSync(pendingPath, settingsPath);
  } catch (error) {
    try {
      fs.rmSync(pendingPath, { force: true });
    } catch {
      // 後始末失敗より元の保存エラーを優先する。
    }
    throw error;
  }
}

module.exports = {
  saveSettingsToFile,
  createDefaultSettings,
  sanitizeRefreshInterval,
  normalizeSettings,
  loadSettingsFromFile,
};
