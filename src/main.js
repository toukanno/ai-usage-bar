const path = require("path");
const fs = require("fs");
const os = require("os");
const crypto = require("crypto");
const { execFileSync } = require("child_process");
const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  dialog,
  ipcMain,
  nativeImage,
  powerMonitor,
  shell,
  screen,
  session,
} = require("electron");
const {
  formatPercentValue,
  formatTrayTitle,
  getProviderMetric,
  getUsageTone,
  isExpectedUsageLocation,
  looksLikeAuthPage,
  looksLikeChallengePage,
  looksLikeUnsupportedPlan,
  parseClaudeUsage,
  parseCodexUsage,
  resolveProviderUrl,
} = require("./parsers");
const { setLanguage, getLanguage, t, SUPPORTED_LANGUAGES, DEFAULT_LANGUAGE, resolveDefaultLanguage } = require("./i18n");
const {
  createDefaultSettings,
  sanitizeRefreshInterval,
  normalizeSettings: normalizeSettingsWith,
  loadSettingsFromFile,
  saveSettingsToFile,
} = require("./settings");
const { serializeMeta } = require("./redact");
const { appendLogLine, ensureLogFile } = require("./logfile");
const { resolveProviderItems, nextLastSuccessAt } = require("./provider-state");
const { classifyHttpStatus } = require("./http-status");
const { buildClaudeUsageItems } = require("./claude-usage");
const { formatResetTime: formatResetTimeWith, nextRefreshDelayMs } = require("./reset-time");
const { selectCookieProfile } = require("./chrome-profile");
const { classifyChromeEnv } = require("./chrome-env");
const { shouldRetryResult, retryDelayMs } = require("./retry-policy");
const { shouldRefreshOnPopupOpen } = require("./refresh-guard");
const { withTimeout, isTimeoutError } = require("./fetch-timeout");
const { computePopupBounds } = require("./popup-position");
const { autoUpdater } = require("electron-updater");

const rendererUrl = process.env.ELECTRON_RENDERER_URL;
const isDev = !app.isPackaged;
const customUserDataDir = process.env.USAGE_MONITOR_USER_DATA_DIR;
const LOG_LEVEL = (process.env.USAGE_MONITOR_LOG_LEVEL || "info").toLowerCase();
const LOG_LEVEL_ORDER = { debug: 10, info: 20, warn: 30, error: 40 };
const DEFAULT_SETTINGS = createDefaultSettings(DEFAULT_LANGUAGE);
const HIDDEN_SCRAPE_DELAY_MS = 3500;
const PROVIDER_REFRESH_RETRIES = 3;
const REFRESH_RETRY_DELAY_MS = 1500;
const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const API_FETCH_TIMEOUT_MS = 15000;
const PAGE_LOAD_TIMEOUT_MS = 20000;

if (customUserDataDir) {
  app.setPath("userData", customUserDataDir);
}

// 二重起動防止: ロックは userData 単位のため、カスタム userData 設定後に取得する。
// 取得できない2つ目のプロセスは終了し、先行プロセスが second-instance で前面化する。
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

function getLogFilePath() {
  try {
    const logsDir = app.getPath("logs");
    fs.mkdirSync(logsDir, { recursive: true });
    return path.join(logsDir, "ai-usage-bar.log");
  } catch {
    return path.join(os.tmpdir(), "ai-usage-bar.log");
  }
}

function shouldLog(level) {
  const normalizedLevel = LOG_LEVEL_ORDER[level] ? level : "info";
  const currentLevel = LOG_LEVEL_ORDER[LOG_LEVEL] ? LOG_LEVEL : "info";
  return LOG_LEVEL_ORDER[normalizedLevel] >= LOG_LEVEL_ORDER[currentLevel];
}

function log(level, message, meta) {
  if (!shouldLog(level)) {
    return;
  }

  const line = `[${new Date().toISOString()}] [${level.toUpperCase()}] ${message}${serializeMeta(meta)}\n`;
  try {
    // 保持量は本体1MB+退避1世代まで (#213)。ダッシュボード本文は記録しない (#211)。
    appendLogLine(getLogFilePath(), line);
  } catch {}

  const consoleMethod = level === "debug" ? "log" : level;
  if (typeof console[consoleMethod] === "function") {
    console[consoleMethod](line.trim());
  }
}

function getSettingsPath() {
  return path.join(app.getPath("userData"), "settings.json");
}

// 保存済み言語が無い場合の既定はシステム言語から決める (#187)。
// 保存済み言語がある場合は normalizeSettings がそちらを優先する (#189)。
function detectSystemLanguage() {
  try {
    return (
      (typeof app.getPreferredSystemLanguages === "function" &&
        app.getPreferredSystemLanguages()[0]) ||
      app.getLocale() ||
      Intl.DateTimeFormat().resolvedOptions().locale
    );
  } catch {
    return null;
  }
}
const SETTINGS_OPTIONS = {
  supportedLanguages: SUPPORTED_LANGUAGES,
  defaultLanguage: resolveDefaultLanguage(detectSystemLanguage()),
};

function normalizeSettings(raw) {
  return normalizeSettingsWith(raw, SETTINGS_OPTIONS);
}

function loadSettings() {
  return loadSettingsFromFile(getSettingsPath(), SETTINGS_OPTIONS);
}

