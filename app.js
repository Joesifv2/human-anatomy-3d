import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { computeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree; THREE.Mesh.prototype.raycast = acceleratedRaycast; // fast hover picking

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
// Performance panel settings, kept between visits
const PERF = Object.assign({ shadows: !PHONE, fast: true, merge: true, hd: false }, JSON.parse(localStorage.getItem('anatomyPerf') || '{}'));
const savePerf = () => localStorage.setItem('anatomyPerf', JSON.stringify(PERF));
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
  totalEmissiveRadiance += vec3(0.42, 0.52, 0.68) * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0) * 0.22;`)
    .replace('#include <opaque_fragment>', `if (!gl_FrontFacing) outgoingLight = diffuseColor.rgb * vec3(0.8, 0.58, 0.55); // inside of a cut part: solid tissue, not a hollow shell
#include <opaque_fragment>`);
}
function makeMaterial(sys, color, fibre = sys === 'muscular' && color === 0xa8392f && !PHONE) {
  let m;
  if (sys === 'skeletal' || sys === 'joints') m = new THREE.MeshStandardMaterial({ color, roughness: 0.82 }); // matte bone
  else if (sys === 'muscular') m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, clearcoat: 0.12, clearcoatRoughness: 0.6 });
  else m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, clearcoat: sys === 'nervous' ? 0.3 : 0.55, clearcoatRoughness: 0.28 }); // wet organs
  if (fibre) m.defines = { FIBRE: '' }; // phones: skip fibre detail
  m.onBeforeCompile = surface;
  return m;
}

// ---------- scene ----------
const stage = $('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
const PR = Math.min(devicePixelRatio, PHONE ? 1.5 : 2);
renderer.setPixelRatio(PR);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // shadows are worked out once the view settles, not every frame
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
controls.zoomToCursor = true; // zoom heads to where you point or pinch, not the middle of the body
let dirty = true, shadowStale = true, lastMove = 0; const redraw = () => { dirty = true; };
const moved = () => { lastMove = performance.now(); shadowStale = true; if (PERF.fast && renderer.getPixelRatio() === PR && PR > 1) renderer.setPixelRatio(Math.max(1, PR * 0.6)); redraw(); }; // softer while moving
controls.addEventListener('change', moved);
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
    parts.push({ mesh: o, raw, name, side, sys, path, color });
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
key.castShadow = PERF.shadows;
Object.assign(key.shadow.camera, { left: -H * 0.62, right: H * 0.62, top: H * 0.62, bottom: -H * 0.62, near: H * 0.2, far: H * 8 });
key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = H * 0.0018; key.shadow.radius = 4;
key.target.position.copy(center); scene.add(key.target);
camera.near = H / 500; camera.far = H * 30; camera.updateProjectionMatrix();

// ---------- merge pieces: plain solid parts draw in a few big batches instead of ~3,000 separate draws ----------
// A part leaves its batch (its own mesh draws instead) while it is see-through, glowing, picked or moved.
const batches = [];
const matKind = p => (p.sys === 'skeletal' || p.sys === 'joints' ? 'bone' : p.sys === 'muscular' ? 'muscle' : p.sys === 'nervous' ? 'nerve' : 'organ') + (p.mesh.material.defines ? 'F' : '');
function buildBatches() {
  batches.forEach(b => { b.removeFromParent(); b.dispose(); }); batches.length = 0;
  scene.updateMatrixWorld();
  const groups = new Map();
  parts.forEach(p => { p.bi = null; (groups.get(matKind(p)) || groups.set(matKind(p), []).get(matKind(p))).push(p); });
  const I = new THREE.Matrix4();
  for (const list of groups.values()) {
    const geos = list.map(p => { const g = new THREE.BufferGeometry(), src = p.mesh.geometry;
      g.setAttribute('position', src.attributes.position); g.setAttribute('normal', src.attributes.normal); g.setIndex(src.index);
      if (p.mesh.matrixWorld.determinant() >= 0) return g;
      // mirrored (left/right) part: a batch can't flip one instance, so bake the mirror in and turn its triangles round
      const m = g.clone().applyMatrix4(p.mesh.matrixWorld), ix = m.index.array;
      for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; }
      m.userData.baked = true; return m; });
    const b = new THREE.BatchedMesh(list.length, geos.reduce((n, g) => n + g.attributes.position.count, 0), geos.reduce((n, g) => n + g.index.count, 0),
      makeMaterial(list[0].sys, 0xffffff, !!list[0].mesh.material.defines));
    b.castShadow = b.receiveShadow = true; b.frustumCulled = false;
    list.forEach((p, k) => { const id = b.addInstance(b.addGeometry(geos[k])); b.setMatrixAt(id, geos[k].userData.baked ? I : p.mesh.matrixWorld); b.setColorAt(id, new THREE.Color(p.color)); p.bi = [b, id]; });
    scene.add(b); batches.push(b);
  }
}
buildBatches();
// lift one part out of its batch (e.g. to glow it), or put it back
function lift(p, on) {
  if (!p.bi) return;
  if (on && p.bi[0].getVisibleAt(p.bi[1])) { p.bi[0].setVisibleAt(p.bi[1], false); p.mesh.visible = true; p.lifted = true; }
  else if (!on && p.lifted) { p.lifted = false; p.bi[0].setVisibleAt(p.bi[1], true); p.mesh.visible = false; }
}
// fast hover: build each part's search tree in the background, a few at a time
function bvhQueue(list, delay = 0) {
  let k = 0; const step = () => { const t = performance.now(); while (k < list.length && performance.now() - t < 10) { const g = list[k++].mesh.geometry; if (!g.boundsTree) g.computeBoundsTree(); } if (k < list.length) (window.requestIdleCallback || setTimeout)(step); };
  setTimeout(step, delay);
}
bvhQueue(parts, 1200);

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
  m.side = planeAxis !== 'none' && opacity >= 0.99 ? THREE.DoubleSide : THREE.FrontSide; // cut open: show the cut face solid
  m.emissive.copy(HL).multiplyScalar(emissive);
  const batched = !!p.bi && PERF.merge && opacity >= 0.99 && !emissive && !p.off;
  if (p.bi) { p.bi[0].setVisibleAt(p.bi[1], batched); if (batched) p.bi[0].setColorAt(p.bi[1], color); }
  p.lifted = false;
  p.mesh.visible = opacity > 0.001 && !batched; p.mesh.userData.shown = opacity > 0.001; p.mesh.renderOrder = opacity < 0.99 ? 2 : 0;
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
  const S = new Set(sel), base = new THREE.Color(), B = siblings(), groupSel = !!selLabel || new Set(sel.map(i => parts[i].name)).size > 1;
  batches.forEach(b => b.material.side = planeAxis !== 'none' ? THREE.DoubleSide : THREE.FrontSide);
  parts.forEach((p, i) => {
    base.setHex(p.color);
    let op = 1, col = base, pick = true;
    const focus = xray === 'xray' ? (p.sys === 'skeletal' || p.sys === 'joints') : xray === 'vessels' ? p.sys === 'cardiovascular' : xray === 'nerves' ? p.sys === 'nervous' : true;
    if (st[i] === 1) { op = offByDefault(p) ? 0 : ghost; col = GHOST; pick = false; } // skin layer / other sex: fully gone, not a ghost
    else if (S.has(i)) col = groupSel ? base : WHITE; // a whole organ keeps its real colours; one part turns white
    else if (B.has(i)) col = SIB; // solid and clickable, so the next part is easy to reach
    else if (fadeRest && S.size) { op = 0.25; col = GHOST; } // faded but still clickable
    else if (!focus) { op = 0.12; col = GHOST; pick = false; }
    else if (st[i] === 2) { op = 0.3; pick = false; base.lerp(GHOST, 0.35); } // lighter, so dark organs still read when see-through
    if (xray === 'xray' && focus && op === 1) col = WHITE;
    look(p, op, col, S.has(i) ? (groupSel ? 0.05 : 0.08) : 0);
    p.mesh.userData.pick = pick && op > 0.2 || (fadeRest && st[i] !== 1 && op > 0.2) || B.has(i);
  });
  hovered = null; outline.removeFromParent(); previewing = [];
  shadowStale = true; refreshTree(); updUndo(); showExtras(); redraw();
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
const emissiveOf = i => sel.includes(i) ? (selLabel ? 0.05 : 0.08) : 0;
function preview(idx) { // glow parts while the pointer is over their name
  previewing.forEach(i => { parts[i].mesh.material.emissive.copy(HL).multiplyScalar(emissiveOf(i)); lift(parts[i], false); });
  previewing = idx || [];
  previewing.forEach(i => { lift(parts[i], true); parts[i].mesh.material.emissive.copy(HL).multiplyScalar(0.45); });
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
function resetAll() { exitDeep(); commit(); defaults(); setXray('normal'); setPlane('none'); deselect(); apply(); frame(); }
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
  reproductive: () => soloIdx(idxWhere(p => p.sys === (sex === 'male' ? 'reproductive' : 'female'))),
  nervous: () => soloIdx(idxWhere(p => p.sys === 'nervous')),
  endocrine: () => soloIdx(idxWhere(p => p.sys === 'endocrine')),
  urinary: () => soloIdx(idxWhere(p => p.sys === 'urinary')),
};
function soloGroup(idx, name) { soloIdx(idx); select(idx, name); }
document.querySelectorAll('[data-start]').forEach(b => b.onclick = () => { deselect(); STARTS[b.dataset.start](); });

