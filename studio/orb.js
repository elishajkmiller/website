// Hexorbs: a repo drawn as a hexagon planet. Layer 0 (the core) holds the constants and config; each layer out is one
// file, and each function is a raised hexagon tile on its file's shell. Pipes (calls) and wires (constant reads) run
// between the tiles through holes in them, with pulses flowing from caller into callee and from constant out to reader.
import * as THREE from '/js/vendor/three/three.module.js';

export { THREE };

const PHI = (1 + Math.sqrt(5)) / 2;
const ICO_V = [[-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0], [0, -1, PHI], [0, 1, PHI],
  [0, -1, -PHI], [0, 1, -PHI], [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1]];
const ICO_F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6],
  [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
const V = (a) => new THREE.Vector3(...a);
const cache = new Map();

// Goldberg polyhedron of frequency n (10n^2+2 cells: 12 pentagons, the rest hexagons) on the unit sphere.
export function goldberg(n) {
  if (cache.has(n)) return cache.get(n);
  const base = ICO_V.map(a => V(a).normalize());
  const verts = [], index = new Map(), tris = [];
  const vid = (p) => {
    p = p.clone().normalize();
    const key = p.toArray().map(x => Math.round(x * 1e5)).join(',');
    if (!index.has(key)) { index.set(key, verts.length); verts.push(p); }
    return index.get(key);
  };
  for (const [a, b, c] of ICO_F) {
    const A = base[a], B = base[b], C = base[c];
    const grid = {};
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++)
      grid[i + ',' + j] = vid(A.clone().addScaledVector(B.clone().sub(A), i / n).addScaledVector(C.clone().sub(A), j / n));
    for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) {
      tris.push([grid[i + ',' + j], grid[(i + 1) + ',' + j], grid[i + ',' + (j + 1)]]);
      if (i + j < n - 1) tris.push([grid[(i + 1) + ',' + j], grid[(i + 1) + ',' + (j + 1)], grid[i + ',' + (j + 1)]]);
    }
  }
  const cents = tris.map(t => t.reduce((s, k) => s.add(verts[k]), new THREE.Vector3()).normalize());
  const around = verts.map(() => []);
  tris.forEach((t, k) => t.forEach(a => around[a].push(k)));
  const faces = verts.map((v, i) => {
    const e1 = v.clone().cross(V([0.3, 0.5, 0.8])).normalize();
    const e2 = v.clone().cross(e1);
    return around[i].map(k => cents[k]).sort((p, q) => Math.atan2(p.dot(e2), p.dot(e1)) - Math.atan2(q.dot(e2), q.dot(e1)));
  });
  const g = { centers: verts, faces };
  cache.set(n, g);
  return g;
}

function hashDir(s) {   // a fixed direction from a name, for things with nothing placed to lean toward
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const u = ((h >>> 0) % 10007) / 10007, w = ((Math.imul(h, 2654435761) >>> 0) % 10009) / 10009;
  const z = 2 * u - 1, a = 2 * Math.PI * w, s2 = Math.sqrt(1 - z * z);
  return new THREE.Vector3(s2 * Math.cos(a), s2 * Math.sin(a), z);
}

// Where everything goes: each layer's radius, frequency and cells, and each item's cell. Items lean toward what they
// are linked to, so pipes run mostly straight in and out like a call tree.
export function layout(data) {
  const L = data.layers.length;
  const count = new Array(L).fill(0);
  data.items.forEach(it => count[it[0]]++);
  const gap = L > 1 ? 0.7 / (L - 1) : 0;
  const layers = data.layers.map((l, i) => {
    const radius = L > 1 ? 0.3 + gap * i : 1;
    let n = Math.max(1, Math.round(radius * 5));   // cells about the same size on every shell
    while (10 * n * n + 2 < count[i] * 1.3) n++;
    return { ...l, radius, depth: L > 1 ? Math.min(0.03, gap * 0.55) : 0.03, n, cells: goldberg(n), count: count[i] };
  });
  const nb = data.items.map(() => []);
  for (const [a, b] of data.links) { nb[a].push(b); nb[b].push(a); }
  const dir = data.items.map(it => hashDir(it[1] + '@' + it[0]));
  const cell = new Array(data.items.length).fill(-1);
  const byLayer = layers.map(() => []);
  data.items.forEach((it, i) => byLayer[it[0]].push(i));
  for (let pass = 0; pass < 2; pass++) {
    const placed = new Set();
    for (let li = 0; li < L; li++) {
      const { centers } = layers[li].cells;
      const free = new Set(centers.keys());
      const order = byLayer[li].slice().sort((a, b) => nb[b].length - nb[a].length || a - b);
      for (const i of order) {
        const want = new THREE.Vector3();
        for (const j of nb[i]) if (pass === 1 || placed.has(j)) want.add(dir[j]);
        if (want.lengthSq() < 1e-9) want.copy(hashDir(data.items[i][1] + '@' + data.items[i][0]));
        want.normalize();
        let best = -1, bd = -2;
        for (const c of free) { const d = centers[c].dot(want); if (d > bd) { bd = d; best = c; } }
        free.delete(best);
        cell[i] = best;
        dir[i] = centers[best].clone();
        placed.add(i);
      }
    }
  }
  return { layers, cell, dir, nb };
}

