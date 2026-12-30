const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { classifyHttpStatus } = require("../src/http-status");
const { locales } = require("../src/i18n");

test("401 auth expiry and 403 access denied are distinguished (#123)", () => {
  assert.deepEqual(classifyHttpStatus(401), {
    status: "needs-auth", messageKey: "message.needsLogin", retryable: true,
  });
  assert.deepEqual(classifyHttpStatus(403), {
    status: "needs-auth", messageKey: "message.accessDenied", retryable: false,
  });
});

test("429 rate limit is not retried immediately and differs from 403 (#124)", () => {
  const limited = classifyHttpStatus(429);
  assert.equal(limited.status, "error");
  assert.equal(limited.messageKey, "message.rateLimited");
  assert.equal(limited.retryable, false);
  assert.notEqual(limited.messageKey, classifyHttpStatus(403).messageKey);
});

test("5xx is a retryable server error, other 4xx is not retried (#124)", () => {
  assert.deepEqual(classifyHttpStatus(500), {
    status: "error", messageKey: "message.serverError", retryable: true,
  });
  assert.equal(classifyHttpStatus(503).retryable, true);
  assert.equal(classifyHttpStatus(404).retryable, false);
  assert.equal(classifyHttpStatus(200), null);
  assert.equal(classifyHttpStatus(undefined), null);
});

test("new messages exist in every dictionary and main preserves them (#123/#124)", () => {
  const en = JSON.parse(fs.readFileSync(path.join(__dirname, "../src/i18n/en.json"), "utf8"));
  const ja = JSON.parse(fs.readFileSync(path.join(__dirname, "../src/i18n/ja.json"), "utf8"));
  for (const key of ["message.accessDenied", "message.rateLimited", "message.serverError"]) {
    assert.ok(locales.en[key] && locales.ja[key], key);
    assert.ok(en[key] && ja[key], key);
  }
  const main = fs.readFileSync(path.join(__dirname, "../src/main.js"), "utf8");
  assert.match(main, /resultForHttpStatus\(provider, orgsResponse\.status\)/);
  assert.match(main, /resultForHttpStatus\(provider, usageResponse\.status\)/);
  assert.match(main, /shouldRetryResult/); // retryable=false の判定は retry-policy へ移設 (#139)
});
