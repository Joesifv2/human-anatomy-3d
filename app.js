import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// key, label, colour (panel badge + model tint)
const SYSTEMS = [
  ['skeletal', 'Skeleton', 0xe9dfc8], ['joints', 'Joints & ligaments', 0xcfc9b8],
  ['muscular', 'Muscles', 0xc0483c], ['nervous', 'Nervous system', 0xf0d264],
  ['cardiovascular', 'Heart & blood vessels', 0xd8343f], ['lymphatic', 'Immune system', 0x7fbf6e],
  ['respiratory', 'Breathing', 0xe7a1a5], ['digestive', 'Digestion', 0xe0937a],
  ['urinary', 'Kidneys & bladder', 0xd9b23a], ['reproductive', 'Reproductive (male)', 0x6f9cf0],
  ['female', 'Reproductive (female)', 0xf08cb8], ['endocrine', 'Hormone glands', 0xa98ae0],
  ['regions', 'Body regions (skin)', 0xd9bfa0],
];
// files to load: one per system, except body regions (+ peritoneum, pleura) which come in extra.glb
const FILES = [...SYSTEMS.map(s => s[0]).filter(k => k !== 'regions'), 'extra'];
const PHONE = matchMedia('(pointer: coarse)').matches && Math.min(innerWidth, innerHeight) < 600;
const SYS = Object.fromEntries(SYSTEMS.map(([k, l, c]) => [k, { label: l, color: c }]));
const BLOCK_SYSTEMS = new Set(['cardiovascular', 'nervous', 'lymphatic']); // "Whole groups" applies to these
const $ = id => document.getElementById(id);
const hex = c => '#' + c.toString(16).padStart(6, '0');
const rgba = (c, a) => `rgba(${c >> 16 & 255},${c >> 8 & 255},${c & 255},${a})`;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Realistic colour per structure, from its system, name and group path.
function colorFor(sys, name, path) {
  const n = name.toLowerCase(), p = path.toLowerCase(), has = re => re.test(n);
  switch (sys) {
    case 'skeletal': return has(/cartilage|disc|meniscus/) ? 0xc6d3d8 : has(/tooth|teeth|incisor|canine|molar|premolar/) ? 0xf4f1ea : 0xe9dfc8;
    case 'joints': return has(/disc|meniscus|cartilage|labrum/) ? 0xc6d3d8 : 0xd4cfc0;
    case 'muscular': return has(/tendon|aponeurosis|retinacul|ligament|tract|fascia|sheath|septum|raphe|galea/) ? 0xece5d6 : 0xa8392f;
    case 'cardiovascular':
      if (has(/atrium|ventricle|heart|valve|papillary|auricle|myocard|septum|cusp/)) return 0x9c2a2a;
      if (p.includes('venous') || has(/vein|vena|sinus|venous/)) return 0x34509e;
      return 0xc8202c;
    case 'nervous':
      if (p.includes('sense organs')) return has(/lens|cornea|eyeball|sclera|vitreous/) ? 0xf2efe8 : 0xd8b9a8;
      if (p.includes('central')) return has(/white matter|tract|fasciculus|lemniscus|corpus callosum/) ? 0xefe6dc : has(/ventricle|aqueduct|canal|cistern/) ? 0x7fb0d6 : 0xd9b3a8;
      return 0xf0d264;
    case 'lymphatic': return has(/spleen/) ? 0x6b2a3a : has(/thymus/) ? 0xd9b08c : has(/tonsil/) ? 0xd98080 : 0x86c06f;
    case 'respiratory': return has(/lobe|lung/) ? 0xe7a1a5 : has(/mucosa/) ? 0xd98a8a : 0xe6d8c8;
    case 'digestive':
      if (has(/liver/)) return 0x7a2a22; if (has(/gallbladder|bile/)) return 0x5b7a3a;
      if (has(/pancrea/)) return 0xe8c08a; if (has(/gland|duct/)) return 0xe2b48f;
      if (has(/tongue|gingiva|palate|uvula/)) return 0xc96a6a; if (has(/colon|taenia|appendix|caecum|rectum/)) return 0xd3896f;
      return 0xe09a8a;
    case 'urinary': return has(/kidney/) ? 0x8a3a2e : has(/pelvis|ureter/) ? 0xe3c49a : 0xe3b38f;
    case 'endocrine': return has(/thyroid/) ? 0xa3423a : has(/suprarenal/) ? 0xd6a24a : has(/pineal/) ? 0xc9a17a : 0xd88a7a;
    case 'reproductive': return has(/testis|epididymis/) ? 0xe2c2b0 : 0xd99a9a;
    case 'female':
      if (p.includes('breast')) return has(/fat/) ? 0xf0d2b0 : has(/areola|nipple/) ? 0xb8746a : has(/duct|sinus/) ? 0xf2e2c8 : 0xe6a3a3;
      return has(/ovary/) ? 0xead2c0 : has(/tube|fimbri|ampulla|isthmus|infundibulum|ostium/) ? 0xe2a2aa : 0xd98a96;
    case 'regions': return 0xd9bfa0;
  }
  return 0xcccccc;
}

