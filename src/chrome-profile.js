"use strict";

// 複数Chromeプロファイルから対象ドメインのCookieを持つものを選ぶ (#126)。
// Cookie数が最多のプロファイルを優先し、同数なら Default、次に
// パス順で決定的に選ぶ（readdir順に依存してアカウントが揺れない）。
// ゲストプロファイルは候補に含まれないため、案内文で明示する (#127)。
function selectCookieProfile(matches) {
  if (!Array.isArray(matches) || !matches.length) {
    return null;
  }
  const rank = (match) => (/(^|\/)Default$/.test(match.profilePath || "") ? 0 : 1);
  return [...matches].sort((left, right) =>
    right.cookies.length - left.cookies.length ||
    rank(left) - rank(right) ||
    String(left.profilePath).localeCompare(String(right.profilePath)),
  )[0];
}

module.exports = { selectCookieProfile };
