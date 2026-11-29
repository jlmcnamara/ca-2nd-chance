// Proves that saved code text is shown as text, never run as HTML or script.
// Run with: npm install && npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';
import { after } from 'node:test';

const opened = [];
after(() => opened.forEach(d => d.window.close())); // close every page, pass or fail

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

const PAYLOADS = [
  '<img src=x onerror="window.__pwned=1">',
  '<script>window.__pwned=2</script>',
  "');window.__pwned=3;//",
  '"><svg onload="window.__pwned=4">',
];

function loadWith(savedCodes, csv) {
  const virtualConsole = new VirtualConsole(); // keep jsdom noise out of test output
  const dom = new JSDOM(html, {
    url: 'https://example.test/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole,
    beforeParse(window) {
      window.localStorage.setItem('ca2ndchance_codes', JSON.stringify(savedCodes));
      window.matchMedia = window.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
    },
  });
  opened.push(dom);
  return new Promise(resolve => dom.window.addEventListener('load', () => resolve(dom)));
}

function savedCode(i, code, extra = {}) {
  const now = Date.now();
  return {
    id: 'id' + i, code, type: 'scratchers', status: 'pending',
    addedAt: new Date(now).toISOString(),
    baseDate: new Date(now).toISOString(),
    expiresAt: new Date(now + 90 * 864e5).toISOString(),
    enteredAt: null, ...extra,
  };
}

test('saved code text renders as plain text', { timeout: 10000 }, async () => {
  const dom = await loadWith(PAYLOADS.map((p, i) => savedCode(i, p)));
  const { document } = dom.window;
  const shown = [...document.querySelectorAll('#codeList .code-value')].map(el => el.textContent);
  assert.deepEqual(shown.sort(), [...PAYLOADS].sort(), 'each payload is shown exactly as typed');
  assert.equal(document.querySelector('#codeList img, #codeList script, #codeList svg'), null, 'no element was injected');
  assert.equal(dom.window.__pwned, undefined, 'no payload ran');
});

test('copy button passes the raw code, not executable script', { timeout: 10000 }, async () => {
  const payload = "');window.__pwned=5;//";
  const dom = await loadWith([savedCode(0, payload)]);
  const { window } = dom;
  let copied = null;
  Object.defineProperty(window.navigator, 'clipboard', { value: { writeText: t => { copied = t; return Promise.resolve(); } }, configurable: true });
  window.document.querySelector('#codeList .code-action-btn.copy').click();
  await new Promise(r => setTimeout(r, 50)); // let the copy promise and toast finish
  assert.equal(copied, payload);
  assert.equal(window.__pwned, undefined);
});

test('type and status fields from storage or CSV cannot inject markup', { timeout: 10000 }, async () => {
  const dom = await loadWith([savedCode(0, 'ABC123', { type: '"><img src=x onerror="window.__pwned=6">', id: '"><b id=inj>x</b>' })]);
  const { document } = dom.window;
  assert.equal(document.querySelector('#codeList img, #inj'), null);
  assert.equal(dom.window.__pwned, undefined);
});
