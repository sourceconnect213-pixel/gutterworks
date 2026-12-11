// "ඔබේ ගෙදර 3D" — a whole house with every rain-water fitting in place: gutters on the eaves, valance boards,
// down pipes with 45° offsets and wall clips, and wall flashing where a porch roof meets the wall.
// Built from a small description of the house (filled in by the AI from a photo, or by hand):
//   { roof:'hip'|'gable', floors:1|2, width, depth (feet), porch:bool, pitch (deg), wall, roofColor, gutter (hex) }
// Units: feet.  x = across the front, y = up, z = towards the street (front wall at z = +depth/2).
//   mountHouse(el, spec) → { update(spec, refit), setLabels(on), setFittings(on), materials(), dispose() }
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';

const DEG = Math.PI / 180;
const FLOOR_H = 10;                 // storey height (ft)
const GW = 0.42, GD = 0.375;        // gutter 5" wide × 4½" deep
const PIPE = 0.33;                  // 4" × 4" down pipe
const OUT = 0.12;                   // roof sheet runs this far over the gutter's back wall

export const DEFAULT = { roof: 'hip', floors: 1, width: 40, depth: 30, porch: true, pitch: 22, overhang: 2,
  wall: '#efe9df', roofColor: '#a9504f', gutter: '#4a3c38' };

const hex = (v, d) => /^#[0-9a-f]{6}$/i.test(v || '') ? v : d;
export function clean(s = {}){
  const n = (v, lo, hi, d) => { v = Number(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
  return {
    roof: s.roof === 'gable' ? 'gable' : 'hip',
    floors: Number(s.floors) >= 2 ? 2 : 1,
    width: Math.round(n(s.width, 16, 90, DEFAULT.width)),
    depth: Math.round(n(s.depth, 14, 70, DEFAULT.depth)),
    porch: s.porch === undefined ? DEFAULT.porch : !!s.porch,
    pitch: n(s.pitch, 12, 35, DEFAULT.pitch),
    overhang: n(s.overhang, 1, 3, DEFAULT.overhang),
    wall: hex(s.wall, DEFAULT.wall), roofColor: hex(s.roofColor, DEFAULT.roofColor), gutter: hex(s.gutter, DEFAULT.gutter),
  };
}

// ---------- small helpers ----------
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function std(color, o = {}){ return new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o }); }

// a square bar from a to b (down pipes, posts, beams)
function bar(a, b, size, mat){
  const d = b.clone().sub(a), len = d.length();
  const m = new THREE.Mesh(new THREE.BoxGeometry(size, len + size * 0.02, size), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  return m;
}

// corrugated roof sheet texture (ribs run down the slope)
function sheetTexture(color){
  const c = document.createElement('canvas'); c.width = 64; c.height = 8;
  const g = c.getContext('2d'), base = new THREE.Color(color);
  for (let x = 0; x < 64; x++){
    const k = 0.82 + 0.18 * Math.cos(x / 64 * Math.PI * 2);
    g.fillStyle = '#' + base.clone().multiplyScalar(k).getHexString(); g.fillRect(x, 0, 1, 8);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// flat polygon (3 or 4 points, in order) with uv: u along `along`, v along the slope; one rib per 0.6 ft
function panel(pts, along, mat){
  const g = new THREE.BufferGeometry(), P = [], U = [];
  const o = pts[0], up = new THREE.Vector3().subVectors(pts[pts.length - 1], pts[0]); up.sub(along.clone().multiplyScalar(up.dot(along))).normalize();
  const tri = pts.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3];
  for (const i of tri){ const p = pts[i]; P.push(p.x, p.y, p.z); const r = p.clone().sub(o); U.push(r.dot(along) / 0.6, r.dot(up) / 4); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}

// gutter cross-section (x = outward from the fascia, y = up; top of the back wall at 0)
const GUTTER_SHAPE = (() => {
  const t = 0.035, p = [[0, 0], [0, -GD], [GW, -GD], [GW + 0.04, -0.02], [GW + 0.08, -0.02], [GW + 0.08, 0.03], [GW + 0.01, 0.03],
    [GW - 0.03, -GD + t], [t, -GD + t], [t, 0]];
  return new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y)));
})();