// ---------- picking + hover outline ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), tip = $('tip');
function pickHit(e) {
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  ray.firstHitOnly = !renderer.clippingPlanes.length; // with a cut, a part's nearest hit may be on the removed side
  const hits = ray.intersectObjects(parts.map(p => p.mesh).filter(m => m.userData.shown && m.userData.pick), false);
  // respect the section cut: skip hits on the removed side
  return hits.find(h => !renderer.clippingPlanes.length || renderer.clippingPlanes[0].distanceToPoint(h.point) >= 0);
}
const pickAt = e => { const h = pickHit(e); return h ? parts[h.object.userData.i] : null; };
// double-click / double-tap a spot: the camera now turns around that spot, and moves a little closer
let pivotAt = 0; const pivotPos = new THREE.Vector3();
function setPivot(e) {
  const h = pickHit(e); if (!h) return false;
  const d = camera.position.distanceTo(controls.target);
  flyTo(h.point.clone(), h.point.clone().add(camera.position.clone().sub(controls.target).setLength(Math.max(d * 0.6, H * 0.06))));
  pivotPos.copy(h.point); pivotAt = performance.now(); return true;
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
  if (hovered) { hovered.mesh.material.emissive.copy(HL).multiplyScalar(emissiveOf(hovered.mesh.userData.i)); lift(hovered, false); }
  hovered = p;
  if (!p) { outline.removeFromParent(); redraw(); return; }
  lift(p, true);
  if (!sel.includes(p.mesh.userData.i)) p.mesh.material.emissive.copy(HL).multiplyScalar(0.12); // soft glow, visible even where the outline is hidden
  outline.geometry = p.mesh.geometry; p.mesh.add(outline); redraw();
}
const groupMode = p => lod === 'groups' && BLOCK_SYSTEMS.has(p.sys) && p.path.length;
const groupLabel = p => p.path[p.path.length - 1];
const label = p => groupMode(p) ? groupLabel(p) : (COMMON[p.name.toLowerCase()] || p.name) + (p.side ? ` (${p.side.toLowerCase()})` : '');
let moveEv = null; // hover picking runs at most once per frame
renderer.domElement.addEventListener('pointermove', e => { if (!moveEv) requestAnimationFrame(hoverTick); moveEv = e; });
function hoverTick() {
  const e = moveEv; moveEv = null;
  if (e.buttons) { tip.style.display = 'none'; return; }
  const p = pickAt(e);
  renderer.domElement.style.cursor = p ? 'pointer' : 'grab';
  setHover(p);
  if (!p) { tip.style.display = 'none'; return; }
  tip.textContent = label(p); tip.style.display = 'block';
  tip.style.left = e.clientX + 16 + 'px'; tip.style.top = e.clientY + 14 + 'px';
}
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
    if (dbl) { if (!setPivot(e)) frame(); return; }
  }
  clickTimer = setTimeout(() => p ? selectPart(p, touch) : null, 220); // wait to see if it's a double-click
});
renderer.domElement.addEventListener('dblclick', e => {
  clearTimeout(clickTimer);
  if (!setPivot(e)) frame();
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
  // in-depth view: panels top and bottom, so the organ sits a little below centre instead
  if (on && innerWidth <= 860 && innerHeight > 500) camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * (document.body.classList.contains('deep') ? -0.04 : 0.24), innerWidth, innerHeight);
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
  const mk = microKind(p); $('microBtn').hidden = !mk; if (mk) $('microBtn').lastChild.textContent = MICRO_LABEL[mk];
  $('deepBtn').lastChild.textContent = deep ? 'Leave in-depth view' : 'In-depth view';
  renderBody(title);
}
function renderBody(title) {
  if (!sel.length) return; // deselected while the descriptions were loading
  const body = $('cBody');
  let h = factsHtml(title);
  const p = parts[sel[0]], keys = [title, ...p.path.slice().reverse()].map(k => k.toLowerCase());
  let dk = DESCR && keys.find(k => DESCR[k]), d = dk && DESCR[dk], gen = '';
  if (typeof d === 'string' && d.startsWith('@about:')) { gen = d.slice(7); d = DESCR[gen]; }
  if (d && gen) h += `<p class="muted">About ${esc(gen)} (general):</p>`;
  else if (d && dk !== title.toLowerCase()) h += `<p class="muted">About the ${esc(short(p.path.find(x => x.toLowerCase() === dk)).toLowerCase())}:</p>`;
  h += extrasHtml() + nearbyHtml();
  if (d) h += descrHtml(d);
  else if (!DESCR) { h += '<p class="muted">Loading description…</p>'; loadDescr().then(() => { if (sel.length) renderBody(title); }); }
  else if (!h) h = '<p class="muted">No description for this part yet.</p>';
  body.innerHTML = h; body.scrollTop = 0;
  body.querySelectorAll('[data-near]').forEach(b => b.onclick = () => goName(b.dataset.near));
  body.querySelectorAll('[data-lm]').forEach(b => b.onclick = () => { const l = boneLms()[b.dataset.lm], pt = new THREE.Vector3(l[3], l[4], l[5]);
    flyTo(pt.clone(), pt.clone().add(camera.position.clone().sub(controls.target).setLength(H * 0.22))); flashTag('lm' + b.dataset.lm); });
  const ab = $('attachBtn'); if (ab) ab.onclick = () => { showAttach = !showAttach; apply(); renderBody(title); };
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
  deep() { deep ? exitDeep() : enterDeep(); },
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
  const map = { i: 'isolate', h: 'hide', t: 'see', f: 'fade', c: 'center', p: 'pin', r: 'reveal', l: 'inside', d: 'deep', escape: 'close' };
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
const toolsOn = () => $('toolsBtn').classList.toggle('on', planeAxis !== 'none' || xray !== 'normal' || guideOn.size > 0);
function setPlane(axis) {
  const was = planeAxis; planeAxis = axis;
  document.querySelectorAll('[data-plane]').forEach(b => b.classList.toggle('on', b.dataset.plane === axis));
  updatePlane(); if ((was === 'none') !== (axis === 'none')) apply(); // cut faces need double-sided parts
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
const POPS = [['viewsBtn', 'viewsPop'], ['toolsBtn', 'toolsPop'], ['perfBtn', 'perfPop'], ['dlBtn', 'dlPop']];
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
  tags.forEach(t => toScreen(typeof t.pos === 'function' ? t.pos() : t.pos, t.el, 'block'));
  toScreen(pivotPos, $('pivotDot'), performance.now() - pivotAt < 1200 ? 'block' : 'none');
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
// ---------- full guide (graduation-cap button): every button and mode, chapter by chapter ----------
const tap = PHONE ? 'tap' : 'click', Tap = PHONE ? 'Tap' : 'Click';
const GUIDE = [
  { c: 'Getting around', t: 'The full guide', x: `This walks you through every button and mode. Use Next and Back, or Skip to leave at any time. Reopen it from the graduation-cap button at the top right.` },
  { t: 'Turn the body', x: PHONE ? 'Drag one finger to turn the body. When you leave it alone it spins slowly (turn that off in More tools).' : 'Drag with the mouse to turn the body. When you leave it alone it spins slowly (turn that off in More tools).', run: () => { deselect(); closePops(); } },
  { t: 'Zoom where you point', x: PHONE ? 'Pinch to zoom. It zooms toward the spot between your fingers, so you can go straight to the top of the brain.' : 'Scroll to zoom. It zooms toward the spot under your pointer, so you can go straight to the top of the brain.' },
  { t: 'Turn around any spot', x: `Double-${tap} any spot on the body. The camera moves a little closer and turns around that spot from then on.` },
  { t: 'Slide the view', x: PHONE ? 'Drag with two fingers to slide the view without turning it. Or switch on Slide mode here, so one finger slides.' : 'Right-drag or Shift-drag to slide the view without turning it. Or switch on Slide mode here, so a normal drag slides.', sel: '#slideBtn', run: () => $('viewsPop').classList.add('show') },
  { t: 'Views', x: 'Jump to the front, back, sides, top or bottom.', sel: '#viewsBtn' },
  { t: 'Reset view', x: `Lost? This puts everything back the way it started. Double-${tap}ping empty space zooms back out too.`, sel: '#reset', run: () => closePops() },
  { c: 'Picking parts', t: 'Names and picking', x: `Point at any part to see its name. ${Tap} it to pick it and open its info card.` },
  { t: 'White and blue', x: 'A single part you pick turns white, and the rest of its group turns blue so you can see what it belongs to. Picking a whole organ keeps its real colours.', run: () => goName('Left ventricle') },
  { t: 'Whole groups or single parts', x: 'Choose what a click picks: whole groups of vessels and nerves, or single parts.', sel: '#lodGroups', run: () => { deselect(); toggleLeft(true); } },
  { c: 'The info card', t: 'About the part', x: 'The card shows the name, its everyday name, what it does and a description. For muscles it also shows where they start, where they attach and which nerve runs them.', sel: '#cName', run: () => { toggleLeft(false); goName('Left ventricle'); } },
  { t: 'Where it sits', x: `This path shows where the part sits in the body. ${Tap} any level to pick that whole group.`, sel: '#cCrumbs' },
  { t: 'Actions', x: 'Show only, Hide, See-through, Fade others, Zoom to, Pin label, Show all, and Look inside, which cuts the part open on the side you are looking from. Keys: I, H, T, F, C, P, R, L.', sel: '.actions' },
  { t: 'In-depth view and close-ups', x: 'In-depth view opens the whole organ on its own (more on it below). For skin, muscles and nerves, a close-up button opens a microscope view.', sel: '#deepBtn' },
  { t: 'Nearby parts', x: `Scroll the card for nearby parts (${tap} one to jump to it) and the full description.`, sel: '#cBody' },
  { c: 'Body systems', t: 'Systems panel', x: 'Turn whole systems on or off here.', sel: '#toggleLeft', run: () => { deselect(); toggleLeft(true); } },
  { t: 'Eye, target and parts list', x: 'The eye shows or hides a system or group. The target shows only that one. The arrow opens it to list every part; pointing at a name makes that part glow.', sel: '#tree' },
  { t: 'Show everything', x: 'Brings back every part you hid.', sel: '#showAll' },
  { c: 'Quick start', t: 'Jump to a system', x: 'One tap shows only that system: skeleton, muscles, heart, brain, lungs, digestion, reproductive (male or female), nerves, hormone glands, or kidneys and bladder.', sel: '#starters', run: () => toggleLeft(false) },
  { c: 'Search', t: 'Find any part', x: 'Type a name in everyday words or Latin, like "collarbone", "mitral" or "femur". Picking a result flies to it and brings it back if it was hidden.', sel: '#searchWrap' },
  { c: 'Male and female', t: 'Body switch', x: 'Blue shows the male reproductive organs; pink shows the female ones (uterus, ovaries, uterine tubes, vagina and breasts).', sel: '.sex' },
  { c: 'Performance', t: 'Speed settings', x: 'Open this if the body feels slow. Performance mode sets everything for speed in one tap. Or switch each one: shadows, faster rendering (a little softer while it moves), merge pieces (draws the body in big batches) and High detail muscles.', sel: '#perfBtn', run: () => { closePops(); $('perfPop').classList.add('show'); } },
  { c: 'More tools', t: 'Cut the body', x: 'Slice the whole body left/right, front/back or top/bottom, and slide where the cut is. Cut faces look like solid tissue.', sel: '#toolsBtn', run: () => { closePops(); $('toolsPop').classList.add('show'); } },
  { t: 'See inside', x: 'X-ray shows only the bones, vessels or nerves, with everything else as a faint outline.', sel: '#toolsBtn' },
  { t: 'Guides', x: 'Show the body planes, chest reference lines, direction words (cranial, distal, palmar…) and movement arrows (abduction, flexion…).', sel: '#toolsBtn' },
  { t: 'Close-ups', x: 'Microscope views: the layers of the skin, a muscle fibre down to the sarcomere, and the nerve-muscle junction, with animations.', sel: '#toolsBtn' },
  { c: 'In-depth view', t: 'One organ on its own', x: 'Here is the heart on its own, with every part labelled.', sel: '#deep', run: () => { closePops(); goName('Left ventricle'); enterDeep(); } },
  { t: 'Pull apart', x: 'Drag this to pull the parts away from each other, so inner parts like the valves and papillary muscles show.', sel: '#deepEx' },
  { t: 'Peel layers', x: 'Plus takes off the outermost part, one layer at a time. Minus puts it back.', sel: '#peelMore' },
  { t: 'Tour', x: 'Steps through every part, one at a time, with its info card.', sel: '#tourNextP' },
  { t: 'Labels and blood flow', x: `Name labels on every part (${tap} one to go to it). Blood flow shows blood moving through the heart: blue on its way to the lungs, red on its way to the body.`, sel: '#flowBtn' },
  { t: 'Leave', x: 'This takes you back to the whole body. The D key opens and closes it too.', sel: '#deepClose' },
  { c: 'Muscles and bones', t: 'Where a muscle attaches', x: 'Pick a muscle: red patches on the bones show where it starts (origin), blue where it attaches (insertion).', run: () => { exitDeep(); goName('Acromial part of deltoid muscle'); } },
  { t: 'Bony landmarks', x: 'Pick a bone to see its named bumps, ridges and holes as gold dots. They are listed in its card too.', run: () => goName('Scapula') },
  { c: 'App and help', t: 'Get the app', x: 'The red button installs this on your phone or computer, with steps for each. It then works offline and updates itself.', sel: '#dlBtn', run: () => { deselect(); resetAll(); } },
  { t: 'Undo', x: 'Undo and redo any change (Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z).', sel: '#undo' },
  { t: 'Help', x: 'Shortcuts and credits live here. That is everything. Enjoy exploring!', sel: '#helpBtn' },
];
let tourStep = -1, tourList = TOUR;
function tourShow(n, list) {
  if (list) tourList = list;
  document.querySelectorAll('.tour-hl').forEach(e => e.classList.remove('tour-hl'));
  document.querySelectorAll('.tour-raise').forEach(e => { e.classList.remove('tour-raise'); e.style.zIndex = ''; });
  tourStep = n;
  if (n < 0 || n >= tourList.length) {
    $('tour').style.display = $('tourDim').style.display = 'none'; tourStep = -1;
    if (tourList === TOUR) localStorage.setItem('anatomyTour', '1'); else closePops();
    tourList = TOUR; idleAt = performance.now(); return;
  }
  const s = tourList[n], box = $('tour'), chap = tourList.slice(0, n + 1).reverse().find(x => x.c);
  if (s.run) s.run();
  $('tourChap').textContent = tourList === TOUR ? '' : chap ? chap.c : '';
  $('tourTitle').textContent = s.t; $('tourText').textContent = s.x;
  $('tourDots').innerHTML = tourList.length > 8 ? `<span>${n + 1} / ${tourList.length}</span>` : tourList.map((_, i) => `<i class="${i === n ? 'on' : ''}"></i>`).join('');
  $('tourNext').textContent = n === tourList.length - 1 ? 'Done' : 'Next';
  $('tourBack').hidden = n === 0;
  box.style.display = 'block'; $('tourDim').style.display = 'block';
  const place = () => {
    if (tourStep !== n) return;
    const bw = box.offsetWidth, bh = box.offsetHeight, el = s.sel && document.querySelector(s.sel), r = el && el.getBoundingClientRect();
    let x = (innerWidth - bw) / 2, y = (innerHeight - bh) / 2;
    if (r && r.width) {
      const holder = el.closest('#top, #bar, #starters, #card, #left, #deep') || el;
      el.classList.add('tour-hl'); holder.classList.add('tour-raise'); holder.style.zIndex = 17;
      x = Math.min(Math.max(16, r.left + r.width / 2 - bw / 2), innerWidth - bw - 16);
      y = r.top > innerHeight / 2 ? r.top - bh - 16 : r.bottom + 16;
      y = Math.min(Math.max(12, y), innerHeight - bh - 12);
    }
    box.style.left = x + 'px'; box.style.top = y + 'px';
  };
  place(); if (s.run) setTimeout(place, 450); // panels slide in first
}
$('tourNext').onclick = () => tourShow(tourStep + 1);
$('tourBack').onclick = () => tourShow(tourStep - 1);
$('tourSkip').onclick = () => tourShow(-1);
$('tourAgain').onclick = () => { $('help').classList.remove('show'); deselect(); tourShow(0, TOUR); };
// chapter menu
$('guideList').innerHTML = GUIDE.map((s, i) => s.c ? `<button data-g="${i}">${esc(s.c)}</button>` : '').join('');
$('guideList').querySelectorAll('[data-g]').forEach(b => b.onclick = () => { $('guideMenu').classList.remove('show'); tourShow(+b.dataset.g, GUIDE); });
$('guideBtn').onclick = () => $('guideMenu').classList.add('show');
$('guideStart').onclick = () => { $('guideMenu').classList.remove('show'); tourShow(0, GUIDE); };
$('guideClose').onclick = () => $('guideMenu').classList.remove('show');
$('guideMenu').onclick = e => { if (e.target.id === 'guideMenu') $('guideClose').click(); };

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

// ---------- floating name tags (in-depth labels, guides, bone landmarks) ----------
const tags = new Map(); // key -> {el, pos: Vector3 or () => Vector3, group}
function setTags(group, list) { // list: [key, text, pos, class, onclick]
  for (const [k, t] of tags) if (t.group === group) { t.el.remove(); tags.delete(k); }
  for (const [k, text, pos, cls, onclick] of list) {
    const el = document.createElement(onclick ? 'button' : 'div'); el.className = 'tag ' + (cls || ''); el.textContent = text;
    if (onclick) el.onclick = onclick;
    $('tags').appendChild(el); tags.set(group + k, { el, pos, group });
  }
  redraw();
}
function flashTag(k) { const t = tags.get(k); if (t) { t.el.classList.remove('flash'); void t.el.offsetWidth; t.el.classList.add('flash'); } }

// ---------- muscle attachments: origin (red) and insertion (blue) patches on the bones, Z-Anatomy ----------
let patches = null, patchesLoading = null, showAttach = true;
const norm = s => s.toLowerCase().replace(/[()]/g, '').replace(/ muscle$/, '').trim();
function loadPatches() {
  return patchesLoading ||= loader.loadAsync('models/insertions.glb').then(g => {
    const mat = c => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.92, depthTest: false });
    const mats = { origin: mat(0xff5a4e), insertion: mat(0x4d9bff) }, json = g.parser.json;
    patches = [];
    g.scene.traverse(o => {
      if (!o.isMesh) return;
      const a = g.parser.associations.get(o), node = a && a.nodes !== undefined ? json.nodes[a.nodes] : {}, ex = node.extras || {};
      o.material = mats[ex.zkind] || mats.origin; o.renderOrder = 6; o.visible = false; o.raycast = () => {}; // drawn over the bones, never picked
      patches.push({ mesh: o, muscle: norm(ex.zmuscle || ''), side: (/([lr])$/.exec(o.name) || [])[1] || '' }); // name ends ol/or/el/er: left or right
    });
    scene.add(g.scene);
  }).catch(() => patches = []);
}
function musclePatches(all) {
  if (!patches || !sel.length || (!showAttach && !all)) return [];
  const ps = sel.map(i => parts[i]).filter(p => p.sys === 'muscular');
  if (!ps.length || ps.length > 12) return [];
  const keys = new Set(ps.flatMap(p => [p.name, ...p.path].map(norm))), sides = new Set(ps.map(p => p.side ? p.side[0].toLowerCase() : ''));
  return patches.filter(q => q.muscle && (keys.has(q.muscle) || ps.some(p => norm(p.name).includes(q.muscle))) && (sides.has('') || sides.has(q.side)));
}
// ---------- bony landmarks (Z-Anatomy label points, both sides) ----------
let LMS = null, lmLoading = null, lmFor = '';
function loadLms() { return lmLoading ||= fetch('landmarks.json').then(r => r.json()).then(d => LMS = d).catch(() => LMS = []); }
function boneLms() {
  if (!LMS || sel.length !== 1 || selLabel) return [];
  const p = parts[sel[0]], sd = p.side ? p.side[0].toLowerCase() : '';
  return p.sys === 'skeletal' ? LMS.filter(l => l[1] === p.name && (!sd || l[2] === sd)) : [];
}
// called by apply(): attachments + landmarks follow the selection
function showExtras() {
  const muscle = sel.some(i => parts[i].sys === 'muscular'), bone = sel.length === 1 && parts[sel[0]].sys === 'skeletal';
  if (patches) { const on = new Set(musclePatches()); patches.forEach(q => q.mesh.visible = on.has(q)); }
  else if (muscle) loadPatches().then(() => { apply(); if (sel.length) showCard(); });
  if (bone && !LMS) loadLms().then(() => { lmFor = ''; showExtras(); if (sel.length) showCard(); });
  const L = boneLms(), k = L.length ? sel[0] + '' : '';
  if (k !== lmFor) { lmFor = k; setTags('lm', L.map((l, j) => [j, l[0], new THREE.Vector3(l[3], l[4], l[5]), 'lm'])); }
}
function extrasHtml() {
  const p = parts[sel[0]];
  if (p.sys === 'muscular' && musclePatches(true).length) return `<p class="attach"><i class="o"></i>Origin (start) <i class="e"></i>Insertion (end), marked on the bones <button id="attachBtn">${showAttach ? 'Hide' : 'Show'}</button></p>`;
  const L = boneLms();
  return L.length ? `<h4>Bony landmarks (gold dots)</h4><div class="near">${L.map((l, j) => `<button data-lm="${j}">${esc(l[0])}</button>`).join('')}</div>` : '';
}