function saveSettings(settings) {
  try {
    saveSettingsToFile(getSettingsPath(), settings);
  } catch (error) {
    log("warn", "Could not save settings", { code: error.code });
    throw error;
  }
}

let cachedSettings = loadSettings();
setLanguage(cachedSettings.language);

function getSettings() {
  return { ...cachedSettings };
}

function updateSettings(patch) {
  const nextSettings = normalizeSettings({ ...cachedSettings, ...patch });
  saveSettings(nextSettings);
  cachedSettings = nextSettings;
  return getSettings();
}

function getTrayMode() {
  return cachedSettings.trayMode;
}

function setTrayMode(mode) {
  return updateSettings({ trayMode: mode === "session" ? "session" : "weekly" }).trayMode;
}

function getRefreshIntervalMs() {
  return cachedSettings.refreshIntervalMinutes * 60 * 1000;
}

function getTrayToneColor(tone) {
  switch (tone) {
    case "good":
      return "#22c55e";
    case "warn":
      return "#eab308";
    case "bad":
      return "#ef4444";
    default:
      return "#94a3b8";
  }
}

function escapeXml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function renderTrayImage(currentState) {
  const mode = getTrayMode();
  const title = formatTrayTitle(currentState, mode);
  const claudeValue = getProviderMetric(currentState, "claude", mode);
  const codexValue = getProviderMetric(currentState, "codex", mode);
  const claudeColor = getTrayToneColor(getUsageTone(claudeValue));
  const codexColor = getTrayToneColor(getUsageTone(codexValue));
  const width = Math.max(132, 12 + title.length * 7);
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="22" viewBox="0 0 ${width} 22">
      <rect width="${width}" height="22" fill="transparent" />
      <text x="0" y="15"
        font-family="-apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif"
        font-size="13"
        font-weight="600"
        letter-spacing="0.1">
        <tspan fill="${claudeColor}">${escapeXml(`C:${typeof claudeValue === "number" ? `${formatPercentValue(claudeValue)}%` : "--"}`)}</tspan>
        <tspan dx="6" fill="#94a3b8">/</tspan>
        <tspan dx="6" fill="${codexColor}">${escapeXml(`O:${typeof codexValue === "number" ? `${formatPercentValue(codexValue)}%` : "--"}`)}</tspan>
      </text>
    </svg>
  `;

  return nativeImage.createFromDataURL(`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`);
}

function getChromeRoot() {
  return path.join(os.homedir(), "Library", "Application Support", "Google", "Chrome");
}

function getChromeProfileDirs() {
  const chromeRoot = getChromeRoot();
  if (!fs.existsSync(chromeRoot)) {
    return [];
  }

  return fs
    .readdirSync(chromeRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .filter((entry) => entry.name === "Default" || entry.name.startsWith("Profile "))
    .map((entry) => path.join(chromeRoot, entry.name));
}

function getChromeCookieDbPaths(profilePath) {
  return [
    path.join(profilePath, "Network", "Cookies"),
    path.join(profilePath, "Cookies"),
  ].filter((candidate, index, list) => list.indexOf(candidate) === index);
}

function queryChromeCookies(cookieDbPath, domains) {
  const script = `
import base64, json, os, shutil, sqlite3, sys, tempfile

cookie_path = sys.argv[1]
domains = json.loads(sys.argv[2])
temp_dir = tempfile.mkdtemp(prefix="ai-usage-bar-cookies-")
temp_cookie_path = os.path.join(temp_dir, "Cookies")

for suffix in ("", "-wal", "-shm"):
    source = cookie_path + suffix
    if os.path.exists(source):
        shutil.copy2(source, temp_cookie_path + suffix)

uri = f"file:{temp_cookie_path}?mode=ro"
conn = sqlite3.connect(uri, uri=True)
conn.row_factory = sqlite3.Row

try:
    where = " OR ".join(["host_key LIKE ?"] * len(domains))
    sql = f"SELECT host_key, name, value, path, expires_utc, is_secure, is_httponly, samesite, encrypted_value FROM cookies WHERE {where}"
    params = [f"%{domain}%" for domain in domains]
    rows = []
    for row in conn.execute(sql, params):
        rows.append({
            "host_key": row["host_key"],
            "name": row["name"],
            "value": row["value"],
            "path": row["path"],
            "expires_utc": row["expires_utc"],
            "is_secure": row["is_secure"],
            "is_httponly": row["is_httponly"],
            "samesite": row["samesite"],
            "encrypted_value_b64": base64.b64encode(row["encrypted_value"] or b"").decode(),
        })
    print(json.dumps(rows))
finally:
    conn.close()
    shutil.rmtree(temp_dir, ignore_errors=True)
`;

  const output = execFileSync("python3", ["-c", script, cookieDbPath, JSON.stringify(domains)], {
    encoding: "utf8",
  }).trim();
  return output ? JSON.parse(output) : [];
}

function getChromeSafeStorageKey() {
  const password = execFileSync("security", ["find-generic-password", "-w", "-s", "Chrome Safe Storage"], {
    encoding: "utf8",
  }).trim();
  return crypto.pbkdf2Sync(password, "saltysalt", 1003, 16, "sha1");
}

function decryptChromeCookie(row, key) {
  if (row.value) {
    return row.value;
  }

  const encrypted = Buffer.from(row.encrypted_value_b64 || "", "base64");
  if (!encrypted.length) {
    return "";
  }

  const prefix = encrypted.subarray(0, 3).toString("utf8");
  if (prefix === "v10" || prefix === "v11") {
    const decipher = crypto.createDecipheriv("aes-128-cbc", key, Buffer.alloc(16, 0x20));
    const decrypted = Buffer.concat([decipher.update(encrypted.subarray(3)), decipher.final()]);
    const domainHash = crypto.createHash("sha256").update(row.host_key).digest();
    if (decrypted.length > 32 && decrypted.subarray(0, 32).equals(domainHash)) {
      return decrypted.subarray(32).toString("utf8");
    }
    return decrypted.toString("utf8");
  }

  return encrypted.toString("utf8");
}

function chromeSameSiteToElectron(value) {
  switch (value) {
    case 0:
      return "no_restriction";
    case 1:
      return "lax";
    case 2:
      return "strict";
    default:
      return "unspecified";
  }
}

function chromeExpiresToUnixSeconds(value) {
  if (!value || value <= 0) {
    return undefined;
  }
  const seconds = value / 1000000 - 11644473600;
  return seconds > 0 ? seconds : undefined;
}

function cookieMatchesDomains(domain, domains) {
  const normalized = String(domain || "").replace(/^\./, "");
  return domains.some((target) => normalized === target || normalized.endsWith(`.${target}`));
}

function toCookieUrl(domain, cookiePath, secure) {
  const normalizedDomain = String(domain || "").replace(/^\./, "");
  const normalizedPath = cookiePath && cookiePath.startsWith("/") ? cookiePath : "/";
  return `${secure ? "https" : "http"}://${normalizedDomain}${normalizedPath}`;
}

