// ポップアップをトレイのあるディスプレイのワークエリア内に収める
// (#160/#161/#162)。外部ディスプレイ側・上下配置（負座標）・
// 小さいワークエリアでも全体が見える位置とサイズを返す。
const POPUP_WIDTH = 440;
const POPUP_HEIGHT = 760;

function computePopupBounds(trayBounds, workArea) {
  const width = Math.min(POPUP_WIDTH, workArea.width);
  const height = Math.min(POPUP_HEIGHT, workArea.height);
  const centeredX = Math.round(trayBounds.x + trayBounds.width / 2 - width / 2);
  const belowTray = Math.round(trayBounds.y + trayBounds.height + 8);
  const x = Math.max(workArea.x, Math.min(centeredX, workArea.x + workArea.width - width));
  const y = Math.max(workArea.y, Math.min(belowTray, workArea.y + workArea.height - height));
  return { x, y, width, height };
}

module.exports = { computePopupBounds, POPUP_WIDTH, POPUP_HEIGHT };