// ---------- guides: body planes, reference lines, direction words, movement arrows (Z-Anatomy) ----------
let guides = null; const guideOn = new Set();
const GUIDE_COLOR = { plane: 0xe8b95a, line: 0x5fd4ff, direction: 0xf5d68f, movement: 0x7ee08a };
async function toggleGuide(kind) {
  if (!guides) {
    guides = [];
    try {
      const g = await loader.loadAsync('models/guides.glb'), json = g.parser.json;
      g.scene.traverse(o => {
        if (!o.isMesh) return;
        const a = g.parser.associations.get(o), node = a && a.nodes !== undefined ? json.nodes[a.nodes] : {}, k = (node.extras || {}).zkind || 'line';
        o.material = new THREE.MeshBasicMaterial({ color: GUIDE_COLOR[k], transparent: true, opacity: k === 'plane' ? 0.13 : 0.95, side: THREE.DoubleSide, depthWrite: false, depthTest: k === 'plane' });
        o.renderOrder = 7; o.visible = false; o.raycast = () => {};
        guides.push({ mesh: o, kind: k, name: (node.name || o.name).replace(/\.[lr]$/, '') });
      });
      scene.add(g.scene); g.scene.updateMatrixWorld();
    } catch (e) { console.error('guides', e); }
  }
  guideOn.has(kind) ? guideOn.delete(kind) : guideOn.add(kind);
  document.querySelectorAll('[data-guide]').forEach(b => b.classList.toggle('on', guideOn.has(b.dataset.guide)));
  guides.forEach(q => q.mesh.visible = guideOn.has(q.kind));
  const seen = new Set();
  setTags('guide', guides.filter(q => guideOn.has(q.kind) && !seen.has(q.name) && seen.add(q.name))
    .map((q, k) => [k, q.name, new THREE.Box3().setFromObject(q.mesh).getCenter(new THREE.Vector3()), 'g-' + q.kind]));
  toolsOn();
}
document.querySelectorAll('[data-guide]').forEach(b => b.onclick = () => toggleGuide(b.dataset.guide));