// Shader touch-ups shared by every part: a soft cool rim light on edges, and fine fibre streaks on muscle.
function surface(sh) {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObjPos;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjPos = position;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObjPos;')
    .replace('#include <color_fragment>', `#include <color_fragment>
#ifdef FIBRE
  float fq = vObjPos.y * 1300.0 + sin(vObjPos.x * 420.0 + vObjPos.z * 310.0) * 2.5;
  float faa = clamp(1.6 - fwidth(fq) * 0.6, 0.0, 1.0); // fade out where streaks would shimmer
  diffuseColor.rgb *= 1.0 - faa * 0.11 * (0.5 + 0.5 * sin(fq));
#endif`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  totalEmissiveRadiance += vec3(0.42, 0.52, 0.68) * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0) * 0.22;`);
}
function makeMaterial(sys, color) {
  let m;
  if (sys === 'skeletal' || sys === 'joints') m = new THREE.MeshStandardMaterial({ color, roughness: 0.82 }); // matte bone
  else if (sys === 'muscular') m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, clearcoat: 0.12, clearcoatRoughness: 0.6 });
  else m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, clearcoat: sys === 'nervous' ? 0.3 : 0.55, clearcoatRoughness: 0.28 }); // wet organs
  if (sys === 'muscular' && color === 0xa8392f && !PHONE) m.defines = { FIBRE: '' }; // phones: skip fibre detail
  m.onBeforeCompile = surface;
  return m;
}

// ---------- scene ----------
const stage = $('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, PHONE ? 1.5 : 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = !PHONE; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
stage.appendChild(renderer.domElement);
// front-to-back for see-through parts so stacked ghosts don't add up to solid white
renderer.setTransparentSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || a.z - b.z || a.id - b.id);
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.5;
const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 50);
scene.add(camera);
const key = new THREE.DirectionalLight(0xfff1dd, 2.5); key.position.set(1.5, 2.2, 3); camera.add(key);
const rim = new THREE.DirectionalLight(0x9fb8ff, 1.3); rim.position.set(-3, 1, -3); scene.add(rim);
scene.add(new THREE.HemisphereLight(0xfff4e6, 0x20160f, 0.55));
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.08; controls.autoRotateSpeed = 0.6;
let dirty = true; const redraw = () => { dirty = true; };
controls.addEventListener('change', redraw);
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; if (camera.view && camera.view.enabled) sheetOffset(true); camera.updateProjectionMatrix(); redraw(); }
addEventListener('resize', resize); resize();

// ---------- load ----------
const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/'));
const parts = []; // {mesh, name, side, sys, path:[], group, color}
let loaded = 0;
const TOP = { digestive: 'Digestive system', respiratory: 'Respiratory system' };
await Promise.all(FILES.map(file => loader.loadAsync(`models/${file}.glb`).then(gltf => {
  const json = gltf.parser.json;
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    const a = gltf.parser.associations.get(o), node = a && a.nodes !== undefined ? json.nodes[a.nodes] : {};
    const raw = node.name || o.name, m = raw.match(/^(.*)\.(l|r)$/);
    const name = m ? m[1] : raw, side = m ? (m[2] === 'l' ? 'Left' : 'Right') : '';
    const ex = node.extras || {}, sys = ex.zsys || file;
    const path = (ex.zpath || '').split(' > ').filter(Boolean);
    if (file === 'extra' && TOP[sys]) path.unshift(TOP[sys]); // peritoneum/pleura join their system's tree
    const color = colorFor(sys, name, path.join(' '));
    o.material = makeMaterial(sys, color);
    o.castShadow = o.receiveShadow = true;
    o.userData.i = parts.length;
    parts.push({ mesh: o, name, side, sys, path, color });
  });
  scene.add(gltf.scene);
}).catch(e => console.error('Failed to load', file, e)).finally(() => {
  const pct = Math.round(++loaded / FILES.length * 100);
  $('loadBar').style.width = pct + '%'; $('loadTxt').textContent = `Loading the body… ${pct}%`;
})));

// single-system files (e.g. "Digestive system > Stomach") drop the redundant first level
for (const [sys] of SYSTEMS) {
  const ps = parts.filter(p => p.sys === sys), tops = new Set(ps.map(p => p.path[0]));
  if (tops.size === 1) ps.forEach(p => p.path = p.path.slice(1));
}
// nose and larynx cartilages aren't bone: Z-Anatomy files them under Skeleton, show them with Respiratory
parts.forEach(p => { if (p.sys === 'skeletal' && /^(Nasal|Laryngeal) cartilages$/.test(p.path[0])) { p.sys = 'respiratory'; p.path.unshift(p.path[0][0] === 'N' ? 'Nose' : 'Larynx'); } });
parts.forEach(p => p.group = p.path.join(' > '));

// frame, pedestal, soft contact shadow, shadow-casting key light
const world = new THREE.Box3(); parts.forEach(p => world.expandByObject(p.mesh));
const center = world.getCenter(new THREE.Vector3()), size = world.getSize(new THREE.Vector3());
const H = size.y;
const ped = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.2, H * 0.21, H * 0.02, 96), new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.45, metalness: 0.4 }));
ped.position.set(center.x, world.min.y - H * 0.012, center.z); ped.receiveShadow = true; scene.add(ped);
const ring = new THREE.Mesh(new THREE.TorusGeometry(H * 0.205, H * 0.003, 8, 128), new THREE.MeshStandardMaterial({ color: 0xc89a4a, roughness: 0.3, metalness: 0.9 }));
ring.rotation.x = Math.PI / 2; ring.position.set(center.x, world.min.y - H * 0.002, center.z); scene.add(ring);
{ const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,.75)'); gr.addColorStop(.45, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(H * 0.36, H * 0.26), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.position.set(center.x, world.min.y - H * 0.0015, center.z); scene.add(blob); }
key.castShadow = !PHONE;
Object.assign(key.shadow.camera, { left: -H * 0.62, right: H * 0.62, top: H * 0.62, bottom: -H * 0.62, near: H * 0.2, far: H * 8 });
key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = H * 0.0018; key.shadow.radius = 4;
key.target.position.copy(center); scene.add(key.target);
camera.near = H / 500; camera.far = H * 30; camera.updateProjectionMatrix();

// ---------- state ----------
const st = new Uint8Array(parts.length); // 0 shown, 1 hidden, 2 see-through
let sel = [], fadeRest = false, xray = 'normal', ghost = 0.1, lod = 'groups';
const history = [], future = [];
let sex = localStorage.getItem('anatomySex') === 'female' ? 'female' : 'male';
const offByDefault = p => p.sys === 'regions' || p.sys === (sex === 'male' ? 'female' : 'reproductive');
function defaults() { parts.forEach((p, i) => st[i] = offByDefault(p) ? 1 : 0); fadeRest = false; }
defaults();
function setSex(x) {
  sex = x; localStorage.setItem('anatomySex', x);
  document.querySelectorAll('[data-sex]').forEach(b => { b.classList.toggle('on', b.dataset.sex === x); b.setAttribute('aria-pressed', b.dataset.sex === x); });
  commit(); parts.forEach((p, i) => { if (p.sys === 'female' || p.sys === 'reproductive') st[i] = offByDefault(p) ? 1 : 0; });
  if (sel.length && st[sel[0]] === 1) deselect(); else apply();
}
function commit() { history.push({ st: st.slice(), fadeRest }); if (history.length > 80) history.shift(); future.length = 0; updUndo(); }
function restore(s) { st.set(s.st); fadeRest = s.fadeRest; apply(); }
function updUndo() { $('undo').disabled = !history.length; $('redo').disabled = !future.length; }
$('undo').onclick = () => { if (!history.length) return; future.push({ st: st.slice(), fadeRest }); restore(history.pop()); updUndo(); };
$('redo').onclick = () => { if (!future.length) return; history.push({ st: st.slice(), fadeRest }); restore(future.pop()); updUndo(); };

const GHOST = new THREE.Color(0xc9d2dc), WHITE = new THREE.Color(0xf4f6f8), HL = new THREE.Color(0xe8b95a), SIB = new THREE.Color(0x4f86e8);
function look(p, opacity, color, emissive = 0) {
  const m = p.mesh.material;
  m.color.copy(color); m.opacity = opacity;
  if (m.transparent !== opacity < 0.99) { m.transparent = opacity < 0.99; m.needsUpdate = true; } // recompile: opaque shaders force alpha 1
  m.depthWrite = true; // with front-to-back sort, only the nearest ghost layer draws
  m.emissive.copy(HL).multiplyScalar(emissive);
  p.mesh.visible = opacity > 0.001; p.mesh.renderOrder = opacity < 0.99 ? 2 : 0;
  p.mesh.castShadow = opacity >= 0.99;
}
function siblings() { // the rest of the picked part's group (or a picked group's neighbours, e.g. the other lobes) stays solid, in blue
  if (!sel.length) return new Set();
  const p = parts[sel[0]], S = new Set(sel);
  let out;
  if (!selLabel) out = new Set(sel.map(i => parts[i].name)).size > 1 ? [] : idxWhere(q => q.sys === p.sys && q.group === p.group && q.name !== p.name);
  else { const k = p.path.indexOf(selLabel), up = p.path.slice(0, k); out = k > 0 ? idxWhere((q, i) => !S.has(i) && q.sys === p.sys && up.every((x, j) => q.path[j] === x)) : []; }
  return new Set(out.length > 300 ? [] : out); // shortcut: very large groups would paint half the body blue, so skip them
}
function apply() {
  const S = new Set(sel), base = new THREE.Color(), B = siblings();
  parts.forEach((p, i) => {
    base.setHex(p.color);
    let op = 1, col = base, pick = true;
    const focus = xray === 'xray' ? (p.sys === 'skeletal' || p.sys === 'joints') : xray === 'vessels' ? p.sys === 'cardiovascular' : xray === 'nerves' ? p.sys === 'nervous' : true;
    if (st[i] === 1) { op = offByDefault(p) ? 0 : ghost; col = GHOST; pick = false; } // skin layer / other sex: fully gone, not a ghost
    else if (S.has(i)) col = WHITE;
    else if (B.has(i)) col = SIB; // solid and clickable, so the next part is easy to reach
    else if (fadeRest && S.size) { op = 0.25; col = GHOST; } // faded but still clickable
    else if (!focus) { op = 0.12; col = GHOST; pick = false; }
    else if (st[i] === 2) { op = 0.28; pick = false; }
    if (xray === 'xray' && focus && op === 1) col = WHITE;
    look(p, op, col, S.has(i) ? 0.08 : 0);
    p.mesh.userData.pick = pick && op > 0.2 || (fadeRest && st[i] !== 1 && op > 0.2) || B.has(i);
  });
  hovered = null; outline.removeFromParent();
  refreshTree(); updUndo(); redraw();
}

// ---------- systems panel ----------
const treeRows = [];
function buildTree() {
  const tree = $('tree'); tree.innerHTML = '';
  for (const [sys, label, color] of SYSTEMS) {
    const idx = parts.map((p, i) => p.sys === sys ? i : -1).filter(i => i >= 0);
    if (!idx.length) continue;
    const node = makeNode(label, idx, color, sys);
    const groups = groupBy(idx, i => parts[i].path[0]);
    for (const [g1, idx1] of groups) {
      const n1 = makeNode(g1, idx1, color);
      const sub = groupBy(idx1, i => parts[i].path[1]);
      for (const [g2, idx2] of sub) n1.querySelector('.kids').appendChild(makeNode(g2, idx2, color, null, true));
      if (!sub.size) leavesOnOpen(n1, idx1); // no subgroups: list the parts right here
      node.querySelector('.kids').appendChild(n1);
    }
    tree.appendChild(node);
  }
}
// "Muscular system of upper limb" -> "Upper limb", "Abdominal part of muscular system" -> "Abdominal"
const short = s => { const t = s.replace(/^(muscular system|muscles|bones|joints|nerves) of (the )?/i, '').replace(/ part of muscular system$/i, ''); return t[0].toUpperCase() + t.slice(1); };
function groupBy(idx, f) { const m = new Map(); idx.forEach(i => { const k = f(i); if (k) (m.get(k) || m.set(k, []).get(k)).push(i); }); return m; }
function makeNode(label, idx, color, sys, leaves) {
  const wrap = document.createElement('div'), shown = sys ? label : short(label);
  const badge = sys ? `<span class="badge" style="background:${rgba(color, .16)};color:${hex(color)}"><svg class="icon"><use href="#s-${sys}"/></svg></span>`
    : `<span class="badge" style="background:${hex(color)};box-shadow:0 0 0 3px ${rgba(color, .18)}"></span>`;
  wrap.innerHTML = `<div class="row${sys ? ' sys' : ''}">
    <button class="ib chevb" aria-label="Open ${esc(label)}"><svg class="icon chev"><use href="#i-chev"/></svg></button>
    ${badge}<span class="name" title="${esc(label)}">${esc(shown)}</span>
    <button class="ib eye" aria-label="Show or hide ${esc(label)}" title="Show or hide"><svg class="icon"><use href="#i-eye"/></svg></button>
    <button class="ib solo" aria-label="Show only ${esc(label)}" title="Show only this"><svg class="icon"><use href="#i-target"/></svg></button>
  </div><div class="kids"></div>`;
  const row = wrap.firstElementChild;
  row.querySelector('.chevb').onclick = () => wrap.classList.toggle('open');
  if (leaves) leavesOnOpen(wrap, idx);
  if (!sys) { row.onmouseenter = () => preview(idx); row.onmouseleave = () => preview(null); }
  row.querySelector('.eye').onclick = () => { commit(); const anyShown = idx.some(i => st[i] !== 1); idx.forEach(i => st[i] = anyShown ? 1 : 0); apply(); };
  row.querySelector('.solo').onclick = () => soloIdx(idx);
  row.querySelector('.name').onclick = () => sys ? wrap.classList.toggle('open') : select(idx, label, true);
  treeRows.push({ row, idx });
  return wrap;
}
// fill a group with its parts (both sides as one entry) the first time it opens
function leavesOnOpen(wrap, idx) {
  const kids = wrap.querySelector('.kids'), open = () => {
    if (kids.childElementCount) return;
    for (const name of [...new Set(idx.map(i => parts[i].name))].sort()) {
      const ids = idx.filter(i => parts[i].name === name), b = document.createElement('button');
      b.className = 'leaf'; b.textContent = COMMON[name.toLowerCase()] || name; b.title = name;
      b.onclick = () => goName(name); b.onmouseenter = () => preview(ids); b.onmouseleave = () => preview(null);
      kids.appendChild(b);
    }
  };
  wrap.querySelector('.chevb').addEventListener('click', open);
}
let previewing = [];
const emissiveOf = i => sel.includes(i) ? 0.08 : 0;
function preview(idx) { // glow parts while the pointer is over their name
  previewing.forEach(i => parts[i].mesh.material.emissive.copy(HL).multiplyScalar(emissiveOf(i)));
  previewing = idx || [];
  previewing.forEach(i => parts[i].mesh.material.emissive.copy(HL).multiplyScalar(0.45));
  redraw();
}
function refreshTree() {
  for (const { row, idx } of treeRows) {
    const shown = idx.some(i => st[i] !== 1);
    row.classList.toggle('off', !shown);
    row.querySelector('.eye use').setAttribute('href', shown ? '#i-eye' : '#i-eyeoff');
  }
}
buildTree();
function soloIdx(idx) { commit(); st.fill(1); idx.forEach(i => st[i] = 0); fadeRest = false; apply(); frame(idx); }
$('lodGroups').onclick = () => { lod = 'groups'; $('lodGroups').classList.add('on'); $('lodParts').classList.remove('on'); };
$('lodParts').onclick = () => { lod = 'parts'; $('lodParts').classList.add('on'); $('lodGroups').classList.remove('on'); };
$('showAll').onclick = () => { commit(); defaults(); apply(); };
function resetAll() { commit(); defaults(); setXray('normal'); setPlane('none'); deselect(); apply(); frame(); }
document.querySelectorAll('[data-sex]').forEach(b => b.onclick = () => setSex(b.dataset.sex));
$('reset').onclick = resetAll;
function toggleLeft(force) { const on = $('left').classList.toggle('show', force); $('toggleLeft').classList.toggle('on', on); $('toggleLeft').setAttribute('aria-expanded', on); }
$('toggleLeft').onclick = () => toggleLeft();

// ---------- quick-start buttons ----------
const idxWhere = f => parts.map((p, i) => f(p, i) ? i : -1).filter(i => i >= 0);
const STARTS = {
  skeleton: () => soloIdx(idxWhere(p => p.sys === 'skeletal')),
  muscles: () => soloIdx(idxWhere(p => p.sys === 'muscular')),
  digestive: () => soloIdx(idxWhere(p => p.sys === 'digestive')),
  heart: () => soloGroup(idxWhere(p => p.sys === 'cardiovascular' && p.path.includes('Heart')), 'Heart'),
  brain: () => soloGroup(idxWhere(p => p.path.includes('Brain')), 'Brain'),
  lungs: () => soloGroup(idxWhere(p => p.path.includes('Lungs')), 'Lungs'),
};
function soloGroup(idx, name) { soloIdx(idx); select(idx, name); }
document.querySelectorAll('[data-start]').forEach(b => b.onclick = () => { deselect(); STARTS[b.dataset.start](); });

// ---------- picking + hover outline ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), tip = $('tip');
function pickAt(e) {
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(parts.map(p => p.mesh).filter(m => m.visible && m.userData.pick), false);
  // respect the section cut: skip hits on the removed side
  const hit = hits.find(h => !renderer.clippingPlanes.length || renderer.clippingPlanes[0].distanceToPoint(h.point) >= 0);
  return hit ? parts[hit.object.userData.i] : null;
}
// thin glowing outline: the hovered mesh's back faces pushed out along their normals
const outline = new THREE.Mesh(undefined, new THREE.ShaderMaterial({
  uniforms: { w: { value: H * 0.0022 } }, side: THREE.BackSide, transparent: true, depthWrite: false, clipping: true,
  vertexShader: `uniform float w;
    #include <clipping_planes_pars_vertex>
    void main() { vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); mvPosition.xyz += normalize(normalMatrix * normal) * w;
      gl_Position = projectionMatrix * mvPosition;
      #include <clipping_planes_vertex>
    }`,
  fragmentShader: `#include <clipping_planes_pars_fragment>
    void main() {
      #include <clipping_planes_fragment>
      gl_FragColor = vec4(0.96, 0.78, 0.4, 0.95); }`,
}));
outline.renderOrder = 3;
let hovered = null;
function setHover(p) {
  if (p === hovered) return;
  if (hovered) hovered.mesh.material.emissive.copy(HL).multiplyScalar(emissiveOf(hovered.mesh.userData.i));
  hovered = p;
  if (!p) { outline.removeFromParent(); redraw(); return; }
  if (!sel.includes(p.mesh.userData.i)) p.mesh.material.emissive.copy(HL).multiplyScalar(0.12); // soft glow, visible even where the outline is hidden
  outline.geometry = p.mesh.geometry; p.mesh.add(outline); redraw();
}
const groupMode = p => lod === 'groups' && BLOCK_SYSTEMS.has(p.sys) && p.path.length;
const groupLabel = p => p.path[p.path.length - 1];
const label = p => groupMode(p) ? groupLabel(p) : (COMMON[p.name.toLowerCase()] || p.name) + (p.side ? ` (${p.side.toLowerCase()})` : '');
renderer.domElement.addEventListener('pointermove', e => {
  if (e.buttons) { tip.style.display = 'none'; return; }
  const p = pickAt(e);
  renderer.domElement.style.cursor = p ? 'pointer' : 'grab';
  setHover(p);
  if (!p) { tip.style.display = 'none'; return; }
  tip.textContent = label(p); tip.style.display = 'block';
  tip.style.left = e.clientX + 16 + 'px'; tip.style.top = e.clientY + 14 + 'px';
});
renderer.domElement.addEventListener('pointerleave', () => { tip.style.display = 'none'; setHover(null); });
let down = null, clickTimer = null, lastTap = null;
renderer.domElement.addEventListener('pointerdown', e => down = [e.clientX, e.clientY, performance.now()]);
renderer.domElement.addEventListener('pointerup', e => {
  const touch = e.pointerType === 'touch';
  // a turn or pinch is not a tap: touch gets more slack but must be quick
  if (e.button !== 0 || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > (touch ? 12 : 5) || (touch && performance.now() - down[2] > 450)) return;
  const p = pickAt(e);
  clearTimeout(clickTimer);
  if (touch) { // phones get no dblclick event: double-tap zooms to the part (or back to the whole body)
    const now = performance.now(), dbl = lastTap && now - lastTap[0] < 320 && Math.hypot(e.clientX - lastTap[1], e.clientY - lastTap[2]) < 40;
    lastTap = dbl ? null : [now, e.clientX, e.clientY];
    if (dbl) { if (p) { selectPart(p); frame(sel, true); } else frame(); return; }
  }
  clickTimer = setTimeout(() => p ? selectPart(p, touch) : null, 220); // wait to see if it's a double-click
});
renderer.domElement.addEventListener('dblclick', e => {
  clearTimeout(clickTimer);
  const p = pickAt(e);
  if (p) { selectPart(p); togglePin(); } else frame();
});
function selectPart(p, touch) {
  fadeRest = true;
  if (touch && navigator.vibrate) navigator.vibrate(10); // small buzz so a tap feels registered
  if (groupMode(p)) select(idxWhere(q => q.sys === p.sys && q.group === p.group), groupLabel(p));
  else select([p.mesh.userData.i]);
}

// ---------- selection + card ----------
// everyday names, e.g. Adenohypophysis -> Anterior pituitary (from the first words of the notes)
const COMMON = {};
for (const [k, d] of Object.entries(DETAILS)) { const c = (d.fn.match(/^([A-Z][a-z]+(?: [a-z]+)?)\./) || [])[1]; if (c && c.toLowerCase() !== k) COMMON[k] = c; }
let selLabel = '';
function select(idx, groupName, fromTree) {
  sel = idx; selLabel = groupName || '';
  if (fromTree) idx.forEach(i => { if (st[i] === 1) st[i] = 0; });
  apply(); showCard();
}
// phones: the info card covers the bottom half, so draw the 3D view higher while it is open
function sheetOffset(on) {
  if (on && innerWidth <= 860 && innerHeight > 500) camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * 0.24, innerWidth, innerHeight);
  else camera.clearViewOffset();
  redraw();
}
function deselect() { sheetOffset(false); sel = []; fadeRest = false; $('card').classList.remove('show', 'full'); document.body.classList.remove('card-open'); $('starters').classList.remove('gone'); apply(); }
$('closeCard').onclick = deselect;

let DESCR = null, descrLoading = null;
function loadDescr() { return descrLoading ||= fetch('descriptions.json').then(r => r.json()).then(d => DESCR = d).catch(() => DESCR = {}); }

function showCard() {
  if (!sel.length) return;
  const p = parts[sel[0]], single = sel.length === 1 && !selLabel;
  const title = single ? p.name : selLabel, common = COMMON[title.toLowerCase()];
  const levels = single ? p.path : p.path.slice(0, Math.max(0, p.path.indexOf(selLabel)));
  const crumbs = [[SYS[p.sys].label, idxWhere(q => q.sys === p.sys)],
    ...levels.map((g, k) => [short(g), idxWhere(q => q.sys === p.sys && levels.slice(0, k + 1).every((x, j) => q.path[j] === x))])];
  $('cCrumbs').innerHTML = crumbs.map(([t], k) => `<button data-k="${k}" title="Select all of ${esc(t)}">${esc(t)}</button>`).join('<span>›</span>');
  $('cCrumbs').querySelectorAll('button').forEach(b => b.onclick = () => { const [t, idx] = crumbs[b.dataset.k]; fadeRest = true; select(idx, t, true); frame(idx); });
  $('cName').textContent = common || title;
  $('cAka').hidden = !common; $('cAka').textContent = common ? `Anatomical name: ${title}` : '';
  $('cSys').innerHTML = `<i style="background:${hex(SYS[p.sys].color)}"></i>${esc(SYS[p.sys].label)}`;
  const side = single && p.side;
  $('cSide').hidden = !side; $('cSide').textContent = side ? p.side + ' side' : '';
  if (!single) { $('cSide').hidden = false; $('cSide').textContent = sel.length + ' parts'; }
  $('card').classList.add('show'); document.body.classList.add('card-open'); $('starters').classList.add('gone'); sheetOffset(true);
  renderBody(title);
}
function renderBody(title) {
  if (!sel.length) return; // deselected while the descriptions were loading
  const body = $('cBody');
  let h = factsHtml(title);
  const p = parts[sel[0]], keys = [title, ...p.path.slice().reverse()].map(k => k.toLowerCase());
  const dk = DESCR && keys.find(k => DESCR[k]), d = dk && DESCR[dk];
  if (d && dk !== title.toLowerCase()) h += `<p class="muted">About the ${esc(short(p.path.find(x => x.toLowerCase() === dk)).toLowerCase())}:</p>`;
  h += nearbyHtml();
  if (d) h += descrHtml(d);
  else if (!DESCR) { h += '<p class="muted">Loading description…</p>'; loadDescr().then(() => { if (sel.length) renderBody(title); }); }
  else if (!h) h = '<p class="muted">No description for this part yet.</p>';
  body.innerHTML = h; body.scrollTop = 0;
  body.querySelectorAll('[data-near]').forEach(b => b.onclick = () => goName(b.dataset.near));
  const more = $('moreBtn');
  if (more) { if (!$('moreText').textContent.trim()) more.remove(); else more.onclick = () => { const open = $('moreText').hidden; $('moreText').hidden = !open; more.textContent = open ? 'Show less' : 'Show more'; more.setAttribute('aria-expanded', open); }; }
}
// closest other parts of the same system, by distance between their centres
const centerOf = p => p.c ||= new THREE.Box3().setFromObject(p.mesh).getCenter(new THREE.Vector3());
function nearbyHtml() {
  if (!sel.length || sel.length > 2 && !selLabel) return '';
  const p = parts[sel[0]], c = selLabel ? boxCenter(sel) : centerOf(p), S = new Set(sel), seen = new Set([p.name]);
  const near = parts.filter((q, i) => q.sys === p.sys && !S.has(i) && st[i] !== 1)
    .map(q => [q, centerOf(q).distanceToSquared(c)]).sort((a, b) => a[1] - b[1])
    .filter(([q]) => !seen.has(q.name) && seen.add(q.name)).slice(0, 6);
  return near.length ? `<h4>Nearby parts</h4><div class="near">${near.map(([q]) => `<button data-near="${esc(q.name)}">${esc(COMMON[q.name.toLowerCase()] || q.name)}</button>`).join('')}</div>` : '';
}
function findDetails(name) {
  const n = name.toLowerCase().replace(/[()]/g, '');
  if (DETAILS[n]) return DETAILS[n];
  const kind = /\b(arter(y|ies)|veins?|nerves?|bursa|sheath|branch(es)?|nucle(us|i)|tract|ligament|vein of)\b/;
  const k = Object.keys(DETAILS).filter(k => new RegExp(`\\b${k}s?\\b`).test(n) && !(kind.test(n) && !kind.test(k))).sort((a, b) => b.length - a.length)[0];
  return k && { ...DETAILS[k], partOf: k };
}
function factsHtml(name) {
  const d = findDetails(name); if (!d) return '';
  let h = '<div class="facts">';
  if (d.partOf) h += `<p class="muted">Part of the ${esc(d.partOf)}</p>`;
  h += `<h4>What it does</h4><p>${esc(d.fn)}</p>`;
  for (const [f, t] of [['origin', 'Starts at (origin)'], ['insertion', 'Attaches to (insertion)'], ['nerve', 'Controlled by (nerve)']]) if (d[f]) h += `<h4>${t}</h4><p>${esc(d[f])}</p>`;
  if (d.hormones) h += `<h4>Hormones it releases</h4><ul>${d.hormones.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  if (d.notes) h += `<h4>Good to know</h4><p>${esc(d.notes)}</p>`;
  return h + '</div>';
}
function descrHtml(t) {
  let h = '<h4>Description</h4>', n = 0, folded = false;
  for (const line of t.split('\n')) {
    const s = line.trim();
    if (!s || /^!.*!$/.test(s) || /^[A-Z0-9 ,()'’\-]{3,}$/.test(s)) continue; // skip editor warnings and leftover all-caps titles
    let m;
    if ((m = s.match(/^===+\s*(.+?)\s*===+$/))) h += `<h5>${esc(m[1])}</h5>`;
    else if ((m = s.match(/^==\s*(.+?)\s*==$/))) h += `<h4>${esc(m[1])}</h4>`;
    else { h += `<p>${esc(s)}</p>`; n++; }
    if (n === 2 && !folded) { folded = true; h += '<div id="moreText" hidden>'; }
  }
  return folded ? h + '</div><button id="moreBtn" aria-expanded="false">Show more</button>' : h;
}

// ---------- actions ----------
const ACTIONS = {
  isolate() { if (!sel.length) return; commit(); st.fill(1); sel.forEach(i => st[i] = 0); fadeRest = false; apply(); frame(sel); },
  hide() { if (!sel.length) return; commit(); sel.forEach(i => st[i] = 1); deselect(); },
  see() { if (!sel.length) return; commit(); const on = sel.some(i => st[i] !== 2); sel.forEach(i => st[i] = on ? 2 : 0); apply(); },
  fade() { if (!sel.length) return; commit(); fadeRest = !fadeRest; apply(); },
  center() { if (sel.length) frame(sel, true); },
  pin() { togglePin(); },
  reveal() { commit(); defaults(); apply(); },
  close() { deselect(); },
  inside() {
    if (!sel.length) return;
    if (planeAxis !== 'none') { setPlane('none'); return; } // second tap closes it again
    const d = camera.position.clone().sub(controls.target), a = ['x', 'y', 'z'].reduce((m, k) => Math.abs(d[k]) > Math.abs(d[m]) ? k : m, 'z');
    const c = boxCenter(sel);
    planeFlip = Math.sign(d[a]) || 1;
    $('cutPos').value = THREE.MathUtils.clamp((c[a] - world.min[a]) / (world.max[a] - world.min[a]) * 100, 0, 100);
    setPlane({ x: 'sagittal', y: 'transverse', z: 'frontal' }[a]); frame(sel, true);
  },
};
document.querySelectorAll('[data-act]').forEach(b => b.onclick = () => ACTIONS[b.dataset.act]());
addEventListener('keydown', e => {
  if (e.target.matches('input, textarea')) { if (e.key === 'Escape') e.target.blur(); return; }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); (e.shiftKey ? $('redo') : $('undo')).click(); return; }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key.toLowerCase() === 's') { e.preventDefault(); toggleLeft(); return; }
  const map = { i: 'isolate', h: 'hide', t: 'see', f: 'fade', c: 'center', p: 'pin', r: 'reveal', l: 'inside', escape: 'close' };
  const a = map[e.key.toLowerCase()]; if (a) { e.preventDefault(); ACTIONS[a](); }
  if (e.key === '?') $('help').classList.add('show');
});

