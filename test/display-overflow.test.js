const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { formatPercentValue, formatTrayTitle } = require("../src/parsers");

test("long decimal percentages are rounded for display (#156)", () => {
  assert.equal(formatPercentValue(33.333333), "33.3");
  assert.equal(formatPercentValue(66.666666), "66.7");
  assert.equal(formatPercentValue(50), "50");
  assert.equal(formatPercentValue(0), "0");
  assert.equal(formatPercentValue(99.95), "100");
  assert.equal(formatPercentValue(null), null);
  assert.equal(formatPercentValue(NaN), null);
});

test("tray title does not carry long decimals (#156)", () => {
  const state = { providers: {
    claude: { status: "ok", items: [{ id: "weekly-all-models", remainingPercent: 33.333333 }] },
    codex: { status: "ok", items: [{ id: "weekly-limit", remainingPercent: 66.666666 }] },
  } };
  assert.equal(formatTrayTitle(state), "C:33.3% / O:66.7%");
});

test("long labels wrap inside the card and page scrolls to the bottom (#166/#167)", () => {
  const css = fs.readFileSync(path.join(__dirname, "../src/renderer/styles.css"), "utf8");
  assert.match(css, /\.usage-label \{[^}]*overflow-wrap: anywhere;/s);
  assert.match(css, /\.usage-label \{[^}]*min-width: 0;/s);
  assert.match(css, /grid-template-columns: minmax\(0, 1fr\);/);
  assert.match(css, /body \{[^}]*overflow-y: auto;/s);
  const renderer = fs.readFileSync(path.join(__dirname, "../src/renderer/renderer.js"), "utf8");
  assert.match(renderer, /formatPercentValue\(item\.remainingPercent\)/);
});
