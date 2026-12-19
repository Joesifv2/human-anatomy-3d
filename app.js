import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// key, label, swatch colour (also used for the panel dot)
const SYSTEMS = [
  ['skeletal', 'Skeleton', 0xe9dfc8], ['joints', 'Joints & ligaments', 0xcfc9b8],
  ['muscular', 'Muscles', 0xa8392f], ['nervous', 'Nervous system', 0xf0d264],
  ['cardiovascular', 'Circulatory', 0xc8202c], ['lymphatic', 'Immune / lymphatic', 0x7fbf6e],
  ['respiratory', 'Respiratory', 0xe7a1a5], ['digestive', 'Digestive', 0xd98c74],
  ['urinary', 'Urinary', 0xc9a227], ['reproductive', 'Reproductive (male)', 0xd99a9a],
  ['endocrine', 'Endocrine', 0x9a6fd8],
];
const SYS = Object.fromEntries(SYSTEMS.map(([k, l, c]) => [k, { label: l, color: c }]));
const BLOCK_SYSTEMS = new Set(['cardiovascular', 'nervous', 'lymphatic']); // "Large groups" applies to these
const $ = id => document.getElementById(id);
const hex = c => '#' + c.toString(16).padStart(6, '0');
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
  }
  return 0xcccccc;
}

// ---------- scene ----------
const stage = $('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
stage.appendChild(renderer.domElement);
// front-to-back for see-through parts so stacked ghosts don't add up to solid white
renderer.setTransparentSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || a.z - b.z || a.id - b.id);
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;
const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 50);
scene.add(camera);
const key = new THREE.DirectionalLight(0xfff1dd, 2.4); key.position.set(1.5, 2, 3); camera.add(key);
const rim = new THREE.DirectionalLight(0x9fb8ff, 1.2); rim.position.set(-3, 1, -3); scene.add(rim);
scene.add(new THREE.HemisphereLight(0xfff4e6, 0x20160f, 0.6));
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.09;
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// ---------- load ----------
const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/'));
const parts = []; // {mesh, name, side, sys, path:[], group, color}
let loaded = 0;
await Promise.all(SYSTEMS.map(([sys]) => loader.loadAsync(`models/${sys}.glb`).then(gltf => {
  const json = gltf.parser.json;
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    const a = gltf.parser.associations.get(o), node = a && a.nodes !== undefined ? json.nodes[a.nodes] : {};
    const raw = node.name || o.name, m = raw.match(/^(.*)\.(l|r)$/);
    const name = m ? m[1] : raw, side = m ? (m[2] === 'l' ? 'Left' : 'Right') : '';
    let path = ((node.extras && node.extras.zpath) || '').split(' > ').filter(Boolean);
    const color = colorFor(sys, name, path.join(' '));
    o.material = new THREE.MeshStandardMaterial({ color, roughness: sys === 'muscular' ? 0.48 : 0.6, metalness: 0 });
    o.userData.i = parts.length;
    parts.push({ mesh: o, name, side, sys, path, color });
  });
  scene.add(gltf.scene);
}).catch(e => console.error('Failed to load', sys, e)).finally(() => { $('loadBar').style.width = (++loaded / SYSTEMS.length * 100) + '%'; })));

// single-system files (e.g. "Digestive system > Stomach") drop the redundant first level
for (const [sys] of SYSTEMS) {
  const ps = parts.filter(p => p.sys === sys), tops = new Set(ps.map(p => p.path[0]));
  if (tops.size === 1) ps.forEach(p => p.path = p.path.slice(1));
}
// nose and larynx cartilages aren't bone: Z-Anatomy files them under Skeleton, show them with Respiratory
parts.forEach(p => { if (p.sys === 'skeletal' && /^(Nasal|Laryngeal) cartilages$/.test(p.path[0])) { p.sys = 'respiratory'; p.path.unshift(p.path[0][0] === 'N' ? 'Nose' : 'Larynx'); } });
parts.forEach(p => p.group = p.path.join(' > '));

