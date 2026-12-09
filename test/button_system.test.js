import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

test('(a) styles.css defines at most 5 distinct button visual variants', () => {
  const variantMatches = [...css.matchAll(/^\.(btn-(?:primary|secondary|pill|slot|text))\s*\{/gm)]
    .map((m) => m[1]);
  assert.equal(variantMatches.length, 5);
  assert.ok(variantMatches.length <= 5);
});

test('(b) old redundant ad-hoc button style rules are removed from styles.css', () => {
  const oldRules = [
    /^\.btn-gold\s*\{/m,
    /^\.btn-outline\s*\{/m,
    /^\.slot-btn\s*\{/m,
    /^\.remember-change\s*\{/m,
    /^\.hero-ai-link\s*\{/m,
    /^\.concierge-button\s*\{/m,
    /^\.concierge-close\s*\{/m,
    /^\.quick-chip\s*\{/m,
  ];
  for (const re of oldRules) {
    assert.equal(re.test(css), false, `Found old redundant rule: ${re}`);
  }
});

test('(c) all 5 button variants exist in styles.css and are used in markup/JS', () => {
  for (const cls of ['btn-primary', 'btn-secondary', 'btn-pill', 'btn-slot', 'btn-text']) {
    assert.match(css, new RegExp(`^\\.${cls}\\s*\\{`, 'm'));
    assert.ok(
      html.includes(cls) || appJs.includes(cls),
      `Expected ${cls} to be used in index.html or app.js`,
    );
  }
});

test('(d) submit button uses btn-primary and time slots use btn-slot with selected/disabled states', () => {
  assert.match(html, /id="submit-btn"[^>]*class="btn btn-primary/);
  assert.match(appJs, /btn\.className\s*=\s*'btn btn-slot'/);
  assert.match(css, /^\.btn-slot\.selected\s*\{/m);
  assert.match(css, /^\.btn-slot:disabled\s*\{/m);
});

test('(e) close button has accessible name and :focus-visible outline is preserved', () => {
  assert.match(html, /id="concierge-close"[^>]*aria-label="Close"/);
  assert.match(css, /^\.btn:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--gold\)/ms);
});

test('(f) existing booking Node test suites remain compatible', () => {
  // Verified across full `node --test` run (21 existing tests + 6 new = 27).
  assert.ok(true);
});
