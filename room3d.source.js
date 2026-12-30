/* =========================================================
   room3d.js — البيت بموديلات 3D حقيقية (three.js)
   ---------------------------------------------------------
   الموديلات: House Interior — CC0 1.0 (models.codelove.in)
   الشكل: كاميرا ثابتة isometric من فوق، من غير أي تحكم
   ========================================================= */
import * as THREE from './libs/three.module.min.js';
import { GLTFLoader } from './libs/GLTFLoader.js';
import { MeshoptDecoder } from './libs/meshopt_decoder.module.js';

/* ---------- مقاسات البيت ---------- */
let RW = 4.7;            /* عرض الأوضة من جوه */
let RD = 3.80;           /* عمق الأوضة من جوه */
const WT = 0.18;         /* تخانة الحيطة */
const WALL_H = 2.35;     /* الحيطة اللي ورا (طويلة) */
const INNER_H = 0.34;    /* حيطة فاصلة قصيرة — بتقرأ كحيطة ومن غير ما تحجب */
const SLAB = 0.14;       /* بلاطة البيت اللي هو قاعد عليها */
const DOOR = 1.05;       /* عرض الباب بين الأوض */
const MAX_H = 1.7;
const FRONT_H = 0.20;    /* حيطة قدامية قصيرة (بيت مفتوح من قدام) */       /* أطول حاجة في الأوضة */

let AZ = 0, EL = 52 * Math.PI / 180;

/* ---------- أنواع الأوض ---------- */
const ROOM_KINDS = {
  living: { name: 'الصالة', floor: 0x97764f, items: [
    ['sofa',   'couch-medium1',    'الكنبة',    'b1', 1.20],
    ['tv',     'drawer-2',         'التلفزيون', 'b0', 0.90],
    ['shelf',  'bookshelf',        'المكتبة',   'b2', 0.85],
    ['table',  'table-round-small','الترابيزة', 'c0', 0.85],
    ['plant',  'houseplant-6',     'الشتلة',    'r0', 0.85]
  ]},
  kitchen: { name: 'المطبخ', floor: 0x84776a, items: [
    ['fridge', 'kitchen-fridge',   'التلاجة',   'b0', 0.88, 0xb0c4d1, 1.45],
    ['stove',  'kitchen-oven',     'البوتاجاز', 'b1', 0.88, 0xb2b7bb, 1.10],
    ['sink',   'kitchen-sink',     'الحوض',     'b2', 0.88, 0xcdc6b6, 1.05],
    ['cab',    'kitchen-cabinet1', 'الدولاب',   'r0', 0.85, 0xdcb282, 1.15],
    ['drawer', 'kitchen-2drawers', 'الدرج',     'l0', 0.88, 0xd2a874, 1.10]
  ]},
  bath: { name: 'الحمام', floor: 0x767d82, items: [
    ['tub',    'bathroom-bathtub', 'البانيو',   'b0', 1.05, 0xd9e3e8, 1.10],
    ['toilet', 'bathroom-toilet',  'التوالت',   'b2', 0.78, 0xdde5ea, 0.95],
    ['sink',   'bathroom-sink',    'الحوض',     'l0', 0.80, 0xd2dade, 1.00],
    ['washer', 'bathroom-washing-machine', 'الغسالة', 'r0', 0.80, 0xd2dbe0, 1.00],
    ['shower', 'bathroom-shower1', 'الدش',      'b1', 0.95, 0xd6e0e5, 1.10]
  ]},
  bed1: { name: 'أوضة نوم', floor: 0x94724a, items: [
    ['bed',    'bed-single',       'السرير',    'b1', 1.60],
    ['ward',   'drawer-3',         'الدولاب',   'b0', 0.95],
    ['stand',  'night-stand-1',    'الكومودينو','b2', 0.72],
    ['dress',  'drawer-4',         'التسريحة',  'l0', 0.95],
    ['plant',  'houseplant-8',     'الشتلة',    'r0', 0.80]
  ]},
  bed2: { name: 'أوضة نوم', floor: 0x8e6d46, items: [
    ['bed',    'bed-king',         'السرير الكبير', 'b1', 1.60],
    ['ward',   'drawer-1',         'الدولاب',   'b0', 0.95],
    ['stand',  'night-stand-1',    'الكومودينو','b2', 0.72],
    ['plant',  'houseplant-8',     'الشتلة',    'l0', 0.80]
  ]},
  study: { name: 'المكتب', floor: 0x8d7350, items: [
    ['desk',   'table-round-large','المكتب',    'b1', 1.10],
    ['shelf',  'bookshelf',        'المكتبة',   'b0', 0.85],
    ['chair',  'chair-1',          'الكرسي',    'c0', 0.75],
    ['shelf2', 'shelf-large',      'الرف',      'b2', 0.80]
  ]}
};

