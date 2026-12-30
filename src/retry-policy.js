"use strict";

// 取得再試行の方針 (#135/#139)。5xx等の一時障害は再試行し、
// 間隔は指数的に広げて短時間に集中させない。認証・権限・
// レート制限など retryable=false は即時再試行しない。
function shouldRetryResult(result) {
  if (!result) {
    return true;
  }
  if (result.retryable === false) {
    return false;
  }
  return result.status === "needs-auth" || result.status === "error";
}

// attempt は次に実行する試行番号（2回目以降）。
function retryDelayMs(attempt, baseMs = 1500, capMs = 10000) {
  const exponent = Math.max(0, (attempt || 2) - 2);
  return Math.min(capMs, baseMs * 2 ** exponent);
}

module.exports = { shouldRetryResult, retryDelayMs };