async function clearProviderCookies(targetSession, domains) {
  const existing = await targetSession.cookies.get({});
  for (const cookie of existing) {
    if (!cookieMatchesDomains(cookie.domain, domains)) {
      continue;
    }
    try {
      await targetSession.cookies.remove(toCookieUrl(cookie.domain, cookie.path, cookie.secure), cookie.name);
    } catch (error) {
      log("debug", "Failed to remove provider cookie", { domain: cookie.domain, name: cookie.name, error: error.message });
    }
  }
}

async function importChromeCookies(provider, options = {}) {
  const targetSession = session.fromPartition(provider.partition);
  const shouldClearTarget = options.clearTarget !== false;

  try {
    // Chrome未導入/プロファイル未作成はキーチェーン確認より前に案内する (#73/#74)。
    const chromeRootExists = fs.existsSync(getChromeRoot());
    const profiles = getChromeProfileDirs();
    const envMessageKey = classifyChromeEnv({ chromeRootExists, profileCount: profiles.length });
    if (envMessageKey) {
      return { importedCount: 0, profilePath: null, cookieDbPath: null, envMessageKey };
    }
    const key = getChromeSafeStorageKey();
    const matches = [];
    let queryError = null;

    for (const profilePath of profiles) {
      for (const cookieDbPath of getChromeCookieDbPaths(profilePath)) {
        if (!fs.existsSync(cookieDbPath)) {
          continue;
        }

        try {
          const cookies = queryChromeCookies(cookieDbPath, provider.chromeDomains)
            .map((row) => ({
              ...row,
              decryptedValue: decryptChromeCookie(row, key),
              profilePath,
              cookieDbPath,
            }))
            .filter((row) => row.decryptedValue);
          if (cookies.length) {
            matches.push({ profilePath, cookieDbPath, cookies });
          }
        } catch (error) {
          queryError = queryError || error;
          log("warn", "Failed to query Chrome cookies", {
            providerId: provider.id,
            profilePath,
            cookieDbPath,
            error: error.message,
          });
        }
      }
    }

    const best = selectCookieProfile(matches);
    if (!best) {
      log("warn", "No Chrome cookies matched provider domains", {
        providerId: provider.id,
        domains: provider.chromeDomains,
      });
      return {
        importedCount: 0, profilePath: null, cookieDbPath: null,
        envMessageKey: classifyChromeEnv({ chromeRootExists, profileCount: profiles.length, error: queryError }),
      };
    }

    if (shouldClearTarget) {
      await clearProviderCookies(targetSession, provider.chromeDomains);
    }

    let importedCount = 0;
    for (const row of best.cookies) {
      try {
        await targetSession.cookies.set({
          url: toCookieUrl(row.host_key, row.path, !!row.is_secure),
          name: row.name,
          value: row.decryptedValue,
          domain: row.host_key,
          path: row.path || "/",
          secure: !!row.is_secure,
          httpOnly: !!row.is_httponly,
          sameSite: chromeSameSiteToElectron(row.samesite),
          expirationDate: chromeExpiresToUnixSeconds(row.expires_utc),
        });
        importedCount += 1;
      } catch (error) {
        log("debug", "Failed to import Chrome cookie", {
          providerId: provider.id,
          domain: row.host_key,
          name: row.name,
          error: error.message,
        });
      }
    }

    log("info", "Imported Chrome cookies", {
      providerId: provider.id,
      importedCount,
      profilePath: best.profilePath,
      cookieDbPath: best.cookieDbPath,
    });
    return { importedCount, profilePath: best.profilePath, cookieDbPath: best.cookieDbPath };
  } catch (error) {
    log("error", "Chrome cookie import failed", {
      providerId: provider.id,
      error: error.message,
    });
    return {
      importedCount: 0, profilePath: null, cookieDbPath: null, error: error.message,
      envMessageKey: classifyChromeEnv({ error }),
    };
  } finally {
    await targetSession.flushStorageData();
  }
}