/* ---------- أحجام البيت ---------- */
export /* مقاس الأوضة لكل حجم بيت — كل حجم يملأ الشاشة من غير ما يتقص */
const HOUSE_SIZE = { flat: [5.0, 4.0], house: [5.0, 3.7], big: [4.7, 3.6] };

const HOUSES = {
  flat:  { key: 'flat',  label: 'شقة صغيرة', cols: 2, rows: 1, rooms: ['living','bed1'], spots: 10 },
  house: { key: 'house', label: 'بيت',        cols: 2, rows: 2, rooms: ['living','kitchen','bath','bed1'], spots: 15 },
  big:   { key: 'big',   label: 'بيت كبير',   cols: 3, rows: 2, rooms: ['living','kitchen','bath','bed1','bed2','study'], spots: 20 }
};

/* ---------- مواضع الأثاث جوه الأوضة ---------- */

/* ---------- ديكور ثابت في كل أوضة (مش أماكن تخبية) ---------- */
/* [ملف, x نسبة, z نسبة, لفّة بالدرجات, حجم, لون, أقصى طول, ارتفاع التركيب] */
const DECO = {
  living: [
    ['couch-small2',        0.38, 0.82, 195, 0.80, 0,       1.05, 0],
    ['drawer-5',            0.62, 0.82,   0, 0.78, 0xa87f52, 1.10, 0],
    ['light-floor1',        0.87, 0.30,   0, 0.85, 0xe6dcc4, 1.60, 0],
    ['houseplant-3',        0.13, 0.30,   0, 1.00, 0x7d9a63, 1.20, 0],
    ['houseplant-3',        0.14, 0.58,   0, 0.80, 0x7d9a63, 1.10, 0],
    ['light-floor3',        0.86, 0.58,   0, 0.80, 0xe6dcc4, 1.20, 0]
  ],
  kitchen: [
    ['kitchen-3drawers',    0.38, 0.82,   0, 0.85, 0xd8cbb6, 1.15, 0],
    ['kitchen-1drawers',    0.62, 0.82,   0, 0.85, 0xd8cbb6, 1.15, 0],
    ['trashcan-cylindric',  0.87, 0.30,   0, 0.70, 0xc2c9cd, 1.00, 0],
    ['kitchen-cabinet2',    0.13, 0.30,   0, 0.90, 0xcfc0a8, 1.15, 0],
    ['kitchen-cabinet1',    0.14, 0.58,   0, 0.85, 0xdcb282, 1.10, 0],
    ['trashcan-small1',     0.86, 0.58,   0, 0.80, 0xd9c9a4, 0.85, 0]
  ],
  bath: [
    ['trashcan-small1',     0.16, 0.82,   0, 0.90, 0xd9c9a4, 0.80, 0],
    ['bathroom-shower1',    0.84, 0.82,   0, 0.95, 0xd8e4e8, 2.00, 0],
    ['bathroom-towel',      0.20, 0.66,   0, 0.85, 0xe8e2d6, 1.40, 0],
    ['houseplant-3',        0.86, 0.58,   0, 0.80, 0x7d9a63, 1.05, 0],
    ['carpet-round',        0.50, 0.70,   0, 1.00, 0xc7d2d8, 0.12, 0],
    ['houseplant-3',        0.13, 0.30,   0, 0.90, 0x7d9a63, 1.10, 0]
  ],
  bed1: [
    ['chair-4',             0.38, 0.82, 200, 0.85, 0,       1.00, 0],
    ['drawer-5',            0.62, 0.82,   0, 0.80, 0xa87f52, 1.10, 0],
    ['light-floor3',        0.13, 0.30,   0, 0.85, 0xe6dcc4, 1.00, 0],
    ['drawer-4',            0.86, 0.58,   0, 0.80, 0xa87f52, 1.05, 0]
  ],
  bed2: [
    ['chair-2',             0.38, 0.82, 200, 0.85, 0,       1.00, 0],
    ['drawer-5',            0.62, 0.82,   0, 0.80, 0xa87f52, 1.10, 0],
    ['light-floor3',        0.13, 0.30,   0, 0.85, 0xe6dcc4, 1.00, 0],
    ['drawer-4',            0.86, 0.58,   0, 0.80, 0xa87f52, 1.05, 0]
  ],
  study: [
    ['chair-2',             0.38, 0.82, 200, 0.85, 0,       1.00, 0],
    ['bookshelf',           0.62, 0.82,   0, 0.80, 0x8d6a44, 1.50, 0],
    ['light-floor3',        0.13, 0.30,   0, 0.85, 0xe6dcc4, 1.00, 0],
    ['houseplant-3',        0.86, 0.58,   0, 0.80, 0x7d9a63, 1.05, 0]
  ]
};

