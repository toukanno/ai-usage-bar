"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { parseClaudeUsage, parseCodexUsage } = require("../src/parsers");
const { setLanguage, t } = require("../src/i18n");

test("negative percentages are not picked up as positive (#101)", () => {
  assert.throws(() => parseClaudeUsage("Current session\n-5% used"), /percentages/);
  assert.throws(() => parseCodexUsage("5-hour limit\n-5% remaining"), /cards/);
  // 全角マイナスも正規化後に同じく除外される。
  assert.throws(() => parseCodexUsage("5-hour limit\n－5％ remaining"), /cards/);
  const items = parseCodexUsage("Weekly limit\n-5% remaining\n5-hour limit\n60% remaining");
  assert.deepEqual(items.map((item) => item.remainingPercent), [60]);
});

test("0% remaining is a real zero, distinct from unavailable (#152)", () => {
  const items = parseCodexUsage("5-hour limit\n0% remaining");
  assert.equal(items[0].remainingPercent, 0);
  assert.equal(items[0].usedPercent, 100);
  setLanguage("ja");
  assert.equal(t("percentLeft", { value: 0 }), "残り 0%");
  assert.equal(t("percentNA"), "N/A");
  const renderer = fs.readFileSync(path.join(__dirname, "..", "src", "renderer", "renderer.js"), "utf8");
  // null のときだけ N/A、0 は数値として描画し aria-valuenow=0 になる。
  assert.ok(renderer.includes('typeof item.remainingPercent === "number"'));
  assert.ok(renderer.includes('track.setAttribute("aria-valuetext", percentText)'));
});

test("remaining/used wording is not reversed in either language (#181)", () => {
  setLanguage("ja");
  assert.equal(t("percentLeft", { value: 30 }), "残り 30%");
  assert.equal(t("label.percentUsed", { value: 70 }), "70% 使用済み");
  setLanguage("en");
  assert.equal(t("percentLeft", { value: 30 }), "30% left");
  assert.equal(t("label.percentUsed", { value: 70 }), "70% used");
  // Claude は used 表記を remaining へ、Codex は remaining を used へ換算する。
  assert.equal(parseClaudeUsage("Current session\n70% used")[0].remainingPercent, 30);
  assert.equal(parseCodexUsage("5-hour limit\n30% remaining")[0].usedPercent, 70);
});

test("refreshing and failed states are distinguishable (#168)", () => {
  setLanguage("ja");
  assert.equal(t("status.loading"), "更新中");
  assert.equal(t("status.error"), "更新失敗");
  setLanguage("en");
  assert.notEqual(t("status.loading"), t("status.error"));
  const renderer = fs.readFileSync(path.join(__dirname, "..", "src", "renderer", "renderer.js"), "utf8");
  assert.ok(renderer.includes('"loading": "status.loading"'));
  assert.ok(renderer.includes('"error": "status.error"'));
  assert.ok(renderer.includes("root.dataset.status = provider.status"));
});