// a straight run of gutter from a to b along an eave; `n` points away from the house. Top of the gutter at a.y.
function gutterRun(a, b, n, mat){
  const d = b.clone().sub(a), len = d.length(); d.normalize();
  const g = new THREE.ExtrudeGeometry(GUTTER_SHAPE, { depth: len, bevelEnabled: false, curveSegments: 1 });
  const m = new THREE.Mesh(g, mat);
  m.matrixAutoUpdate = false;
  m.matrix.makeBasis(n, V(0, 1, 0), d).setPosition(a);
  return m;
}

// a flat board along an eave (fascia + valance): `h` tall, `t` thick, outer face `n`, centred on the line a–b
function board(a, b, n, h, t, mat){
  const d = b.clone().sub(a), len = d.length(); d.normalize();
  const m = new THREE.Mesh(new THREE.BoxGeometry(t, h, len), mat);
  m.matrixAutoUpdate = false;
  m.matrix.makeBasis(n, V(0, 1, 0), d).setPosition(a.clone().add(b).multiplyScalar(0.5));
  return m;
}

// text label (sprite), sized in feet
function label(text, sub){
  const c = document.createElement('canvas'), W = 512, H = sub ? 150 : 104; c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(255,255,255,.94)'; g.strokeStyle = '#0b4ea2'; g.lineWidth = 6;
  const r = 26; g.beginPath(); g.roundRect(3, 3, W - 6, H - 6, r); g.fill(); g.stroke();
  g.fillStyle = '#0b4ea2'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '800 54px "Noto Sans Sinhala", sans-serif'; g.fillText(text, W / 2, sub ? 56 : H / 2 + 2);
  if (sub){ g.fillStyle = '#5d6672'; g.font = '600 34px Inter, sans-serif'; g.fillText(sub, W / 2, 112); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true, sizeAttenuation: false, toneMapped: false }));
  const k = sub ? 0.042 : 0.032; s.scale.set(W / H * k, k, 1);   // same size on screen at any zoom s.renderOrder = 20; s.center.set(0.5, 0);
  return s;
}
function leader(a, b){
  const g = new THREE.BufferGeometry().setFromPoints([a, b]);
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x0b4ea2, depthTest: false, transparent: true }));
  l.renderOrder = 19; return l;
}