// ---------- camera ----------
let anim = null;
function flyTo(target, pos) { anim = { t: 0, ft: controls.target.clone(), fp: camera.position.clone(), tt: target, tp: pos }; }
function frame(idx, keepDir) {
  const b = new THREE.Box3();
  (idx && idx.length ? idx : parts.map((p, i) => i).filter(i => st[i] !== 1)).forEach(i => b.expandByObject(parts[i].mesh));
  const c = (b.isEmpty() ? center : b.getCenter(new THREE.Vector3())).clone();
  if (!(idx && idx.length)) c.y -= H * 0.03; // full body: sit it a little higher, clear of the bottom buttons
  const r = Math.max((b.isEmpty() ? size : b.getSize(new THREE.Vector3())).length() / 2, H * 0.03);
  const dir = keepDir ? camera.position.clone().sub(controls.target).normalize() : new THREE.Vector3(0, 0.05, 1).normalize();
  flyTo(c, c.clone().addScaledVector(dir, r / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * (idx && idx.length ? (innerWidth <= 860 ? 2.6 : 1.5) : 1.18))); // phones: half the screen is the card, so stand further back
}
const VIEWS = { front: [0, 0, 1], back: [0, 0, -1], right: [-1, 0, 0], left: [1, 0, 0], top: [0, 1, 0.001], bottom: [0, -1, 0.001] };
document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => {
  const d = new THREE.Vector3(...VIEWS[b.dataset.view]).normalize(), dist = camera.position.distanceTo(controls.target);
  flyTo(controls.target.clone(), controls.target.clone().addScaledVector(d, dist)); closePops();
});
camera.position.set(center.x, center.y, center.z + H * 2.2); controls.target.copy(center); frame();

