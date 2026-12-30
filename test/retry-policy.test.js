"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { shouldRetryResult, retryDelayMs } = require("../src/retry-policy");
const { classifyHttpStatus } = require("../src/http-status");

test("HTTP 500は再試行対象で、次回成功で復旧できる (#135)", () => {
  const failed = { status: classifyHttpStatus(500).status, retryable: classifyHttpStatus(500).retryable };
  assert.equal(shouldRetryResult(failed), true);
  assert.equal(shouldRetryResult({ status: "ok" }), false);
  assert.equal(shouldRetryResult(null), true);
});

test("403/429などretryable=falseは即時再試行しない (#139)", () => {
  for (const status of [403, 429]) {
    const c = classifyHttpStatus(status);
    assert.equal(shouldRetryResult({ status: c.status, retryable: c.retryable }), false);
  }
});

test("再試行間隔は指数的に広がり上限で止まる (#139)", () => {
  assert.equal(retryDelayMs(2), 1500);
  assert.equal(retryDelayMs(3), 3000);
  assert.equal(retryDelayMs(4), 6000);
  assert.equal(retryDelayMs(10), 10000);
});