// frame + pedestal
const world = new THREE.Box3(); parts.forEach(p => world.expandByObject(p.mesh));
const center = world.getCenter(new THREE.Vector3()), size = world.getSize(new THREE.Vector3());
const H = size.y;
const ped = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.2, H * 0.21, H * 0.02, 64), new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.5, metalness: 0.4 }));
ped.position.set(center.x, world.min.y - H * 0.012, center.z); scene.add(ped);
const ring = new THREE.Mesh(new THREE.TorusGeometry(H * 0.205, H * 0.003, 8, 96), new THREE.MeshStandardMaterial({ color: 0xc89a4a, roughness: 0.3, metalness: 0.9 }));
ring.rotation.x = Math.PI / 2; ring.position.set(center.x, world.min.y - H * 0.002, center.z); scene.add(ring);
camera.near = H / 500; camera.far = H * 30; camera.updateProjectionMatrix();

// ---------- state ----------
const st = new Uint8Array(parts.length); // 0 shown, 1 hidden, 2 see-through
let sel = [], fadeRest = false, xray = 'normal', ghost = 0.1, lod = 'groups';
const history = [], future = [];
function commit() { history.push({ st: st.slice(), fadeRest }); if (history.length > 80) history.shift(); future.length = 0; updUndo(); }
function restore(s) { st.set(s.st); fadeRest = s.fadeRest; apply(); }
function updUndo() { $('undo').disabled = !history.length; $('redo').disabled = !future.length; }
$('undo').onclick = () => { if (!history.length) return; future.push({ st: st.slice(), fadeRest }); restore(history.pop()); updUndo(); };
$('redo').onclick = () => { if (!future.length) return; history.push({ st: st.slice(), fadeRest }); restore(future.pop()); updUndo(); };

const GHOST = new THREE.Color(0xc9d2dc), WHITE = new THREE.Color(0xf4f6f8), HL = new THREE.Color(0xe8b95a);
function look(p, opacity, color, emissive = 0) {
  const m = p.mesh.material;
  m.color.copy(color); m.opacity = opacity;
  if (m.transparent !== opacity < 0.99) { m.transparent = opacity < 0.99; m.needsUpdate = true; } // recompile: opaque shaders force alpha 1
  m.depthWrite = true; // with front-to-back sort, only the nearest ghost layer draws
  m.emissive.copy(HL).multiplyScalar(emissive);
  p.mesh.visible = opacity > 0.001; p.mesh.renderOrder = opacity < 0.99 ? 2 : 0;
}
const selSet = () => new Set(sel);
function apply() {
  const S = selSet(), base = new THREE.Color();
  parts.forEach((p, i) => {
    base.setHex(p.color);
    let op = 1, col = base, pick = true;
    const focus = xray === 'xray' ? (p.sys === 'skeletal' || p.sys === 'joints') : xray === 'vessels' ? p.sys === 'cardiovascular' : xray === 'nerves' ? p.sys === 'nervous' : true;
    if (st[i] === 1) { op = ghost; col = GHOST; pick = false; }
    else if (fadeRest && S.size && !S.has(i)) { op = 0.25; col = GHOST; } // faded but still clickable
    else if (!focus) { op = 0.12; col = GHOST; pick = false; }
    else if (st[i] === 2) { op = 0.28; pick = false; }
    if (xray === 'xray' && focus && op === 1) col = WHITE;
    look(p, op, col, S.has(i) ? 0.35 : 0);
    p.mesh.userData.pick = pick && op > 0.2 || (fadeRest && st[i] !== 1 && op > 0.2);
  });
  refreshTree(); updUndo();
}