function formatResetTime(isoString) {
  return formatResetTimeWith(isoString, { translate: t, language: getLanguage() });
}

function resultForHttpStatus(provider, httpStatus) {
  const classified = classifyHttpStatus(httpStatus);
  if (!classified) {
    return null;
  }
  return {
    status: classified.status,
    items: [],
    message: t(classified.messageKey, { provider: provider.label }),
    messageKey: classified.messageKey,
    messageParams: { provider: provider.label },
    retryable: classified.retryable,
  };
}

function resultForTimeout(provider) {
  return {
    status: "error",
    items: [],
    message: t("message.networkTimeout", { provider: provider.label }),
    messageKey: "message.networkTimeout",
    messageParams: { provider: provider.label },
    retryable: true,
  };
}

async function collectClaudeUsageViaApi(provider) {
  const ses = session.fromPartition(provider.partition);
  const origin = new URL(provider.url).origin;

  try {
    const orgsResponse = await withTimeout(ses.fetch(`${origin}/api/organizations`), API_FETCH_TIMEOUT_MS);
    if (!orgsResponse.ok) {
      log("warn", "Claude organization request failed", {
        status: orgsResponse.status,
        providerId: provider.id,
      });

      return resultForHttpStatus(provider, orgsResponse.status);
    }

    const orgs = await withTimeout(orgsResponse.json(), API_FETCH_TIMEOUT_MS);
    if (!Array.isArray(orgs) || orgs.length === 0) {
      return null;
    }

    const orgId = orgs[0].uuid;
    const usageResponse = await withTimeout(ses.fetch(`${origin}/api/organizations/${orgId}/usage`), API_FETCH_TIMEOUT_MS);
    if (!usageResponse.ok) {
      log("warn", "Claude usage request failed", {
        status: usageResponse.status,
        providerId: provider.id,
      });
      return resultForHttpStatus(provider, usageResponse.status);
    }

    const usage = await withTimeout(usageResponse.json(), API_FETCH_TIMEOUT_MS);
    const items = buildClaudeUsageItems(usage, {
      formatResetTime,
      formatPercentUsed: (value) => t("label.percentUsed", { value }),
    });

    if (!items.length) {
      // 既知の枠が無いプランは汎用エラーではなく明示し、
      // Cookie消去を伴う再試行もしない (#87)。
      return {
        status: "error",
        items: [],
        message: t("message.unsupportedPlan", { provider: provider.label }),
        messageKey: "message.unsupportedPlan",
        messageParams: { provider: provider.label },
        retryable: false,
      };
    }
    return { status: "ok", items, message: t("message.updated", { provider: provider.label }), messageKey: "message.updated", messageParams: { provider: provider.label } };
  } catch (error) {
    log("warn", "Claude usage collection failed", {
      providerId: provider.id,
      error: error.message,
    });
    return isTimeoutError(error) ? resultForTimeout(provider) : null;
  }
}

const PROVIDERS = {
  claude: {
    id: "claude",
    label: "Claude",
    url: resolveProviderUrl(
      process.env.USAGE_MONITOR_CLAUDE_URL,
      "https://claude.ai/settings/usage",
      ["claude.ai"]
    ),
    partition: "persist:usage-claude",
    chromeDomains: ["claude.ai", "www.claude.ai"],
    parser: parseClaudeUsage,
  },
  codex: {
    id: "codex",
    label: "Codex",
    url: resolveProviderUrl(
      process.env.USAGE_MONITOR_CODEX_URL,
      "https://chatgpt.com/codex/settings/usage",
      ["chatgpt.com", "openai.com"]
    ),
    partition: "persist:usage-codex",
    chromeDomains: ["chatgpt.com", "chat.openai.com", "auth.openai.com", "openai.com"],
    parser: parseCodexUsage,
  },
};

const state = {
  isRefreshing: false,
  lastUpdatedAt: null,
  settings: getSettings(),
  providers: {
    claude: {
      status: "idle",
      chromeConnected: false,
      items: [],
      message: t("message.notLoadedYet"),
      messageKey: "message.notLoadedYet",
      messageParams: {},
      lastUpdatedAt: null,
      lastSuccessAt: null,
      lastCookieImportAt: null,
    },
    codex: {
      status: "idle",
      chromeConnected: false,
      items: [],
      message: t("message.notLoadedYet"),
      messageKey: "message.notLoadedYet",
      messageParams: {},
      lastUpdatedAt: null,
      lastSuccessAt: null,
      lastCookieImportAt: null,
    },
  },
};

let tray = null;
let popupWindow = null;
let refreshTimer = null;
let isQuitting = false;
let refreshTimeoutId = null;

function createTrayIcon() {
  const svg = `
    <svg width="18" height="18" viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg">
      <rect x="2" y="10" width="3" height="6" rx="1" fill="black" />
      <rect x="7.5" y="6" width="3" height="10" rx="1" fill="black" />
      <rect x="13" y="3" width="3" height="13" rx="1" fill="black" />
    </svg>
  `;
  const icon = nativeImage.createFromDataURL(
    `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`,
  );
  icon.setTemplateImage(true);
  return icon;
}