// ---------- tools: section + x-ray ----------
const plane = new THREE.Plane(); let planeAxis = 'none', planeFlip = 1;
const toolsOn = () => $('toolsBtn').classList.toggle('on', planeAxis !== 'none' || xray !== 'normal');
function setPlane(axis) {
  planeAxis = axis;
  document.querySelectorAll('[data-plane]').forEach(b => b.classList.toggle('on', b.dataset.plane === axis));
  updatePlane();
}
function updatePlane() {
  if (planeAxis === 'none') renderer.clippingPlanes = [];
  else {
    const t = $('cutPos').value / 100, ax = { sagittal: 'x', frontal: 'z', transverse: 'y' }[planeAxis];
    const n = new THREE.Vector3(); n[ax] = -planeFlip;
    plane.normal.copy(n); plane.constant = planeFlip * THREE.MathUtils.lerp(world.min[ax], world.max[ax], t);
    renderer.clippingPlanes = [plane];
  }
  toolsOn(); redraw();
}
document.querySelectorAll('[data-plane]').forEach(b => b.onclick = () => setPlane(b.dataset.plane));
$('cutPos').oninput = updatePlane;
$('cutFlip').onclick = () => { planeFlip *= -1; updatePlane(); };
$('cutReset').onclick = () => { $('cutPos').value = 50; updatePlane(); };
function setXray(m) {
  xray = m; document.querySelectorAll('[data-xray]').forEach(b => b.classList.toggle('on', b.dataset.xray === m));
  toolsOn(); apply();
}
document.querySelectorAll('[data-xray]').forEach(b => b.onclick = () => setXray(b.dataset.xray));
$('ghost').oninput = e => { ghost = e.target.value / 100; apply(); };

