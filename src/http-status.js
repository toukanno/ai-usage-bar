// HTTPステータスごとの表示・再試行方針 (#123/#124)。
// 401(認証切れ)と403(アクセス拒否)を同じ「ログインが必要」に潰さず、
// 429(レート制限)は即時再試行で悪化させない。
function classifyHttpStatus(status) {
  if (typeof status !== "number" || !Number.isFinite(status)) {
    return null;
  }
  if (status === 401) {
    return { status: "needs-auth", messageKey: "message.needsLogin", retryable: true };
  }
  if (status === 403) {
    // ログインし直しても権限が無い場合は直らないため、Cookie消去を伴う
    // 自動再試行はせず、アクセス拒否として案内する。
    return { status: "needs-auth", messageKey: "message.accessDenied", retryable: false };
  }
  if (status === 429) {
    return { status: "error", messageKey: "message.rateLimited", retryable: false };
  }
  if (status >= 500) {
    return { status: "error", messageKey: "message.serverError", retryable: true };
  }
  if (status >= 400) {
    return { status: "error", messageKey: "message.refreshFailed", retryable: false };
  }
  return null;
}

module.exports = { classifyHttpStatus };
