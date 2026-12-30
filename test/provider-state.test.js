"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { resolveProviderItems, nextLastSuccessAt } = require("../src/provider-state");

const prev = [{ label: "Weekly", remainingPercent: 42 }];

test("failed refresh keeps previous items for tray and card (#146)", () => {
  assert.equal(resolveProviderItems(prev, { status: "error", items: [] }), prev);
  assert.equal(resolveProviderItems(prev, { status: "needs-auth", items: [] }), prev);
  assert.equal(resolveProviderItems(prev, null), prev);
  assert.deepEqual(resolveProviderItems(undefined, null), []);
});

test("successful refresh replaces items and stamps last success (#147)", () => {
  const next = [{ label: "Weekly", remainingPercent: 40 }];
  assert.equal(resolveProviderItems(prev, { status: "ok", items: next }), next);
  assert.equal(nextLastSuccessAt("2026-12-30T00:00:00Z", { status: "ok" }, "2026-12-30T01:00:00Z"),
    "2026-12-30T01:00:00Z");
  assert.equal(nextLastSuccessAt("2026-12-30T00:00:00Z", { status: "error" }, "2026-12-30T01:00:00Z"),
    "2026-12-30T00:00:00Z");
  assert.equal(nextLastSuccessAt(null, null, "2026-12-30T01:00:00Z"), null);
});

test("manual and scheduled refresh share one in-flight guard (#140/#141)", () => {
  const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
  assert.ok(main.includes("if (state.isRefreshing)"));
  assert.ok(main.includes('ipcMain.handle("refresh-all", () => refreshAll(true))'));
  assert.ok(main.includes("refreshAll(false)"));
  const renderer = fs.readFileSync(path.join(__dirname, "..", "src", "renderer", "renderer.js"), "utf8");
  assert.ok(renderer.includes("refreshButton.disabled = !!state.isRefreshing"));
  assert.ok(renderer.includes("provider.lastSuccessAt"));
});
