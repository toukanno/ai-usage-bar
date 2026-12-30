"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { MAX_LOG_BYTES, appendLogLine, ensureLogFile } = require("../src/logfile");

function tmpLog() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aub-log-"));
  return path.join(dir, "ai-usage-bar.log");
}

test("log retention is capped with one backup generation (#213)", () => {
  const file = tmpLog();
  appendLogLine(file, "a".repeat(60) + "\n", 100);
  appendLogLine(file, "b".repeat(60) + "\n", 100);
  assert.equal(fs.readFileSync(file, "utf8"), "b".repeat(60) + "\n");
  assert.equal(fs.readFileSync(`${file}.1`, "utf8"), "a".repeat(60) + "\n");
  appendLogLine(file, "c".repeat(60) + "\n", 100);
  assert.equal(fs.readFileSync(`${file}.1`, "utf8"), "b".repeat(60) + "\n");
  assert.ok(MAX_LOG_BYTES > 0);
});

test("no rotation while under the cap (#213)", () => {
  const file = tmpLog();
  appendLogLine(file, "one\n", 100);
  appendLogLine(file, "two\n", 100);
  assert.equal(fs.readFileSync(file, "utf8"), "one\ntwo\n");
  assert.equal(fs.existsSync(`${file}.1`), false);
});

test("ensureLogFile creates the diagnostic log target (#215)", () => {
  const file = tmpLog();
  assert.equal(ensureLogFile(file), file);
  assert.equal(fs.existsSync(file), true);
  appendLogLine(file, "keep\n", 100);
  ensureLogFile(file);
  assert.equal(fs.readFileSync(file, "utf8"), "keep\n");
});

test("dashboard page body is never passed to log() (#211)", () => {
  const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
  for (const line of main.split("\n")) {
    if (/\blog\(/.test(line)) {
      assert.ok(!/snapshot\.text|\.body\b|innerText|textContent/.test(line), line);
    }
  }
  // スナップショットのデバッグ記録は providerId/url/title のみで本文を含まない。
  const snapshotLog = main.match(/Collected usage page snapshot"[^}]*}/s);
  assert.ok(snapshotLog, "snapshot log call exists");
  assert.ok(!/text/.test(snapshotLog[0]), snapshotLog[0]);
});
