const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
for (const rel of ['docs/index.html', 'docs/en/index.html']) {
  const html = fs.readFileSync(path.join(root, rel), 'utf8');
  test(`${rel}: small-screen nav wraps and keeps Download reachable`, () => {
    const media = html.slice(html.indexOf('@media (max-width: 640px)'));
    assert.match(media, /\.nav-inner\s*\{[^}]*flex-wrap:\s*wrap/);
    assert.match(media, /\.nav-links\s*\{[^}]*flex-wrap:\s*wrap/);
    assert.match(media, /nav\s*\{\s*position:\s*static/);
    const nav = html.slice(html.indexOf('<ul class="nav-links">'), html.indexOf('</ul>'));
    assert.match(nav, /releases\/latest[^>]*>Download</);
  });
  test(`${rel}: first-install guide is linked near download`, () => {
    assert.match(html, /href="#how-it-works"[^>]*>(初回インストール手順|first-install steps)</);
  });
  test(`${rel}: target=_blank links carry rel=noopener`, () => {
    for (const m of html.matchAll(/<a [^>]*target="_blank"[^>]*>/g)) {
      assert.match(m[0], /rel="noopener noreferrer"/, m[0]);
    }
  });
}
test('README links first-install guidance from Download', () => {
  const md = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const dl = md.slice(md.indexOf('## Download'), md.indexOf('### Before opening'));
  assert.match(dl, /#before-opening-the-app/);
  assert.match(dl, /#getting-started/);
});
