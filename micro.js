// Close-ups: microscope views in their own window over the body, loaded only when opened.
// Skin: OrganUI Skin model (CC0, github.com/organui/skin-3d) + the five layers of the epidermis.
// Muscle fibre, sarcomere and nerve-muscle junction: original schematic models.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const mat = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.4, ...o });
const along = (geo) => geo.rotateZ(-Math.PI / 2); // cylinders lie along x

const CSS = `
#micro { position:fixed; inset:0; z-index:19; background:radial-gradient(120% 90% at 40% 40%, #1d1a18, #08090b); display:none; }
#micro.show { display:block; animation:fadeIn .3s; }
#mStage { position:absolute; inset:0; }
#mStage canvas { display:block; width:100%; height:100%; }
.mtop { position:absolute; top:16px; left:16px; right:16px; display:flex; gap:10px; align-items:center; z-index:2; pointer-events:none; }
.mtop > * { pointer-events:auto; }
.mtabs { display:flex; gap:4px; padding:4px; border-radius:999px; background:var(--glass); border:1px solid var(--line); backdrop-filter:blur(20px); -webkit-backdrop-filter:blur(20px); overflow-x:auto; max-width:calc(100vw - 90px); scrollbar-width:none; }
.mtabs button { border:0; background:none; color:var(--muted); height:36px; padding:0 14px; border-radius:999px; cursor:pointer; font-weight:600; font-size:13.5px; white-space:nowrap; }
.mtabs button.on { background:var(--accent); color:#1b1408; }
#mClose { margin-left:auto; background:var(--glass); border:1px solid var(--line); width:42px; height:42px; }
.mside { position:absolute; top:74px; right:16px; bottom:16px; width:340px; border-radius:22px; padding:20px 20px 16px; overflow:auto; z-index:2; }
.mside small { color:var(--accent); font-size:11.5px; text-transform:uppercase; letter-spacing:.08em; font-weight:600; }
.mside h2 { margin:2px 0 10px; }
#mInfo h4 { margin:14px 0 4px; font-size:15px; }
#mInfo p, .mside p { color:var(--soft); font-size:14px; line-height:1.55; margin:0 0 8px; }
.mlist { display:flex; flex-wrap:wrap; gap:6px; margin-top:12px; }
.mlist button { border:1px solid var(--line); background:rgba(255,255,255,.04); color:var(--soft); border-radius:999px; padding:6px 11px; cursor:pointer; font-size:12.5px; }
.mlist button.on, .mlist button:hover { border-color:rgba(232,185,90,.6); color:var(--accent2); }
#mCtl label { display:block; color:var(--muted); font-size:12.5px; margin:10px 0 4px; }
#mCtl input[type=range] { width:100%; accent-color:var(--accent); }
#mCtl .row { display:flex; gap:8px; margin-top:10px; flex-wrap:wrap; }
#mCtl .btn { flex:1; height:38px; }
#mCtl .btn.on { border-color:rgba(232,185,90,.6); color:var(--accent2); background:var(--accentBg); }
.msteps { margin:10px 0 0; padding-left:18px; color:var(--muted); font-size:13px; line-height:1.5; }
.msteps li.on { color:var(--accent2); font-weight:600; }
.mmeasure { font-variant-numeric:tabular-nums; color:var(--soft); font-size:13px; margin-top:8px; }
.mcredit { color:var(--muted) !important; font-size:11.5px !important; margin-top:14px !important; }
#mTip { position:fixed; pointer-events:none; background:rgba(14,15,18,.85); border:1px solid var(--line2); padding:4px 11px; border-radius:999px; font-size:13px; display:none; z-index:3; white-space:nowrap; }
.mtag { position:absolute; transform:translate(-50%,-50%); background:rgba(14,15,18,.78); border:1px solid var(--line2); color:var(--text); border-radius:999px; padding:2px 9px; font-size:11.5px; white-space:nowrap; pointer-events:none; z-index:1; }
@media (max-width:860px) {
  .mtop { top:12px; left:12px; right:12px; }
  .mside { top:auto; left:0; right:0; bottom:0; width:auto; height:42vh; border-radius:22px 22px 0 0; padding:16px; }
}`;

// ---------- the five scenes ----------
const SCENES = {
  skin: { title: 'Skin layers', build: buildSkin },
  fibre: { title: 'Muscle fibre', build: buildFibre },
  sarcomere: { title: 'Sarcomere', build: buildSarcomere },
  nmj: { title: 'Nerve-muscle junction', build: buildNmj },
};