const WHITE = new THREE.Color('#ffffff'), SIDE = new THREE.Color('#8a8a8a'), HOLE = new THREE.Color('#050505');
const RED = new THREE.Color('#ff1a1a');

const PIPE_VERT = `
attribute float aT; attribute float aKind; attribute float aTop;
uniform float uTop; varying float vT; varying float vKind; varying float vHide;
void main() {
  vT = aT; vKind = aKind; vHide = aTop > uTop + 0.5 ? 1.0 : 0.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const PIPE_FRAG = `
uniform float uTime; uniform float uDim;
varying float vT; varying float vKind; varying float vHide;
void main() {
  if (vHide > 0.5) discard;
  float flow = vKind < 0.5 ? vT : 1.0 - vT;   // calls flow into the callee, constants flow out to the reader
  float p = fract(flow * 1.5 - uTime * 0.35);
  float pulse = smoothstep(0.8, 1.0, p);
  vec3 c = vKind < 0.5 ? vec3(0.55) + pulse * vec3(1.0, 0.05, 0.05) * 2.0 : vec3(0.22) + pulse * vec3(0.6);
  gl_FragColor = vec4(c * uDim, 1.0);
}`;

// A path from p to q: drop or climb between shells first, then swing round at the far shell's height.
function route(a, ra, b, rb, steps) {
  const pts = [];
  const ang = Math.acos(Math.min(1, Math.max(-1, a.dot(b))));
  const axis = a.clone().cross(b);
  if (axis.lengthSq() < 1e-12) axis.copy(a).cross(V([0.3, 0.7, 0.1]));
  axis.normalize();
  const same = Math.abs(ra - rb) < 1e-6;
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const turn = same ? t : THREE.MathUtils.smoothstep(t, 0.25, 1);
    const climb = same ? 0 : THREE.MathUtils.smoothstep(t, 0, 0.6);
    const r = ra + (rb - ra) * climb + (same ? Math.sin(Math.PI * t) * (0.04 + ang * 0.05) : 0);
    pts.push(a.clone().applyAxisAngle(axis, ang * turn).multiplyScalar(r));
  }
  return pts;
}

export class Orb {
  constructor(data, { steps = 12 } = {}) {
    this.data = data;
    this.lay = layout(data);
    this.group = new THREE.Group();
    this.top = data.layers.length - 1;
    this.meshes = [];
    this.glass = [];
    const holed = new Set();
    for (const [a, b] of data.links) { holed.add(a); holed.add(b); }
    this.holed = holed;
    this.buildTiles();
    this.buildPipes(steps);
    this.selected = null;
    this.setTop(this.top);
  }

  tileTop(i) {   // the middle of an item's tile, where its pipes leave through the hole
    const L = this.lay.layers[this.data.items[i][0]];
    return { dir: this.lay.dir[i], r: L.radius + L.depth * 0.3 };
  }

  buildTiles() {
    const { data, lay } = this;
    lay.layers.forEach((L, li) => {
      const pos = [], col = [], triItem = [], range = new Map(), lid = [];
      const tri = (p, q, r, c, item) => { pos.push(...p.toArray(), ...q.toArray(), ...r.toArray()); for (let k = 0; k < 3; k++) { col.push(c.r, c.g, c.b); lid.push(c !== SIDE && c !== HOLE); } triItem.push(item); };
      data.items.forEach((it, i) => {
        if (it[0] !== li) return;
        const start = pos.length / 3;
        const c = L.cells.centers[lay.cell[i]];
        const ring = L.cells.faces[lay.cell[i]].map(q => q.clone().lerp(c, 0.12).normalize());
        const lo = ring.map(q => q.clone().multiplyScalar(L.radius));
        const hi = ring.map(q => q.clone().multiplyScalar(L.radius + L.depth));
        const mid = c.clone().multiplyScalar(L.radius + L.depth);
        const k = ring.length;
        const top = it[3] === 0 ? WHITE : it[3] === 1 ? new THREE.Color('#d0d0d0') : new THREE.Color('#bdbdbd');
        for (let j = 0; j < k; j++) {
          const j2 = (j + 1) % k;
          tri(lo[j], lo[j2], hi[j2], SIDE, i); tri(lo[j], hi[j2], hi[j], SIDE, i);
          if (this.holed.has(i)) {   // a hexagon ring on top with a dark hole down the middle
            const inA = hi[j].clone().lerp(mid, 0.55), inB = hi[j2].clone().lerp(mid, 0.55);
            const dA = inA.clone().setLength(L.radius), dB = inB.clone().setLength(L.radius);
            tri(hi[j], hi[j2], inB, top, i); tri(hi[j], inB, inA, top, i);
            tri(inA, inB, dB, HOLE, i); tri(inA, dB, dA, HOLE, i);
          } else tri(mid, hi[j], hi[j2], top, i);
        }
        range.set(i, [start, pos.length / 3]);
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
      m.userData = { triItem, range, base: col.slice(), lid, layer: li };
      this.group.add(m);
      this.meshes.push(m);
    });
  }

  glassFor(li) {   // the empty cells of a shell as dark glass with white edges, so the outside reads as a planet
    if (this.glass[li]) return this.glass[li];
    const L = this.lay.layers[li];
    const used = new Set(this.data.items.map((it, i) => it[0] === li ? this.lay.cell[i] : -1));
    const pos = [], edge = [];
    L.cells.centers.forEach((c, ci) => {
      if (used.has(ci)) return;
      const ring = L.cells.faces[ci].map(q => q.clone().lerp(c, 0.06).normalize().multiplyScalar(L.radius));
      const m = c.clone().multiplyScalar(L.radius);
      ring.forEach((q, j) => {
        const q2 = ring[(j + 1) % ring.length];
        pos.push(...m.toArray(), ...q.toArray(), ...q2.toArray());
        edge.push(...q.toArray(), ...q2.toArray());
      });
    });
    const g = new THREE.Group();
    const fill = new THREE.BufferGeometry();
    fill.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.add(new THREE.Mesh(fill, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.86, side: THREE.DoubleSide, depthWrite: false })));
    const lines = new THREE.BufferGeometry();
    lines.setAttribute('position', new THREE.Float32BufferAttribute(edge, 3));
    g.add(new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28, depthWrite: false })));
    g.renderOrder = 2;
    this.group.add(g);
    this.glass[li] = g;
    return g;
  }

  buildPipes(steps) {
    const pos = [], aT = [], aKind = [], aTop = [];
    for (const [a, b, k] of this.data.links) {
      const A = this.tileTop(a), B = this.tileTop(b);
      const pts = route(A.dir, A.r, B.dir, B.r, steps);
      const top = Math.max(this.data.items[a][0], this.data.items[b][0]);
      for (let s = 0; s < steps; s++) {
        pos.push(...pts[s].toArray(), ...pts[s + 1].toArray());
        aT.push(s / steps, (s + 1) / steps);
        aKind.push(k, k); aTop.push(top, top);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aT', new THREE.Float32BufferAttribute(aT, 1));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(aKind, 1));
    g.setAttribute('aTop', new THREE.Float32BufferAttribute(aTop, 1));
    this.pipeMat = new THREE.ShaderMaterial({
      vertexShader: PIPE_VERT, fragmentShader: PIPE_FRAG,
      uniforms: { uTime: { value: 0 }, uTop: { value: this.top }, uDim: { value: Math.min(1, 14 / Math.sqrt(this.data.links.length + 1)) } },
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.pipes = new THREE.LineSegments(g, this.pipeMat);
    this.group.add(this.pipes);
  }

  // Show the core out to layer k; layer k wears the glass.
  setTop(k) {
    this.top = Math.max(0, Math.min(this.data.layers.length - 1, k));
    this.meshes.forEach((m, li) => {
      m.visible = li <= this.top;
      const f = this.top ? 0.35 + 0.65 * Math.pow(li / this.top, 1.5) : 1;   // deeper shells darker
      m.material.color.setScalar(f);
    });
    this.glass.forEach((g, li) => { if (g) g.visible = false; });
    this.glassFor(this.top).visible = true;
    this.pipeMat.uniforms.uTop.value = this.top;
  }

  // Light one function: its tile red, thick pipes in from its callers (red) and out to what it calls (white).
  select(i) {
    if (this.sel) { this.group.remove(this.sel); this.sel.traverse(o => o.geometry && o.geometry.dispose()); this.sel = null; }
    this.paint(this.selected, null);
    this.selected = i;
    if (i == null) { this.pipeMat.uniforms.uDim.value = this.dim0 ?? this.pipeMat.uniforms.uDim.value; return; }
    this.dim0 = this.dim0 ?? this.pipeMat.uniforms.uDim.value;
    this.pipeMat.uniforms.uDim.value = this.dim0 * 0.35;
    this.paint(i, RED);
    this.sel = new THREE.Group();
    const callIn = new THREE.MeshBasicMaterial({ color: RED }), callOut = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const wire = new THREE.MeshBasicMaterial({ color: 0x9a9a9a });
    for (const [a, b, k] of this.data.links) {
      if (a !== i && b !== i) continue;
      const A = this.tileTop(a), B = this.tileTop(b);
      const curve = new THREE.CatmullRomCurve3(route(A.dir, A.r, B.dir, B.r, 16));
      const mat = k === 1 ? wire : b === i ? callIn : callOut;
      this.sel.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 32, k === 1 ? 0.0035 : 0.006, 6, false), mat));
    }
    this.group.add(this.sel);
  }

  paint(i, color) {
    if (i == null) return;
    const m = this.meshes[this.data.items[i][0]];
    const [s, e] = m.userData.range.get(i);
    const attr = m.geometry.getAttribute('color');
    for (let v = s; v < e; v++) {
      const b = m.userData.base;
      if (color && m.userData.lid[v]) attr.setXYZ(v, color.r, color.g, color.b);
      else attr.setXYZ(v, b[v * 3], b[v * 3 + 1], b[v * 3 + 2]);
    }
    attr.needsUpdate = true;
  }

  // The item under a ray, among the shells now showing.
  pick(raycaster) {
    const hits = raycaster.intersectObjects(this.meshes.filter(m => m.visible), false);
    if (!hits.length) return null;
    return hits[0].object.userData.triItem[hits[0].faceIndex];
  }

  info(i) {
    const it = this.data.items[i];
    const calls = [], callers = [], reads = [];
    for (const [a, b, k] of this.data.links) {
      if (a === i) (k === 1 ? reads : calls).push(b);
      if (b === i) (k === 1 ? reads : callers).push(a);
    }
    return { name: it[1], file: this.data.layers[it[0]].file, layer: it[0], lines: it[2], kind: ['function', 'constant', 'config file'][it[3]], calls, callers, reads };
  }

  tick(seconds) { this.pipeMat.uniforms.uTime.value = seconds; }
}

export async function loadOrb(repo) {
  const r = await fetch('/studio/orbs/' + encodeURIComponent(repo) + '.json');
  if (!r.ok) throw new Error('no orb for ' + repo);
  return r.json();
}

// Drag to spin (with a little coast), wheel or pinch to zoom. Calls onTap(x, y) for a press that did not move.
export function spinControls(el, target, camera, { onTap, minZ = 1.6, maxZ = 7 } = {}) {
  const ptrs = new Map();
  let vx = 0, vy = 0, moved = 0, pinch = 0;
  const q = new THREE.Quaternion();
  const turn = (dx, dy) => {
    q.setFromEuler(new THREE.Euler(dy * 0.006, dx * 0.006, 0, 'XYZ'));
    target.quaternion.premultiply(q);
  };
  el.addEventListener('pointerdown', (e) => { ptrs.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; vx = vy = 0; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    const [x, y] = ptrs.get(e.pointerId);
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) camera.position.z = THREE.MathUtils.clamp(camera.position.z * pinch / d, minZ, maxZ);
      pinch = d; moved = 99;
      return;
    }
    vx = e.clientX - x; vy = e.clientY - y;
    moved += Math.abs(vx) + Math.abs(vy);
    turn(vx, vy);
  });
  const up = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch = 0;
    if (moved < 6 && onTap) onTap(e.clientX, e.clientY);
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', (e) => { e.preventDefault(); camera.position.z = THREE.MathUtils.clamp(camera.position.z * Math.exp(e.deltaY * 0.001), minZ, maxZ); }, { passive: false });
  return {
    coast() { if (ptrs.size) return true; if (Math.abs(vx) + Math.abs(vy) > 0.05) { vx *= 0.94; vy *= 0.94; turn(vx, vy); return true; } return false; },
  };
}
