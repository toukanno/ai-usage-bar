"use strict";

// リセット時刻の表示と再取得タイミング (#110-#114/#116)。
// ISOタイムスタンプは絶対時刻として解釈し、表示は現地タイムゾーンへ
// 換算する。日付またぎ・夏時間・UTCオフセットは Intl に委ねる。
function formatResetTime(isoString, options = {}) {
  if (!isoString) {
    return null;
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const language = options.language === "ja" || options.language === "en"
    ? options.language : null;
  const parts = new Intl.DateTimeFormat(language === "ja" ? "ja-JP" : "en-US", {
    timeZone: options.timeZone,
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: language ? "h12" : "h23",
  }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value;
  // 日本語は午前/午後、英語はAM/PMを付けて12時間表記の読み違いを防ぐ
  // (#117/#118)。言語未指定は従来の24時間表記を維持する。
  const period = get("dayPeriod");
  const clock = `${Number(get("hour"))}:${get("minute")}`;
  const time = language === "ja" && period
    ? `${get("month")}/${get("day")} ${period}${clock}`
    : language === "en" && period
      ? `${get("month")}/${get("day")} ${clock} ${period}`
      : `${get("month")}/${get("day")} ${clock}`;
  return options.translate ? options.translate("label.resets", { time }) : time;
}

// 次回取得までの遅延。設定間隔を上限とし、間隔内にリセット時刻が
// 来る場合はその直後（+5秒）に取得して古い枠を表示し続けない (#114)。
// 既に過ぎたリセットでは短縮しない（過去時刻を返し続けるAPIで
// 高頻度取得ループにならないため）。
function nextRefreshDelayMs(intervalMs, resetAts, nowMs) {
  let delay = intervalMs;
  for (const resetAt of resetAts || []) {
    const resetMs = resetAt ? new Date(resetAt).getTime() : NaN;
    if (!Number.isFinite(resetMs)) {
      continue;
    }
    const untilReset = resetMs - nowMs + 5000;
    if (untilReset > 0 && untilReset < delay) {
      delay = untilReset;
    }
  }
  return Math.max(1000, delay);
}

// 絶対時刻に添える相対表記 (#118)。過去・不正値は null。
function formatRelativeReset(isoString, nowMs, language) {
  const resetMs = isoString ? new Date(isoString).getTime() : NaN;
  if (!Number.isFinite(resetMs) || !Number.isFinite(nowMs) || resetMs <= nowMs) {
    return null;
  }
  const totalMinutes = Math.ceil((resetMs - nowMs) / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (language === "ja") {
    if (days > 0) return `あと${days}日${hours ? `${hours}時間` : ""}`;
    if (hours > 0) return `あと${hours}時間${minutes ? `${minutes}分` : ""}`;
    return `あと${minutes}分`;
  }
  if (days > 0) return `in ${days}d${hours ? ` ${hours}h` : ""}`;
  if (hours > 0) return `in ${hours}h${minutes ? ` ${minutes}m` : ""}`;
  return `in ${minutes}m`;
}

module.exports = { formatResetTime, formatRelativeReset, nextRefreshDelayMs };
