const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

// main.js は Electron 前提で直接 require できないため、
// 二重起動ガードの配線をソースで固定する回帰テスト（#223）。
const mainSource = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");

test("single instance lock is requested after custom userData is applied", () => {
  const userDataIndex = mainSource.indexOf('app.setPath("userData", customUserDataDir)');
  const lockIndex = mainSource.indexOf("app.requestSingleInstanceLock()");
  assert.ok(userDataIndex >= 0);
  assert.ok(lockIndex > userDataIndex);
});

test("second process quits and does not run the ready handler", () => {
  assert.match(mainSource, /if \(!gotSingleInstanceLock\) \{\s*app\.quit\(\);\s*\}/);
  assert.match(
    mainSource,
    /app\.whenReady\(\)\.then\(\(\) => \{\s*if \(!gotSingleInstanceLock\) \{\s*return;\s*\}/,
  );
});

test("second-instance focuses the existing popup", () => {
  assert.match(mainSource, /app\.on\("second-instance", \(\) => \{/);
  assert.match(mainSource, /popupWindow\.show\(\);\s*popupWindow\.focus\(\);/);
});