function cloneState() {
  state.settings = getSettings();
  return JSON.parse(JSON.stringify(state));
}

function broadcastState() {
  if (!popupWindow || popupWindow.isDestroyed()) {
    return;
  }
  popupWindow.webContents.send("state-updated", cloneState());
}

function updateTrayTitle() {
  if (!tray) {
    return;
  }

  const title = formatTrayTitle(state, getTrayMode());
  try {
    const image = renderTrayImage(state);
    tray.setImage(image);
    tray.setTitle("");
  } catch (error) {
    log("warn", "Failed to render colored tray image, falling back to text", { error: error.message });
    tray.setImage(createTrayIcon());
    tray.setTitle(title, { fontType: "monospacedDigit" });
  }
  tray.setToolTip(`Claude / Codex usage (${title})`);
}

function setProviderState(providerId, nextState) {
  state.providers[providerId] = {
    ...state.providers[providerId],
    ...nextState,
  };
  state.lastUpdatedAt = new Date().toISOString();
  updateTrayTitle();
  broadcastState();
}

function createPopupWindow() {
  popupWindow = new BrowserWindow({
    width: 440,
    height: 760,
    show: false,
    frame: false,
    resizable: false,
    fullscreenable: false,
    movable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    vibrancy: "menu",
    backgroundColor: "#111827",
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  popupWindow.on("blur", () => {
    if (!isDev && popupWindow && !popupWindow.isDestroyed()) {
      popupWindow.hide();
    }
  });

  popupWindow.on("closed", () => {
    popupWindow = null;
  });

  if (rendererUrl) {
    popupWindow.loadURL(rendererUrl);
  } else {
    popupWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
  }
}

function getPopupPosition() {
  const trayBounds = tray.getBounds();
  const { workArea } = screen.getDisplayMatching(trayBounds);
  return computePopupBounds(trayBounds, workArea);
}

// 表示中にディスプレイが外れた・解像度が変わった場合も、
// 見える位置へ置き直す (#163/#164)。
function repositionPopupIfVisible() {
  if (popupWindow && !popupWindow.isDestroyed() && popupWindow.isVisible()) {
    popupWindow.setBounds(getPopupPosition(), false);
  }
}

function togglePopupWindow() {
  if (!popupWindow) {
    return;
  }

  if (popupWindow.isVisible()) {
    popupWindow.hide();
    return;
  }

  popupWindow.setBounds(getPopupPosition(), false);
  popupWindow.show();
  popupWindow.focus();
  // 繰り返し開閉しても直近成功時は再取得しない (#142)。
  if (shouldRefreshOnPopupOpen(state, Date.now())) {
    refreshAll(false);
  }
}

let isCheckingForUpdates = false;

// 更新の有無を手動で確認できる導線 (#201)。起動時チェックとは別に、
// トレイメニューからいつでも確認でき、結果をダイアログで返す。
async function checkForUpdatesManually() {
  if (isCheckingForUpdates) {
    return;
  }
  if (isDev) {
    await dialog.showMessageBox({
      type: "info",
      message: t("update.devUnavailable"),
      buttons: ["OK"],
    });
    return;
  }
  isCheckingForUpdates = true;
  try {
    const result = await autoUpdater.checkForUpdates();
    const version = result && result.updateInfo ? result.updateInfo.version : null;
    const isAvailable =
      result && (result.isUpdateAvailable === true ||
        (version && version !== app.getVersion()));
    await dialog.showMessageBox({
      type: "info",
      message: isAvailable
        ? t("update.available", { version })
        : t("update.upToDate", { version: app.getVersion() }),
      buttons: ["OK"],
    });
  } catch (error) {
    log("warn", "Manual update check failed", { error: error.message });
    await dialog.showMessageBox({
      type: "warning",
      message: t("update.checkFailed", { message: error.message || "" }),
      buttons: ["OK"],
    });
  } finally {
    isCheckingForUpdates = false;
  }
}

function buildContextMenu() {
  return Menu.buildFromTemplate([
    {
      label: t("menu.refreshNow"),
      click: () => refreshAll(true),
    },
    {
      // 診断ログ導線 (#215): 実際の保存先 (getLogFilePath) を開く。
      label: t("menu.openLogFile"),
      click: async () => {
        try {
          const error = await shell.openPath(ensureLogFile(getLogFilePath()));
          if (error) {
            log("warn", "Could not open log file", { error });
          }
        } catch (error) {
          log("warn", "Could not open log file", { error: error.message });
        }
      },
    },
    {
      label: t("menu.checkForUpdates"),
      click: () => checkForUpdatesManually(),
    },
    {
      label: t("quit"),
      click: () => app.quit(),
    },
  ]);
}

function createTray() {
  tray = new Tray(createTrayIcon());
  tray.on("click", togglePopupWindow);
  tray.on("right-click", () => tray.popUpContextMenu(buildContextMenu()));
  updateTrayTitle();
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForPageSnapshot(hiddenWindow, provider) {
  const startedAt = Date.now();
  let lastSnapshot = null;

  while (Date.now() - startedAt < HIDDEN_SCRAPE_DELAY_MS) {
    try {
      lastSnapshot = await withTimeout(
        hiddenWindow.webContents.executeJavaScript(`
          ({
            url: window.location.href,
            title: document.title,
            text: document.body ? document.body.innerText : ""
          })
        `),
        2000,
      );
    } catch {
      break;
    }

    if (lastSnapshot?.text?.trim()) {
      try {
        provider.parser(lastSnapshot.text);
        return lastSnapshot;
      } catch {
        // Wait for usage cards to finish loading on the dashboard.
      }
    }

    await delay(400);
  }

  return (
    lastSnapshot || {
      url: hiddenWindow.webContents.getURL(),
      title: "",
      text: "",
    }
  );
}

async function collectUsage(provider) {
  const authSession = session.fromPartition(provider.partition);
  let hiddenWindow = null;

  try {
    hiddenWindow = new BrowserWindow({
      show: false,
      webPreferences: {
        partition: provider.partition,
        // Webコンテンツと設定操作の分離 (#219): 外部ページにNode/preloadを渡さない。
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    try {
      await withTimeout(
        hiddenWindow.loadURL(provider.url, {
          userAgent:
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36",
        }),
        PAGE_LOAD_TIMEOUT_MS,
      );
    } catch (error) {
      if (isTimeoutError(error)) {
        return resultForTimeout(provider);
      }
      const redirectedUrl = hiddenWindow.webContents.getURL();
      if (
        /ERR_ABORTED/i.test(error.message || "") ||
        !isExpectedUsageLocation(redirectedUrl, provider.url) ||
        looksLikeAuthPage("", redirectedUrl)
      ) {
        return {
          status: "needs-auth",
          items: [],
          message: t("message.needsLogin", { provider: provider.label }),
          messageKey: "message.needsLogin",
          messageParams: { provider: provider.label },
          pageUrl: redirectedUrl,
        };
      }
      throw error;
    }

    const snapshot = await waitForPageSnapshot(hiddenWindow, provider);
    log("debug", "Collected usage page snapshot", {
      providerId: provider.id,
      url: snapshot.url,
      title: snapshot.title,
    });

    if (looksLikeChallengePage(snapshot.text, snapshot.url)) {
      return {
        status: "needs-auth",
        items: [],
        message: t("message.challengeRequired", { provider: provider.label }),
        messageKey: "message.challengeRequired",
        messageParams: { provider: provider.label },
        retryable: false,
        pageUrl: snapshot.url,
      };
    }

    if (looksLikeAuthPage(snapshot.text, snapshot.url)) {
      return {
        status: "needs-auth",
        items: [],
        message: t("message.needsLogin", { provider: provider.label }),
          messageKey: "message.needsLogin",
          messageParams: { provider: provider.label },
        pageUrl: snapshot.url,
      };
    }

    if (!isExpectedUsageLocation(snapshot.url, provider.url)) {
      return {
        status: "needs-auth",
        items: [],
        message: t("message.redirected", { provider: provider.label, url: snapshot.url }),
        messageKey: "message.redirected",
        messageParams: { provider: provider.label, url: snapshot.url },
        pageUrl: snapshot.url,
      };
    }

    if (!snapshot.text || !snapshot.text.trim()) {
      // 読み込み途中の空本文はパーサ内部エラーにせず再試行対象にする (#134)。
      return {
        status: "error",
        items: [],
        message: t("message.emptyResponse", { provider: provider.label }),
        messageKey: "message.emptyResponse",
        messageParams: { provider: provider.label },
        retryable: true,
        pageUrl: snapshot.url,
      };
    }

    try {
      const items = provider.parser(snapshot.text);
      return {
        status: "ok",
        items,
        message: t("message.updated", { provider: provider.label }),
        messageKey: "message.updated",
        messageParams: { provider: provider.label },
        pageUrl: snapshot.url,
      };
    } catch (parseError) {
      if (looksLikeUnsupportedPlan(snapshot.text)) {
        return {
          status: "error",
          items: [],
          message: t("message.unsupportedPlan", { provider: provider.label }),
          messageKey: "message.unsupportedPlan",
          messageParams: { provider: provider.label },
          retryable: false,
          pageUrl: snapshot.url,
        };
      }
      return {
        status: "error",
        items: [],
        message: `${parseError.message} (url: ${snapshot.url})`,
        messageKey: null,
        messageParams: {},
        pageUrl: snapshot.url,
      };
    }
  } finally {
    if (hiddenWindow && !hiddenWindow.isDestroyed()) {
      hiddenWindow.destroy();
    }
    await authSession.flushStorageData();
  }
}

function getProviderCollector(providerId) {
  return providerId === "claude" ? collectClaudeUsageViaApi : collectUsage;
}

async function attemptProviderRefresh(providerId, provider) {
  const collector = getProviderCollector(providerId);
  let lastResult = null;
  let lastCookieResult = null;

  for (let attempt = 1; attempt <= PROVIDER_REFRESH_RETRIES; attempt += 1) {
    log("info", "Refreshing provider", {
      providerId,
      attempt,
      maxAttempts: PROVIDER_REFRESH_RETRIES,
    });

    if (attempt > 1) {
      await clearProviderCookies(session.fromPartition(provider.partition), provider.chromeDomains);
      await delay(retryDelayMs(attempt, REFRESH_RETRY_DELAY_MS));
    }

    lastCookieResult = await importChromeCookies(provider);
    lastResult = await collector(provider);

    if (lastResult && lastResult.status === "ok") {
      return { result: lastResult, cookieResult: lastCookieResult, attempts: attempt };
    }

    if (!shouldRetryResult(lastResult) || attempt === PROVIDER_REFRESH_RETRIES) {
      break;
    }
  }

  return { result: lastResult, cookieResult: lastCookieResult, attempts: PROVIDER_REFRESH_RETRIES };
}

async function refreshProvider(providerId, isManual = false) {
  const provider = PROVIDERS[providerId];
  if (!provider) {
    return;
  }

  setProviderState(providerId, {
    status: "loading",
    items: state.providers[providerId].items,
    message: t(isManual ? "message.refreshingManual" : "message.refreshingAuto"),
    messageKey: isManual ? "message.refreshingManual" : "message.refreshingAuto",
    messageParams: {},
  });

  try {
    const { result, cookieResult, attempts } = await attemptProviderRefresh(providerId, provider);
    const importedCount = cookieResult ? cookieResult.importedCount : 0;
    const envMessageKey = importedCount === 0 && cookieResult ? cookieResult.envMessageKey : null;
    const lastCookieImportAt = importedCount > 0 ? new Date().toISOString() : state.providers[providerId].lastCookieImportAt;

    if (!result || (result.status !== "ok" && result.status !== "needs-auth")) {
      setProviderState(providerId, {
        status: importedCount > 0 ? "error" : "needs-auth",
        chromeConnected: importedCount > 0,
        items: resolveProviderItems(state.providers[providerId].items, result),
        message: envMessageKey
          ? t(envMessageKey, { provider: provider.label })
          : result?.messageKey
          ? t(result.messageKey, { provider: provider.label })
          : importedCount > 0
            ? t("message.refreshFailedAttempts", { provider: provider.label, attempts })
            : t("message.loginInChromeThenRefresh", { provider: provider.label }),
        messageKey: envMessageKey || result?.messageKey
          || (importedCount > 0 ? "message.refreshFailedAttempts" : "message.loginInChromeThenRefresh"),
        messageParams: { provider: provider.label, attempts },
        lastUpdatedAt: new Date().toISOString(),
        lastCookieImportAt,
      });
      return;
    }

    setProviderState(providerId, {
      ...result,
      items: resolveProviderItems(state.providers[providerId].items, result),
      lastSuccessAt: nextLastSuccessAt(
        state.providers[providerId].lastSuccessAt, result, new Date().toISOString()),
      chromeConnected: importedCount > 0,
      message:
        result.status === "needs-auth" && result.messageKey === "message.needsLogin"
          ? t("message.chromeAuthFailed", { provider: provider.label })
          : result.message,
      messageKey:
        result.status === "needs-auth" && result.messageKey === "message.needsLogin"
          ? "message.chromeAuthFailed"
          : result.messageKey || null,
      messageParams:
        result.status === "needs-auth" && result.messageKey === "message.needsLogin"
          ? { provider: provider.label }
          : result.messageParams || {},
      lastUpdatedAt: new Date().toISOString(),
      lastCookieImportAt,
    });
  } catch (error) {
    log("error", "Provider refresh crashed", {
      providerId,
      error: error.message,
      stack: error.stack,
    });
    setProviderState(providerId, {
      status: "error",
      items: resolveProviderItems(state.providers[providerId].items, null),
      message: error.message || t("message.refreshFailed", { provider: provider.label }),
      messageKey: error.message ? null : "message.refreshFailed",
      messageParams: { provider: provider.label },
      lastUpdatedAt: new Date().toISOString(),
    });
  }
}

async function refreshAll(isManual = false) {
  if (state.isRefreshing) {
    log("debug", "Skipped refresh because another refresh is already running");
    return;
  }

  state.isRefreshing = true;
  broadcastState();

  try {
    // 片側の遅延・タイムアウトが他方の表示を待たせないよう並行に取得する (#145)。
    await Promise.all([refreshProvider("claude", isManual), refreshProvider("codex", isManual)]);
  } finally {
    state.isRefreshing = false;
    state.lastUpdatedAt = new Date().toISOString();
    updateTrayTitle();
    broadcastState();
    scheduleRefresh();
  }
}

function scheduleRefresh() {
  if (isQuitting) {
    return;
  }
  if (refreshTimeoutId) {
    clearTimeout(refreshTimeoutId);
  }

  const resetAts = Object.values(state.providers).flatMap((provider) =>
    (provider.items || []).map((item) => item.resetAt));
  refreshTimer = nextRefreshDelayMs(getRefreshIntervalMs(), resetAts, Date.now());
  refreshTimeoutId = setTimeout(() => {
    refreshAll(false);
  }, refreshTimer);

  log("debug", "Scheduled next refresh", {
    refreshIntervalMinutes: cachedSettings.refreshIntervalMinutes,
  });
}

function applyLaunchAtLoginSetting() {
  try {
    app.setLoginItemSettings({
      openAtLogin: cachedSettings.launchAtLogin,
      openAsHidden: true,
    });
  } catch (error) {
    log("warn", "Failed to configure launch at login", { error: error.message });
  }
}

function openUrlInChrome(url) {
  try {
    execFileSync("open", ["-a", "Google Chrome", url], { stdio: "ignore" });
  } catch (error) {
    log("warn", "Falling back to default browser", { url, error: error.message });
    shell.openExternal(url);
  }
}

ipcMain.handle("get-state", () => cloneState());
ipcMain.handle("refresh-all", () => refreshAll(true));
ipcMain.handle("open-login", (_event, providerId) => {
  const provider = PROVIDERS[providerId];
  if (provider) {
    openUrlInChrome(provider.url);
  }
});
ipcMain.handle("open-external", (_event, providerId) => {
  const provider = PROVIDERS[providerId];
  if (provider) {
    openUrlInChrome(provider.url);
  }
});
ipcMain.handle("get-tray-mode", () => getTrayMode());
ipcMain.handle("set-tray-mode", (_event, mode) => {
  const nextMode = setTrayMode(mode);
  state.settings = getSettings();
  updateTrayTitle();
  broadcastState();
  return nextMode;
});
ipcMain.handle("get-refresh-interval", () => cachedSettings.refreshIntervalMinutes);
ipcMain.handle("set-refresh-interval", (_event, minutes) => {
  const nextMinutes = updateSettings({ refreshIntervalMinutes: sanitizeRefreshInterval(minutes) }).refreshIntervalMinutes;
  state.settings = getSettings();
  scheduleRefresh();
  broadcastState();
  return nextMinutes;
});
ipcMain.handle("get-language", () => getLanguage());
ipcMain.handle("get-supported-languages", () => SUPPORTED_LANGUAGES);
ipcMain.handle("set-language", (_event, lang) => {
  if (!SUPPORTED_LANGUAGES.includes(lang)) return getLanguage();
  updateSettings({ language: lang });
  setLanguage(lang);
  state.settings = getSettings();
  broadcastState();
  return lang;
});
ipcMain.handle("quit-app", () => {
  app.quit();
});

app.whenReady().then(() => {
  if (!gotSingleInstanceLock) {
    return;
  }
  app.setName("AI Usage Bar");
  if (!isDev && app.dock && typeof app.dock.hide === "function") {
    app.dock.hide();
  }
  if (isDev && app.dock && typeof app.dock.show === "function") {
    app.dock.show();
  }

  // Auto-update (production only)
  if (!isDev) {
    autoUpdater.logger = {
      info: (...args) => log("info", "[AutoUpdater]", ...args),
      warn: (...args) => log("warn", "[AutoUpdater]", ...args),
      error: (...args) => log("error", "[AutoUpdater]", ...args),
      debug: (...args) => log("debug", "[AutoUpdater]", ...args),
    };
    autoUpdater.on("checking-for-update", () => {
      log("info", "Checking for update...");
    });
    autoUpdater.on("update-available", (info) => {
      log("info", "Update available:", info.version);
    });
    autoUpdater.on("update-not-available", () => {
      log("info", "App is up to date.");
    });
    autoUpdater.on("update-downloaded", (info) => {
      log("info", "Update downloaded:", info.version);
    });
    autoUpdater.on("error", (err) => {
      log("error", "Auto-update error:", err.message);
    });
    const runUpdateCheck = () => {
      autoUpdater.checkForUpdatesAndNotify().catch((error) => {
        // GitHub側の一時障害でもアプリは現行版のまま動き続け、
        // 次回の定期確認か手動確認で再試行できる (#205)。
        log("warn", "Auto-update check failed", { error: error.message });
      });
    };
    runUpdateCheck();
    // 起動時だけだと長時間起動中に更新を取りこぼすため定期確認する。
    const updateCheckTimer = setInterval(runUpdateCheck, UPDATE_CHECK_INTERVAL_MS);
    if (typeof updateCheckTimer.unref === "function") {
      updateCheckTimer.unref();
    }
  }

  applyLaunchAtLoginSetting();
  createPopupWindow();
  createTray();
  screen.on("display-removed", repositionPopupIfVisible);
  screen.on("display-metrics-changed", repositionPopupIfVisible);

  if (isDev) {
    popupWindow.center();
    popupWindow.show();
    popupWindow.focus();
  }

  log("info", "AI Usage Bar started", {
    isDev,
    refreshIntervalMinutes: cachedSettings.refreshIntervalMinutes,
    trayMode: cachedSettings.trayMode,
    launchAtLogin: cachedSettings.launchAtLogin,
    logFilePath: getLogFilePath(),
  });

  // スリープ中はタイマーが止まるため、復帰直後に古い値を更新する (#144)。
  // 二重実行は refreshAll の isRefreshing ガードで防がれる。
  powerMonitor.on("resume", () => {
    log("info", "System resumed; refreshing usage");
    refreshAll(false);
  });

  refreshAll(false);
});

app.on("second-instance", () => {
  if (!popupWindow || popupWindow.isDestroyed()) {
    if (app.isReady()) {
      createPopupWindow();
    }
    return;
  }
  if (popupWindow.isMinimized()) {
    popupWindow.restore();
  }
  popupWindow.setBounds(getPopupPosition(), false);
  popupWindow.show();
  popupWindow.focus();
});

app.on("activate", () => {
  if (!popupWindow) {
    createPopupWindow();
  }
});

app.on("before-quit", () => {
  // 取得途中の終了でも次回起動に影響する予約・送信を残さない (#149)。
  isQuitting = true;
  if (refreshTimeoutId) {
    clearTimeout(refreshTimeoutId);
  }
});