// ---------- tree panel ----------
const treeRows = []; // {el, idx:[]}
function buildTree() {
  const tree = $('tree'); tree.innerHTML = '';
  for (const [sys, label, color] of SYSTEMS) {
    const idx = parts.map((p, i) => p.sys === sys ? i : -1).filter(i => i >= 0);
    if (!idx.length) continue;
    const node = makeNode(label, idx, color, true, sys);
    const groups = groupBy(idx, i => parts[i].path[0]);
    for (const [g1, idx1] of groups) {
      const n1 = makeNode(g1, idx1, color);
      const sub = groupBy(idx1, i => parts[i].path[1]);
      for (const [g2, idx2] of sub) n1.querySelector('.kids').appendChild(makeNode(g2, idx2, color));
      if (!sub.size) n1.querySelector('.chev').style.visibility = 'hidden';
      node.querySelector('.kids').appendChild(n1);
    }
    tree.appendChild(node);
  }
}
// "Muscular system of upper limb" -> "Upper limb", "Abdominal part of muscular system" -> "Abdominal"
const short = s => { const t = s.replace(/^(muscular system|muscles|bones|joints|nerves|arteries|veins) of (the )?/i, '').replace(/ part of muscular system$/i, ''); return t[0].toUpperCase() + t.slice(1); };
function groupBy(idx, f) { const m = new Map(); idx.forEach(i => { const k = f(i); if (k) (m.get(k) || m.set(k, []).get(k)).push(i); }); return m; }
function makeNode(label, idx, color, isSys, sys) {
  const wrap = document.createElement('div'), shown = isSys ? label : short(label);
  wrap.innerHTML = `<div class="row${isSys ? ' sys' : ''}">
    <button class="ib chevb" aria-label="Expand ${esc(label)}"><svg class="icon chev"><use href="#i-chev"/></svg></button>
    <span class="dot" style="background:${hex(color)}"></span>
    <span class="name" title="${esc(label)}">${esc(shown)}</span><span class="count">${idx.length}</span>
    <button class="ib eye" aria-label="Show or hide ${esc(label)}"><svg class="icon"><use href="#i-eye"/></svg></button>
    <button class="ib solo" aria-label="Show only ${esc(label)}" title="Show only this"><svg class="icon"><use href="#i-target"/></svg></button>
  </div><div class="kids"></div>`;
  const row = wrap.firstElementChild;
  row.querySelector('.chevb').onclick = () => wrap.classList.toggle('open');
  row.querySelector('.eye').onclick = () => { commit(); const anyShown = idx.some(i => st[i] !== 1); idx.forEach(i => st[i] = anyShown ? 1 : 0); apply(); };
  row.querySelector('.solo').onclick = () => { commit(); st.fill(1); idx.forEach(i => st[i] = 0); fadeRest = false; apply(); frame(idx); };
  row.querySelector('.name').onclick = () => isSys ? wrap.classList.toggle('open') : select(idx, label, true);
  treeRows.push({ row, idx });
  return wrap;
}
function refreshTree() {
  for (const { row, idx } of treeRows) {
    const shown = idx.some(i => st[i] !== 1);
    row.classList.toggle('off', !shown);
    row.querySelector('.eye use').setAttribute('href', shown ? '#i-eye' : '#i-eyeoff');
  }
}
buildTree();
$('lodGroups').onclick = () => { lod = 'groups'; $('lodGroups').classList.add('on'); $('lodParts').classList.remove('on'); };
$('lodParts').onclick = () => { lod = 'parts'; $('lodParts').classList.add('on'); $('lodGroups').classList.remove('on'); };
$('showAll').onclick = () => { commit(); st.fill(0); fadeRest = false; apply(); };
$('resetAll').onclick = () => { commit(); st.fill(0); fadeRest = false; setXray('normal'); setPlane('none'); deselect(); apply(); frame(); };
function toggleLeft() { const on = $('left').classList.toggle('show'); $('toggleLeft').classList.toggle('on', on); $('toggleLeft').setAttribute('aria-expanded', on); }
$('toggleLeft').onclick = toggleLeft;

