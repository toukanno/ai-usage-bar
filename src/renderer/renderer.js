const providersRoot = document.getElementById("providers");
const providerTemplate = document.getElementById("provider-template");
const itemTemplate = document.getElementById("item-template");
const loadingSkeleton = document.getElementById("loading-skeleton");
const lastUpdated = document.getElementById("last-updated");
const refreshButton = document.getElementById("refresh-button");
const trayModeToggle = document.getElementById("tray-mode-toggle");
const refreshIntervalSelect = document.getElementById("refresh-interval");
const languageSelect = document.getElementById("language-select");
const settingsError = document.getElementById("settings-error");
const liveAnnouncer = document.getElementById("live-announcer");

// --- i18n ---
import en from "../i18n/en.json";
import ja from "../i18n/ja.json";

const locales = { en, ja };
let currentLang = "ja";
let savedRefreshInterval;

function t(key, params) {
  const dict = locales[currentLang] || locales.ja;
  let text = dict[key] || locales.en[key] || key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replace(`{{${k}}}`, v);
    }
  }
  return text;
}

function applyI18n() {
  document.documentElement.lang = currentLang;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll("[data-i18n-title]").forEach((el) => {
    el.title = t(el.dataset.i18nTitle);
  });
}

// --- Formatting ---
function formatTimestamp(value) {
  if (!value) {
    return "-";
  }
  return new Date(value).toLocaleString();
}

function formatStatus(status) {
  const statusMap = {
    "ok": "status.ok",
    "loading": "status.loading",
    "needs-auth": "status.needsAuth",
    "browser-auth": "status.browserAuth",
    "error": "status.error",
  };
  return t(statusMap[status] || "status.default");
}

function getProgressColorClass(percent) {
  if (typeof percent !== "number") return "";
  if (percent > 80) return "progress-fill--good";
  if (percent > 50) return "progress-fill--warn";
  return "progress-fill--bad";
}

function getPercentToneClass(percent) {
  if (typeof percent !== "number") return "";
  if (percent > 80) return "usage-percent--good";
  if (percent > 50) return "usage-percent--warn";
  return "usage-percent--bad";
}

