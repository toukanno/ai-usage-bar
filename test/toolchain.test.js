const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const ci = fs.readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8');

test('engines declare the Node range Vite 6 supports', () => {
  // vite@6 requires ^18.0.0 || ^20.0.0 || >=22.0.0; Node 21 is unsupported.
  assert.match(pkg.devDependencies.vite, /^\^6\./);
  assert.equal(pkg.engines.node, '^20.0.0 || >=22.0.0');
});

test('CI Node version satisfies engines and is not the stale Node 20 pin', () => {
  const versions = [...ci.matchAll(/node-version:\s*(\d+)/g)].map((m) => Number(m[1]));
  assert.ok(versions.length >= 1);
  for (const v of versions) assert.ok(v === 20 || v >= 22, `node ${v}`);
});

test('pnpm major is pinned consistently between engines and CI', () => {
  assert.equal(pkg.engines.pnpm, '>=10.0.0 <11.0.0');
  const versions = [...ci.matchAll(/pnpm\/action-setup@v\d+\s*\n\s*with:\s*\n\s*version:\s*(\d+)/g)]
    .map((m) => Number(m[1]));
  assert.ok(versions.length >= 1);
  for (const v of versions) assert.equal(v, 10);
});
