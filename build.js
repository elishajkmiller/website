#!/usr/bin/env node
// Builds the Projects section and every post page.
//
// Posts are markdown files in a writing/ folder. This repo has one, and every project listed in
// projects.json with a "repo" is read from that GitHub repo's writing/ folder too (public repos only).
// Front matter: title, date (required), description, categories, project (a slug from projects.json;
// posts pulled from a project's repo belong to that project automatically).
//
// Writes: the honeycomb in index.html, blog/index.html, blog/posts/<slug>.html, projects/index.html, projects/<slug>/index.html, blog/rss.xml.

const fs = require('fs');
const path = require('path');
const { marked } = require('marked');
const matter = require('gray-matter');

const ROOT = path.resolve(__dirname);
const WRITING_DIR = path.join(ROOT, 'writing');
const POSTS_OUT = path.join(ROOT, 'blog', 'posts');
const PROJECTS_OUT = path.join(ROOT, 'projects');
const RSS_FILE = path.join(ROOT, 'blog', 'rss.xml');
const SITE = 'https://elishajkmiller.com';

const MONTHS_LONG  = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const MONTHS_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const DAYS_SHORT   = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

function parseDate(val) {
  if (val instanceof Date) return val;
  return new Date(String(val).slice(0, 10) + 'T00:00:00Z');
}

function fmtLong(d) {
  return `${MONTHS_LONG[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

function fmtShort(d) {
  return `${MONTHS_SHORT[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2, '0')}, ${d.getUTCFullYear()}`;
}

function fmtRFC822(d) {
  return `${DAYS_SHORT[d.getUTCDay()]}, ${String(d.getUTCDate()).padStart(2, '0')} ${MONTHS_SHORT[d.getUTCMonth()]} ${d.getUTCFullYear()} 00:00:00 +0000`;
}

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escXML(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/'/g, '&apos;');
}

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text) return false;
  fs.writeFileSync(file, text);
  return true;
}

// ---------- shared page shell ----------

function shell({ title, desc, body, cls = 'read', scripts = '' }) {
  return `<!DOCTYPE html>
<html lang="en" class="light">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(desc)}">
  <link rel="alternate" type="application/rss+xml" title="Elisha JK Miller" href="/blog/rss.xml">
  <link rel="stylesheet" href="/css/main.css">
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@latest/tabler-icons.min.css">
</head>
<body>
<header id="topbar"></header>

  <main class="main ${cls}">
${body}
  </main>
<footer id="foot"></footer>
<script src="/components/nav.js"></script>
${scripts}</body>
</html>
`;
}

// ---------- gathering posts ----------

const isPostFile = (name) =>
  /^[A-Za-z0-9][A-Za-z0-9._-]*\.md$/.test(name) && name.toLowerCase() !== 'readme.md';

async function gh(url) {
  const headers = { 'User-Agent': 'elishajkmiller-site-build', Accept: 'application/vnd.github+json' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return fetch(url, { headers });
}

// A missing folder in a repo that exists means no writing yet. Anything else (the repo is gone or
// private, rate limits, network errors) stops the build, so posts can never silently disappear.
async function remotePosts(project) {
  const dir = project.writingPath || 'writing';
  const res = await gh(`https://api.github.com/repos/${project.repo}/contents/${dir}`);
  if (res.status === 404) {
    const repo = await gh(`https://api.github.com/repos/${project.repo}`);
    if (!repo.ok) throw new Error(`${project.repo}: repo not reachable (GitHub answered ${repo.status})`);
    return [];
  }
  if (!res.ok) throw new Error(`${project.repo}: GitHub answered ${res.status}`);
  const items = (await res.json()).filter((i) => i.type === 'file' && isPostFile(i.name));
  const out = [];
  for (const item of items) {
    const raw = await fetch(item.download_url, { headers: { 'User-Agent': 'elishajkmiller-site-build' } });
    if (!raw.ok) throw new Error(`${project.repo}/${item.name}: ${raw.status}`);
    out.push({ file: item.name, src: await raw.text(), project: project.slug });
  }
  return out;
}

