const CLAUDE_LABELS = [
  {
    id: "current-session",
    match: /^(現在のセッション|current session)$/i,
    labelKey: "label.currentSession",
    label: "Current session",
  },
  {
    id: "weekly-all-models",
    match: /^(すべてのモデル|all models)$/i,
    labelKey: "label.allModels",
    label: "All models",
  },
  {
    id: "weekly-sonnet",
    match: /sonnet/i,
    labelKey: "label.sonnetOnly",
    label: "Sonnet only",
  },
];

const CODEX_IGNORED_TITLES = [
  /^(使用状況ダッシュボード|usage dashboard)$/i,
  /^(残高|balance)$/i,
  /^(リセット|reset)/i,
  /^(クレジット|credits)/i,
  // 追加使用量・課金カードは契約クォータではない (#89)。
  /追加使用量|追加利用量|extra usage|additional usage|overage|課金|billing|従量/i,
];

// Claude側でも追加使用量ブロックの%を直前の枠へ借りない境界 (#89)。
const CLAUDE_BLOCK_BOUNDARY = /追加使用量|追加利用量|extra usage|additional usage|overage|課金|billing|従量/i;

const CODEX_LABEL_MAP = [
  { match: /5時間の使用制限|5[- ]hours?(?: of usage)?(?: limit)?/i, label: "5-hour limit" },
  { match: /週あたりの使用制限|weekly/i, label: "Weekly limit" },
];

function normalizeLines(text) {
  return text
    .replace(/[０-９．＋－％]/g, (character) => String.fromCharCode(character.charCodeAt(0) - 0xfee0))
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function parsePercent(line) {
  const match = line.match(/(?<![\d.+-])(\d+(?:\.\d+)?)\s*[%％]/);
  const value = match ? Number(match[1]) : NaN;
  return Number.isFinite(value) && value <= 100 ? value : null;
}

function looksLikeReset(line) {
  return /(リセット|reset)/i.test(line);
}

function looksLikeAuthPage(text, url) {
  // URLはパス区切り単位で判定する。"author" のような部分一致や
  // クエリ文字列で通常ページを認証ページと誤判定しない (#121)。
  let authUrl = false;
  try {
    const parsed = new URL(url || "");
    authUrl =
      /(^|\.)(accounts\.google|clerk\.)/i.test(parsed.hostname) ||
      parsed.pathname
        .split("/")
        .some((segment) => /^(login|signin|sign-in|auth|oauth|sso)$/i.test(segment));
  } catch {
    authUrl = false;
  }
  // "page not found" は認証切れではなく404なので含めない。
  const authText =
    /(log in|sign in|sign up|continue with google|continue with github|continue with email|welcome back|create.*account|メールアドレス|メールで続行|ログイン|サインイン)/i.test(
      text || "",
    );
  return authUrl || authText;
}

// 追加認証・CAPTCHA画面は通常のログイン案内と分けて伝える (#122)。
function looksLikeChallengePage(text, url) {
  return /(captcha|verify you are human|are you a robot|unusual activity|security check|人間であることを確認|ロボットではない|追加の確認|セキュリティチェック)/i.test(
    `${text || ""} ${url || ""}`,
  );
}

// 対象外プランの説明文があるのに枠が無い場合は、汎用パースエラーと
// 区別して明示する (#98)。
function looksLikeUnsupportedPlan(text) {
  return /(プランには含まれ|対象外のプラン|プランをアップグレード|not included in your plan|upgrade (your )?plan|not available on your plan|access is not available)/i.test(
    text || "",
  );
}

function isExpectedUsageLocation(currentUrl, expectedUrl) {
  try {
    const current = new URL(currentUrl);
    const expected = new URL(expectedUrl);
    return current.origin === expected.origin && current.pathname.replace(/\/+$/, "") === expected.pathname.replace(/\/+$/, "");
  } catch {
    return false;
  }
}

function findNearby(lines, startIndex, predicate, distance = 4, stop = () => false) {
  for (let offset = 1; offset <= distance; offset += 1) {
    const line = lines[startIndex + offset];
    if (!line || stop(line)) {
      break;
    }
    if (predicate(line)) {
      return line;
    }
  }
  return null;
}

function parseClaudeUsage(text) {
  const lines = normalizeLines(text);
  const items = [];

  for (let index = 0; index < lines.length; index += 1) {
    const labelConfig = CLAUDE_LABELS.find((entry) => entry.match.test(lines[index]));
    if (!labelConfig) {
      continue;
    }

    const isNextBlock = (line) =>
      CLAUDE_LABELS.some((entry) => entry.match.test(line)) || CLAUDE_BLOCK_BOUNDARY.test(line);
    const resetLine = findNearby(lines, index, looksLikeReset, 4, isNextBlock);
    const percentLine = findNearby(lines, index, (line) => parsePercent(line) !== null, 5, isNextBlock);
    const usedPercent = percentLine ? parsePercent(percentLine) : null;

    const item = {
      id: labelConfig.id,
      label: labelConfig.label,
      labelKey: labelConfig.labelKey,
      usedPercent,
      remainingPercent: usedPercent === null ? null : Math.max(0, 100 - usedPercent),
      resetText: resetLine,
      detail: percentLine || null,
    };
    // "Sonnet" を含む見出し等で同じ枠が重複しても1件にまとめ、
    // %が取れた方を残す。全モデル枠とSonnet枠を混ぜない (#80)。
    const existingIndex = items.findIndex((entry) => entry.id === item.id);
    if (existingIndex === -1) {
      items.push(item);
    } else if (items[existingIndex].remainingPercent === null && item.remainingPercent !== null) {
      items[existingIndex] = item;
    }
  }

  if (!items.some((item) => item.remainingPercent !== null)) {
    throw new Error("Claude usage percentages were not found");
  }

  return items;
}

function findCodexTitleIndex(lines, percentIndex) {
  for (let index = percentIndex - 1; index >= Math.max(0, percentIndex - 3); index -= 1) {
    const line = lines[index];
    if (!line || parsePercent(line) !== null || looksLikeReset(line)) {
      continue;
    }
    if (CODEX_IGNORED_TITLES.some((pattern) => pattern.test(line))) {
      return -1;
    }
    return index;
  }
  return -1;
}

function normalizeCodexLabel(raw) {
  for (const entry of CODEX_LABEL_MAP) {
    const match = raw.match(entry.match);
    if (match) {
      return [raw.slice(0, match.index).trim(), entry.label].filter(Boolean).join(" ");
    }
  }

  return raw;
}

function normalizeResetText(text) {
  if (!text) {
    return null;
  }
  return text.replace(/^リセット\s*[：:]\s*/i, "Resets: ");
}

function parseCodexUsage(text) {
  const lines = normalizeLines(text);
  const items = [];
  const seenTitles = new Set();

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (parsePercent(line) === null) {
      continue;
    }

    const remainingOnSameLine = /(残り|remaining)/i.test(line);
    const remainingOnNextLine =
      !remainingOnSameLine && index + 1 < lines.length && /^(残り|remaining)$/i.test(lines[index + 1]);
    if (!remainingOnSameLine && !remainingOnNextLine) {
      continue;
    }

    const titleIndex = findCodexTitleIndex(lines, index);
    if (titleIndex < 0) {
      continue;
    }
    const label = normalizeCodexLabel(lines[titleIndex]);
    if (seenTitles.has(label)) {
      continue;
    }

    const remainingPercent = parsePercent(line);
    const resetBeforeValue = lines.slice(titleIndex + 1, index).find(looksLikeReset);
    const isNextCard = (candidate) => CODEX_LABEL_MAP.some(({ match }) => match.test(candidate))
      || CODEX_IGNORED_TITLES.some((pattern) => !looksLikeReset(candidate) && pattern.test(candidate));
    const resetAfterValue = findNearby(
      lines, remainingOnNextLine ? index + 1 : index, looksLikeReset, 2, isNextCard,
    );
    const resetText = normalizeResetText(resetBeforeValue ?? resetAfterValue);
    seenTitles.add(label);
    items.push({
      id: label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || `codex-item-${items.length + 1}`,
      label,
      remainingPercent,
      usedPercent: remainingPercent === null ? null : Math.max(0, 100 - remainingPercent),
      resetText,
      detail: line,
    });
  }

  if (!items.length) {
    throw new Error("Codex usage cards were not found");
  }

  return items;
}