// ---------- popovers ----------
const POPS = [['viewsBtn', 'viewsPop'], ['toolsBtn', 'toolsPop']];
function closePops(except) { POPS.forEach(([, p]) => p !== except && $(p).classList.remove('show')); }
POPS.forEach(([b, p]) => $(b).addEventListener('click', e => { e.stopPropagation(); closePops(p); $(p).classList.toggle('show'); }));
document.querySelectorAll('.pop').forEach(p => p.addEventListener('click', e => e.stopPropagation()));
addEventListener('click', () => closePops());

// ---------- pins + floating label ----------
const pins = new Map();
const boxCenter = idx => { const b = new THREE.Box3(); idx.forEach(j => b.expandByObject(parts[j].mesh)); return b.getCenter(new THREE.Vector3()); };
function togglePin() {
  if (!sel.length) return;
  const i = sel[0], k = selLabel ? 'g:' + selLabel : i;
  if (pins.has(k)) { pins.get(k).el.remove(); pins.delete(k); redraw(); return; }
  const el = document.createElement('div'); el.className = 'pin';
  el.innerHTML = `<span>${esc(selLabel || label(parts[i]))}</span><i></i>`;
  $('pins').appendChild(el); pins.set(k, { el, pos: boxCenter(sel) }); redraw();
}
$('clearPins').onclick = () => { pins.forEach(p => p.el.remove()); pins.clear(); redraw(); };
const v = new THREE.Vector3(), callout = $('callout');
let calloutFor = null, calloutPos = new THREE.Vector3();
function toScreen(pos, el, disp) {
  v.copy(pos).project(camera);
  const vis = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
  el.style.display = vis ? disp : 'none';
  el.style.left = (v.x + 1) / 2 * innerWidth + 'px'; el.style.top = (1 - v.y) / 2 * innerHeight + 'px';
}
function placeLabels() {
  pins.forEach(({ el, pos }) => toScreen(pos, el, 'flex'));
  if (!sel.length) { callout.style.display = 'none'; calloutFor = null; return; }
  const k = sel.join(',');
  if (calloutFor !== k) { calloutFor = k; calloutPos = boxCenter(sel); callout.querySelector('span').textContent = $('cName').textContent; }
  toScreen(calloutPos, callout, 'block');
  const card = $('card').getBoundingClientRect(), x = parseFloat(callout.style.left), w = callout.querySelector('span').offsetWidth + 60;
  callout.classList.toggle('flip', document.body.classList.contains('card-open') && card.top < 200 && x + w > card.left - 12); // keep clear of the card
}