// ---------- in-depth view: one organ on its own, pulled apart, peeled, toured, labelled, with blood flow ----------
let deep = null;
function organOf() { // the selected group, or the smallest group around the part with enough parts to explore
  if (selLabel || sel.length > 2) return [sel, selLabel || 'Selection'];
  const p = parts[sel[0]];
  for (let k = p.path.length; k > 0; k--) {
    const up = p.path.slice(0, k), idx = idxWhere(q => q.sys === p.sys && up.every((x, j) => q.path[j] === x));
    if (idx.length >= 6 && idx.length <= 600) return [idx, up[k - 1]];
  }
  return [idxWhere(q => q.sys === p.sys && q.group === p.group), p.path.at(-1) || p.name];
}
const peeled = n => deep.names.indexOf(n) < deep.peel;
const offOf = i => centerOf(parts[i]).clone().sub(deep.c).multiplyScalar(deep.ex * 1.6);
function enterDeep() {
  if (!sel.length) return;
  if (deep) exitDeep();
  const [idx, name] = organOf(), c = boxCenter(idx);
  const reach = i => { const b = new THREE.Box3().setFromObject(parts[i].mesh); centerOf(parts[i]); // cache centres before anything moves
    return Math.hypot(...['x', 'y', 'z'].map(a => Math.max(Math.abs(b.min[a] - c[a]), Math.abs(b.max[a] - c[a])))); };
  const names = [...new Set(idx.map(i => parts[i].name))], score = new Map();
  idx.forEach(i => score.set(parts[i].name, Math.max(score.get(parts[i].name) || 0, reach(i))));
  names.sort((a, b) => score.get(b) - score.get(a)); // outer walls first: they reach furthest from the middle
  commit();
  deep = { idx, name, c, names, prev: { st: st.slice(), fadeRest }, peel: 0, tour: -1, ex: 0, labels: true, flow: null };
  idx.forEach(i => parts[i].off = true); // out of the batches: these parts move
  toggleLeft(false); closePops();
  st.fill(1); idx.forEach(i => st[i] = 0); fadeRest = false;
  document.body.classList.add('deep'); if (sel.length) sheetOffset(true); $('deepName').textContent = short(name); $('deepEx').value = 0;
  $('flowBtn').hidden = !idx.some(i => parts[i].name === 'Right atrium'); $('flowInfo').hidden = true;
  apply(); frame(idx); deepUi(); if (sel.length) showCard();
}
function exitDeep() {
  if (!deep) return;
  stopFlow(); explode(0);
  deep.idx.forEach(i => parts[i].off = false);
  st.set(deep.prev.st); fadeRest = deep.prev.fadeRest;
  deep = null; setTags('deep', []); document.body.classList.remove('deep'); if (sel.length) sheetOffset(true);
  apply(); frame(); if (sel.length) showCard();
}
function deepUi() {
  if (!deep) return;
  const n = deep.names.length;
  $('peelTxt').textContent = deep.peel ? `${deep.peel} of ${n - 1} layers off · last: ${deep.names[deep.peel - 1]}` : 'All layers on';
  $('tourTxt').textContent = deep.tour < 0 ? `${n} parts to visit` : `${deep.tour + 1} / ${n} · ${deep.names[deep.tour]}`;
  $('deepLabels').classList.toggle('on', deep.labels);
  setTags('deep', deep.labels ? deep.names.filter(x => !peeled(x)).slice(0, 45).map(x => {
    const i = deep.idx.find(j => parts[j].name === x);
    return [x, COMMON[x.toLowerCase()] || x, () => centerOf(parts[i]).clone().add(offOf(i)), 'dl', () => deepGo(deep.names.indexOf(x))];
  }) : []);
}
function explode(v) {
  if (!deep) return;
  deep.ex = v; const m3 = new THREE.Matrix3();
  deep.idx.forEach(i => { const p = parts[i]; p.pos0 ||= p.mesh.position.clone();
    m3.setFromMatrix4(p.mesh.parent.matrixWorld).invert(); p.mesh.position.copy(p.pos0).add(offOf(i).applyMatrix3(m3)); p.mesh.updateMatrixWorld(); });
  calloutFor = null; shadowStale = true; redraw();
}
function peelTo(n) {
  deep.peel = THREE.MathUtils.clamp(n, 0, deep.names.length - 1);
  const gone = new Set(deep.names.slice(0, deep.peel));
  deep.idx.forEach(i => st[i] = gone.has(parts[i].name) ? 1 : 0);
  apply(); deepUi();
}
function deepGo(k) { // tour: visit one part, with its card
  if (!deep) return;
  deep.tour = (k + deep.names.length) % deep.names.length;
  const n = deep.names[deep.tour];
  if (peeled(n)) peelTo(deep.names.indexOf(n)); // put back the layers covering it
  const same = deep.idx.filter(i => parts[i].name === n);
  sel = [same[0]]; selLabel = ''; fadeRest = true; apply(); showCard(); frame(same, true); deepUi();
}
// blood flow through the heart: blue (oxygen-poor) to the lungs, red (oxygen-rich) out to the body
const FLOW = {
  blue: ['Superior vena cava', 'Right atrium', 'Septal leaflet of right atrioventricular valve', 'Right ventricle', 'Anterior semilunar leaflet of pulmonary valve', 'Pulmonary trunk', 'Left pulmonary artery'],
  red: ['Left superior pulmonary vein', 'Left atrium', 'Posterior leaflet of left atrioventricular valve', 'Left ventricle', 'Right coronary leaflet', 'Ascending aorta'],
};
function startFlow() {
  if (!deep || deep.flow) return;
  explode(0); $('deepEx').value = 0; deselect(); // nothing picked, so the whole heart stays see-through
  const pts = names => names.map(n => parts.find(p => p.name === n)).filter(Boolean).map(p => centerOf(p).clone());
  const red = pts(FLOW.red); red.push(red.at(-1).clone().add(new THREE.Vector3(0, H * 0.025, 0))); // on up the aorta
  const curves = [new THREE.CatmullRomCurve3(pts(FLOW.blue)), new THREE.CatmullRomCurve3(red)];
  const N = 26, m = new THREE.InstancedMesh(new THREE.SphereGeometry(H * 0.0012, 10, 8), new THREE.MeshBasicMaterial({ depthTest: false, transparent: true, opacity: 0.95 }), N * 2);
  for (let k = 0; k < N * 2; k++) m.setColorAt(k, new THREE.Color(k < N ? 0x4d8dff : 0xff3b3b));
  m.renderOrder = 8; m.frustumCulled = false; m.raycast = () => {};
  deep.flow = { m, curves, N, st: st.slice() };
  [...FLOW.blue, ...FLOW.red].forEach(n => idxWhere(p => p.name === n).forEach(i => st[i] = 2)); // see-through, so the blood shows inside
  deep.idx.forEach(i => { if (st[i] === 0) st[i] = 2; });
  scene.add(m); apply(); $('flowBtn').classList.add('on'); $('flowInfo').hidden = false;
}
function stopFlow() {
  if (!deep || !deep.flow) return;
  const f = deep.flow; f.m.removeFromParent(); f.m.dispose(); st.set(f.st); deep.flow = null;
  apply(); $('flowBtn').classList.remove('on'); $('flowInfo').hidden = true;
}
const M4 = new THREE.Matrix4();
function flowTick(now) {
  const f = deep.flow, t = now * 0.00011 % 1; let k = 0;
  for (const c of f.curves) for (let i = 0; i < f.N; i++) f.m.setMatrixAt(k++, M4.makeTranslation(c.getPointAt((t + i / f.N) % 1)));
  f.m.instanceMatrix.needsUpdate = true;
}
$('deepBtn').onclick = () => ACTIONS.deep();
$('deepClose').onclick = exitDeep;
$('deepEx').oninput = e => { if (deep && deep.flow) stopFlow(); explode(e.target.value / 100); };
$('peelMore').onclick = () => deep && peelTo(deep.peel + 1);
$('peelLess').onclick = () => deep && peelTo(deep.peel - 1);
$('tourNextP').onclick = () => deep && deepGo(deep.tour + 1);
$('tourPrev').onclick = () => deep && deepGo(deep.tour - 1);
$('deepLabels').onclick = () => { if (deep) { deep.labels = !deep.labels; deepUi(); } };
$('flowBtn').onclick = () => deep && (deep.flow ? stopFlow() : startFlow());

