"use strict";

// Claude API (/api/organizations/:id/usage) の枠をカード項目へ変換する。
// 欠落した枠は捏造せず省略し、範囲外の utilization は 0〜100 に丸める
// (#85/#86)。既知の枠が1つも無ければ空配列を返し、呼び出し側が
// 未対応プランとして明示する (#87)。
const FRAMES = [
  { key: "five_hour", id: "current-session", labelKey: "label.currentSession", label: "Current session" },
  { key: "seven_day", id: "weekly-all-models", labelKey: "label.allModels", label: "All models" },
  { key: "seven_day_sonnet", id: "weekly-sonnet", labelKey: "label.sonnetOnly", label: "Sonnet only" },
];

function buildClaudeUsageItems(usage, helpers = {}) {
  if (!usage || typeof usage !== "object") {
    return [];
  }
  const formatResetTime = helpers.formatResetTime || (() => null);
  const formatPercentUsed = helpers.formatPercentUsed || ((value) => `${value}% used`);
  const items = [];
  for (const frame of FRAMES) {
    const data = usage[frame.key];
    if (!data || typeof data.utilization !== "number" || !Number.isFinite(data.utilization)) {
      continue;
    }
    const usedPercent = Math.min(100, Math.max(0, data.utilization));
    items.push({
      id: frame.id,
      labelKey: frame.labelKey,
      label: frame.label,
      usedPercent,
      remainingPercent: 100 - usedPercent,
      resetText: formatResetTime(data.resets_at),
      resetAt: data.resets_at || null,
      detail: formatPercentUsed(usedPercent),
      detailKey: "label.percentUsed",
      detailParams: { value: usedPercent },
    });
  }
  return items;
}

module.exports = { buildClaudeUsageItems };