let R = null; // renderer, scene, camera, controls, current {parts, tick, tags}
function setup() {
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const el = document.createElement('div'); el.id = 'micro'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Close-up');
  el.innerHTML = `<div id="mStage"></div>
    <div class="mtop"><div class="mtabs">${Object.entries(SCENES).map(([k, s]) => `<button data-m="${k}">${s.title}</button>`).join('')}</div>
    <button class="ib" id="mClose" aria-label="Close the close-up" title="Back to the body (Esc)"><svg class="icon"><use href="#i-x"/></svg></button></div>
    <aside class="mside glass"><small id="mKicker">Close-up</small><h2 id="mTitle"></h2><div id="mCtl"></div><div id="mInfo"></div><div class="mlist" id="mList"></div><p class="mcredit" id="mCredit"></p></aside>
    <div id="mTip"></div><div id="mTags"></div>`;
  document.body.appendChild(el);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.toneMapping = THREE.ACESFilmicToneMapping;
  $('mStage').appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.6;
  const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 200); scene.add(camera);
  const kl = new THREE.DirectionalLight(0xfff1dd, 2.2); kl.position.set(2, 3, 4); camera.add(kl);
  scene.add(new THREE.HemisphereLight(0xfff4e6, 0x201610, 0.6));
  const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.zoomToCursor = true;
  const root = new THREE.Group(); scene.add(root);
  R = { renderer, scene, camera, controls, root, cur: null, kind: null };
  const resize = () => { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h;
    if (w <= 860) camera.setViewOffset(w, h, 0, h * 0.2, w, h); else camera.clearViewOffset(); // phones: the info sheet covers the bottom
    camera.updateProjectionMatrix(); };
  addEventListener('resize', resize); resize();
  el.querySelectorAll('[data-m]').forEach(b => b.onclick = () => show(b.dataset.m));
  $('mClose').onclick = close;
  addEventListener('keydown', e => { if (e.key === 'Escape' && el.classList.contains('show')) { e.stopPropagation(); close(); } }, true);
  // hover names, click to read about a part
  const ray = new THREE.Raycaster(), v = new THREE.Vector2(), tip = $('mTip');
  const hit = e => { v.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(v, camera);
    const objs = R.cur ? R.cur.parts.flatMap(p => p.objs.filter(o => o.visible && o.parent && o.parent.visible !== false)) : [];
    const h = ray.intersectObjects(objs, false)[0]; return h && R.cur.parts.find(p => p.objs.includes(h.object)); };
  renderer.domElement.addEventListener('pointermove', e => { if (e.buttons) return; const p = hit(e); tip.style.display = p ? 'block' : 'none'; renderer.domElement.style.cursor = p ? 'pointer' : 'grab';
    if (p) { tip.textContent = p.name; tip.style.left = e.clientX + 14 + 'px'; tip.style.top = e.clientY + 12 + 'px'; } });
  let down = null;
  renderer.domElement.addEventListener('pointerdown', e => down = [e.clientX, e.clientY]);
  renderer.domElement.addEventListener('pointerup', e => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) { const p = hit(e); if (p) pick(p); } });
}

function pick(p) {
  R.cur.parts.forEach(q => q.objs.forEach(o => o.material.emissive && o.material.emissive.setHex(q === p ? 0x5a3a10 : (o.userData.glow || 0))));
  $('mInfo').innerHTML = `<h4>${esc(p.name)}</h4><p>${esc(p.info)}</p>`;
  document.querySelectorAll('#mList button').forEach(b => b.classList.toggle('on', b.textContent === p.name));
}