function localPosts() {
  if (!fs.existsSync(WRITING_DIR)) return [];
  return fs.readdirSync(WRITING_DIR)
    .filter(isPostFile)
    .map((file) => ({ file, src: fs.readFileSync(path.join(WRITING_DIR, file), 'utf8'), project: null }));
}

async function gatherPosts(projects) {
  const raw = localPosts();
  for (const p of projects) {
    if (p.repo) raw.push(...(await remotePosts(p)));
  }
  const slugs = new Set(projects.map((p) => p.slug));
  const seen = new Set();
  const posts = [];
  for (const r of raw) {
    const slug = r.file.slice(0, -3);
    const { data: fm, content } = matter(r.src);
    if (!fm.title || !fm.date) {
      console.warn(`  warn   ${r.file}: missing title or date, skipping`);
      continue;
    }
    if (seen.has(slug)) {
      console.warn(`  warn   ${r.file}: another post already uses this name, skipping`);
      continue;
    }
    seen.add(slug);
    const project = fm.project || r.project;
    if (project && !slugs.has(project)) {
      console.warn(`  warn   ${r.file}: unknown project "${project}", leaving it unassigned`);
    }
    posts.push({ slug, fm, content, date: parseDate(fm.date), project: slugs.has(project) ? project : null });
  }
  posts.sort((a, b) => (b.date - a.date) || a.slug.localeCompare(b.slug));
  return posts;
}

// ---------- pieces ----------

function postItem(post, byProject) {
  const cats = (post.fm.categories || []).map((c) => `<span class="post-cat">${esc(c)}</span>`);
  const proj = post.project && byProject[post.project]
    ? [`<span class="post-cat of-proj">${esc(byProject[post.project].title)}</span>`] : [];
  return `    <a href="/blog/posts/${post.slug}.html" class="post-item" data-cats="${esc((post.fm.categories || []).join(','))}">
      <div class="post-date">${fmtShort(post.date)}</div>
      <div class="post-right">
        <div class="post-cats">${[...proj, ...cats].join('\n          ')}</div>
        <div class="post-title">${esc(post.fm.title)}</div>
        <div class="post-excerpt">${esc(post.fm.description || '')}</div>
      </div>
    </a>`;
}

function catFilters(posts) {
  const cats = [...new Set(posts.flatMap((p) => p.fm.categories || []))];
  if (!cats.length) return '';
  const buttons = cats.map((c) => `    <button class="cat-filter" data-cat="${esc(c)}">${esc(c)}</button>`).join('\n');
  return `    <div class="cat-filters">
    <button class="cat-filter active" data-cat="all">all</button>
${buttons}
    </div>\n`;
}

const emptyBlock = (title, sub) => `    <div class="empty-block">
      <div class="empty-title">${title}</div>
      <div class="empty-sub">${sub}</div>
    </div>`;

function chips(project) {
  return (project.cats || []).map((c) => `<span class="chip">${esc(c)}</span>`).join('');
}

function statusPill(project) {
  return project.status ? `<span class="pill${project.warn ? ' warn' : ''}">${esc(project.status)}</span>` : '';
}

// ---------- pages ----------

function postPage(post, byProject) {
  const fm = post.fm;
  const proj = post.project ? byProject[post.project] : null;
  const projLink = proj
    ? `\n      <a class="chip post-project" href="/projects/${proj.slug}/">${esc(proj.title)}</a>` : '';
  return shell({
    title: `${fm.title} / Elisha JK Miller`,
    desc: fm.description || '',
    body: `    <div class="post-meta-block">
      <div class="post-meta-date">${fmtLong(post.date)}</div>
      <h1 class="post-meta-title">${esc(fm.title)}</h1>
      <div class="post-meta-desc">${esc(fm.description || '')}</div>${projLink}
    </div>

    <div class="divider"></div>

    <div class="post-body">
${marked.parse(post.content)}    </div>

    <div class="post-footer">
      <a href="/blog/" class="back-link">← all writing</a>
      <a href="/blog/rss.xml" class="rss-pill"><span class="rss-dot"></span>RSS</a>
    </div>`,
  });
}

