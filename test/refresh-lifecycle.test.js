"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");

test("sleep resume triggers a refresh instead of waiting for the timer (#144)", () => {
  assert.ok(main.includes("powerMonitor,"));
  assert.ok(main.includes('powerMonitor.on("resume"'));
  assert.ok(main.includes("if (state.isRefreshing)"));
});

test("interval change reschedules the next refresh (#143)", () => {
  const handler = main.slice(main.indexOf('ipcMain.handle("set-refresh-interval"'));
  assert.ok(handler.slice(0, 400).includes("scheduleRefresh()"));
  // 実行中でも完了時に再スケジュールされ、二重タイマーは clearTimeout で防ぐ。
  assert.ok(main.includes("clearTimeout(refreshTimeoutId)"));
});

test("hidden scrape window is destroyed after each collection (#148)", () => {
  assert.ok(main.includes("hiddenWindow.destroy()"));
  assert.ok(main.includes("if (hiddenWindow && !hiddenWindow.isDestroyed())"));
});
