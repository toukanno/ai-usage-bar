const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { computePopupBounds } = require("../src/popup-position");

test("popup opens under the tray on an external display (#160)", () => {
  const workArea = { x: 1920, y: 25, width: 1920, height: 1055 };
  const bounds = computePopupBounds({ x: 3500, y: 0, width: 80, height: 24 }, workArea);
  assert.ok(bounds.x >= workArea.x && bounds.x + bounds.width <= workArea.x + workArea.width);
  assert.equal(bounds.y, 32);
});

test("vertically stacked displays with negative coordinates work (#161)", () => {
  const workArea = { x: 0, y: -1080, width: 1920, height: 1055 };
  const bounds = computePopupBounds({ x: 1800, y: -1080, width: 80, height: 24 }, workArea);
  assert.ok(bounds.y >= workArea.y && bounds.y + bounds.height <= workArea.y + workArea.height);
  assert.ok(bounds.x + bounds.width <= workArea.width);
});

test("small work area shrinks the popup to fit entirely (#162)", () => {
  const bounds = computePopupBounds(
    { x: 300, y: 0, width: 60, height: 24 },
    { x: 0, y: 25, width: 400, height: 500 },
  );
  assert.deepEqual(bounds, { x: 0, y: 25, width: 400, height: 500 });
});

test("display removal / resolution change repositions a visible popup (#163/#164)", () => {
  const main = fs.readFileSync(path.join(__dirname, "../src/main.js"), "utf8");
  assert.match(main, /screen\.on\("display-removed", repositionPopupIfVisible\)/);
  assert.match(main, /screen\.on\("display-metrics-changed", repositionPopupIfVisible\)/);
  // フォーカスを他アプリへ移したら閉じる (#165)
  assert.match(main, /popupWindow\.on\("blur"/);
});
