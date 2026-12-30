"use strict";

// ポップアップ開閉のたびに取得を走らせないための判定 (#142)。
// 直近に成功していればそのまま表示し、エラー・未取得・古い値の
// ときだけ開いたタイミングで更新する。
const POPUP_REFRESH_MIN_INTERVAL_MS = 30000;

function shouldRefreshOnPopupOpen(state, nowMs) {
  if (!state || state.isRefreshing) {
    return false;
  }
  const providers = Object.values(state.providers || {});
  const allOk = providers.length > 0 && providers.every((p) => p.status === "ok");
  const lastMs = state.lastUpdatedAt ? new Date(state.lastUpdatedAt).getTime() : NaN;
  if (allOk && Number.isFinite(lastMs) && nowMs - lastMs < POPUP_REFRESH_MIN_INTERVAL_MS) {
    return false;
  }
  return true;
}

module.exports = { shouldRefreshOnPopupOpen, POPUP_REFRESH_MIN_INTERVAL_MS };