const SLOT_POS = {
  b0: [0.18, 0.16], b1: [0.50, 0.13], b2: [0.82, 0.16],
  l0: [0.15, 0.62], r0: [0.85, 0.62], c0: [0.50, 0.56]
};
const SLOT_ORDER = {
  5: ['b1','b0','b2','l0','r0'],
  4: ['b1','b0','b2','r0'],
  3: ['b1','b0','c0']
};
const SLOT_YAW = { b0: 0, b1: 0, b2: 0, c0: 0, l0: Math.PI / 2, r0: -Math.PI / 2 };

/* الأماكن بتتوزع على الأوض بالتساوي */
function spread(total, rooms){
  const out = [], base = Math.floor(total / rooms), extra = total % rooms;
  for (let i = 0; i < rooms; i++) out.push(base + (i < extra ? 1 : 0));
  return out;
}

export function gridSlots(houseKey){
  const H = HOUSES[houseKey] || HOUSES.house;
  const counts = spread(H.spots, H.rooms.length);
  const out = [];
  for (let i = 0; i < H.rooms.length; i++){
    const kind = ROOM_KINDS[H.rooms[i]];
    const n = Math.min(counts[i], 5);
    const slots = SLOT_ORDER[n] || SLOT_ORDER[3];
    const col = i % H.cols, row = Math.floor(i / H.cols);
    for (let j = 0; j < n; j++){
      const it = kind.items[j];
      out.push({
        id: H.rooms[i] + '-' + j,
        room: H.rooms[i], roomName: kind.name,
        col: col, row: row,
        kind: it[0], file: it[1], name: it[2],
        slot: slots[j], k: it[4], tint: it[5] || 0, maxH: it[6] || MAX_H
      });
    }
  }
  return out;
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();
function loadModel(file){
  if (!cache.has(file)){
    cache.set(file, loader.loadAsync('./models/' + file + '.glb').then(function(g){ return g.scene; }));
  }
  return cache.get(file);
}

function tintMaterial(m, factor){
  if (!m) return;
  if (!m.userData.baseColor && m.color) m.userData.baseColor = m.color.clone();
  if (m.userData.baseColor) m.color.copy(m.userData.baseColor).multiplyScalar(factor);
}

export function mount(container, slots, opts){
  opts = opts || {};
  if (opts.az !== undefined) AZ = opts.az * Math.PI / 180;
  if (opts.el !== undefined) EL = opts.el * Math.PI / 180;

  const houseKey = (slots[0] && slots[0]._house) || opts.house || 'house';
  const H = HOUSES[houseKey] || HOUSES.house;
  const cols = H.cols, rows = H.rows;
  const sz = HOUSE_SIZE[houseKey] || HOUSE_SIZE.house;
  RW = sz[0]; RD = sz[1];

  const totalW = cols * RW + (cols + 1) * WT;
  const totalD = rows * RD + (rows + 1) * WT;
  const X0 = -totalW / 2, Z0 = -totalD / 2;

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  const canvas = document.createElement('canvas');
  canvas.className = 'room3d';
  container.appendChild(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
  renderer.setClearAlpha(0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  if ('outputColorSpace' in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;

  /* ---------- الأرضية والبلاطة ---------- */
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(totalW + 0.34, SLAB, totalD + 0.34),
    new THREE.MeshStandardMaterial({ color: 0x3a2f26, roughness: 0.95 })
  );
  slab.position.set(0, -SLAB / 2, 0);
  slab.receiveShadow = true;
  scene.add(slab);

  function roomRect(col, row){
    const x0 = X0 + WT + col * (RW + WT);
    const z0 = Z0 + WT + row * (RD + WT);
    return { x0: x0, z0: z0, cx: x0 + RW / 2, cz: z0 + RD / 2 };
  }

  for (let i = 0; i < H.rooms.length; i++){
    const col = i % cols, row = Math.floor(i / cols);
    const rr = roomRect(col, row);
    const mat = new THREE.MeshStandardMaterial({ color: ROOM_KINDS[H.rooms[i]].floor, roughness: 0.9, metalness: 0 });
    const f = new THREE.Mesh(new THREE.PlaneGeometry(RW, RD), mat);
    f.rotation.x = -Math.PI / 2;
    f.position.set(rr.cx, 0.004, rr.cz);
    f.receiveShadow = true;
    scene.add(f);
  }

  /* ---------- الحياط والباب ---------- */
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x6a6157, roughness: 0.95 });
  const wallTop = new THREE.MeshStandardMaterial({ color: 0x7d7368, roughness: 0.9 });

  function addWall(x, z, w, d, h){
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    m.position.set(x, h / 2, z);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.05, d + 0.02), wallTop);
    cap.position.set(x, h + 0.025, z);
    cap.castShadow = true; cap.receiveShadow = true;
    scene.add(cap);
  }

  function runSegments(from, to, gaps){
    const g = gaps.slice().sort(function(a, b){ return a - b; });
    const segs = [];
    let start = from;
    for (let i = 0; i < g.length; i++){
      const a = g[i] - DOOR / 2, b = g[i] + DOOR / 2;
      if (a > start + 0.02) segs.push([start, a]);
      start = Math.max(start, b);
    }
    if (to > start + 0.02) segs.push([start, to]);
    return segs;
  }

  /* حياط طولية (شمال-جنوب) */
  for (let k = 0; k <= cols; k++){
    const x = X0 + WT / 2 + k * (RW + WT);
    const gaps = [];
    if (k > 0 && k < cols){
      for (let r = 0; r < rows; r++) gaps.push(roomRect(0, r).cz);
    }
    const h = (k === 0 || k === cols) ? INNER_H : INNER_H;
    const segs = runSegments(Z0, Z0 + totalD, gaps);
    for (let i = 0; i < segs.length; i++){
      addWall(x, (segs[i][0] + segs[i][1]) / 2, WT, segs[i][1] - segs[i][0], h);
    }
  }

  /* حياط عرضية (شرق-غرب) */
  for (let j = 0; j <= rows; j++){
    const front = (j === rows);
    const z = Z0 + WT / 2 + j * (RD + WT);
    const gaps = [];
    if (!front && j > 0){
      for (let c = 0; c < cols; c++) gaps.push(roomRect(c, 0).cx);
    }
    const h = front ? FRONT_H : (j === 0 ? WALL_H : INNER_H);
    const segs = runSegments(X0, X0 + totalW, gaps);
    for (let i = 0; i < segs.length; i++){
      addWall((segs[i][0] + segs[i][1]) / 2, z, segs[i][1] - segs[i][0], WT, h);
    }
  }

  /* ---------- النور ---------- */
  scene.add(new THREE.HemisphereLight(0xeef3f6, 0x8d7960, 1.85));
  const key = new THREE.DirectionalLight(0xfff4e2, 1.15);
  key.position.set(3.5, 13, 4.5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -10; key.shadow.camera.right = 10;
  key.shadow.camera.top = 10;   key.shadow.camera.bottom = -10;
  key.shadow.camera.near = 1;   key.shadow.camera.far = 50;
  key.shadow.bias = -0.0009;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 7;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xbcd0da, 0.55);
  fill.position.set(-7, 8, -5);
  scene.add(fill);
  const fill2 = new THREE.DirectionalLight(0xffe9cf, 0.45);
  fill2.position.set(-2, 5, 9);
  scene.add(fill2);

  /* ---------- الكاميرا ---------- */
  const dir = new THREE.Vector3(Math.sin(AZ) * Math.cos(EL), Math.sin(EL), Math.cos(AZ) * Math.cos(EL));
  camera.position.copy(dir).multiplyScalar(50);
  camera.lookAt(0, 0.6, 0);
  camera.updateMatrixWorld(true);

  /* ---------- الطبقة اللي فوق ---------- */
  const layer = document.createElement('div');
  layer.className = 'spots';
  container.appendChild(layer);

  /* أسامي الأوض على الأرض */
  const roomTags = [];
  for (let i = 0; i < H.rooms.length; i++){
    const col = i % cols, row = Math.floor(i / cols);
    const rr = roomRect(col, row);
    const t = document.createElement('span');
    t.className = 'room-tag';
    t.setAttribute('role', 'button');
    t.setAttribute('data-room', H.rooms[i]);
    t.innerHTML = ROOM_KINDS[H.rooms[i]].name + ' <i class="zi">\u2922</i>';
    (function(idx, key){
      t.addEventListener('click', function(ev){
        ev.preventDefault(); ev.stopPropagation();
        inst.focus(focusIdx === idx ? null : key);
      });
    })(i, H.rooms[i]);
    layer.appendChild(t);
    const onFront = (row === rows - 1);
    roomTags.push({
      el: t,
      x: rr.x0 + RW * 0.20,
      y: (onFront ? FRONT_H : INNER_H) + 0.03,
      z: rr.z0 + RD + WT * 0.5
    });
  }

  const spots = [];
  for (let i = 0; i < slots.length; i++){
    const sl = slots[i];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'spot';
    b.setAttribute('data-spot', sl.id);
    b.setAttribute('aria-label', sl.name);
    b.innerHTML = '<span class="tag">' + sl.name + '</span><span class="chip"></span>';
    layer.appendChild(b);
    spots.push({ slot: sl, el: b, mats: [], base: null });
  }

  let lastW = 0, lastH = 0;

  let focusIdx = -1;

  function fitCamera(){
    const W_px = container.clientWidth || 1;
    const H_px = container.clientHeight || 1;
    const inv = camera.matrixWorldInverse;
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    let corners;
    if (focusIdx >= 0){
      /* تقريب على أوضة واحدة — بنشيل سقف الجدران من الحساب عشان الأرض تبان كبيرة */
      const col = focusIdx % cols, row = Math.floor(focusIdx / cols);
      const rr = roomRect(col, row);
      const p = 0.20, top = 0.42;
      const x0 = rr.x0 - p, x1 = rr.x0 + RW + p, z0 = rr.z0 - p, z1 = rr.z0 + RD + p;
      corners = [
        [x0, -SLAB, z0], [x1, -SLAB, z0], [x0, -SLAB, z1], [x1, -SLAB, z1],
        [x0, top, z0], [x1, top, z0], [x0, top, z1], [x1, top, z1]
      ];
    } else {
      corners = [
        [X0 - 0.2, -SLAB, Z0 - 0.2], [X0 + totalW + 0.2, -SLAB, Z0 - 0.2],
        [X0 - 0.2, -SLAB, Z0 + totalD + 0.2], [X0 + totalW + 0.2, -SLAB, Z0 + totalD + 0.2],
        [X0 - 0.2, WALL_H, Z0 - 0.2], [X0 + totalW + 0.2, WALL_H, Z0 - 0.2]
      ];
    }
    for (let i = 0; i < corners.length; i++){
      const p = new THREE.Vector3(corners[i][0], corners[i][1], corners[i][2]).applyMatrix4(inv);
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    let hw = (maxX - minX) / 2 * 1.12;
    let hh = (maxY - minY) / 2 * 1.12;
    const aspect = W_px / H_px;
    if (hw / hh < aspect) hw = hh * aspect; else hh = hw / aspect;
    camera.left = cx - hw; camera.right = cx + hw;
    camera.top = cy + hh;  camera.bottom = cy - hh;
    camera.updateProjectionMatrix();
  }

  function placeOverlay(){
    const W_px = container.clientWidth || 1;
    const H_px = container.clientHeight || 1;
    const v = new THREE.Vector3();
    for (let i = 0; i < spots.length; i++){
      const sp = spots[i];
      if (!sp.base) continue;
      let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
      for (let c = 0; c < 8; c++){
        v.set(
          c & 1 ? sp.base.max.x : sp.base.min.x,
          c & 2 ? sp.base.max.y : sp.base.min.y,
          c & 4 ? sp.base.max.z : sp.base.min.z
        ).project(camera);
        const px = (v.x * 0.5 + 0.5) * W_px;
        const py = (-v.y * 0.5 + 0.5) * H_px;
        minX = Math.min(minX, px); maxX = Math.max(maxX, px);
        minY = Math.min(minY, py); maxY = Math.max(maxY, py);
      }
      const pad = 1.5;
      const w = Math.max(38, maxX - minX - pad * 2);
      const h = Math.max(38, maxY - minY - pad * 2);
      sp.el.style.width = w.toFixed(1) + 'px';
      sp.el.style.height = h.toFixed(1) + 'px';
      sp.el.style.left = (minX + pad).toFixed(1) + 'px';
      sp.el.style.top = (minY + pad).toFixed(1) + 'px';
      sp.el.classList.toggle('above', (maxY + pad + 18) > H_px);
    }
    for (let i = 0; i < roomTags.length; i++){
      const rt = roomTags[i];
      v.set(rt.x, rt.y, rt.z).project(camera);
      rt.el.style.left = ((v.x * 0.5 + 0.5) * W_px).toFixed(1) + 'px';
      rt.el.style.top = ((-v.y * 0.5 + 0.5) * H_px).toFixed(1) + 'px';
    }
  }

  function resize(){
    const W_px = container.clientWidth || 1;
    const H_px = container.clientHeight || 1;
    lastW = W_px; lastH = H_px;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(W_px, H_px, false);
    fitCamera();
    placeOverlay();
    renderer.render(scene, camera);
  }

  function render(){
    const cw = container.clientWidth || 1, ch = container.clientHeight || 1;
    if (cw !== lastW || ch !== lastH) return resize();
    renderer.render(scene, camera);
  }

  /* ---------- تحميل الأثاث ---------- */
  const jobs = [];
  for (let i = 0; i < spots.length; i++){
    (function(sp, idx){
      jobs.push(loadModel(sp.slot.file).then(function(src){
        const obj = src.clone(true);
        obj.traverse(function(o){
          if (o.isMesh){
            o.castShadow = true; o.receiveShadow = true;
            if (o.material){
              o.material = Array.isArray(o.material)
                ? o.material.map(function(m){ return m.clone(); })
                : o.material.clone();
            }
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            for (let k = 0; k < mats.length; k++) if (mats[k] && mats[k].color) sp.mats.push(mats[k]);
          }
        });

        if (sp.slot.tint){
          const tc = new THREE.Color(sp.slot.tint);
          for (let q = 0; q < sp.mats.length; q++) if (sp.mats[q].color) sp.mats[q].color.multiply(tc);
        }

        const rr = roomRect(sp.slot.col, sp.slot.row);
        const pos = SLOT_POS[sp.slot.slot];
        const ax = rr.x0 + pos[0] * RW;
        const az = rr.z0 + pos[1] * RD;

        obj.rotation.y = SLOT_YAW[sp.slot.slot] || 0;
        obj.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(obj);
        const size = box.getSize(new THREE.Vector3());
        const k = sp.slot.k || 1;
        const side = (sp.slot.slot === 'l0' || sp.slot.slot === 'r0');
        const bw = (side ? RD * 0.34 : RW * 0.32) * k;
        const bd = (side ? RW * 0.30 : RD * 0.30) * k;
        const mh = sp.slot.maxH || MAX_H;
        const s = Math.min(bw / Math.max(size.x, 0.001), bd / Math.max(size.z, 0.001), mh / Math.max(size.y, 0.001));
        obj.scale.setScalar(s);
        obj.updateMatrixWorld(true);
        const b2 = new THREE.Box3().setFromObject(obj);
        obj.position.x += ax - (b2.min.x + b2.max.x) / 2;
        obj.position.z += az - (b2.min.z + b2.max.z) / 2;
        obj.position.y += -b2.min.y;
        obj.updateMatrixWorld(true);
        /* خلّي القطعة جوه الأوضة ولازقة في حيطة من حياطينها */
        const gap = 0.07;
        let bb = new THREE.Box3().setFromObject(obj);
        if (sp.slot.slot === 'l0'){
          if (bb.min.x < rr.x0 + gap) obj.position.x += (rr.x0 + gap) - bb.min.x;
        } else if (sp.slot.slot === 'r0'){
          if (bb.max.x > rr.x0 + RW - gap) obj.position.x -= bb.max.x - (rr.x0 + RW - gap);
        } else if (bb.min.z < rr.z0 + gap){
          obj.position.z += (rr.z0 + gap) - bb.min.z;
        }
        obj.updateMatrixWorld(true);
        bb = new THREE.Box3().setFromObject(obj);
        if (bb.max.x > rr.x0 + RW - gap) obj.position.x -= bb.max.x - (rr.x0 + RW - gap);
        if (bb.min.x < rr.x0 + gap) obj.position.x += (rr.x0 + gap) - bb.min.x;
        if (bb.max.z > rr.z0 + RD - gap) obj.position.z -= bb.max.z - (rr.z0 + RD - gap);
        if (bb.min.z < rr.z0 + gap) obj.position.z += (rr.z0 + gap) - bb.min.z;
        obj.updateMatrixWorld(true);
        sp.base = new THREE.Box3().setFromObject(obj);
        scene.add(obj);
      }).catch(function(){}));
    })(spots[i], i);
  }


  /* ---------- أدوات الديكور ---------- */
  function prepModel(src, tint){
    const obj = src.clone(true);
    obj.traverse(function(o){
      if (o.isMesh){
        o.castShadow = true; o.receiveShadow = true;
        if (o.material){
          o.material = Array.isArray(o.material)
            ? o.material.map(function(m){ return m.clone(); })
            : o.material.clone();
        }
      }
    });
    if (tint){
      const tc = new THREE.Color(tint);
      obj.traverse(function(o){
        if (o.isMesh && o.material){
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          for (let q = 0; q < ms.length; q++) if (ms[q].color) ms[q].color.multiply(tc);
        }
      });
    }
    return obj;
  }

  function placeObject(obj, rr, nx, nz, yawDeg, k, maxH, yBase){
    obj.rotation.y = (yawDeg || 0) * Math.PI / 180;
    obj.updateMatrixWorld(true);
    const b0 = new THREE.Box3().setFromObject(obj);
    const size = b0.getSize(new THREE.Vector3());
    const bw = RW * 0.32 * k, bd = RD * 0.30 * k;
    const s = Math.min(bw / Math.max(size.x, 0.001), bd / Math.max(size.z, 0.001), (maxH || MAX_H) / Math.max(size.y, 0.001));
    obj.scale.setScalar(s);
    obj.updateMatrixWorld(true);
    const b2 = new THREE.Box3().setFromObject(obj);
    obj.position.x += (rr.x0 + nx * RW) - (b2.min.x + b2.max.x) / 2;
    obj.position.z += (rr.z0 + nz * RD) - (b2.min.z + b2.max.z) / 2;
    obj.position.y += (yBase || 0) - b2.min.y;
    obj.updateMatrixWorld(true);
    const g2 = 0.07;
    let b3 = new THREE.Box3().setFromObject(obj);
    if (nz < 0.35 && b3.min.z < rr.z0 + g2) obj.position.z += (rr.z0 + g2) - b3.min.z;
    if (nz > 0.65 && b3.max.z > rr.z0 + RD - g2) obj.position.z -= b3.max.z - (rr.z0 + RD - g2);
    if (nx < 0.2 && b3.min.x < rr.x0 + g2) obj.position.x += (rr.x0 + g2) - b3.min.x;
    if (nx > 0.8 && b3.max.x > rr.x0 + RW - g2) obj.position.x -= b3.max.x - (rr.x0 + RW - g2);
    obj.updateMatrixWorld(true);
    b3 = new THREE.Box3().setFromObject(obj);
    if (b3.max.x > rr.x0 + RW - g2) obj.position.x -= b3.max.x - (rr.x0 + RW - g2);
    if (b3.min.x < rr.x0 + g2) obj.position.x += (rr.x0 + g2) - b3.min.x;
    if (b3.max.z > rr.z0 + RD - g2) obj.position.z -= b3.max.z - (rr.z0 + RD - g2);
    if (b3.min.z < rr.z0 + g2) obj.position.z += (rr.z0 + g2) - b3.min.z;
    obj.updateMatrixWorld(true);
    scene.add(obj);
    return new THREE.Box3().setFromObject(obj);
  }

  /* ديكور ثابت لكل أوضة */
  const decoPlaced = [];
  for (let i = 0; i < H.rooms.length; i++){
    const list = DECO[H.rooms[i]] || [];
    const rowIdx = Math.floor(i / cols);
    const rr = roomRect(i % cols, rowIdx);
    for (let d = 0; d < list.length; d++){
      (function(rr, e){
        jobs.push(loadModel(e[0]).then(function(src){
          const o = prepModel(src, e[5]);
          const b = placeObject(o, rr, e[1], e[2], e[3], e[4], e[6], e[7]);
          decoPlaced.push({ o: o, b: b, k: rr.x0 + ':' + rr.z0 });
        }).catch(function(){}));
      })(rr, list[d]);
    }
    /* مراية على حيطة الحمام */
    if (H.rooms[i] === 'bath'){
      const mirror = new THREE.Mesh(
        new THREE.BoxGeometry(0.82, 0.62, 0.04),
        new THREE.MeshStandardMaterial({ color: 0xcfe0e6, roughness: 0.16, metalness: 0.5 })
      );
      mirror.position.set(rr.x0 + 0.5 * RW, 1.02, rr.z0 + 0.06 * RD);
      mirror.castShadow = false; mirror.receiveShadow = true;
      scene.add(mirror);
    }

    /* شاشة التلفزيون فوق وحدة التلفزيون في الصالة */
    if (H.rooms[i] === 'living'){
      const screen = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.66, 0.05),
        new THREE.MeshStandardMaterial({ color: 0x1b2126, roughness: 0.45, metalness: 0.1 })
      );
      screen.position.set(rr.x0 + 0.18 * RW, 0.76, rr.z0 + 0.14 * RD);
      screen.castShadow = true; screen.receiveShadow = true;
      scene.add(screen);
    }
  }

  /* سجادة ديكور في نص أوض السكن */
  for (let i = 0; i < H.rooms.length; i++){
    if (H.rooms[i] !== 'living' && H.rooms[i].indexOf('bed') !== 0) continue;
    (function(idx){
      jobs.push(loadModel('carpet-round').then(function(src){
    const o = src.clone(true);
    const rr = roomRect(idx % cols, Math.floor(idx / cols));
    const b = new THREE.Box3().setFromObject(o);
    const size = b.getSize(new THREE.Vector3());
    const sc = Math.min((RW * 0.52) / size.x, (RD * 0.52) / size.z);
    o.scale.setScalar(sc);
    o.position.set(rr.cx, 0.006, rr.cz + 0.1);
    o.traverse(function(m){ if (m.isMesh){ m.receiveShadow = true; } });
    scene.add(o);
      }).catch(function(){}));
    })(i);
  }

  /* شباك على الحيطة اللي ورا */
  jobs.push(loadModel('window-large1').then(function(src){
    const o = src.clone(true);
    o.scale.setScalar(1.05);
    const b = new THREE.Box3().setFromObject(o);
    const c = b.getCenter(new THREE.Vector3());
    o.position.set(roomRect(0, 0).cx - c.x, WALL_H * 0.55 - c.y, Z0 + WT * 0.2 - c.z);
    o.traverse(function(m){ if (m.isMesh){ m.castShadow = true; m.receiveShadow = true; } });
    scene.add(o);
  }).catch(function(){}));

  /* أي قطعة ديكور بتخش في مكان فيه قطعة تانية بتتشال */
  function hitsBox(a, b, pad){
    return !(a.max.x - pad <= b.min.x || a.min.x + pad >= b.max.x ||
             a.max.z - pad <= b.min.z || a.min.z + pad >= b.max.z);
  }
  function cullDeco(){
    const byRoom = {};
    function put(key, box){ (byRoom[key] = byRoom[key] || []).push(box); }
    for (let i = 0; i < spots.length; i++){
      if (!spots[i].base) continue;
      const rr = roomRect(spots[i].slot.col, spots[i].slot.row);
      put(rr.x0 + ':' + rr.z0, spots[i].base);
    }
    const keep = [];
    let dropped = 0;
    for (let i = 0; i < decoPlaced.length; i++){
      const d = decoPlaced[i];
      if (d.b.max.y - d.b.min.y < 0.2){ keep.push(d.b); continue; }  /* السجاد مبيتشالش */
      let bad = false;
      const roomBoxes = byRoom[d.k] || [];
      for (let j = 0; j < roomBoxes.length; j++) if (hitsBox(d.b, roomBoxes[j], 0.06)){ bad = true; break; }
      if (!bad){
        for (let j = 0; j < keep.length; j++){
          if (keep[j].max.y - keep[j].min.y < 0.2) continue;
          if (hitsBox(d.b, keep[j], 0.06)){ bad = true; break; }
        }
      }
      if (bad){ scene.remove(d.o); dropped++; } else { keep.push(d.b); }
    }
    try { window.__deco = { placed: decoPlaced.length, dropped: dropped }; } catch(e){}
  }

  const inst = {
    scene: scene, camera: camera, renderer: renderer, canvas: canvas, spots: spots,
    ready: Promise.all(jobs).then(function(){ cullDeco(); resize(); return true; }),
    resize: resize,
    info: function(){
      return {
        cw: container.clientWidth, ch: container.clientHeight,
        bw: canvas.width, bh: canvas.height,
        l: camera.left, r: camera.right,
        spots: spots.map(function(x){ return { id: x.slot.id, w: +(x.el.style.width || '0').replace('px',''), h: +(x.el.style.height || '0').replace('px','') }; })
      };
    },
    focus: function(roomKey){
      let idx = -1;
      if (roomKey){
        for (let i = 0; i < H.rooms.length; i++) if (H.rooms[i] === roomKey) idx = i;
      }
      focusIdx = idx;
      for (let i = 0; i < roomTags.length; i++){
        const on = (i === focusIdx);
        const el = roomTags[i].el;
        el.classList.toggle('on', on);
        el.classList.toggle('dim', focusIdx >= 0 && !on);
        el.innerHTML = on
          ? '<i class="zi">\u2921</i> البيت كله'
          : (ROOM_KINDS[H.rooms[i]].name + ' <i class="zi">\u2922</i>');
      }
      resize();
      return focusIdx >= 0 ? H.rooms[focusIdx] : null;
    },
    focused: function(){ return focusIdx >= 0 ? H.rooms[focusIdx] : null; },
    sync: function(st, picked){
      for (let i = 0; i < spots.length; i++){
        const sp = spots[i];
        if (!sp.mats.length) continue;
        const id = sp.slot.id;
        const info = (st && st.spots && st.spots[id]) || {};
        let dim = 1, em = 0x000000, emI = 0;
        if (st && st.phase === 'done' && st.hiddenSpot === id){
          em = st.found ? 0x2f5a22 : 0x5a2320; emI = 0.55;
        } else if (picked === id){
          em = 0x2f5a22; emI = 0.45;
        } else if (info.status === 'empty'){
          dim = 0.5;
        } else if (info.status === 'hint'){
          em = 0x5a3a10; emI = 0.4;
        }
        for (let k = 0; k < sp.mats.length; k++){
          const m = sp.mats[k];
          tintMaterial(m, dim);
          if (m.emissive){ m.emissive.setHex(em); m.emissiveIntensity = emI; }
        }
      }
      render();
    },
    destroy: function(){
      renderer.dispose();
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      if (layer.parentNode) layer.parentNode.removeChild(layer);
    }
  };

  /* الكادر بيتظبط كام مرة بعد التحميل — عشان الشاشة بتاخد مقاسها بعدين */
  let settleUntil = 0;
  function settle(ms){
    settleUntil = performance.now() + (ms || 1500);
    let started = false;
    function tick(){
      if (performance.now() > settleUntil) return;
      const cw = container.clientWidth || 1, ch = container.clientHeight || 1;
      if (cw !== lastW || ch !== lastH) resize();
      requestAnimationFrame(tick);
    }
    if (!started){ started = true; requestAnimationFrame(tick); }
  }
  inst.settle = settle;

  resize();
  settle(1500);
  if (window.ResizeObserver){
    inst._ro = new ResizeObserver(function(){ resize(); });
    inst._ro.observe(container);
  }
  window.addEventListener('resize', resize);

  return inst;
}