function getPrimaryMetric(items, preferredIds) {
  for (const id of preferredIds) {
    const match = items.find((item) => item.id === id && Number.isFinite(item.remainingPercent));
    if (match && typeof match.remainingPercent === "number") {
      return match.remainingPercent;
    }
  }

  // モデル固有枠しか無いときにそれをアカウント全体の値として
  // メニューバーへ出さない (#92)。カード側にはそのまま表示される。
  return null;
}

function getProviderMetric(state, providerId, mode = "weekly") {
  const provider = state.providers[providerId];
  if (!provider || !["ok", "loading"].includes(provider.status)) {
    return null;
  }

  if (providerId === "claude") {
    const preferredIds =
      mode === "session"
        ? ["current-session", "weekly-all-models"]
        : ["weekly-all-models", "current-session"];
    return getPrimaryMetric(provider.items, preferredIds);
  }

  const preferredIds =
    mode === "session"
      ? ["5-hour-limit", "5-hours-of-usage-limit", "5h", "5-hour", "weekly-limit"]
      : ["weekly-limit", "weekly", "5-hour-limit", "5-hours-of-usage-limit", "5h", "5-hour"];
  return getPrimaryMetric(provider.items, preferredIds);
}

function getUsageTone(percent) {
  if (typeof percent !== "number") {
    return "unknown";
  }
  if (percent > 80) {
    return "good";
  }
  if (percent > 50) {
    return "warn";
  }
  return "bad";
}

// 長い小数をそのまま出すとメニューバー・カードの幅を圧迫するため、
// 表示は小数1桁まで（整数なら小数部なし）に丸める (#156)。
function formatPercentValue(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function formatTrayTitle(state, mode = "weekly") {
  const claudeRemaining = getProviderMetric(state, "claude", mode);
  const codexRemaining = getProviderMetric(state, "codex", mode);

  const formatValue = (value) => (formatPercentValue(value) !== null ? `${formatPercentValue(value)}%` : "--");
  return `C:${formatValue(claudeRemaining)} / O:${formatValue(codexRemaining)}`;
}

/**
 * Env overrides for provider URLs must stay inside the documented scope:
 * https only, and the host must be one of the provider's known domains
 * (or a subdomain). Anything else falls back to the default URL, so a
 * stray environment variable cannot send the session or the browser
 * to an unrelated site.
 */
function resolveProviderUrl(override, fallback, allowedDomains) {
  if (!override) return fallback;
  let parsed;
  try {
    parsed = new URL(override);
  } catch {
    return fallback;
  }
  if (parsed.protocol !== "https:") return fallback;
  const host = parsed.hostname.toLowerCase();
  const allowed = (allowedDomains || []).some(
    (domain) => host === domain || host.endsWith(`.${domain}`)
  );
  return allowed ? parsed.toString() : fallback;
}

module.exports = {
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
};
