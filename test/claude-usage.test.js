"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { buildClaudeUsageItems } = require("../src/claude-usage");
const { formatTrayTitle } = require("../src/parsers");

test("missing frames are omitted, not fabricated (#85/#86)", () => {
  const items = buildClaudeUsageItems({ five_hour: { utilization: 25, resets_at: "2026-12-31T00:00:00Z" } });
  assert.deepEqual(items.map((i) => i.id), ["current-session"]);
  assert.equal(items[0].remainingPercent, 75);
  const weeklyOnly = buildClaudeUsageItems({ seven_day: { utilization: 60 } });
  assert.deepEqual(weeklyOnly.map((i) => i.id), ["weekly-all-models"]);
});

test("out-of-range and non-finite utilization are clamped or skipped", () => {
  const items = buildClaudeUsageItems({
    five_hour: { utilization: 140 },
    seven_day: { utilization: -5 },
    seven_day_sonnet: { utilization: NaN },
  });
  assert.deepEqual(items.map((i) => [i.usedPercent, i.remainingPercent]), [[100, 0], [0, 100]]);
});

test("no known frames means unsupported plan, explicit in main (#87)", () => {
  assert.deepEqual(buildClaudeUsageItems({}), []);
  assert.deepEqual(buildClaudeUsageItems(null), []);
  assert.deepEqual(buildClaudeUsageItems({ extra_usage: { utilization: 10 } }), []);
  const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
  assert.ok(main.includes('"message.unsupportedPlan"'));
  assert.ok(main.includes("retryable: false"));
  for (const file of ["src/i18n/en.json", "src/i18n/ja.json", "src/i18n/index.js"]) {
    const text = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    assert.ok(text.includes("message.unsupportedPlan"), file);
  }
});

test("model-specific-only limits do not pose as account metric in tray (#92)", () => {
  const claude = buildClaudeUsageItems({ seven_day_sonnet: { utilization: 10 } });
  assert.equal(claude.length, 1);
  const state = { providers: { claude: { status: "ok", items: claude } } };
  assert.equal(formatTrayTitle(state), "C:-- / O:--");
  const codexState = {
    providers: {
      codex: { status: "ok", items: [{ id: "gpt-5-codex-weekly-limit", remainingPercent: 90 }] },
    },
  };
  assert.equal(formatTrayTitle(codexState), "C:-- / O:--");
});
