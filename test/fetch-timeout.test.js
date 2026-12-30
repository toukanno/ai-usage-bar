const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { withTimeout, isTimeoutError } = require("../src/fetch-timeout");
const { locales } = require("../src/i18n");

test("slow response is cut off instead of waiting forever (#133/#136)", async () => {
  await assert.rejects(
    withTimeout(new Promise(() => {}), 20),
    (error) => isTimeoutError(error) && error.timeoutMs === 20,
  );
});

test("fast response and ordinary errors pass through unchanged (#133)", async () => {
  assert.equal(await withTimeout(Promise.resolve("ok"), 1000), "ok");
  const boom = new Error("boom");
  await assert.rejects(withTimeout(Promise.reject(boom), 1000), (error) => error === boom);
  assert.equal(isTimeoutError(boom), false);
  assert.equal(isTimeoutError(null), false);
});

test("API fetch and page load are time-bounded, providers refresh in parallel (#145)", () => {
  const main = fs.readFileSync(path.join(__dirname, "../src/main.js"), "utf8");
  assert.match(main, /withTimeout\(ses\.fetch\(`\$\{origin\}\/api\/organizations`\), API_FETCH_TIMEOUT_MS\)/);
  assert.match(main, /withTimeout\(\s*hiddenWindow\.loadURL/);
  assert.match(main, /Promise\.all\(\[refreshProvider\("claude", isManual\), refreshProvider\("codex", isManual\)\]\)/);
  assert.ok(locales.en["message.networkTimeout"] && locales.ja["message.networkTimeout"]);
});
