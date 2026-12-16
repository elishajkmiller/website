// Builds the hexorb data: one JSON per repo with its layers (core of constants and config, then one layer per file,
// files that only get called sit deeper, files that call others sit further out) and the links between functions.
// node studio/orbs/make.mjs   (reads the repos in ~/code, writes studio/orbs/*.json)
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPOS = [
  ['raven', 'Raven'],
  ['day-program-master-scripts', 'Day Program'],
  ['goals-robin', 'Goals Robin'],
  ['community-master-scripts', 'Community'],
  ['robin-central-master-scripts', 'Robin Central'],
  ['robin-core', 'robin-core'],
  ['ROBIN', 'ROBIN server'],
];

const CODE = /\.(gs|js|mjs|ts|html)$/;
const CONFIG_FILE = /(^|\/)(appsscript\.json|package\.json|\.env\.example|[^/]+\.conf)$/;
const CONFIG_CODE = /(^|\/)(config|constants?|settings)\.(gs|js|mjs|ts)$/i;
const SKIP = /(^|\/)(node_modules|dist|vendor)\/|\.min\.js$/;
const KEYWORDS = new Set(('if for while switch catch function return typeof new await async do else try finally ' +
  'with yield void delete in of instanceof case throw super this import export class constructor get set').split(' '));

// Same length as src, with comments, strings, template literals and regex literals turned to spaces (newlines kept),
// so brace depth and call matching only see code.
// shortcut: code inside template ${...} is blanked too, so calls written there are missed; fine for a picture.
export function blank(src) {
  const out = src.split('');
  const wipe = (a, b) => { for (let k = a; k < b; k++) if (out[k] !== '\n') out[k] = ' '; };
  let i = 0, prev = '';
  while (i < src.length) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { const e = src.indexOf('\n', i); const end = e < 0 ? src.length : e; wipe(i, end); i = end; continue; }
    if (c === '/' && d === '*') { const e = src.indexOf('*/', i + 2); const end = e < 0 ? src.length : e + 2; wipe(i, end); i = end; continue; }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < src.length && src[j] !== c) { if (src[j] === '\\') j++; else if (c !== '`' && src[j] === '\n') break; j++; }
      wipe(i + 1, j); i = j + 1; prev = 'x'; continue;
    }
    if (c === '/' && (prev === '' || '(,=:[!&|?{};+-*%<>~^'.includes(prev))) {
      let j = i + 1, cls = false;
      while (j < src.length && src[j] !== '\n') {
        if (src[j] === '\\') j++;
        else if (src[j] === '[') cls = true;
        else if (src[j] === ']') cls = false;
        else if (src[j] === '/' && !cls) break;
        j++;
      }
      if (src[j] === '/') { wipe(i + 1, j); i = j + 1; prev = 'x'; continue; }
    }
    if (!/\s/.test(c)) prev = /[\w$)\]]/.test(c) ? 'x' : c;
    i++;
  }
  return out.join('');
}

function scriptsOnly(src) {   // an .html file: keep only what is inside <script> tags
  const out = src.replace(/[^\n]/g, ' ').split('');
  for (const m of src.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    const at = m.index + m[0].indexOf('>') + 1;
    for (let k = 0; k < m[1].length; k++) out[at + k] = m[1][k];
  }
  return out.join('');
}

