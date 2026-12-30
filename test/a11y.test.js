"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = (p) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");

function luminance(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

test("本文・状態色のコントラスト比が4.5:1以上 (#195/#196)", () => {
  const css = read("src/renderer/styles.css");
  const bg = luminance(css.match(/--bg:\s*(#[0-9a-f]{6})/i)[1]);
  for (const name of ["text", "muted", "accent", "good", "warn", "bad"]) {
    const fg = luminance(css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, "i"))[1]);
    const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
    assert.ok(ratio >= 4.5, `${name}: ${ratio.toFixed(2)}`);
  }
});

test("Tab順序を壊す正のtabindexがなく全操作要素にフォーカス表示がある (#193/#194)", () => {
  const html = read("src/renderer/index.html");
  assert.doesNotMatch(html, /tabindex="[1-9]/);
  const css = read("src/renderer/styles.css");
  for (const sel of [".ghost-button:focus-visible", ".toggle-option:focus-visible", ".interval-select:focus-visible"]) {
    assert.ok(css.includes(sel), sel);
  }
});

test("状態は色だけでなくテキストでも示し読み上げ通知がある (#195/#197/#198)", () => {
  const renderer = read("src/renderer/renderer.js");
  assert.match(renderer, /provider-status.*formatStatus|formatStatus\(provider\.status\)/s);
  assert.match(renderer, /liveAnnouncer\.textContent/);
  const html = read("src/renderer/index.html");
  assert.match(html, /aria-live="polite"/);
  assert.match(html, /id="settings-error" role="alert"/);
});

test("文字拡大でも数値が欠けない折り返し指定がある (#199)", () => {
  const css = read("src/renderer/styles.css");
  assert.match(css, /\.usage-label \{[^}]*overflow-wrap: anywhere/s);
  assert.match(css, /\.usage-percent \{[^}]*white-space: nowrap/s);
  assert.match(css, /prefers-reduced-motion/);
});

test("設定select保存後にフォーカスが戻る (#169)", () => {
  const renderer = read("src/renderer/renderer.js");
  assert.match(renderer, /function restoreFocusAfterSave\(select\)/);
  assert.match(renderer, /restoreFocusAfterSave\(refreshIntervalSelect\)/);
  assert.match(renderer, /restoreFocusAfterSave\(languageSelect\)/);
  assert.doesNotMatch(renderer, /(refreshIntervalSelect|languageSelect)\.disabled = false/);
});

test("本番はDock非表示・開発は表示、トレイにツールチップがある (#77/#78)", () => {
  const main = read("src/main.js");
  assert.match(main, /!isDev && app\.dock[^\n]*\n\s*app\.dock\.hide\(\)/);
  assert.match(main, /isDev && app\.dock[^\n]*\n\s*app\.dock\.show\(\)/);
  assert.match(main, /tray\.setToolTip\(`Claude \/ Codex usage/);
  assert.match(read("README.md"), /Menu bar item not visible/);
});