async function show(kind) {
  if (!SCENES[kind]) kind = 'skin';
  R.kind = kind;
  document.querySelectorAll('#micro [data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === kind));
  if (R.cur && R.cur.dispose) R.cur.dispose();
  R.root.clear(); $('mTags').innerHTML = ''; $('mCtl').innerHTML = ''; $('mList').innerHTML = '';
  $('mTitle').textContent = SCENES[kind].title; $('mInfo').innerHTML = '<p>Loading…</p>';
  const cur = await SCENES[kind].build(R.root);
  if (R.kind !== kind) return; // switched while loading
  R.cur = cur;
  $('mInfo').innerHTML = `<p>${cur.intro}</p>`; $('mCredit').innerHTML = cur.credit || 'Original schematic model, not to scale.';
  $('mList').innerHTML = cur.parts.map(p => `<button>${esc(p.name)}</button>`).join('');
  $('mList').querySelectorAll('button').forEach((b, i) => b.onclick = () => pick(cur.parts[i]));
  if (cur.ctl) { $('mCtl').innerHTML = cur.ctl; cur.bind(); }
  cur.tags = (cur.tags || []).map(([text, pos]) => { const t = document.createElement('div'); t.className = 'mtag'; t.textContent = text; $('mTags').appendChild(t); return [t, pos]; });
  const far = Math.max(1, 1.3 / R.camera.aspect); // tall phone screens: step back so the model fits the width
  R.controls.target.copy(cur.view[1]); R.camera.position.copy(cur.view[0]).sub(cur.view[1]).multiplyScalar(far).add(cur.view[1]); R.controls.update();
}

const v3 = new THREE.Vector3();
function loop(t) {
  R.controls.update();
  if (R.cur && R.cur.tick) R.cur.tick(t);
  R.renderer.render(R.scene, R.camera);
  if (R.cur) for (const [el, pos] of R.cur.tags) { v3.copy(typeof pos === 'function' ? pos() : pos).project(R.camera);
    el.style.display = v3.z < 1 ? 'block' : 'none'; el.style.left = (v3.x + 1) / 2 * innerWidth + 'px'; el.style.top = (1 - v3.y) / 2 * innerHeight + 'px'; }
}
export function openMicro(kind) {
  if (!R) setup();
  $('micro').classList.add('show'); R.renderer.setAnimationLoop(loop); show(kind);
}
function close() { $('micro').classList.remove('show'); R.renderer.setAnimationLoop(null); $('mTip').style.display = 'none'; }

// ---------- skin ----------
const SKIN = {
  epidermis: ['Epidermis', 'The outer layer of the skin. It has no blood vessels: it is stacked keratinocytes that are born at the bottom and flatten and die as they rise. Turn on "Show the 5 layers" to see its strata.'],
  'papillary-dermis': ['Papillary dermis', 'The thin, loose top of the dermis. Its finger-like dermal papillae lock into the epidermis (they make fingerprints) and carry capillaries and touch receptors.'],
  'reticular-dermis': ['Reticular dermis', 'The thick, dense part of the dermis: tough collagen and elastic fibres that give skin its strength and stretch. Hair follicles, glands and larger vessels sit here.'],
  hypodermis: ['Hypodermis (subcutaneous layer)', 'Fat and loose connective tissue under the skin. It insulates, cushions, stores energy and anchors the skin to the muscle below. Not part of the skin proper.'],
  'hair-shaft': ['Hair shaft', 'The visible part of a hair: dead, hard keratin.'],
  'hair-follicle': ['Hair follicle', 'A tube of epidermis reaching down into the dermis. The hair grows from the bulb at its base, fed by a small papilla of blood vessels.'],
  'sebaceous-gland': ['Sebaceous gland', 'Releases sebum (oil) into the hair follicle, keeping hair and skin soft and waterproof.'],
  'arrector-pili': ['Arrector pili muscle', 'A tiny smooth muscle from the follicle to the dermis. When it contracts (cold, fear) the hair stands up: goosebumps.'],
  'sweat-gland': ['Sweat gland (eccrine)', 'A coiled gland deep in the dermis. Its duct carries sweat up to a pore; sweat evaporating cools the body.'],
  arteries: ['Arteries and arterioles', 'Bring oxygen-rich blood into the dermis. The epidermis is fed only by diffusion from these vessels.'],
  veins: ['Veins and venules', 'Carry blood back out of the skin. Widening or narrowing skin vessels helps control body temperature.'],
  nerve: ['Cutaneous nerve', 'Carries touch, pain, temperature and pressure signals from the skin\'s receptors to the spinal cord.'],
  'lamellar-corpuscle': ['Lamellar (Pacinian) corpuscle', 'An onion-like receptor deep in the dermis that senses vibration and deep pressure.'],
};
const STRATA = [ // bottom to top: [name, info, share of the epidermis thickness, colour]
  ['Stratum basale', 'One row of dividing stem cells on the basement membrane, making all the cells above. Also holds melanocytes (pigment) and Merkel cells (light touch).', 0.14, 0x8a4a3a],
  ['Stratum spinosum', 'Several layers of cells held together by desmosomes, which look like spines under the microscope. Langerhans immune cells live here.', 0.34, 0xb5705a],
  ['Stratum granulosum', 'Cells fill with keratohyalin granules, release waterproofing lipids and begin to die.', 0.14, 0xc99a6a],
  ['Stratum lucidum', 'A thin, clear band of dead cells. Only in thick skin: palms and soles.', 0.08, 0xe8d9b0],
  ['Stratum corneum', '15 to 30 layers of flat, dead, keratin-filled cells that flake off all the time. The main barrier against water loss and germs.', 0.3, 0xe3c7a0],
];
let draco = null;
async function buildSkin(root) {
  draco ||= new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
  const g = await new GLTFLoader().setDRACOLoader(draco).loadAsync('models/micro/skin.glb');
  root.add(g.scene);
  const parts = [], by = {};
  g.scene.traverse(o => { if (!o.isMesh || !SKIN[o.name]) return; o.material = o.material.clone(); o.material.side = THREE.DoubleSide; by[o.name] = o; parts.push({ name: SKIN[o.name][0], info: SKIN[o.name][1], objs: [o], id: o.name }); });
  // the five strata: stacked slabs across the epidermis
  const eb = new THREE.Box3().setFromObject(by.epidermis), sz = eb.getSize(new THREE.Vector3()), strata = new THREE.Group();
  let y = eb.min.y; // drawn 5× thicker so each stratum is readable
  for (const [name, info, share, color] of STRATA) {
    const h = Math.max(sz.y, 0.12) * share * 5, m = new THREE.Mesh(new THREE.BoxGeometry(sz.x, h, sz.z), mat(color, { roughness: 0.6 }));
    m.position.set((eb.min.x + eb.max.x) / 2, y + h / 2, (eb.min.z + eb.max.z) / 2); y += h;
    strata.add(m); parts.push({ name, info, objs: [m] });
  }
  strata.visible = false; root.add(strata);
  const layers = [['epidermis', 2], ['papillary-dermis', 1], ['reticular-dermis', 0], ['hypodermis', -1]];
  const base = new Map(layers.map(([k]) => [k, by[k].position.y]));
  const sep = k => { layers.forEach(([n, f]) => by[n].position.y = base.get(n) + f * k); strata.position.y = 2 * k; };
  return {
    parts, view: [new THREE.Vector3(5.2, 2.2, 6.4), new THREE.Vector3(0, -1.2, 0)],
    intro: 'A small block of skin, cut open. Top to bottom: epidermis, papillary and reticular dermis, and the fatty hypodermis, with a hair, glands, vessels, a nerve and a pressure receptor. Tap any part to read about it.',
    credit: 'Skin block: <a href="https://github.com/organui/skin-3d" target="_blank" rel="noopener">OrganUI Skin</a> schematic model (CC0). Epidermis layers added here (drawn 5× thicker). Not to scale.',
    ctl: `<div class="row"><button class="btn" id="mStrata">Show the 5 layers of the epidermis</button></div><label for="mSep">Pull the layers apart</label><input type="range" id="mSep" min="0" max="100" value="0">`,
    bind() {
      $('mStrata').onclick = () => { const on = $('mStrata').classList.toggle('on'); strata.visible = on; by.epidermis.visible = !on; };
      $('mSep').oninput = e => sep(e.target.value / 100 * 0.6);
    },
    tags: [['Epidermis', () => v3.set(eb.max.x, eb.max.y + strata.position.y, eb.max.z)], ['Dermis', () => new THREE.Box3().setFromObject(by['reticular-dermis']).max], ['Hypodermis', () => new THREE.Box3().setFromObject(by.hypodermis).max]],
  };
}

// ---------- muscle fibre: muscle > fascicle > fibre > myofibril, telescoped out like a textbook drawing ----------
function stripes(m, period) { // sarcomere banding along x: dark A bands, light I bands, thin dark Z lines
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vx;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvx = (modelMatrix * vec4(position, 1.0)).x;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vx;').replace('#include <color_fragment>', `#include <color_fragment>
      float f = fract(vx / ${period.toFixed(3)});
      diffuseColor.rgb *= (abs(f - 0.5) < 0.3 ? 0.55 : 1.15) * (f < 0.03 || f > 0.97 ? 0.4 : 1.0);`);
  };
  return m;
}
function buildFibre(root) {
  const parts = [], add = (name, info, ...objs) => { objs.forEach(o => root.add(o)); parts.push({ name, info, objs }); return objs[0]; };
  const cyl = (r, x0, x1, m, y = 0, z = 0, seg = 40) => { const c = new THREE.Mesh(along(new THREE.CylinderGeometry(r, r, x1 - x0, seg)), m); c.position.set((x0 + x1) / 2, y, z); return c; };
  const hex = (n, step) => { const out = [[0, 0]]; for (let ring = 1; out.length < n; ring++) for (let k = 0; k < 6 * ring && out.length < n; k++) { const a = k / (6 * ring) * Math.PI * 2; out.push([Math.cos(a) * ring * step, Math.sin(a) * ring * step]); } return out; };
  add('Tendon', 'Tough collagen cord that joins the muscle to bone. The sheaths around the muscle, its fascicles and fibres all merge into it.',
    new THREE.Mesh(along(new THREE.CylinderGeometry(2.05, 0.7, 2.2, 40)).translate(-5.1, 0, 0), mat(0xece5d6, { roughness: 0.7 })));
  add('Muscle (wrapped in epimysium)', 'A whole skeletal muscle, wrapped in a tough sheath called the epimysium. Inside are bundles called fascicles.',
    cyl(2.05, -4, -1, mat(0xa8392f, { roughness: 0.55 })));
  const fasc = hex(19, 0.86).map(([y, z], k) => cyl(0.42, -4, k ? -0.2 : 1.4, mat(0xb4473b), y, z));
  add('Fascicle (wrapped in perimysium)', 'A bundle of muscle fibres wrapped in perimysium. You can see fascicles as the "grain" of meat.', ...fasc);
  fasc[0].visible = false; // the centre fascicle is opened up below
  const fibres = hex(19, 0.18).map(([y, z], k) => cyl(0.085, -4, k ? 1.4 : 3.2, mat(0xc0564a), y, z, 16));
  add('Muscle fibre (one cell, wrapped in endomysium)', 'One muscle cell: very long, with many nuclei, wrapped in its own thin endomysium. Its membrane is the sarcolemma. A fibre is packed with myofibrils.', ...fibres);
  fibres[0].visible = false;
  const nuc = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8).scale(0.06, 0.018, 0.018), mat(0x5a3c8a), 8);
  for (let k = 0; k < 8; k++) { const a = k * 2.4; nuc.setMatrixAt(k, new THREE.Matrix4().makeTranslation(1.5 + k * 0.2, Math.cos(a) * 0.088, Math.sin(a) * 0.088)); }
  add('Nuclei', 'Muscle fibres have hundreds of nuclei, pushed to the edge just under the sarcolemma, because each fibre formed from many cells fused together.', nuc);
  const sheath = new THREE.Mesh(along(new THREE.CylinderGeometry(0.088, 0.088, 1.8, 24, 1, true)).translate(2.3, 0, 0), mat(0xd77a6a, { transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }));
  add('Sarcolemma', 'The muscle fibre\'s cell membrane. It carries the electrical signal from the nerve, and dips inward as T-tubules to reach every myofibril.', sheath);
  const myo = hex(7, 0.028).map(([y, z]) => cyl(0.012, 1.4, 4.6, stripes(mat(0xd88a7a, { roughness: 0.45 }), 0.24), y, z, 10));
  add('Myofibrils', 'Long chains of sarcomeres, end to end. Their lined-up dark and light bands make skeletal muscle look striped (striated).', ...myo);
  const sr = new THREE.Mesh(along(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 16, 1, true)).translate(3.9, 0, 0), mat(0x7fb0d6, { transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, wireframe: true }));
  add('Sarcoplasmic reticulum', 'A net of tubes around each myofibril that stores calcium. When the nerve signal arrives it releases calcium, which starts contraction.', sr);
  return {
    parts, view: [new THREE.Vector3(-1, 6, 15), new THREE.Vector3(-0.3, 0, 0)],
    intro: 'From a whole muscle down to the myofibrils, each level pulled out of the one before: muscle → fascicle → fibre → myofibril. Each myofibril is a chain of sarcomeres: open the Sarcomere tab to see one contract. Zoom in on the thin striped rods on the right.',
    tags: [['Tendon', new THREE.Vector3(-5.8, 1.2, 0)], ['Muscle', new THREE.Vector3(-2.5, 2.1, 0)], ['Fascicle', new THREE.Vector3(0.6, 0.45, 0)], ['Fibre', new THREE.Vector3(2.4, 0.12, 0)], ['Myofibrils', new THREE.Vector3(4.4, 0.06, 0)]],
  };
}

// ---------- sarcomere: actin slides over myosin as it contracts ----------
function buildSarcomere(root) {
  const parts = [], add = (name, info, ...objs) => { objs.forEach(o => root.add(o)); parts.push({ name, info, objs }); return objs; };
  const hexPts = (n, s) => { const out = []; for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const y = (i + j * 0.5) * s, z = j * s * 0.866; if (Math.hypot(y, z) <= n * s * 0.95) out.push([y, z]); } return out; };
  const thick = hexPts(2, 0.34), thin = [];
  thick.forEach(([y, z]) => [[0.196, 0], [-0.098, 0.17], [-0.098, -0.17]].forEach(([a, b]) => { const p = [+(y + a).toFixed(3), +(z + b).toFixed(3)]; if (!thin.some(q => q[0] === p[0] && q[1] === p[1])) thin.push(p); }));
  const R0 = 0.95;
  const zl = add('Z-disc', 'The border of the sarcomere. Thin (actin) filaments and titin are anchored here. During contraction the Z-discs are pulled toward each other.',
    ...[-1, 1].map(() => new THREE.Mesh(along(new THREE.CylinderGeometry(R0, R0, 0.03, 6)), mat(0x3d2a6a, { transparent: true, opacity: 0.85 }))));
  add('M-line', 'The middle of the sarcomere, where the thick (myosin) filaments are held together.',
    new THREE.Mesh(along(new THREE.CylinderGeometry(R0 * 0.92, R0 * 0.92, 0.02, 6)), mat(0x8a6ad0, { transparent: true, opacity: 0.45, depthWrite: false })));
  const myoGeo = along(new THREE.CylinderGeometry(0.035, 0.035, 1.6, 10));
  const myosin = new THREE.InstancedMesh(myoGeo, mat(0xd65a4a), thick.length);
  thick.forEach(([y, z], k) => myosin.setMatrixAt(k, new THREE.Matrix4().makeTranslation(0, y, z)));
  // myosin heads: little paddles along each thick filament, except the bare middle
  const headPos = []; thick.forEach(([y, z]) => { for (let x = -0.76; x <= 0.76; x += 0.08) if (Math.abs(x) > 0.1) for (let a = 0; a < 3; a++) headPos.push([x, y, z, a * 2.09 + x * 9, Math.sign(x)]); });
  const heads = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.012, 0.05, 2, 6).translate(0, 0.04, 0), mat(0xf08a6a), headPos.length);
  add('Myosin (thick filament)', 'Thick filaments made of myosin. Their heads grab actin, swing (the power stroke), let go using ATP and grab again, pulling the thin filaments toward the M-line.', myosin, heads);
  const actGeo = along(new THREE.CylinderGeometry(0.016, 0.016, 1.0, 8));
  const actin = new THREE.InstancedMesh(actGeo, mat(0x6fb0e8), thin.length * 2);
  add('Actin (thin filament)', 'Thin filaments of actin, with troponin and tropomyosin. Calcium moves tropomyosin aside so myosin heads can bind. They are fixed to the Z-disc and slide inward.', actin);
  const titinGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 40 }, (_, i) => new THREE.Vector3(i / 39, Math.sin(i * 1.2) * 0.012, Math.cos(i * 1.2) * 0.012))), 80, 0.005, 5);
  const titin = new THREE.InstancedMesh(titinGeo, mat(0xf5d68f), 12);
  add('Titin', 'A giant spring-like protein from the Z-disc to the M-line. It keeps myosin centred and springs the sarcomere back when the muscle relaxes.', titin);
  const band = (c, o) => new THREE.Mesh(new THREE.BoxGeometry(1, R0 * 1.75, R0 * 1.75), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false }));
  const A = band(0xd65a4a, 0.08), Hz = band(0xf5d68f, 0.1), I = [band(0x6fb0e8, 0.1), band(0x6fb0e8, 0.1)];
  const bands = new THREE.Group(); bands.add(A, Hz, ...I); bands.visible = false; root.add(bands);
  parts.push({ name: 'A band', info: 'The dark band: the length of the thick filaments (1.6 µm). It stays the same length when the muscle contracts.', objs: [A] });
  parts.push({ name: 'I band', info: 'The light band: thin filaments only, on both sides of a Z-disc. It gets shorter as the muscle contracts.', objs: I });
  parts.push({ name: 'H zone', info: 'The middle of the A band where there are only thick filaments. It shrinks, and can vanish, during contraction.', objs: [Hz] });
  let c = 0, play = false, t0 = 0;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3(), E = new THREE.Euler();
  const update = (t = 0) => {
    const L = 2.4 - 0.6 * c, h = L / 2; // sarcomere length in µm
    zl[0].position.x = -h; zl[1].position.x = h;
    let k = 0; thin.forEach(([y, z]) => { actin.setMatrixAt(k++, M.makeTranslation(-h + 0.5, y, z)); actin.setMatrixAt(k++, M.makeTranslation(h - 0.5, y, z)); });
    actin.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < 12; i++) { const [y, z] = thick[i % thick.length], s = i < 6 ? -1 : 1; titin.setMatrixAt(i, M.compose(P.set(s * h, y + 0.05, z), Q.setFromEuler(E.set(0, s < 0 ? 0 : Math.PI, 0)), S.set(h, 1, 1))); }
    titin.instanceMatrix.needsUpdate = true;
    const swing = play ? Math.sin(t * 0.012) * 0.45 : 0;
    headPos.forEach(([x, y, z, a, sg], i) => heads.setMatrixAt(i, M.compose(P.set(x, y + Math.cos(a) * 0.035, z + Math.sin(a) * 0.035), Q.setFromEuler(E.set(a - Math.PI / 2, 0, sg * (0.6 + swing))), S.set(1, 1, 1))));
    heads.instanceMatrix.needsUpdate = true;
    const hz = Math.max(0, L - 2.0); // gap between the thin filament tips
    A.scale.x = 1.6; Hz.scale.x = Math.max(hz, 0.001); Hz.visible = hz > 0.01;
    const iw = h - 0.8; I.forEach((m, j) => { m.scale.x = Math.max(iw, 0.001) * 2; m.position.x = (j ? 1 : -1) * h; });
    const el = $('mMeasure'); if (el) el.textContent = `Sarcomere ${L.toFixed(2)} µm · A band 1.60 µm · I band ${(2 * iw).toFixed(2)} µm · H zone ${hz.toFixed(2)} µm`;
  };
  update();
  return {
    parts, view: [new THREE.Vector3(1, 1.8, 5.6), new THREE.Vector3(0, 0, 0)],
    intro: 'One sarcomere, the unit that makes muscle contract: from one Z-disc to the next. Press Contract to watch the thin actin filaments (blue) slide over the thick myosin filaments (red). The filaments never get shorter; they slide.',
    ctl: `<div class="row"><button class="btn" id="mPlay">Contract</button><button class="btn" id="mBands">Show bands</button></div>
      <label for="mC">Contraction</label><input type="range" id="mC" min="0" max="100" value="0"><div class="mmeasure" id="mMeasure"></div>
      <ol class="msteps"><li>A nerve signal makes the sarcoplasmic reticulum release calcium.</li><li>Calcium binds troponin, which moves tropomyosin off actin's binding sites.</li><li>Myosin heads bind actin and pull (power stroke), then let go using ATP.</li><li>Thin filaments slide to the M-line: Z-discs move closer, I band and H zone shrink, A band stays the same.</li><li>Calcium is pumped back, and titin springs the sarcomere back to rest.</li></ol>`,
    bind() {
      $('mC').oninput = e => { c = e.target.value / 100; update(); };
      $('mPlay').onclick = () => { play = !play; $('mPlay').classList.toggle('on', play); $('mPlay').textContent = play ? 'Stop' : 'Contract'; t0 = performance.now(); };
      $('mBands').onclick = () => { bands.visible = $('mBands').classList.toggle('on'); };
      update();
    },
    tick(t) { if (!play) return; c = (1 - Math.cos((t - t0) * 0.0012)) / 2; $('mC').value = c * 100; update(t); },
    tags: [['Z-disc', () => v3.set(zl[0].position.x, R0 + 0.12, 0)], ['Z-disc', () => v3.set(zl[1].position.x, R0 + 0.12, 0)], ['M-line', new THREE.Vector3(0, R0 + 0.12, 0)]],
  };
}

