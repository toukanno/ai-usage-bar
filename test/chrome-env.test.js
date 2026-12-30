"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { classifyChromeEnv } = require("../src/chrome-env");

test("Chrome未導入・プロファイルなしを区別する (#73/#74)", () => {
  assert.equal(classifyChromeEnv({ chromeRootExists: false, profileCount: 0 }), "message.chromeMissing");
  assert.equal(classifyChromeEnv({ chromeRootExists: true, profileCount: 0 }), "message.chromeNoProfile");
  assert.equal(classifyChromeEnv({ chromeRootExists: true, profileCount: 2 }), null);
});

test("python3不在とCookie DBロックを区別する (#75/#76)", () => {
  const enoent = Object.assign(new Error("spawnSync python3 ENOENT"), { code: "ENOENT" });
  assert.equal(classifyChromeEnv({ error: enoent }), "message.pythonMissing");
  assert.equal(classifyChromeEnv({ error: new Error("sqlite3.OperationalError: database is locked") }), "message.chromeLocked");
  assert.equal(classifyChromeEnv({ error: new Error("other") }), null);
  assert.equal(classifyChromeEnv(), null);
});