// ---------- the house ----------
function build(spec){
  const s = clean(spec), root = new THREE.Group(), fit = new THREE.Group(), tags = new THREE.Group();
  root.add(fit, tags);
  const E = s.floors * FLOOR_H + 0.5;                       // eave height (top of the wall plate)
  const tn = Math.tan(s.pitch * DEG), O = s.overhang;
  const M = {
    wall: std(s.wall, { roughness: 0.95 }), plinth: std('#b9bcbf', { roughness: 1 }),
    roof: new THREE.MeshStandardMaterial({ map: sheetTexture(s.roofColor), roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide }),
    roofUnder: std('#d8d2c6', { side: THREE.BackSide, roughness: 0.9 }),
    paint: std(s.gutter, { roughness: 0.42, metalness: 0.2, side: THREE.DoubleSide }),
    timber: std('#9a6b3f', { roughness: 0.85 }),
    glass: std('#33485e', { roughness: 0.15, metalness: 0.4 }), frame: std('#5a4030', { roughness: 0.7 }),
    clip: std('#6f767d', { metalness: 0.6, roughness: 0.35 }),
  };
  const list = { gutter: 0, valance: 0, pipes: 0, pipeLen: 0, brackets: 0, stopEnds: 0, corners: 0, flashing: 0, clips: 0, bends: 0 };

  // main block, built with its long side along x and turned if the house is deeper than it is wide
  const main = new THREE.Group(); root.add(main);
  const turn = s.depth > s.width;
  const LX = (turn ? s.depth : s.width) / 2, LZ = (turn ? s.width : s.depth) / 2;   // wall half-sizes in that frame
  const A = LX + O, B = LZ + O, rise = B * tn;
  const mFit = new THREE.Group(); main.add(mFit);
  main.add(new THREE.Mesh(new THREE.BoxGeometry(LX * 2, E, LZ * 2), M.wall)).position.y = E / 2;
  main.add(new THREE.Mesh(new THREE.BoxGeometry(LX * 2 + 0.3, 1, LZ * 2 + 0.3), M.plinth)).position.y = 0.5;

  // roof planes (eave edge at y = E, ridge along x)
  const r = (x, z) => V(x, E + (B - Math.abs(z)) * tn, z);
  const ex = V(1, 0, 0), ez = V(0, 0, 1);
  if (s.roof === 'hip'){
    const k = A - B;
    main.add(panel([V(-A, E, B), V(A, E, B), V(k, E + rise, 0), V(-k, E + rise, 0)], ex, M.roof));
    main.add(panel([V(A, E, -B), V(-A, E, -B), V(-k, E + rise, 0), V(k, E + rise, 0)], ex, M.roof));
    main.add(panel([V(A, E, B), V(A, E, -B), V(k, E + rise, 0)], ez.clone().negate(), M.roof));
    main.add(panel([V(-A, E, -B), V(-A, E, B), V(-k, E + rise, 0)], ez, M.roof));
  } else {
    main.add(panel([V(-A, E, B), V(A, E, B), V(A, E + rise, 0), V(-A, E + rise, 0)], ex, M.roof));
    main.add(panel([V(A, E, -B), V(-A, E, -B), V(-A, E + rise, 0), V(A, E + rise, 0)], ex, M.roof));
    for (const sx of [-1, 1]){                                     // gable end walls and barge boards
      const x = sx * LX, h = LZ * tn;
      const tri = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([V(x, E, -LZ), V(x, E, LZ), V(x, E + h, 0)]), M.wall);
      tri.geometry.computeVertexNormals(); tri.material = M.wall.clone(); tri.material.side = THREE.DoubleSide; main.add(tri);
      for (const sz of [-1, 1]) mFit.add(bar(r(sx * A, sz * B).add(V(0, -0.25, 0)), V(sx * A, E + rise - 0.25, 0), 0.25, M.paint));
    }
  }
  // soffit (underside of the overhang)
  const soff = new THREE.Mesh(new THREE.PlaneGeometry(A * 2, B * 2), M.roofUnder); soff.rotation.x = -Math.PI / 2; soff.position.y = E - 0.02; main.add(soff);

  // eaves that carry a gutter: [start, end, outward normal]
  const eaves = [[V(-A, 0, B), V(A, 0, B), ez], [V(A, 0, -B), V(-A, 0, -B), ez.clone().negate()]];
  if (s.roof === 'hip') eaves.push([V(A, 0, B), V(A, 0, -B), ex], [V(-A, 0, -B), V(-A, 0, B), ex.clone().negate()]);
  const GT = E - 0.05;                                             // top of the gutters
  for (const [a, b, n] of eaves){
    const back = n.clone().multiplyScalar(-OUT);
    const da = b.clone().sub(a).normalize();
    // run the gutter to the corner, meeting the next side's gutter there (hip) or with a stop end (gable)
    const p0 = a.clone().add(back).addScaledVector(da, s.roof === 'hip' ? OUT : -0.02), p1 = b.clone().add(back).addScaledVector(da, s.roof === 'hip' ? -OUT : 0.02);
    p0.y = p1.y = GT;
    mFit.add(gutterRun(p0, p1, n, M.paint));
    const len = p0.distanceTo(p1); list.gutter += len; list.valance += len; list.brackets += Math.ceil(len / 2) + 1;
    // fascia board and the painted valance board over it
    const fa = a.clone().add(n.clone().multiplyScalar(-OUT - 0.07)), fb = b.clone().add(n.clone().multiplyScalar(-OUT - 0.07));
    fa.y = fb.y = E - 0.3;
    mFit.add(board(fa, fb, n, 0.7, 0.1, M.paint));
    if (s.roof === 'gable') list.stopEnds += 2;
  }
  if (s.roof === 'hip') list.corners += 4;

  // down pipes: one near each corner, on the front and back gutters
  const pipeAt = (x, zSign) => {
    const n = zSign, gz = zSign * (B - OUT) + zSign * GW / 2, wz = zSign * (LZ + PIPE / 2 + 0.06);
    const top = V(x, GT - GD, gz), p1 = V(x, GT - GD - 0.7, gz);
    const drop = Math.abs(gz - wz), p2 = V(x, p1.y - drop, wz), p3 = V(x, 0.55, wz), p4 = V(x, 0.2, wz + n * 0.45);
    const path = [top, p1, p2, p3, p4];
    for (let i = 1; i < path.length; i++) mFit.add(bar(path[i - 1], path[i], PIPE, M.paint));
    for (const q of path.slice(1, 4)){ const j = new THREE.Mesh(new THREE.BoxGeometry(PIPE * 1.12, PIPE * 1.12, PIPE * 1.12), M.paint); j.position.copy(q); mFit.add(j); }
    let clips = 0;
    for (let y = p2.y - 1.5; y > 1.5; y -= 6){ const c = new THREE.Mesh(new THREE.BoxGeometry(PIPE + 0.12, 0.12, PIPE + 0.1), M.clip); c.position.set(x, y, wz - n * 0.03); mFit.add(c); clips++; }
    list.pipes++; list.bends += 2; list.clips += clips;
    let L = 0; for (let i = 1; i < path.length; i++) L += path[i - 1].distanceTo(path[i]); list.pipeLen += L;
    return { top, mid: p3.clone().setY(Math.min(E * 0.45, 6)) };
  };
  const px = LX - 1.2;
  const pipes = [pipeAt(-px, 1), pipeAt(px, 1), pipeAt(px, -1), pipeAt(-px, -1)];

  // windows and a door on the front, so the photo-like view reads as a house
  const frontZ = s.depth / 2, HW = s.width / 2;
  const openings = (y0, door) => {
    const cols = Math.max(2, Math.round(HW * 2 / 11));
    for (let i = 0; i < cols; i++){
      const x = -HW + (i + 0.5) * (HW * 2 / cols);
      const isDoor = door && i === Math.floor(cols / 2);
      const w = isDoor ? 3.2 : 3.6, h = isDoor ? 7 : 4, yy = isDoor ? y0 + 3.5 + 0.5 : y0 + 5;
      const fr = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, h + 0.4, 0.12), M.frame); fr.position.set(x, yy, frontZ + 0.06);
      const gl = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.14), isDoor ? M.frame : M.glass); gl.position.set(x, yy, frontZ + 0.07);
      root.add(fr, gl);
    }
  };
  for (let f = 0; f < s.floors; f++) openings(f * FLOOR_H, f === 0);

  if (turn) main.rotation.y = Math.PI / 2;                         // its +x (long side) now runs front-to-back

  // porch: a lean-to roof on the front wall, with wall flashing where it meets the wall
  let flashTag = null;
  if (s.porch){
    const fz = s.depth / 2, Wp = Math.min(Math.max(s.width * 0.45, 10), 18), Dp = 8, pp = 12 * DEG;
    const yTop = s.floors === 2 ? FLOOR_H + 1.6 : E - 1.3, yEave = yTop - (Dp + 0.8) * Math.tan(pp);
    const x0 = -Wp / 2, x1 = Wp / 2, zE = fz + Dp + 0.8;
    const pr = panel([V(x0 - 0.4, yEave, zE), V(x1 + 0.4, yEave, zE), V(x1 + 0.4, yTop, fz), V(x0 - 0.4, yTop, fz)], ex, M.roof);
    root.add(pr);
    const under = pr.clone(); under.material = M.roofUnder; under.position.y -= 0.03; root.add(under);
    const beamY = yEave - 0.15 - 0.8 * Math.tan(pp);
    for (const x of [x0 + 0.3, x1 - 0.3]) root.add(bar(V(x, 0, fz + Dp), V(x, beamY, fz + Dp), 0.55, M.timber));
    root.add(bar(V(x0, beamY, fz + Dp), V(x1, beamY, fz + Dp), 0.5, M.timber));
    // porch gutter + down pipe beside the right-hand post
    const pg0 = V(x0 - 0.42, yEave - 0.05, zE - OUT), pg1 = V(x1 + 0.42, yEave - 0.05, zE - OUT);
    fit.add(gutterRun(pg0, pg1, ez, M.paint));
    const gl = pg0.distanceTo(pg1); list.gutter += gl; list.valance += gl; list.brackets += Math.ceil(gl / 2) + 1; list.stopEnds += 2;
    fit.add(board(V(x0 - 0.42, yEave - 0.25, zE - OUT - 0.07), V(x1 + 0.42, yEave - 0.25, zE - OUT - 0.07), ez, 0.5, 0.1, M.paint));
    const px2 = x1 - 0.2, gz = zE - OUT + GW / 2;
    const ptop = V(px2, yEave - 0.05 - GD, gz), pb = V(px2, 0.5, gz), pshoe = V(px2, 0.18, gz + 0.45);
    fit.add(bar(ptop, pb, PIPE, M.paint), bar(pb, pshoe, PIPE, M.paint));
    for (let y = yEave - 2; y > 1.5; y -= 4){ const c = new THREE.Mesh(new THREE.BoxGeometry(PIPE + 0.1, 0.12, PIPE + 0.12), M.clip); c.position.set(px2, y, gz); fit.add(c); list.clips++; }
    list.pipes++; list.pipeLen += ptop.distanceTo(pb) + pb.distanceTo(pshoe);
    // wall flashing: an upstand on the wall and an apron lying on the roof sheet
    const fl0 = x0 - 0.6, fl1 = x1 + 0.6, up = 0.55, apron = 0.75;
    const st = new THREE.Mesh(new THREE.BoxGeometry(fl1 - fl0, up, 0.04), M.paint); st.position.set(0, yTop + up / 2 + 0.02, fz + 0.03); fit.add(st);
    const ap = new THREE.Mesh(new THREE.BoxGeometry(fl1 - fl0, 0.04, apron), M.paint);
    ap.rotation.x = pp; ap.position.set(0, yTop - Math.sin(pp) * apron / 2 + 0.05, fz + Math.cos(pp) * apron / 2 + 0.02); fit.add(ap);
    list.flashing += fl1 - fl0;
    flashTag = V(-Wp / 4, yTop + up + 0.1, fz + 0.1);
  }
  list.pipeLen = Math.round(list.pipeLen);

  // labels (world positions; the main block may be turned)
  main.updateMatrixWorld(true);
  const w = v => v.clone().applyMatrix4(main.matrixWorld);
  const tag = (txt, sub, at, lift = 3.2) => { const a = at.clone(), b = at.clone().add(V(0, lift, 0)); const l = label(txt, sub); l.position.copy(b); tags.add(leader(a, b), l); };
  // the camera starts at the front-right, so the labels go on the front and right-hand fittings
  // a point on the gutter eave the camera sees (the front, or the right-hand side when the house is turned); t = -1…1 along it
  const eave = (t, y) => turn ? w(V(-t * A, y, B)) : w(V(t * A, y, B));
  tag('වැහිපීල්ල', 'Gutter', eave(-0.55, GT), s.floors === 2 ? 3 : 3.5);
  tag('වඩිම්බු ආවරණය', 'Valance board', eave(0.35, E - 0.3), s.floors === 2 ? 4.5 : 5.5);
  const fr = pipes.map(p => w(p.mid)).sort((p, q) => (q.x + q.z) - (p.x + p.z))[0];   // front-right pipe
  tag('ඩවුන් පයිප්ප', 'Down pipe', fr.add(V(0.3, 0, 0.3)), 2.2);
  if (flashTag) tag('බිත්ති ෆ්ලෑෂින්', 'Wall flashing', flashTag, 2);
  if (s.roof === 'hip') tag('කෙළවර', 'Corner', w(V(A, GT, -B)), 2.5);
  else tag('Stop end', 'කෙළවර වැසීම', eave(1, GT), 5);   // the other end of the same eave, clear of the other tags

  // the main block's fittings live in its own (turned) group; count them with the rest
  fit.add(mFit); mFit.applyMatrix4(main.matrix); main.remove(mFit);
  root.userData = { spec: s, list, height: E + rise, size: Math.max(s.width, s.depth) + (s.porch ? 10 : 0) };
  return root;
}