// ---------- close-ups (microscope views), loaded only when opened ----------
const MICRO_LABEL = { skin: 'Skin layers up close', fibre: 'Muscle fibre up close', nmj: 'Nerve-muscle junction up close' };
const microKind = p => p.sys === 'regions' ? 'skin' : p.sys === 'muscular' ? 'fibre' : p.sys === 'nervous' && !p.path.some(x => /central|brain|sense/i.test(x)) ? 'nmj' : null;
function openMicro(kind) { closePops(); import('./micro.js').then(m => m.openMicro(kind)).catch(e => console.error('close-up', e)); }
$('microBtn').onclick = () => sel.length && openMicro(microKind(parts[sel[0]]));
document.querySelectorAll('[data-micro]').forEach(b => b.onclick = () => openMicro(b.dataset.micro));

// ---------- performance panel ----------
let stats = [0, 0], hdGeo = null;
function perfUi() {
  document.querySelectorAll('[data-perf]').forEach(b => { b.classList.toggle('on', PERF[b.dataset.perf]); b.setAttribute('aria-pressed', PERF[b.dataset.perf]); });
  $('perfMode').classList.toggle('on', !PERF.shadows && PERF.fast && PERF.merge && !PERF.hd);
}
const PERF_SET = {
  shadows: on => { key.castShadow = on; shadowStale = true; },
  fast: on => { if (!on) renderer.setPixelRatio(PR); },
  merge: () => apply(),
  hd: on => setHD(on),
};
function setPerf(k, v) { if (PERF[k] === v) return; PERF[k] = v; savePerf(); PERF_SET[k](v); perfUi(); redraw(); }
document.querySelectorAll('[data-perf]').forEach(b => b.onclick = () => setPerf(b.dataset.perf, !PERF[b.dataset.perf]));
$('perfMode').onclick = () => { setPerf('shadows', false); setPerf('fast', true); setPerf('merge', true); setPerf('hd', false); };
setInterval(() => { if ($('perfPop').classList.contains('show') && !$('perfStat').dataset.busy) $('perfStat').textContent = `Last frame: ${stats[0].toLocaleString()} draw calls, ${(stats[1] / 1e6).toFixed(2)}M triangles`; }, 500);
// high detail: swap the muscles for a version with about 3x the detail (6 MB, loaded the first time)
async function setHD(on) {
  if (on && !hdGeo) {
    $('perfStat').dataset.busy = 1; $('perfStat').textContent = 'Loading high-detail muscles (6 MB)…';
    try {
      const g = await loader.loadAsync('models/muscular_hd.glb'); g.scene.updateMatrixWorld(); hdGeo = new Map();
      g.scene.traverse(o => { if (!o.isMesh) return; const a = g.parser.associations.get(o); hdGeo.set(a && a.nodes !== undefined ? g.parser.json.nodes[a.nodes].name : o.name, o); });
    } catch (e) { console.error('hd', e); PERF.hd = false; savePerf(); perfUi(); $('perfStat').textContent = 'Could not load high detail.'; return; }
    finally { delete $('perfStat').dataset.busy; }
  }
  if (PERF.hd !== on) return; // switched back while it was loading
  scene.updateMatrixWorld(); const m = new THREE.Matrix4(), ms = parts.filter(p => p.sys === 'muscular');
  ms.forEach(p => {
    p.g0 ||= p.mesh.geometry; const o = on && hdGeo.get(p.raw);
    if (!o) { p.mesh.geometry = p.g0; return; }
    if (!o.userData.fit) { o.geometry.applyMatrix4(m.copy(p.mesh.matrixWorld).invert().multiply(o.matrixWorld)); o.userData.fit = true; } // into this part's own space
    p.mesh.geometry = o.geometry;
  });
  buildBatches(); apply(); bvhQueue(ms, 300);
}
perfUi(); if (PERF.hd) setHD(true);