// 長い小数は小数1桁まで（整数なら小数部なし）に丸めて表示する (#156)。
function formatPercentValue(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function formatResetText(item) {
  if (!item.resetAt) return item.resetText || "";
  const date = new Date(item.resetAt);
  if (Number.isNaN(date.getTime())) return item.resetText || "";
  // 日本語は午前/午後、英語はAM/PM付き12時間表記＋相対表記 (#117/#118)。
  const parts = new Intl.DateTimeFormat(currentLang === "ja" ? "ja-JP" : "en-US", {
    month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", hourCycle: "h12",
  }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value;
  const clock = `${Number(get("hour"))}:${get("minute")}`;
  const period = get("dayPeriod") || "";
  const time = currentLang === "ja"
    ? `${get("month")}/${get("day")} ${period}${clock}`
    : `${get("month")}/${get("day")} ${clock} ${period}`;
  const diffMinutes = Math.ceil((date.getTime() - Date.now()) / 60000);
  let relative = "";
  if (diffMinutes > 0) {
    const days = Math.floor(diffMinutes / 1440);
    const hours = Math.floor((diffMinutes % 1440) / 60);
    const minutes = diffMinutes % 60;
    relative = currentLang === "ja"
      ? `（あと${days ? `${days}日` : ""}${hours ? `${hours}時間` : ""}${!days && minutes ? `${minutes}分` : ""}）`
      : ` (in ${days ? `${days}d ` : ""}${hours ? `${hours}h ` : ""}${!days && minutes ? `${minutes}m` : ""})`.replace(/\s+\)/, ")");
  }
  return t("label.resets", { time }) + relative;
}

function renderUsageItem(item) {
  const fragment = itemTemplate.content.cloneNode(true);
  const labelText = item.labelKey ? t(item.labelKey) : item.label;
  fragment.querySelector(".usage-label").textContent = labelText;
  const percentNode = fragment.querySelector(".usage-percent");
  const percentText = formatPercentValue(item.remainingPercent) !== null
    ? t("percentLeft", { value: formatPercentValue(item.remainingPercent) })
    : t("percentNA");
  percentNode.textContent = percentText;
  const percentToneClass = getPercentToneClass(item.remainingPercent);
  if (percentToneClass) {
    percentNode.classList.add(percentToneClass);
  }
  const detailParams = item.detailParams && typeof item.detailParams.value === "number"
    ? { ...item.detailParams, value: formatPercentValue(item.detailParams.value) }
    : item.detailParams;
  fragment.querySelector(".usage-reset").textContent =
    formatResetText(item) || (item.detailKey ? t(item.detailKey, detailParams) : item.detail) || "";
  const fill = fragment.querySelector(".progress-fill");
  const clampedPercent = typeof item.remainingPercent === "number"
    ? Math.min(100, Math.max(0, item.remainingPercent))
    : null;
  fill.style.width = clampedPercent === null ? "0%" : `${clampedPercent}%`;
  const track = fragment.querySelector(".progress-track");
  track.setAttribute("aria-label", `${labelText}: ${percentText}`);
  if (clampedPercent === null) {
    track.removeAttribute("aria-valuenow");
    track.setAttribute("aria-valuetext", percentText);
  } else {
    track.removeAttribute("aria-valuetext");
    track.setAttribute("aria-valuenow", String(Math.round(clampedPercent)));
  }
  const colorClass = getProgressColorClass(item.remainingPercent);
  if (colorClass) fill.classList.add(colorClass);
  return fragment;
}

function renderProvider(providerId, provider) {
  const fragment = providerTemplate.content.cloneNode(true);
  const root = fragment.querySelector(".provider-card");
  root.dataset.status = provider.status;
  fragment.querySelector(".provider-name").textContent =
    providerId === "claude" ? "Claude" : "Codex";
  fragment.querySelector(".provider-status").textContent = formatStatus(provider.status);
  const providerMessage =
    (provider.messageKey ? t(provider.messageKey, provider.messageParams) : provider.message) || "";
  // 古い成功値を表示している場合は最終成功時刻を添える (#147)。
  const showingStaleItems = provider.status !== "ok" && provider.items.length > 0 && provider.lastSuccessAt;
  fragment.querySelector(".provider-message").textContent = showingStaleItems
    ? `${providerMessage} (${t("lastUpdated", { time: formatTimestamp(provider.lastSuccessAt) })})`
    : providerMessage;

  const itemList = fragment.querySelector(".item-list");
  if (provider.items.length) {
    provider.items.forEach((item) => itemList.appendChild(renderUsageItem(item)));
  } else if (provider.status === "loading" || provider.status === "idle") {
    const shimmer = document.createElement("div");
    shimmer.className = "item-shimmer";
    shimmer.innerHTML =
      '<div class="skeleton-line skeleton-short"></div>'
      + '<div class="skeleton-bar"></div>'
      + '<div class="skeleton-line skeleton-short"></div>'
      + '<div class="skeleton-bar"></div>';
    itemList.appendChild(shimmer);
  } else {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    if (provider.status === "needs-auth") {
      empty.innerHTML =
        '<svg aria-hidden="true" focusable="false" class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>'
        + `<span>${t("empty.needsAuth")}</span>`;
    } else {
      empty.innerHTML =
        '<svg aria-hidden="true" focusable="false" class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="12" width="4" height="9"/><rect x="10" y="7" width="4" height="14"/><rect x="17" y="3" width="4" height="18"/></svg>'
        + `<span>${t("empty.noData")}</span>`;
    }
    itemList.appendChild(empty);
  }

  const loginButton = fragment.querySelector(".login-button");
  if (provider.status === "needs-auth" || provider.status === "error") {
    loginButton.textContent = t("loginInChrome");
    loginButton.addEventListener("click", () => {
      window.usageMonitor.openLogin(providerId);
    });
  } else {
    loginButton.remove();
  }

  const openButton = fragment.querySelector(".open-button");
  openButton.textContent = t("open");
  openButton.addEventListener("click", () => {
    window.usageMonitor.openExternal(providerId);
  });

  return fragment;
}

// 状態変化だけを読み上げへ通知する（再描画ごとの重複通知を防ぐ #197/#198）。
let lastAnnouncedStatus = "";
function announceStatus(state) {
  const summary = Object.entries(state.providers)
    .map(([id, provider]) => `${id === "claude" ? "Claude" : "Codex"}: ${formatStatus(provider.status)}`)
    .join(", ");
  if (summary && summary !== lastAnnouncedStatus) {
    lastAnnouncedStatus = summary;
    if (liveAnnouncer) liveAnnouncer.textContent = summary;
  }
}

function render(state) {
  announceStatus(state);
  if (state.settings?.language && state.settings.language !== currentLang) {
    currentLang = state.settings.language;
    languageSelect.value = currentLang;
    applyI18n();
  }
  // Keep skeleton visible until we have real provider data
  const hasAnyData = Object.values(state.providers).some(
    (p) => p.status !== "idle" && p.status !== "loading",
  );
  if (hasAnyData || state.lastUpdatedAt) {
    loadingSkeleton.classList.add("hidden");
  }

  lastUpdated.textContent = state.lastUpdatedAt
    ? t("lastUpdated", { time: formatTimestamp(state.lastUpdatedAt) })
    : t("loading");

  refreshButton.textContent = state.isRefreshing ? t("refreshing") : t("refresh");
  refreshButton.disabled = !!state.isRefreshing;
  if (state.settings?.refreshIntervalMinutes) {
    selectRefreshInterval(state.settings.refreshIntervalMinutes);
  }

  providersRoot.innerHTML = "";
  Object.entries(state.providers).forEach(([providerId, provider]) => {
    providersRoot.appendChild(renderProvider(providerId, provider));
  });
}

refreshButton.addEventListener("click", () => {
  refreshButton.textContent = t("refreshing");
  refreshButton.disabled = true;
  window.usageMonitor.refreshAll();
});

document.getElementById("quit-button").addEventListener("click", () => {
  window.usageMonitor.quit();
});

// Tray mode toggle
function setToggleActive(mode) {
  trayModeToggle.querySelectorAll(".toggle-option").forEach((btn) => {
    const active = btn.dataset.mode === mode;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}

function selectRefreshInterval(minutes) {
  const value = String(minutes);
  let option = Array.from(refreshIntervalSelect.options).find((entry) => entry.value === value);
  if (!option) {
    refreshIntervalSelect.querySelector("[data-custom-interval]")?.remove();
    option = document.createElement("option");
    option.value = value;
    option.dataset.customInterval = "";
    refreshIntervalSelect.add(option);
  }
  if ("customInterval" in option.dataset) {
    option.textContent = t("interval.custom", { minutes });
  }
  refreshIntervalSelect.value = value;
  savedRefreshInterval = value;
}

// 保存中にdisabled化したselectはフォーカスを失うため、再有効化後に戻す (#169)
function restoreFocusAfterSave(select) {
  select.disabled = false;
  if (document.activeElement === document.body) select.focus();
}

async function saveSetting(update, restore) {
  settingsError.textContent = "";
  try {
    await update();
    if (liveAnnouncer) liveAnnouncer.textContent = t("a11y.settingsSaved");
  } catch {
    restore?.();
    settingsError.textContent = t("settingsError");
  }
}

trayModeToggle.addEventListener("click", async (event) => {
  const button = event.target.closest(".toggle-option");
  if (!button) return;
  await saveSetting(async () => {
    setToggleActive(await window.usageMonitor.setTrayMode(button.dataset.mode));
  });
});

refreshIntervalSelect.addEventListener("change", async () => {
  refreshIntervalSelect.disabled = true;
  try {
    await saveSetting(async () => {
      selectRefreshInterval(await window.usageMonitor.setRefreshInterval(refreshIntervalSelect.value));
    }, () => {
      refreshIntervalSelect.value = savedRefreshInterval;
    });
  } finally {
    restoreFocusAfterSave(refreshIntervalSelect);
  }
});

languageSelect.addEventListener("change", async () => {
  languageSelect.disabled = true;
  try {
    await saveSetting(async () => {
      currentLang = await window.usageMonitor.setLanguage(languageSelect.value);
      applyI18n();
    }, () => { languageSelect.value = currentLang; });
    render(await window.usageMonitor.getState());
  } finally {
    restoreFocusAfterSave(languageSelect);
  }
});

// Init
Promise.all([
  window.usageMonitor.getTrayMode(),
  window.usageMonitor.getRefreshInterval(),
  window.usageMonitor.getLanguage(),
]).then(([mode, refreshInterval, lang]) => {
  setToggleActive(mode);
  currentLang = lang;
  languageSelect.value = lang;
  applyI18n();
  selectRefreshInterval(refreshInterval);
});

window.usageMonitor.getState().then(render);
window.usageMonitor.onStateUpdated(render);