export function materials(list){
  const r = v => Math.ceil(v);
  return [
    ['වැහිපීලි', 'Gutters', r(list.gutter) + ' ft'],
    ['වඩිම්බු ආවරණ', 'Valance board', r(list.valance) + ' ft'],
    ['ගටර් ආධාරක', 'Brackets (every 2 ft)', list.brackets],
    ['ඩවුන් පයිප්ප', 'Down pipes 4" × 4"', `${list.pipes} × (≈${r(list.pipeLen)} ft)`],
    ['Outlet', 'Outlets', list.pipes],
    ['45° බෙන්ඩ්', '45° bends', list.bends],
    ['පයිප්ප ක්ලිප්', 'Pipe clips', list.clips],
    ...(list.corners ? [['කෙළවර කෑලි', 'External corners', list.corners]] : []),
    ...(list.stopEnds ? [['Stop end', 'Stop ends', list.stopEnds]] : []),
    ...(list.flashing ? [['බිත්ති ෆ්ලෑෂින්', 'Wall flashing', r(list.flashing) + ' ft']] : []),
  ];
}

// ---------- viewer ----------
export function mountHouse(el, spec){
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#dfeaf6'); scene.fog = new THREE.Fog('#dfeaf6', 140, 320);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(40, 70, 50); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, far: 220 });
  scene.add(sun, new THREE.HemisphereLight(0xffffff, 0x9aa79a, 0.5));
  const ground = new THREE.Mesh(new THREE.CircleGeometry(400, 64), std('#c9d6bd', { roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const cam = new THREE.PerspectiveCamera(38, 1, 0.5, 800);
  const ctl = new OrbitControls(cam, renderer.domElement);
  ctl.enableDamping = true; ctl.maxPolarAngle = Math.PI / 2 - 0.04; ctl.minDistance = 8; ctl.maxDistance = 220;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  ctl.autoRotate = !calm; ctl.autoRotateSpeed = 0.6;
  ctl.addEventListener('start', () => { ctl.autoRotate = false; });

  let house = null, showTags = true, showFit = true;
  function set(next, keepView){
    if (house){ scene.remove(house); house.traverse(o => { o.geometry?.dispose(); if (o.material && o.material.map) o.material.map.dispose(); }); }
    house = build(next);
    house.traverse(o => { if (o.isMesh){ o.castShadow = true; o.receiveShadow = true; } });
    house.children[0].visible = showFit; house.children[1].visible = showTags && showFit;
    scene.add(house);
    if (!keepView){
      const asp = el.clientWidth / el.clientHeight || 1.5;            // narrow (phone) screens need the camera further back
      const { size, height } = house.userData, d = (size * 1.2 + 14) * Math.max(1, (1.3 / asp) ** 0.8);
      cam.position.set(d * 0.62, height * 0.9 + d * 0.32, d * 0.85); ctl.target.set(0, height * 0.38, 0); ctl.update();
    }
  }
  set(spec);

  const fitSize = () => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
  const ro = new ResizeObserver(fitSize); ro.observe(el); fitSize();
  let alive = true;
  renderer.setAnimationLoop(() => { if (!alive) return; ctl.update(); renderer.render(scene, cam); });

  return {
    update(next, refit){ set(next, !refit); },
    setLabels(on){ showTags = on; house.children[1].visible = on && showFit; },
    setFittings(on){ showFit = on; house.children[0].visible = on; house.children[1].visible = on && showTags; },
    spec: () => house.userData.spec,
    materials: () => materials(house.userData.list),
    snapshot(){ renderer.render(scene, cam); return renderer.domElement.toDataURL('image/jpeg', 0.9); },
    dispose(){ alive = false; renderer.setAnimationLoop(null); ro.disconnect(); ctl.dispose(); renderer.dispose(); pm.dispose(); renderer.domElement.remove(); },
  };
}