// ---------- slide mode: a plain drag moves the view instead of turning it ----------
$('slideBtn').onclick = () => {
  const on = $('slideBtn').classList.toggle('on');
  controls.mouseButtons.LEFT = on ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE; controls.touches.ONE = on ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
};

// ---------- install as an app (works offline, updates itself) ----------
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
let installEv = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEv = e; $('installNow').hidden = false; });
addEventListener('appinstalled', () => { $('dlBtn').hidden = true; closePops(); });
$('dlBtn').hidden = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
{ const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), android = /Android/.test(ua);
  const safari = /Safari/.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|Android/.test(ua);
  const tab = t => { document.querySelectorAll('[data-dl]').forEach(b => b.classList.toggle('on', b.dataset.dl === t)); $('dlPhone').hidden = t !== 'phone'; $('dlComputer').hidden = t !== 'computer'; };
  document.querySelectorAll('[data-dl]').forEach(b => b.onclick = () => tab(b.dataset.dl));
  tab(ios || android ? 'phone' : 'computer');
  $(ios ? 'stIos' : android ? 'stAndroid' : safari ? 'stSafari' : 'stChrome').classList.add('mine'); // this device's steps first
}
$('installNow').onclick = async () => { if (!installEv) return; installEv.prompt(); await installEv.userChoice.catch(() => {}); installEv = null; $('installNow').hidden = true; };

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
  if (deep && deep.flow) { flowTick(now); dirty = true; }
  const still = now - lastMove > 160 && !anim;
  if (still && renderer.getPixelRatio() !== PR) { renderer.setPixelRatio(PR); dirty = true; } // sharp again once it stops
  if (still && shadowStale) { renderer.shadowMap.needsUpdate = true; shadowStale = false; dirty = true; }
  if (now - pivotAt < 1300) dirty = true;
  if (!dirty) return; // render only when something changed
  dirty = false;
  renderer.render(scene, camera); stats = [renderer.info.render.calls, renderer.info.render.triangles];
  renderOrient(); placeLabels();
});
window.__anatomy = { parts, st, apply, select, findDetails, ACTIONS, setPlane, setXray, tourShow, setSex, goName, index, enterDeep, exitDeep, explode, peelTo, deepGo, startFlow, toggleGuide, setPerf, PERF, batches, GUIDE, get deep() { return deep; }, get patches() { return patches; }, get stats() { return stats; }, renderer, camera, controls }; // for testing
