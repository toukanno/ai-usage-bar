"use strict";

// Chrome連携の前提が欠けている場合の案内分類 (#73/#74/#76)。
// 未導入・プロファイル未作成・python3不在を汎用「ログインして」に
// 潰すと、新規ユーザーが次に何をすべきか分からない。
function classifyChromeEnv({ chromeRootExists, profileCount, error } = {}) {
  const message = String((error && error.message) || error || "");
  const code = error && error.code;
  if (code === "ENOENT" && /python3/.test(message)) {
    return "message.pythonMissing";
  }
  if (chromeRootExists === false) {
    return "message.chromeMissing";
  }
  if (typeof profileCount === "number" && profileCount === 0) {
    return "message.chromeNoProfile";
  }
  if (/database is locked|database table is locked/i.test(message)) {
    return "message.chromeLocked";
  }
  return null;
}

module.exports = { classifyChromeEnv };