// One file -> { fns: [{name, start, end}], consts: [names], calls: [{name, at}] } (positions in the file's text)
export function parse(src, path) {
  const code = blank(path.endsWith('.html') ? scriptsOnly(src) : src);
  const depth = new Int32Array(code.length + 1);
  let d = 0;
  for (let k = 0; k < code.length; k++) { depth[k] = d; if (code[k] === '{') d++; else if (code[k] === '}') d = Math.max(0, d - 1); }
  depth[code.length] = d;
  const close = (open) => { for (let k = open + 1; k < code.length; k++) if (code[k] === '}' && depth[k] === depth[open] + 1) return k; return code.length; };
  const lineEnd = (k) => { const e = code.indexOf('\n', k); return e < 0 ? code.length : e; };

  // a class body or an object literal held in a top-level const counts as a container: its methods are functions
  const holders = [];
  for (const m of code.matchAll(/\bclass\s+[\w$]+[^{]*\{|^(?:const|let|var)\s+[\w$]+\s*=\s*\{/gm)) {
    const open = m.index + m[0].length - 1;
    if (depth[m.index] === 0) holders.push([open, close(open)]);
  }
  const held = (k) => depth[k] === 1 && holders.some(([a, b]) => k > a && k < b);

  const fns = [], consts = [];
  const add = (name, at) => {
    if (KEYWORDS.has(name) || fns.some(f => f.start === at)) return;
    const brace = code.indexOf('{', at);
    const nl = lineEnd(at);
    const arrowExpr = /=>\s*[^{\s]/.test(code.slice(at, nl)) && (brace < 0 || brace > code.indexOf('=>', at) + 2 + code.slice(code.indexOf('=>', at) + 2).search(/\S/));
    const end = arrowExpr || brace < 0 ? nl : close(brace);
    fns.push({ name, start: at, end });
  };
  for (const m of code.matchAll(/\b(?:async\s+)?function\s*\*?\s*([\w$]+)\s*\(/g)) if (depth[m.index] === 0 || held(m.index)) add(m[1], m.index);
  for (const m of code.matchAll(/\b(?:const|let|var)\s+([\w$]+)\s*=\s*(?:async\s*)?(?:function\b|\([^()]*\)\s*=>|[\w$]+\s*=>)/g)) if (depth[m.index] === 0) add(m[1], m.index);
  for (const m of code.matchAll(/^[ \t]*(?:static\s+)?(?:async\s+)?([\w$]+)\s*\([^()]*\)\s*\{/gm)) {
    const at = m.index + m[0].search(/\S/);
    if (held(at)) add(m[1], at);
  }
  for (const m of code.matchAll(/([\w$]+)\s*:\s*(?:async\s*)?(?:function\b|\([^()]*\)\s*=>)/g)) if (held(m.index)) add(m[1], m.index);
  for (const m of code.matchAll(/\b(?:const|let|var)\s+([A-Z][A-Z0-9_]+)\s*=/g)) if (depth[m.index] === 0) consts.push(m[1]);
  fns.sort((a, b) => a.start - b.start);

  const calls = [];
  for (const m of code.matchAll(/([\w$]+)\s*\(/g)) {
    const before = code.slice(Math.max(0, m.index - 10), m.index);
    if (KEYWORDS.has(m[1]) || /function\s*\*?\s*$/.test(before) || /^\d/.test(m[1])) continue;
    calls.push({ name: m[1], at: m.index });
  }
  return { fns, consts, calls, code };
}

const lineOf = (src, k) => { let n = 1; for (let i = 0; i < k && i < src.length; i++) if (src[i] === '\n') n++; return n; };

// The whole repo -> the orb's data
export function build(files) {   // files: [{path, src}]
  const items = [];               // [layer, name, lines, kind] kind 0 function, 1 constant, 2 config file
  const fileOf = [];              // item -> file index (or -1 for the core)
  const byName = new Map();
  const parsed = files.map((f, fi) => ({ ...f, fi, p: CODE.test(f.path) ? parse(f.src, f.path) : null }));
  const isCore = (f) => CONFIG_CODE.test(f.path) || CONFIG_FILE.test(f.path);
  const put = (name, lines, kind, fi, core) => {
    const id = items.length;
    items.push([core ? 0 : -1, name, lines, kind]);
    fileOf.push(fi);
    if (kind !== 2) { if (!byName.has(name)) byName.set(name, []); byName.get(name).push(id); }
    return id;
  };
  const fnIds = new Map(), constIds = new Map();
  for (const f of parsed) {
    const core = isCore(f);
    if (!f.p) { put(f.path.split('/').pop(), f.src.split('\n').length, 2, f.fi, true); continue; }
    fnIds.set(f.fi, f.p.fns.map(fn => put(fn.name, lineOf(f.src, fn.end) - lineOf(f.src, fn.start) + 1, 0, f.fi, core)));
    for (const c of f.p.consts) constIds.set(c, constIds.get(c) || put(c, 1, 1, f.fi, true));
  }

  const links = new Set();
  const constRe = constIds.size ? new RegExp('\\b(' + [...constIds.keys()].join('|') + ')\\b', 'g') : null;
  for (const f of parsed) {
    if (!f.p) continue;
    const ids = fnIds.get(f.fi);
    const owner = (k) => { for (let j = f.p.fns.length - 1; j >= 0; j--) if (k >= f.p.fns[j].start && k <= f.p.fns[j].end) return ids[j]; return -1; };
    for (const c of f.p.calls) {
      const from = owner(c.at);
      if (from < 0) continue;
      const cands = byName.get(c.name) || [];
      // shortcut: names resolve to the same file first, else to the one function of that name; two or more elsewhere
      // (Node modules that reuse a name) get no pipe. Follow require/import paths if that hides real calls.
      const to = cands.find(i => fileOf[i] === f.fi && items[i][3] === 0) ?? (cands.filter(i => items[i][3] === 0).length === 1 ? cands.find(i => items[i][3] === 0) : undefined);
      if (to !== undefined && to !== from) links.add(from + ',' + to + ',0');
    }
    if (constRe) for (const m of f.p.code.matchAll(constRe)) {
      const from = owner(m.index);
      if (from >= 0) links.add(from + ',' + constIds.get(m[1]) + ',1');
    }
  }
  const linkList = [...links].map(s => s.split(',').map(Number));

  // layers: core is 0; a file sits one above the deepest file it calls (cycles broken by the order of the walk)
  const outer = parsed.filter(f => f.p && !isCore(f) && fnIds.get(f.fi).length);
  const calls = new Map(outer.map(f => [f.fi, new Set()]));
  for (const [a, b, k] of linkList) {
    const fa = fileOf[a], fb = fileOf[b];
    if (k === 0 && fa !== fb && calls.has(fa) && calls.has(fb)) calls.get(fa).add(fb);
  }
  const level = new Map(), busy = new Set();
  const walk = (fi) => {
    if (level.has(fi)) return level.get(fi);
    if (busy.has(fi)) return 0;
    busy.add(fi);
    let lv = 1;
    for (const g of calls.get(fi)) lv = Math.max(lv, walk(g) + 1);
    busy.delete(fi);
    level.set(fi, lv);
    return lv;
  };
  outer.forEach(f => walk(f.fi));
  const isTest = (f) => /(^|\/)tests?\/|\.test\.js$/.test(f.path);   // tests call into everything, so they go on the outside
  outer.sort((a, b) => isTest(a) - isTest(b) || level.get(a.fi) - level.get(b.fi) || a.path.localeCompare(b.path));
  const layers = [{ file: 'constants and config', lines: 0 }];
  outer.forEach((f, n) => {
    layers.push({ file: f.path, lines: f.src.split('\n').length });
    for (const id of fnIds.get(f.fi)) items[id][0] = n + 1;
  });

  // functions of files with no layer (core code files keep 0; files with no functions drop out) are removed
  const keep = items.map(it => it[0] >= 0);
  const newId = [];
  let next = 0;
  items.forEach((it, i) => { if (keep[i]) newId[i] = next++; });
  const kept = items.filter((it, i) => keep[i]);
  const keptLinks = linkList.filter(([a, b]) => keep[a] && keep[b]).map(([a, b, k]) => [newId[a], newId[b], k]);
  return { layers, items: kept, links: keptLinks };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const here = dirname(fileURLToPath(import.meta.url));
  const index = [];
  for (const [repo, title] of REPOS) {
    const dir = join(homedir(), 'code', repo);
    const paths = execFileSync('git', ['-C', dir, 'ls-files'], { encoding: 'utf8' }).split('\n')
      .filter(p => p && !SKIP.test(p) && (CODE.test(p) || CONFIG_FILE.test(p)));
    const orb = build(paths.map(path => ({ path, src: readFileSync(join(dir, path), 'utf8') })));
    orb.title = title;
    writeFileSync(join(here, repo + '.json'), JSON.stringify(orb));
    index.push({ repo, title, layers: orb.layers.length, functions: orb.items.filter(i => i[3] === 0).length, links: orb.links.length });
    console.log(repo, 'layers', orb.layers.length, 'items', orb.items.length, 'links', orb.links.length);
  }
  writeFileSync(join(here, 'index.json'), JSON.stringify(index, null, 1) + '\n');
}