// ---------- orientation figure (small person in the corner that turns with the camera) ----------
const mini = new THREE.Scene(), miniCam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
{ const skin = new THREE.MeshStandardMaterial({ color: 0xd9d4ca, roughness: 0.6 }), gold = new THREE.MeshStandardMaterial({ color: 0xe8b95a, roughness: 0.4 });
  const add = (geo, mat, x, y, z, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.z = rz; mini.add(m); return m; };
  add(new THREE.SphereGeometry(0.11, 24, 16), skin, 0, 0.78, 0);
  add(new THREE.SphereGeometry(0.03, 12, 8), gold, 0, 0.78, 0.1); // nose marks the front
  add(new THREE.CapsuleGeometry(0.14, 0.3, 6, 16), skin, 0, 0.42, 0);
  for (const s of [-1, 1]) {
    add(new THREE.CapsuleGeometry(0.045, 0.32, 4, 10), skin, s * 0.21, 0.42, 0, s * 0.15);
    add(new THREE.CapsuleGeometry(0.055, 0.36, 4, 10), skin, s * 0.075, 0.02, 0);
    add(new THREE.BoxGeometry(0.07, 0.04, 0.13), gold, s * 0.075, -0.2, 0.03); // feet point forward
  }
  mini.add(new THREE.HemisphereLight(0xffffff, 0x333333, 1.6));
  const dl = new THREE.DirectionalLight(0xffffff, 1.5); dl.position.set(1, 2, 3); miniCam.add(dl); mini.add(miniCam);
}
const orientEl = $('orient');
orientEl.addEventListener('transitionend', redraw); // it slides aside when the card opens
function renderOrient() {
  const r = orientEl.getBoundingClientRect(); if (!r.width) return;
  miniCam.position.copy(camera.position).sub(controls.target).normalize().multiplyScalar(3.4).add(new THREE.Vector3(0, 0.32, 0));
  miniCam.up.copy(camera.up); miniCam.lookAt(0, 0.32, 0);
  const planes = renderer.clippingPlanes; renderer.clippingPlanes = [];
  const pad = r.width * 0.06, x = r.left + pad, y = innerHeight - r.bottom + pad, s = r.width - 2 * pad;
  renderer.setViewport(x, y, s, s); renderer.setScissor(x, y, s, s); renderer.setScissorTest(true);
  renderer.autoClear = false; renderer.clearDepth(); renderer.render(mini, miniCam); renderer.autoClear = true; // keep the scene behind it
  renderer.setScissorTest(false); renderer.setViewport(0, 0, innerWidth, innerHeight); renderer.clippingPlanes = planes;
}