// ---------- nerve-muscle junction: a signal crosses from nerve to muscle ----------
function buildNmj(root) {
  const parts = [], add = (name, info, ...objs) => { objs.forEach(o => root.add(o)); parts.push({ name, info, objs }); return objs[0]; };
  const fibreMat = mat(0xb04a3e, { roughness: 0.55 });
  const fibre = add('Muscle fibre (sarcolemma)', 'The muscle cell. Its membrane (sarcolemma) carries the signal on along the fibre and down the T-tubules, which leads to calcium release and contraction.',
    new THREE.Mesh(new THREE.BoxGeometry(9, 1.6, 4.2, 1, 1, 1).translate(0, -1.8, 0), fibreMat));
  const plate = add('Motor end plate', 'The patch of muscle membrane under the nerve ending, packed with acetylcholine receptors.',
    new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.02, 48).translate(0, -0.99, 0), mat(0xd0705e)));
  const folds = []; for (let k = -5; k <= 5; k++) folds.push(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 2.2).translate(k * 0.24, -1.15, 0), mat(0x5e2018)));
  add('Junctional folds', 'Deep folds in the end-plate membrane. They give more room for receptors and for the enzyme that clears acetylcholine.', ...folds);
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(-6, 3.4, -0.6), new THREE.Vector3(-3.5, 2.6, -0.2), new THREE.Vector3(-1.5, 1.2, 0), new THREE.Vector3(0, 0.2, 0)]);
  add('Motor neuron axon', 'The long fibre of a motor neuron from the spinal cord. One neuron and all the muscle fibres it controls form a motor unit.', new THREE.Mesh(new THREE.TubeGeometry(curve, 80, 0.13, 12), mat(0xf0d264)));
  const myelin = [], nodes = [];
  for (let k = 0; k < 4; k++) { const a = 0.03 + k * 0.19, b = a + 0.15;
    myelin.push(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curve.getPoints(60).slice(Math.round(a * 60), Math.round(b * 60) + 1)), 20, 0.24, 14), mat(0xf2efe8, { roughness: 0.35 })));
    nodes.push(curve.getPointAt(b + 0.02)); }
  add('Myelin sheath', 'Fatty insulation wrapped around the axon by Schwann cells. It makes the signal jump from gap to gap, much faster.', ...myelin);
  const nodeMk = nodes.map(p => new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 8, 24), mat(0xe8b95a)).translateX(p.x).translateY(p.y).translateZ(p.z));
  nodeMk.forEach((m, k) => m.lookAt(curve.getPointAt(0.05 + k * 0.19 + 0.17).clone().add(curve.getTangentAt(0.2 + k * 0.19))));
  add('Nodes of Ranvier', 'The small gaps between myelin segments. The signal jumps from node to node (saltatory conduction).', ...nodeMk);
  const term = add('Axon terminal', 'The swollen end of the axon, full of vesicles of acetylcholine (ACh) and mitochondria for energy.',
    new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24).scale(1.35, 0.55, 1.1).translate(0, -0.25, 0), mat(0xf0d264, { transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide })));
  const mito = [0, 1].map(k => new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.45, 4, 12).rotateZ(Math.PI / 2 + k * 0.5).translate(-0.6 + k * 1.1, -0.05, k ? 0.3 : -0.3), mat(0xd9813a)));
  add('Mitochondria', 'Make ATP, the energy for refilling vesicles and pumping calcium.', ...mito);
  const NV = 46, vesPos = Array.from({ length: NV }, (_, k) => { const a = k * 2.399, r = Math.sqrt(k / NV); return new THREE.Vector3(Math.cos(a) * r * 1.05, -0.2 - (k % 3) * 0.12, Math.sin(a) * r * 0.85); });
  const ves = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 12, 8), mat(0xfff0b0), NV);
  add('Synaptic vesicles (acetylcholine)', 'Tiny bubbles each holding thousands of acetylcholine molecules. Calcium makes them fuse with the membrane and spill ACh into the cleft.', ves);
  const cleft = add('Synaptic cleft', 'The narrow gap (about 50 nanometres) between nerve and muscle. ACh crosses it in a fraction of a millisecond.',
    new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.18, 2.2).translate(0, -0.88, 0), new THREE.MeshBasicMaterial({ color: 0x7fb0d6, transparent: true, opacity: 0.12, depthWrite: false })));
  const NR = 40, recPos = Array.from({ length: NR }, (_, k) => new THREE.Vector3(-1.2 + (k % 10) * 0.267, -0.97, -0.8 + Math.floor(k / 10) * 0.53));
  const rec = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.04, 0.04, 0.1, 8), mat(0x7ee08a), NR);
  recPos.forEach((p, k) => rec.setMatrixAt(k, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)));
  add('Acetylcholine receptors', 'Channels in the end plate. When ACh binds, they open and let sodium rush into the muscle fibre.', rec);
  // moving bits for the animation
  const spark = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff6a0, transparent: true, opacity: 0.9 })); root.add(spark);
  const N = 60, dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd23a }), N); root.add(dots);
  const ca = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshBasicMaterial({ color: 0x5cf08a }), 16); root.add(ca);
  const STEPS = ['A nerve signal (action potential) runs down the axon, jumping between nodes.', 'At the terminal, calcium channels open and calcium (green) flows in.', 'Vesicles fuse with the membrane and release acetylcholine (yellow) into the cleft.', 'ACh crosses the cleft and binds the receptors; they open and sodium rushes in.', 'The end plate fires: a signal spreads along the muscle fibre, which leads to contraction.', 'The enzyme acetylcholinesterase breaks ACh down, so the muscle can relax.'];
  const DUR = 9000, M = new THREE.Matrix4(), V = new THREE.Vector3(), hide = new THREE.Matrix4().makeScale(0, 0, 0);
  let p = 0, play = true, last = 0;
  const ease = x => x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x);
  const update = () => {
    const step = Math.min(5, Math.floor(p * 6)), s = p * 6;
    spark.visible = s < 1; if (spark.visible) spark.position.copy(curve.getPointAt(Math.min(1, s)));
    for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, f = ease(s - 1); ca.setMatrixAt(k, s > 1 && s < 2.6 ? M.makeTranslation(Math.cos(a) * (2 - f * 1.1), -0.5, Math.sin(a) * (1.7 - f * 0.9)) : hide); }
    ca.instanceMatrix.needsUpdate = true;
    for (let k = 0; k < NV; k++) { const fuse = k % 3 === 0 && s > 2, f = ease(s - 2); ves.setMatrixAt(k, fuse && f >= 1 ? hide : M.makeTranslation(vesPos[k].x, vesPos[k].y - (fuse ? f * (0.65 + vesPos[k].y + 0.2) : 0), vesPos[k].z)); }
    ves.instanceMatrix.needsUpdate = true;
    for (let k = 0; k < N; k++) { const r = recPos[k % NR], f = ease(s - 3 - (k % 7) * 0.05);
      dots.setMatrixAt(k, s > 2.9 && s < 5.6 ? M.makeTranslation(r.x * (0.4 + 0.6 * f) + Math.sin(k) * 0.1 * (1 - f), -0.78 - f * 0.17, r.z * (0.4 + 0.6 * f) + Math.cos(k) * 0.1 * (1 - f)) : hide); }
    dots.instanceMatrix.needsUpdate = true;
    rec.material.emissive.setHex(s > 3.5 && s < 5.6 ? 0x2a7a30 : 0);
    const glow = s > 4 && s < 5.8 ? Math.sin((s - 4) / 1.8 * Math.PI) : 0;
    fibreMat.emissive.setRGB(glow * 0.45, glow * 0.15, glow * 0.05); plate.material.emissive.setRGB(glow * 0.6, glow * 0.25, 0.05 * glow);
    document.querySelectorAll('.msteps li').forEach((li, k) => li.classList.toggle('on', k === step));
    const sl = $('mP'); if (sl && play) sl.value = p * 100;
  };
  return {
    parts, view: [new THREE.Vector3(3.5, 4.5, 10.5), new THREE.Vector3(-0.8, -0.2, 0)],
    intro: 'Where a motor neuron meets a muscle fibre. Press Play to watch one signal cross, step by step. Tap any part to read about it.',
    ctl: `<div class="row"><button class="btn on" id="mPlay">Pause</button></div><label for="mP">Scrub through the signal</label><input type="range" id="mP" min="0" max="100" value="0">
      <ol class="msteps">${STEPS.map(t => `<li>${t}</li>`).join('')}</ol>`,
    bind() {
      $('mPlay').onclick = () => { play = !play; $('mPlay').classList.toggle('on', play); $('mPlay').textContent = play ? 'Pause' : 'Play'; };
      $('mP').oninput = e => { play = false; $('mPlay').classList.remove('on'); $('mPlay').textContent = 'Play'; p = e.target.value / 100; update(); };
    },
    tick(t) { const dt = last ? t - last : 0; last = t; if (play) p = (p + dt / DUR) % 1; update(); },
    tags: [['Axon', curve.getPointAt(0.35).clone().add(new THREE.Vector3(0, 0.4, 0))], ['Terminal', new THREE.Vector3(1.2, 0.4, 0)], ['Muscle fibre', new THREE.Vector3(3.6, -0.9, 2)], ['Synaptic cleft', new THREE.Vector3(-1.3, -0.88, 1.1)]],
  };
}
