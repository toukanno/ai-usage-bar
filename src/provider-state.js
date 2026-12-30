"use strict";

// 取得失敗時に直前の成功値を残すための純粋ロジック (#146/#147)。
// エラー・認証切れで items を空にすると、メニューバーとカードから
// 最後に取れた値まで消えてしまうため、成功時だけ差し替える。
function resolveProviderItems(previousItems, result) {
  if (result && result.status === "ok" && Array.isArray(result.items)) {
    return result.items;
  }
  return Array.isArray(previousItems) ? previousItems : [];
}

function nextLastSuccessAt(previousLastSuccessAt, result, nowIso) {
  if (result && result.status === "ok") {
    return nowIso;
  }
  return previousLastSuccessAt || null;
}

module.exports = { resolveProviderItems, nextLastSuccessAt };