// ---------- search ----------
const index = [];
{ const seen = new Set();
  parts.forEach((p, i) => { const k = p.name.toLowerCase(); if (!seen.has(k)) { seen.add(k); index.push({ name: p.name, sys: p.sys, i }); } });
  for (const [k, c] of Object.entries(COMMON)) { const i = parts.findIndex(p => p.name.toLowerCase() === k); if (i >= 0) index.push({ name: c, alias: parts[i].name, sys: parts[i].sys, i }); } }
const search = $('search'), results = $('results'); let hits = [], active = 0;
search.addEventListener('input', () => {
  const q = search.value.trim().toLowerCase();
  if (!q) { results.style.display = 'none'; return; }
  hits = index.filter(x => x.name.toLowerCase().includes(q))
    .sort((a, b) => a.name.toLowerCase().indexOf(q) - b.name.toLowerCase().indexOf(q) || a.name.length - b.name.length).slice(0, 12);
  active = 0; drawResults();
});
function drawResults() {
  results.innerHTML = hits.length ? hits.map((h, k) => `<button role="option" class="${k === active ? 'on' : ''}" data-k="${k}"><span>${esc(h.name)}${h.alias ? ` <small>(${esc(h.alias)})</small>` : ''}</span><small>${esc(SYS[h.sys].label)}</small></button>`).join('') : '<div class="muted" style="padding:10px 12px">No match</div>';
  results.style.display = 'block';
  results.querySelectorAll('button').forEach(b => b.onclick = () => go(hits[b.dataset.k]));
}
search.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') { active = Math.min(active + 1, hits.length - 1); drawResults(); e.preventDefault(); }
  if (e.key === 'ArrowUp') { active = Math.max(active - 1, 0); drawResults(); e.preventDefault(); }
  if (e.key === 'Enter' && hits[active]) go(hits[active]);
});
search.addEventListener('blur', () => setTimeout(() => results.style.display = 'none', 150));
// Latin and everyday names (TA2 from Z-Anatomy + a hand-picked list), loaded after start
fetch('synonyms.json').then(r => r.json()).then(list => list.forEach(([alias, name]) => {
  const i = parts.findIndex(p => p.name === name); if (i >= 0) index.push({ name: alias, alias: name, sys: parts[i].sys, i });
})).catch(() => {});
function go(h) {
  results.style.display = 'none'; search.value = h.name; search.blur();
  goName(parts[h.i].name);
}
function goName(name) { // select a part (both sides), bring it back if hidden, fly to it
  const same = idxWhere(q => q.name === name);
  if (!same.length) return;
  commit(); same.forEach(i => { if (st[i] === 1) st[i] = 0; });
  sel = [same[0]]; selLabel = ''; fadeRest = true; apply(); showCard(); frame(same);
}