// The home page honeycomb. The photo has the top left cell, each project fills another, and the
// rest stay thin outlines.
// shortcut: room for 6 projects, add rows here once there are more.
const PHOTO = { title: 'About Elisha JK Miller', url: '/about', img: '/img/elisha.jpg' };
const COMB = [[155, 85], [230, 215], [380, 215], [305, 85], [80, 215], [155, 345], [305, 345]];

const hexPath = (x, y, r) => 'M' + [0, 1, 2, 3, 4, 5].map((k) =>
  `${(x + r * Math.sin(k * Math.PI / 3)).toFixed(1)} ${(y - r * Math.cos(k * Math.PI / 3)).toFixed(1)}`).join('L') + 'Z';

function comb(projects) {
  const cells = COMB.map(([x, y], i) => {
    const p = [PHOTO, ...projects][i];
    if (!p) return `<path stroke="#cfc4b6" d="${hexPath(x, y, 82)}"/>`;
    return `<a href="${esc(p.url)}"${p === PHOTO ? '' : ' target="_blank" rel="noopener"'} aria-label="${esc(p.title)}"><clipPath id="cell${i}"><path d="${hexPath(x, y, 74)}"/></clipPath>` +
      `<image href="${esc(p.img)}" x="${x - 65}" y="${y - 74}" width="130" height="148" preserveAspectRatio="xMidYMid slice" clip-path="url(#cell${i})"/>` +
      `<path stroke="#c53030" d="${hexPath(x, y, 82)}"/></a>`;
  });
  const names = projects.map((p) => `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.title)}</a>`).join(', ');
  return `      <svg viewBox="0 0 460 430" fill="none" role="group" aria-label="Connected sites">
        ${cells.join('\n        ')}
      </svg>
      <p>Connected so far: ${names}</p>`;
}

function homePage(html, projects) {
  const re = /(<!-- comb:[^\n]*-->\n)[\s\S]*?(<!-- \/comb -->)/;
  if (!re.test(html)) throw new Error('index.html: comb markers are missing');
  return html.replace(re, (_, open, close) => `${open}${comb(projects)}\n${close}`);
}

function projectsIndex(projects, posts) {
  const count = (slug) => posts.filter((p) => p.project === slug).length;
  const items = projects.map((p) => {
    const n = count(p.slug);
    const posts = n ? `\n        <p><a href="/projects/${p.slug}/">${n} ${n === 1 ? 'post' : 'posts'} about it</a></p>` : '';
    return `    <article class="hexwork">
      <a class="hexframe" href="${esc(p.url)}" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true"><img src="${esc(p.img)}" alt="" width="1280" height="800"></a>
      <div>
        <h2>${esc(p.title)}</h2>
        <p class="proj-tag">${esc(p.tagline || '')}</p>
        <p>${esc(p.desc || '')}</p>
        <p><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.go || 'Visit')}</a></p>${posts}
      </div>
    </article>`;
  }).join('\n');

  return shell({
    title: 'Work / Elisha JK Miller',
    desc: 'Websites designed and looked after by Elisha JK Miller.',
    cls: '',
    body: `  <h1 class="page-title">Work</h1>
  <p class="page-desc">Websites I design and look after.</p>

${items}`,
  });
}

function writingIndex(posts, byProject) {
  const list = posts.length
    ? `${catFilters(posts)}\n${posts.map((p) => postItem(p, byProject)).join('\n')}`
    : emptyBlock('Nothing yet.', 'Subscribe to the RSS feed to get notified when something drops.');

  return shell({
    title: 'Writing / Elisha JK Miller',
    desc: 'Notes on hardware, security and open source by Elisha JK Miller.',
    cls: '',
    body: `  <h1 class="page-title">Writing <a href="/blog/rss.xml" class="rss-pill"><span class="rss-dot"></span>RSS</a></h1>

  <div class="divider"></div>

${list}`,
    scripts: '<script src="/js/filter.js"></script>\n',
  });
}