// ---------- picking ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), tip = $('tip');
function pickAt(e) {
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(parts.map(p => p.mesh).filter(m => m.visible && m.userData.pick), false);
  // respect the section cut: skip hits on the removed side
  const hit = hits.find(h => !renderer.clippingPlanes.length || renderer.clippingPlanes[0].distanceToPoint(h.point) >= 0);
  return hit ? parts[hit.object.userData.i] : null;
}
const groupMode = p => lod === 'groups' && BLOCK_SYSTEMS.has(p.sys) && p.path.length;
const groupLabel = p => p.path[p.path.length - 1];
const label = p => groupMode(p) ? groupLabel(p) : p.name + (p.side ? ` (${p.side.toLowerCase()})` : '');
renderer.domElement.addEventListener('pointermove', e => {
  if (e.buttons) { tip.style.display = 'none'; return; }
  const p = pickAt(e);
  renderer.domElement.style.cursor = p ? 'pointer' : 'grab';
  if (!p) { tip.style.display = 'none'; return; }
  tip.textContent = label(p); tip.style.display = 'block';
  tip.style.left = e.clientX + 14 + 'px'; tip.style.top = e.clientY + 12 + 'px';
});
renderer.domElement.addEventListener('pointerleave', () => tip.style.display = 'none');
let down = null, clickTimer = null;
renderer.domElement.addEventListener('pointerdown', e => down = [e.clientX, e.clientY]);
renderer.domElement.addEventListener('pointerup', e => {
  if (e.button !== 0 || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
  const p = pickAt(e);
  clearTimeout(clickTimer);
  clickTimer = setTimeout(() => p ? selectPart(p) : null, 220); // wait to see if it's a double-click
});
renderer.domElement.addEventListener('dblclick', e => {
  clearTimeout(clickTimer);
  const p = pickAt(e);
  if (p) { selectPart(p); togglePin(); } else frame();
});
function selectPart(p) {
  fadeRest = true;
  if (groupMode(p)) select(parts.map((q, i) => q.sys === p.sys && q.group === p.group ? i : -1).filter(i => i >= 0), groupLabel(p));
  else select([p.mesh.userData.i]);
}

// ---------- selection + card ----------
let selLabel = '';
function select(idx, groupName, fromTree) {
  sel = idx; selLabel = groupName || '';
  if (fromTree) { idx.forEach(i => { if (st[i] === 1) st[i] = 0; }); }
  apply(); showCard();
}
function deselect() { sel = []; fadeRest = false; $('card').classList.remove('show'); apply(); }
$('closeCard').onclick = deselect;

let DESCR = null, descrLoading = null;
function loadDescr() { return descrLoading ||= fetch('descriptions.json').then(r => r.json()).then(d => DESCR = d).catch(() => DESCR = {}); }

function showCard() {
  if (!sel.length) return;
  const p = parts[sel[0]], single = sel.length === 1 && !selLabel;
  const title = single ? p.name : selLabel;
  const crumbs = [SYS[p.sys].label, ...(single ? p.path : p.path.slice(0, p.path.indexOf(selLabel) + 1 || p.path.length).filter(x => x !== selLabel))];
  $('cCrumbs').textContent = crumbs.join('  ›  ');
  $('cName').textContent = title;
  $('cSys').innerHTML = `<span class="dot" style="width:9px;height:9px;border-radius:3px;background:${hex(SYS[p.sys].color)}"></span>${esc(SYS[p.sys].label)}`;
  const side = single && p.side;
  $('cSide').hidden = !side; $('cSide').textContent = side ? p.side + ' side' : '';
  if (!single) { $('cSide').hidden = false; $('cSide').textContent = sel.length + ' structures'; }
  $('card').classList.add('show');
  renderBody(title);
}
function renderBody(title) {
  if (!sel.length) return; // deselected while the descriptions were loading
  const body = $('cBody');
  let h = factsHtml(title);
  const p = parts[sel[0]], keys = [title, ...p.path.slice().reverse()].map(k => k.toLowerCase());
  const dk = DESCR && keys.find(k => DESCR[k]), d = dk && DESCR[dk];
  if (d && dk !== title.toLowerCase()) h += `<p class="muted">From: ${esc(p.path.find(x => x.toLowerCase() === dk))}</p>`;
  if (d) h += descrHtml(d);
  else if (!DESCR) { h += '<p class="muted">Loading description…</p>'; loadDescr().then(() => { if ($('cName').textContent === title) renderBody(title); }); }
  else if (!h) h = '<p class="muted">No description for this part yet.</p>';
  body.innerHTML = h; body.scrollTop = 0;
  const more = $('moreBtn');
  if (more) { if (!$('moreText').textContent.trim()) more.remove(); else more.onclick = () => { const open = $('moreText').hidden; $('moreText').hidden = !open; more.textContent = open ? 'Show less' : 'Show more'; more.setAttribute('aria-expanded', open); }; }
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
  if (d.partOf) h += `<h4>Part of the ${esc(d.partOf)}</h4>`;
  h += `<h4>${d.origin ? 'Action' : 'Function'}</h4><p>${esc(d.fn)}</p>`;
  for (const [f, t] of [['origin', 'Origin'], ['insertion', 'Insertion'], ['nerve', 'Nerve supply']]) if (d[f]) h += `<h4>${t}</h4><p>${esc(d[f])}</p>`;
  if (d.hormones) h += `<h4>Hormones secreted</h4><ul>${d.hormones.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  if (d.notes) h += `<h4>Notes</h4><p>${esc(d.notes)}</p>`;
  return h + '</div>';
}
function descrHtml(t) {
  let h = '<h4>Description</h4>', n = 0, folded = false;
  for (const line of t.split('\n')) {
    const s = line.trim(); if (!s) continue;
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
  hide() { if (!sel.length) return; commit(); sel.forEach(i => st[i] = 1); const keep = sel; deselect(); sel = []; void keep; },
  see() { if (!sel.length) return; commit(); const on = sel.some(i => st[i] !== 2); sel.forEach(i => st[i] = on ? 2 : 0); apply(); },
  fade() { if (!sel.length) return; commit(); fadeRest = !fadeRest; apply(); },
  center() { if (sel.length) frame(sel, true); },
  pin() { togglePin(); },
  reveal() { commit(); st.fill(0); fadeRest = false; apply(); },
  close() { deselect(); },
};
document.querySelectorAll('[data-act]').forEach(b => b.onclick = () => ACTIONS[b.dataset.act]());
addEventListener('keydown', e => {
  if (e.target.matches('input, textarea')) { if (e.key === 'Escape') e.target.blur(); return; }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); (e.shiftKey ? $('redo') : $('undo')).click(); return; }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key.toLowerCase() === 's') { e.preventDefault(); toggleLeft(); return; }
  const map = { i: 'isolate', h: 'hide', t: 'see', f: 'fade', c: 'center', p: 'pin', r: 'reveal', escape: 'close' };
  const a = map[e.key.toLowerCase()]; if (a) { e.preventDefault(); ACTIONS[a](); }
  if (e.key === '?') $('help').classList.add('show');
});

// ---------- camera ----------
let anim = null;
function flyTo(target, pos) { anim = { t: 0, ft: controls.target.clone(), fp: camera.position.clone(), tt: target, tp: pos }; }
function frame(idx, keepDir) {
  const b = new THREE.Box3();
  (idx && idx.length ? idx : parts.map((p, i) => i).filter(i => st[i] !== 1)).forEach(i => b.expandByObject(parts[i].mesh));
  if (b.isEmpty()) world.clone().copy(world);
  const c = b.isEmpty() ? center : b.getCenter(new THREE.Vector3());
  const r = Math.max((b.isEmpty() ? size : b.getSize(new THREE.Vector3())).length() / 2, H * 0.03);
  const dir = keepDir ? camera.position.clone().sub(controls.target).normalize() : new THREE.Vector3(0, 0.05, 1).normalize();
  flyTo(c, c.clone().addScaledVector(dir, r / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * (idx && idx.length ? 1.5 : 1.05)));
}
const VIEWS = { front: [0, 0, 1], back: [0, 0, -1], right: [-1, 0, 0], left: [1, 0, 0], top: [0, 1, 0.001], bottom: [0, -1, 0.001] };
document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => {
  const d = new THREE.Vector3(...VIEWS[b.dataset.view]).normalize(), dist = camera.position.distanceTo(controls.target);
  flyTo(controls.target.clone(), controls.target.clone().addScaledVector(d, dist)); closePops();
});
$('recenter').onclick = () => frame();
camera.position.set(center.x, center.y, center.z + H * 2.2); controls.target.copy(center); frame();

// ---------- section ----------
const plane = new THREE.Plane(); let planeAxis = 'none', planeFlip = 1;
renderer.localClippingEnabled = false;
function setPlane(axis) {
  planeAxis = axis;
  document.querySelectorAll('[data-plane]').forEach(b => b.classList.toggle('on', b.dataset.plane === axis));
  updatePlane();
}
function updatePlane() {
  if (planeAxis === 'none') { renderer.clippingPlanes = []; $('sectionBtn').classList.remove('on'); return; }
  const t = $('cutPos').value / 100, ax = { sagittal: 'x', frontal: 'z', transverse: 'y' }[planeAxis];
  const n = new THREE.Vector3(); n[ax] = -planeFlip;
  const pos = THREE.MathUtils.lerp(world.min[ax], world.max[ax], t);
  plane.normal.copy(n); plane.constant = planeFlip * pos;
  renderer.clippingPlanes = [plane]; $('sectionBtn').classList.add('on');
}
document.querySelectorAll('[data-plane]').forEach(b => b.onclick = () => setPlane(b.dataset.plane));
$('cutPos').oninput = updatePlane;
$('cutFlip').onclick = () => { planeFlip *= -1; updatePlane(); };
$('cutReset').onclick = () => { $('cutPos').value = 50; updatePlane(); };

// ---------- x-ray ----------
function setXray(m) {
  xray = m; document.querySelectorAll('[data-xray]').forEach(b => b.classList.toggle('on', b.dataset.xray === m));
  $('xrayBtn').classList.toggle('on', m !== 'normal'); apply();
}
document.querySelectorAll('[data-xray]').forEach(b => b.onclick = () => setXray(b.dataset.xray));
$('ghost').oninput = e => { ghost = e.target.value / 100; apply(); };

// ---------- popovers ----------
const POPS = [['viewsBtn', 'viewsPop'], ['sectionBtn', 'sectionPop'], ['xrayBtn', 'xrayPop']];
function closePops(except) { POPS.forEach(([, p]) => p !== except && $(p).classList.remove('show')); }
POPS.forEach(([b, p]) => $(b).addEventListener('click', e => { e.stopPropagation(); closePops(p); $(p).classList.toggle('show'); }));
document.querySelectorAll('.pop').forEach(p => p.addEventListener('click', e => e.stopPropagation()));
addEventListener('click', () => closePops());

// ---------- pins ----------
const pins = new Map(); // part index -> {el, pos}
function togglePin() {
  if (!sel.length) return;
  const i = sel[0], key = selLabel ? 'g:' + selLabel : i;
  if (pins.has(key)) { pins.get(key).el.remove(); pins.delete(key); return; }
  const b = new THREE.Box3(); sel.forEach(j => b.expandByObject(parts[j].mesh));
  const el = document.createElement('div'); el.className = 'pin';
  el.innerHTML = `<span>${esc(selLabel || label(parts[i]))}</span><i></i>`;
  $('pins').appendChild(el); pins.set(key, { el, pos: b.getCenter(new THREE.Vector3()) });
}
$('clearPins').onclick = () => { pins.forEach(p => p.el.remove()); pins.clear(); };
const v = new THREE.Vector3();
function placePins() {
  pins.forEach(({ el, pos }) => {
    v.copy(pos).project(camera);
    const vis = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
    el.style.display = vis ? 'flex' : 'none';
    el.style.left = (v.x + 1) / 2 * innerWidth + 'px'; el.style.top = (1 - v.y) / 2 * innerHeight + 'px';
  });
}

// ---------- search ----------
const index = [];
{ const seen = new Set();
  parts.forEach((p, i) => { const k = p.name.toLowerCase(); if (!seen.has(k)) { seen.add(k); index.push({ name: p.name, sys: p.sys, i }); } });
  for (const [k, d] of Object.entries(DETAILS)) {
    const common = (d.fn.match(/^([A-Z][a-z]+(?: [a-z]+)?)\./) || [])[1]; // e.g. "Anterior pituitary." -> alias
    const p = parts.find(p => p.name.toLowerCase() === k);
    if (common && p) index.push({ name: common, alias: p.name, sys: p.sys, i: parts.indexOf(p) });
  } }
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
function go(h) {
  results.style.display = 'none'; search.value = h.alias || h.name; search.blur();
  const p = parts[h.i], same = parts.map((q, i) => q.name === p.name ? i : -1).filter(i => i >= 0); // both sides
  commit(); same.forEach(i => { if (st[i] === 1) st[i] = 0; });
  sel = same; selLabel = ''; fadeRest = true; apply(); showCard(); frame(same);
  if (same.length > 1) { sel = [same[0]]; apply(); showCard(); }
}

// ---------- help ----------
$('helpBtn').onclick = () => $('help').classList.add('show');
$('helpClose').onclick = () => { $('help').classList.remove('show'); localStorage.setItem('anatomyHelpSeen', '1'); };
$('help').onclick = e => { if (e.target.id === 'help') $('helpClose').click(); };
if (!localStorage.getItem('anatomyHelpSeen')) $('help').classList.add('show');

// ---------- go ----------
apply();
$('loading').style.opacity = 0; setTimeout(() => $('loading').remove(), 400);
renderer.setAnimationLoop(() => {
  if (anim) {
    anim.t = Math.min(anim.t + 0.06, 1); const k = 1 - Math.pow(1 - anim.t, 3);
    controls.target.lerpVectors(anim.ft, anim.tt, k); camera.position.lerpVectors(anim.fp, anim.tp, k);
    if (anim.t >= 1) anim = null;
  }
  controls.update(); renderer.render(scene, camera); placePins();
});
window.__anatomy = { parts, st, apply, select, findDetails, ACTIONS, setPlane, setXray }; // for testing