// ---------- guided tour (first visit) ----------
const TOUR = PHONE ? [ // phones: three short touch steps
  { t: 'Welcome', x: 'One finger turns the body, two fingers pinch to zoom. Tap a part to learn about it, double-tap to zoom in.' },
  { sel: '#starters', t: 'Quick start', x: 'Tap one of these to jump straight to a system.' },
  { sel: '#reset', t: 'Lost? Reset', x: 'This always takes you back to the start.' },
] : [
  { t: 'Welcome', x: 'This is a 3D human body. Drag to turn it, and scroll or pinch to zoom.' },
  { sel: '#starters', t: 'Quick start', x: 'Jump straight to the skeleton, the heart or another system with one tap.' },
  { sel: '#toggleLeft', t: 'Body systems', x: 'Open this to turn systems on or off, or to see every part inside one.' },
  { t: 'Click any part', x: 'Point at a part to see its name. Click it to read what it does.' },
  { sel: '#reset', t: 'Lost? Reset', x: 'This button always takes you back to the start.' },
];
let tourStep = -1;
function tourShow(n) {
  document.querySelectorAll('.tour-hl').forEach(e => e.classList.remove('tour-hl'));
  document.querySelectorAll('.tour-raise').forEach(e => { e.classList.remove('tour-raise'); e.style.zIndex = ''; });
  tourStep = n;
  if (n < 0 || n >= TOUR.length) { $('tour').style.display = $('tourDim').style.display = 'none'; tourStep = -1; localStorage.setItem('anatomyTour', '1'); idleAt = performance.now(); return; }
  const s = TOUR[n], box = $('tour');
  $('tourTitle').textContent = s.t; $('tourText').textContent = s.x;
  $('tourDots').innerHTML = TOUR.map((_, i) => `<i class="${i === n ? 'on' : ''}"></i>`).join('');
  $('tourNext').textContent = n === TOUR.length - 1 ? 'Done' : 'Next';
  box.style.display = 'block'; $('tourDim').style.display = 'block';
  const bw = box.offsetWidth, bh = box.offsetHeight;
  let x = (innerWidth - bw) / 2, y = (innerHeight - bh) / 2;
  if (s.sel) {
    const el = document.querySelector(s.sel), r = el.getBoundingClientRect(), holder = el.closest('#top, #bar, #starters') || el;
    el.classList.add('tour-hl'); holder.classList.add('tour-raise'); holder.style.zIndex = 17;
    x = Math.min(Math.max(16, r.left + r.width / 2 - bw / 2), innerWidth - bw - 16);
    y = r.top > innerHeight / 2 ? r.top - bh - 16 : r.bottom + 16;
  }
  box.style.left = x + 'px'; box.style.top = y + 'px';
}
$('tourNext').onclick = () => tourShow(tourStep + 1);
$('tourSkip').onclick = () => tourShow(-1);
$('tourAgain').onclick = () => { $('help').classList.remove('show'); deselect(); tourShow(0); };

// ---------- phone helpers ----------
// press and hold a toolbar button to see its name
{ let t = null;
  document.querySelectorAll('#bar button, #top button').forEach(b => {
    b.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch') return;
      t = setTimeout(() => {
        const r = b.getBoundingClientRect(); tip.textContent = b.getAttribute('aria-label') || b.title || b.textContent.trim();
        tip.style.display = 'block'; tip.style.left = Math.min(r.left, innerWidth - tip.offsetWidth - 8) + 'px';
        tip.style.top = (r.top > innerHeight / 2 ? r.top - 40 : r.bottom + 8) + 'px';
      }, 450);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, () => { clearTimeout(t); setTimeout(() => tip.style.display = 'none', 900); }));
  });
}
// swipe the info card: down closes it, up makes it taller
{ const card = $('card'); let y0 = null, dy = 0;
  card.querySelector('.phead').addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && innerWidth <= 860) { y0 = e.clientY; dy = 0; card.style.transition = 'none'; } });
  addEventListener('pointermove', e => { if (y0 === null) return; dy = e.clientY - y0; card.style.transform = `translateY(${Math.max(0, dy)}px)`; });
  addEventListener('pointerup', () => {
    if (y0 === null) return; y0 = null; card.style.transition = card.style.transform = '';
    if (dy > 90) deselect(); else if (dy < -40) card.classList.add('full'); else if (dy > 30) card.classList.remove('full');
  });
}
// full screen (hides the browser bars) where the browser allows it
$('fsBtn').hidden = !document.fullscreenEnabled;
$('fsBtn').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {});

// ---------- help ----------
$('helpBtn').onclick = () => $('help').classList.add('show');
$('helpClose').onclick = () => $('help').classList.remove('show');
$('help').onclick = e => { if (e.target.id === 'help') $('helpClose').click(); };

// ---------- idle auto-spin ----------
let idleAt = performance.now(), spinAllowed = localStorage.getItem('anatomySpin') !== '0';
const stopSpin = () => { idleAt = performance.now(); if (controls.autoRotate) controls.autoRotate = false; };
['pointerdown', 'wheel', 'keydown', 'touchstart'].forEach(ev => addEventListener(ev, stopSpin, { passive: true }));
$('spinBtn').classList.toggle('on', spinAllowed);
$('spinBtn').onclick = () => { spinAllowed = !spinAllowed; localStorage.setItem('anatomySpin', spinAllowed ? '1' : '0'); $('spinBtn').classList.toggle('on', spinAllowed); stopSpin(); };

// ---------- go ----------
document.querySelectorAll('[data-sex]').forEach(b => { b.classList.toggle('on', b.dataset.sex === sex); b.setAttribute('aria-pressed', b.dataset.sex === sex); });
apply();
$('loading').style.opacity = 0; setTimeout(() => $('loading').remove(), 600);
if (!localStorage.getItem('anatomyTour')) setTimeout(() => tourShow(0), 700);
renderer.setAnimationLoop(now => {
  if (anim) {
    anim.t = Math.min(anim.t + 0.045, 1); const k = 1 - Math.pow(1 - anim.t, 3);
    controls.target.lerpVectors(anim.ft, anim.tt, k); camera.position.lerpVectors(anim.fp, anim.tp, k);
    if (anim.t >= 1) anim = null;
    dirty = true;
  }
  if (spinAllowed && !controls.autoRotate && !sel.length && tourStep < 0 && !anim && now - idleAt > 8000) controls.autoRotate = true;
  controls.update();
  if (!dirty) return; // render only when something changed
  dirty = false;
  renderer.render(scene, camera); renderOrient(); placeLabels();
});
window.__anatomy = { parts, st, apply, select, findDetails, ACTIONS, setPlane, setXray, tourShow, setSex, goName, index }; // for testing
