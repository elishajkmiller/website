// node studio/orbs/make.test.mjs
import assert from 'node:assert/strict';
import { blank, parse, build } from './make.mjs';

assert.equal(blank('a("{") // }\nb'), 'a(" ")     \nb');
assert.equal(blank('x = /[/{]/g; y'), 'x = /    /g; y');
assert.equal(blank('a / b / c'), 'a / b / c');

const util = 'const MAX_ROWS = 50;\nfunction helper(x) {\n  return x + MAX_ROWS;\n}\n';
const app = 'function doGet() {\n  if (ok()) helper(1);\n  return "helper(2)";\n}\nconst ok = () => true;\n' +
  'class Box {\n  open(a) { return helper(a); }\n}\n';
const page = '<div>{ not code }</div>\n<script>\nfunction draw() { doGet(); }\n</script>\n';

const p = parse(app, 'App.gs');
assert.deepEqual(p.fns.map(f => f.name), ['doGet', 'ok', 'open']);
assert.equal(p.calls.filter(c => c.name === 'helper').length, 2, 'the call inside a string is not counted');
assert.deepEqual(parse(page, 'Page.html').fns.map(f => f.name), ['draw']);

const orb = build([
  { path: 'Util.gs', src: util }, { path: 'App.gs', src: app }, { path: 'Page.html', src: page },
  { path: 'appsscript.json', src: '{}' }, { path: 'tests/app.test.js', src: 'function t() { doGet(); }' },
]);
assert.deepEqual(orb.layers.map(l => l.file), ['constants and config', 'Util.gs', 'App.gs', 'Page.html', 'tests/app.test.js']);
const id = (n) => orb.items.findIndex(i => i[1] === n);
const has = (a, b, k) => orb.links.some(l => l[0] === id(a) && l[1] === id(b) && l[2] === k);
assert.ok(has('doGet', 'helper', 0) && has('doGet', 'ok', 0) && has('open', 'helper', 0) && has('draw', 'doGet', 0));
assert.ok(has('helper', 'MAX_ROWS', 1), 'constant read is a wire');
assert.deepEqual(orb.items[id('MAX_ROWS')].slice(0, 1), [0]);
assert.deepEqual(orb.items[id('appsscript.json')], [0, 'appsscript.json', 1, 2]);
console.log('ok');