function projectPage(project, posts, byProject) {
  const mine = posts.filter((p) => p.project === project.slug);
  const link = project.url
    ? `\n    <p class="proj-links"><a class="btn" href="${esc(project.url)}" target="_blank" rel="noopener">${esc(project.go || 'Visit')}<i class="ti ti-arrow-up-right" aria-hidden="true"></i></a></p>`
    : '';
  const list = mine.length
    ? mine.map((p) => postItem(p, byProject)).join('\n')
    : emptyBlock('Nothing written yet.', 'Posts about this project will show up here.');
  return shell({
    title: `${project.title} / Elisha JK Miller`,
    desc: project.tagline || project.desc || '',
    cls: 'mid',
    body: `    <a href="/projects/" class="back-link">← all work</a>
    <div class="page-title proj-page-title">${esc(project.title)}</div>
    <p class="page-desc">${esc(project.tagline || '')}</p>
    <div class="proj-meta">${chips(project)}${statusPill(project)}</div>

    <div class="divider"></div>

    <div class="post-body">
      <p>${esc(project.desc || '')}</p>
    </div>${link}

    <div class="section-head">Writing</div>
${list}`,
  });
}

function rss(posts) {
  const newest = posts.length ? posts[0].date : new Date('2026-01-01T00:00:00Z');
  const items = posts.map((p) => {
    const url = `${SITE}/blog/posts/${p.slug}.html`;
    return `    <item>
      <title>${escXML(p.fm.title)}</title>
      <link>${url}</link>
      <guid>${url}</guid>
      <pubDate>${fmtRFC822(p.date)}</pubDate>
      <description>${escXML(p.fm.description || '')}</description>
    </item>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Elisha JK Miller</title>
    <link>${SITE}/blog/</link>
    <description>Thinking out loud on open source, civic tech, and building things that matter.</description>
    <language>en-us</language>
    <atom:link href="${SITE}/blog/rss.xml" rel="self" type="application/rss+xml"/>
    <lastBuildDate>${fmtRFC822(newest)}</lastBuildDate>

${items}

  </channel>
</rss>
`;
}

// ---------- cleanup ----------

function removeStale(posts, projects) {
  const known = new Set(posts.map((p) => p.slug));
  for (const f of fs.readdirSync(POSTS_OUT).filter((f) => f.endsWith('.html'))) {
    if (!known.has(f.slice(0, -5))) {
      fs.unlinkSync(path.join(POSTS_OUT, f));
      console.log(`  removed blog/posts/${f}`);
    }
  }
  const slugs = new Set(projects.map((p) => p.slug));
  for (const d of fs.readdirSync(PROJECTS_OUT, { withFileTypes: true })) {
    if (d.isDirectory() && !slugs.has(d.name)) {
      fs.rmSync(path.join(PROJECTS_OUT, d.name), { recursive: true });
      console.log(`  removed projects/${d.name}/`);
    }
  }
}

async function main() {
  const projects = JSON.parse(fs.readFileSync(path.join(ROOT, 'projects.json'), 'utf8'));
  const byProject = Object.fromEntries(projects.map((p) => [p.slug, p]));
  fs.mkdirSync(POSTS_OUT, { recursive: true });
  fs.mkdirSync(PROJECTS_OUT, { recursive: true });

  const posts = await gatherPosts(projects);

  for (const post of posts) {
    if (write(path.join(POSTS_OUT, `${post.slug}.html`), postPage(post, byProject))) {
      console.log(`  built  blog/posts/${post.slug}.html`);
    }
  }
  const home = path.join(ROOT, 'index.html');
  write(home, homePage(fs.readFileSync(home, 'utf8'), projects));
  write(path.join(PROJECTS_OUT, 'index.html'), projectsIndex(projects, posts));
  write(path.join(ROOT, 'blog', 'index.html'), writingIndex(posts, byProject));
  for (const p of projects) {
    write(path.join(PROJECTS_OUT, p.slug, 'index.html'), projectPage(p, posts, byProject));
  }
  write(RSS_FILE, rss(posts));
  removeStale(posts, projects);
  console.log(`  ${posts.length} posts, ${projects.length} projects`);
}

main().catch((err) => {
  console.error(`build failed: ${err.message}`);
  process.exit(1);
});
