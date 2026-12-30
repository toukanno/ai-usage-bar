const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

// renderer は DOM 前提のため、読み上げ用セマンティクスの配線をソースで固定する（#190）。
const html = fs.readFileSync(path.join(__dirname, "..", "src", "renderer", "index.html"), "utf8");
const renderer = fs.readFileSync(path.join(__dirname, "..", "src", "renderer", "renderer.js"), "utf8");

test("usage progress exposes progressbar semantics", () => {
  assert.match(html, /class="progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100"/);
  assert.match(renderer, /track\.setAttribute\("aria-label", `\$\{labelText\}: \$\{percentText\}`\)/);
  assert.match(renderer, /track\.setAttribute\("aria-valuenow", String\(Math\.round\(clampedPercent\)\)\)/);
});

test("unknown percent is announced as text, not as 0%", () => {
  assert.match(renderer, /track\.removeAttribute\("aria-valuenow"\)/);
  assert.match(renderer, /track\.setAttribute\("aria-valuetext", percentText\)/);
});

test("percent is clamped to 0-100 for width and aria value", () => {
  assert.match(renderer, /Math\.min\(100, Math\.max\(0, item\.remainingPercent\)\)/);
});

test("decorative skeleton and empty-state icons are hidden from assistive tech", () => {
  assert.match(html, /id="loading-skeleton" aria-hidden="true"/);
  assert.equal((renderer.match(/<svg aria-hidden="true" focusable="false"/g) || []).length, 2);
});

test("all buttons get visible text labels via i18n (no icon-only buttons)", () => {
  const buttons = html.match(/<button[^>]*>/g) || [];
  assert.ok(buttons.length > 0);
  for (const button of buttons) {
    assert.match(button, /data-i18n="/, button);
  }
});
