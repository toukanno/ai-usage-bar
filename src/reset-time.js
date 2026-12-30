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
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: options.timeZone,
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value;
  const time = `${get("month")}/${get("day")} ${Number(get("hour"))}:${get("minute")}`;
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

module.exports = { formatResetTime, nextRefreshDelayMs };
