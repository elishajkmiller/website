// The home page's hexorbs: every repo planet on one canvas, slowly turning. Tap one to present it.
import { THREE, Orb, loadOrb } from '/studio/orb.js?v=2';

const stage = document.getElementById('orbs');
const canvas = document.getElementById('orbs-c');
const listEl = document.getElementById('orbs-list');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const go = (repo) => '/studio/orb/?repo=' + encodeURIComponent(repo) + '&present=1';

const index = await (await fetch('/studio/orbs/index.json')).json();
listEl.innerHTML = index.map(o => '<a class="btn alt" href="' + go(o.repo) + '">' + o.title.replace(/[&<>"]/g, '') + '</a>').join('');

let started = false;
new IntersectionObserver((seen) => {
  if (seen[0].isIntersecting && !started) { started = true; start(); }
}, { rootMargin: '200px' }).observe(stage);

async function start() {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); }
  catch (e) { stage.hidden = true; return; }   // no WebGL: the buttons below still work
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
  camera.position.z = 6;
  scene.add(new THREE.AmbientLight(0xffffff, 1.3));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-1.5, 2, 3);
  scene.add(sun);

  const orbs = await Promise.all(index.map(async (o, k) => {
    const orb = new Orb(await loadOrb(o.repo), { steps: 6 });
    const holder = new THREE.Group();
    holder.add(orb.group);
    holder.quaternion.setFromEuler(new THREE.Euler(0.3 + k * 0.4, k * 1.1, 0));
    scene.add(holder);
    const tag = document.createElement('div');
    tag.className = 'orb-tag';
    tag.innerHTML = '<b></b><span></span>';
    tag.querySelector('b').textContent = o.title;
    tag.querySelector('span').textContent = (o.layers - 1) + ' files · ' + o.functions + ' functions';
    stage.appendChild(tag);
    return { ...o, orb, holder, tag, spin: 0.08 + 0.03 * (k % 3) };
  }));

  // honeycomb rows: 4 then 3 on wide screens, 2-3-2 on narrow ones
  let hot = -1;
  function place() {
    const w = stage.clientWidth, h = stage.clientHeight;
    renderer.setSize(w, h, false);
    const rows = w / h > 1.2 ? [4, 3] : [2, 3, 2];
    const across = Math.max(...rows) * 2.5, down = rows.length * 2.9 + 0.3;
    const scale = Math.max(across / w, down / h);
    camera.left = -w * scale / 2; camera.right = w * scale / 2;
    camera.top = h * scale / 2; camera.bottom = -h * scale / 2;
    camera.updateProjectionMatrix();
    let k = 0;
    rows.forEach((n, r) => {
      for (let c = 0; c < n && k < orbs.length; c++, k++) {
        const o = orbs[k];
        o.holder.position.set((c - (n - 1) / 2) * 2.5, ((rows.length - 1) / 2 - r) * 2.9 + 0.3, 0);
        const p = o.holder.position.clone().project(camera);
        o.px = [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h];
        o.pr = 1 / scale;
        o.tag.style.left = o.px[0] + 'px';
        o.tag.style.top = (o.px[1] + o.pr * 1.03) + 'px';
      }
    });
  }
  addEventListener('resize', place);
  place();

  const under = (e) => {
    const b = canvas.getBoundingClientRect();
    const x = e.clientX - b.left, y = e.clientY - b.top;
    return orbs.findIndex(o => Math.hypot(x - o.px[0], y - o.px[1]) < o.pr * 1.05);
  };
  canvas.addEventListener('pointermove', (e) => {
    hot = under(e);
    canvas.style.cursor = hot >= 0 ? 'pointer' : 'default';
    orbs.forEach((o, k) => o.tag.classList.toggle('hot', k === hot));
  });
  canvas.addEventListener('pointerleave', () => { hot = -1; orbs.forEach(o => o.tag.classList.remove('hot')); });
  canvas.addEventListener('click', (e) => { const k = under(e); if (k >= 0) location.href = go(orbs[k].repo); });

  let visible = true;
  new IntersectionObserver((seen) => { visible = seen[0].isIntersecting; }).observe(stage);
  const clock = new THREE.Clock();
  const up = new THREE.Vector3(0, 1, 0);
  renderer.setAnimationLoop(() => {
    const dt = Math.min(0.05, clock.getDelta());
    if (!visible) return;
    orbs.forEach((o, k) => {
      o.orb.tick(clock.elapsedTime);
      if (!calm) o.holder.rotateOnWorldAxis(up, dt * o.spin * (k === hot ? 4 : 1));
      const s = k === hot ? 1.06 : 1;
      o.holder.scale.lerp(new THREE.Vector3(s, s, s), 0.15);
    });
    renderer.render(scene, camera);
  });
}
