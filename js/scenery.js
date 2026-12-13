// Roadside scenery built from real models (all CC0, see assets/CREDITS).
//   assets/props/stylized_nature/    trees, bushes, grass / flowers, rocks   (Quaternius Stylized Nature MegaKit)
//   assets/props/quaternius_nature/  palm trees, corn / wheat               (Quaternius Ultimate Nature Pack)
//   assets/props/city/commercial/    shops, apartment blocks, towers, awnings, parasols  (Kenney City Kit Commercial)
//   assets/props/city/suburban/      houses + planter for the countryside zones          (Kenney City Kit Suburban)
// The highway is split into "zones" (town / green / palm / wild, ~800 m each) that decide what grows beside the road.
// TOWN zones are a real street: kerb + sidewalk, a continuous row of shops right behind it, street trees, signs,
// bus shelters, a petrol station and a second row of towers further back. Everything repeated is instanced.
import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/addons/GLTFLoader.js';
import { mergeGeometries } from '../vendor/addons/BufferGeometryUtils.js';
import * as Road from './road.js';

const RH = Road.ROAD_HALF;
export const SIDEWALK = { in: RH, out: RH + 5.6, h: 0.16 }; // sidewalk lateral extent (m from the median) and height
const FRONT = SIDEWALK.out + 0.05; // where the shop fronts stand

const FILES = { // one GLB holds many models (one per top-level node)
  trees: 'stylized_nature/trees.glb',
  undergrowth: 'stylized_nature/undergrowth.glb',
  rocks: 'stylized_nature/rocks.glb',
  palms: 'quaternius_nature/palms.glb',
  crops: 'quaternius_nature/crops.glb',
};
const letters = (p, a, b) => { const o = []; for (let c = a.charCodeAt(0); c <= b.charCodeAt(0); c++) o.push(p + String.fromCharCode(c)); return o; };
const CITY = { // Kenney kits: one GLB per model, name = file name
  commercial: { dir: 'city/commercial/', files: [...letters('building-', 'a', 'n'), ...letters('building-skyscraper-', 'a', 'e'), 'detail-parasol-a', 'detail-parasol-b'] },
  suburban: { dir: 'city/suburban/', files: [...letters('building-type-', 'a', 'u'), 'planter'] },
};

// model names grouped by role. `scale` = random uniform scale range (the packs are authored at different sizes).
const SETS = {
  broadleaf: { names: ['CommonTree_1', 'CommonTree_2', 'CommonTree_3', 'CommonTree_4', 'CommonTree_5'], scale: [0.85, 1.45] },
  pines: { names: ['Pine_1', 'Pine_2', 'Pine_4'], scale: [0.9, 1.6] },
  twisted: { names: ['TwistedTree_1', 'TwistedTree_2'], scale: [0.4, 0.62] },
  dead: { names: ['DeadTree_1', 'DeadTree_2'], scale: [0.7, 1.2] },
  palms: { names: ['PalmTree_1', 'PalmTree_2', 'PalmTree_3', 'PalmTree_4'], scale: [2.3, 3.4] },
  bushes: { names: ['Bush_Common', 'Bush_Common_Flowers'], scale: [0.9, 1.9] },
  tufts: { names: ['Grass_Common_Tall', 'Grass_Wispy_Tall', 'Fern_1', 'Clover_1', 'Plant_1_Big'], scale: [0.8, 1.5] },
  flowers: { names: ['Flower_3_Group', 'Flower_4_Group'], scale: [0.45, 0.85] },
  rocks: { names: ['Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3'], scale: [0.5, 1.9] },
  shops: { names: letters('building-', 'a', 'n'), scale: [11.5, 13.5] }, // 3-6 storey blocks with a shop on the ground floor
  towers: { names: letters('building-skyscraper-', 'a', 'e'), scale: [11, 14] },
  houses: { names: letters('building-type-', 'a', 'u'), scale: [8.5, 11] },
  parasols: { names: ['detail-parasol-a', 'detail-parasol-b'], scale: [6, 8] },
  planters: { names: ['planter'], scale: [4.5, 5.5] },
};

// what each zone grows. tree = share of each tree set, treeK = tree density factor, bush / tuft / rock = densities,
// crop = 1 if corn / wheat fields appear, bld = average number of countryside houses per 160 m chunk.
const ZONES = {
  town: { tree: {}, treeK: 0, bush: 0, tuft: 0, rock: 0, crop: 0, bld: 0 },
  green: { tree: { broadleaf: 0.6, pines: 0.24, twisted: 0.1, dead: 0.06 }, treeK: 1.0, bush: 8, tuft: 1.0, rock: 0.15, crop: 0, bld: 0.7 },
  palm: { tree: { palms: 0.75, broadleaf: 0.2, twisted: 0.05 }, treeK: 0.8, bush: 5, tuft: 0.8, rock: 0.1, crop: 1, bld: 0.6 },
  wild: { tree: { pines: 0.55, dead: 0.25, broadleaf: 0.1, twisted: 0.1 }, treeK: 1.1, bush: 3, tuft: 0.7, rock: 1.2, crop: 0, bld: 0 },
};

// wall tints (multiplied with the kit's white walls) -> the warm beige / peach / pink blocks of an Egyptian street
const WALLS = [0xf3dfb8, 0xf1c8b0, 0xf6d6a8, 0xeccdb9, 0xf8e9d2, 0xe8c3a6, 0xf2cfc6, 0xfbf3e4, 0xe9d9b8].map((c) => new THREE.Color(c));
const SIGNS = [['CAFE', 'كافيه', '#5a3a2a'], ['MARKET', 'ماركت', '#c43b2f'], ['SUPER MARKET', 'سوبر ماركت', '#2e7d32'], ['PHARMACY', 'صيدلية', '#1f7a4d'],
  ['RESTAURANT', 'مطعم', '#a8322d'], ['BAKERY', 'مخبز', '#8a5a2b'], ['MOBILES', 'موبايلات', '#1b5fa8'], ['STORE', 'معرض', '#444b57']];

const BLOCK = 5; // chunks per zone block
const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export function zoneOf(i) {
  const b = Math.floor(i / BLOCK);
  if (b === 0) return 'town'; // the game starts in the city street
  const r = mulberry(b * 7351 + 11)();
  return r < 0.5 ? 'town' : r < 0.68 ? 'green' : r < 0.88 ? 'palm' : 'wild';
}
export const isTownChunk = (i) => zoneOf(i) === 'town';

const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
function shopSign([en, ar, bg]) {
  const c = cv(512, 128), x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, 512, 128); x.strokeStyle = '#fff'; x.lineWidth = 5; x.strokeRect(6, 6, 500, 116);
  x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.font = 'bold 50px Tahoma, Arial'; x.textAlign = 'left'; x.fillText(en, 24, 68); x.textAlign = 'right'; x.fillText(ar, 488, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function fuelSign() {
  const c = cv(256, 384), x = c.getContext('2d');
  x.fillStyle = '#d7262c'; x.fillRect(0, 0, 256, 150); x.fillStyle = '#fff'; x.fillRect(0, 150, 256, 234);
  x.fillStyle = '#fff'; x.font = 'bold 84px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('FUEL', 128, 80);
  x.fillStyle = '#222'; x.font = 'bold 40px Arial'; ['80   12.25', '92   13.75', '95   15.00'].forEach((l, i) => x.fillText(l, 128, 200 + i * 60));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/** Copies an interleaved attribute into a plain Float32 BufferAttribute (needed for mergeGeometries). */
function plain(a) {
  const out = new Float32Array(a.count * a.itemSize), get = ['getX', 'getY', 'getZ', 'getW'];
  for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a[get[k]](i);
  return new THREE.BufferAttribute(out, a.itemSize);
}

/** Foliage / flat-colour planes are double sided: light the back face like the front so canopies are not black inside. */
function prepFoliage(m) {
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', '')); };
  m.customProgramCacheKey = () => 'apex-foliage';
}

export class Scenery {
  constructor() { this.lib = {}; this.geos = new Set(); this.lit = []; this.all = []; this.loaded = {}; this.ready = false; this.signMats = []; this.fx = null; }
  has(setName) { return SETS[setName].names.some((n) => this.lib[n]); }
  get hasTrees() { return this.has('broadleaf') || this.has('palms'); }
  get hasBuildings() { return this.has('shops'); }
  owns(geometry) { return this.geos.has(geometry); }

  /** Loads every GLB; a missing file only disables its own models (the world falls back to leaving that out). */
  async load(baseUrl, progress) {
    const loader = new GLTFLoader();
    const jobs = [...Object.entries(FILES).map(([k, f]) => [k, baseUrl + f]), ...Object.entries(CITY).flatMap(([k, c]) => c.files.map((f) => [k, baseUrl + c.dir + f + '.glb']))];
    let done = 0;
    const loaded = await Promise.all(jobs.map(async ([key, url]) => {
      let gltf = null; try { gltf = await loader.loadAsync(url); } catch (e) { console.warn('Scenery model not loaded:', url, e); }
      if (progress) progress(++done / jobs.length);
      return [key, gltf];
    }));
    for (const [key, gltf] of loaded) if (gltf) { this.addPack(gltf, key); this.loaded[key] = true; }
    this.ready = Object.keys(this.lib).length > 0;
    this.signMats = SIGNS.map((s) => { const t = shopSign(s); return new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0 }); });
    this.fuelMat = new THREE.MeshStandardMaterial({ map: fuelSign(), roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0 }); this.fuelMat.emissiveMap = this.fuelMat.map;
    this.lit.push(...this.signMats, this.fuelMat);
    const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });
    this.fx = { // petrol station / bus shelter materials + shared box geometry
      red: std(0xd7262c), white: std(0xeeeeea), grey: std(0x8d8b86, { roughness: 0.95 }), dark: std(0x2b2d31, { metalness: 0.4 }),
      glass: std(0x9fc4d8, { transparent: true, opacity: 0.35, roughness: 0.15 }), sign: new THREE.PlaneGeometry(1, 1),
    };
    this.geos.add(this.fx.sign);
  }

  addPack(gltf, key) {
    gltf.scene.updateMatrixWorld(true);
    const foliage = !CITY[key];
    for (const node of gltf.scene.children) {
      const perMat = new Map();
      node.traverse((o) => {
        if (!o.isMesh) return;
        const g = o.geometry.clone();
        for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
        for (const k of ['position', 'normal', 'uv']) if (g.attributes[k] && g.attributes[k].isInterleavedBufferAttribute) g.setAttribute(k, plain(g.attributes[k])); // GLB vertex data is interleaved
        g.applyMatrix4(o.matrixWorld);
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
        const m = o.material; if (!perMat.has(m)) perMat.set(m, []); perMat.get(m).push(g);
      });
      if (!perMat.size) continue;
      const mats = [...perMat.keys()], geos = [...perMat.values()].map((list) => (list.length > 1 ? mergeGeometries(list, false) : list[0]));
      for (const m of mats) {
        if (m.map) m.map.anisotropy = 4;
        m.envMapIntensity = 0.8; m.metalness = 0;
        if (!foliage) m.roughness = 0.85; // kit models are flat-coloured
        if (/^Bark/.test(m.name)) m.color.setRGB(0.78, 0.7, 0.64); // the pack's bark is quite saturated; tone it down for a realistic roadside
        if (foliage && m.side === THREE.DoubleSide && !m.userData.apex) prepFoliage(m);
        if (!m.userData.apex) { m.userData.base = m.color.clone(); this.all.push(m); }
        m.userData.apex = true;
      }
      const geo = geos.length > 1 ? mergeGeometries(geos, true) : geos[0];
      if (geos.length === 1) geo.addGroup(0, geo.index.count, 0);
      geo.computeBoundingBox(); this.geos.add(geo);
      const bb = geo.boundingBox;
      this.lib[foliage ? node.name : node.name.replace(/_1$/, '')] = { geo, mats, w: bb.max.x - bb.min.x, h: bb.max.y - bb.min.y, d: bb.max.z - bb.min.z };
    }
  }

  setNight(n) { // shop signs glow, everything else is a bit darker so the roadside does not look floodlit
    for (const m of this.lit) m.emissiveIntensity = n * 1.4;
    for (const m of this.all) m.color.copy(m.userData.base).multiplyScalar(1 - 0.45 * n);
  }

  /** A box that follows the road: wx across the road, wz along it. */
  box(g, place, wx, h, wz, s, d, y, mat, shadow = true) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(wx, h, wz).translate(0, h / 2, 0), mat);
    m.matrixAutoUpdate = false; m.matrix.copy(place(s, d, y, 1, 1, 1, 0)); m.castShadow = shadow; m.receiveShadow = true; g.add(m); return m;
  }
  plane(g, place, w, h, s, d, y, yaw, mat) {
    const m = new THREE.Mesh(this.fx.sign, mat);
    m.matrixAutoUpdate = false; m.matrix.copy(place(s, d, y, w, h, 1, yaw)); g.add(m); return m;
  }

  /** Petrol station beside the road: red canopy on pillars, pumps, shop, tall price pylon. sd = side (+1 right, -1 left). */
  addStation(g, place, sc, sd) {
    const f = this.fx, B = (wx, h, wz, s, d, y, mat) => this.box(g, place, wx, h, wz, s, sd * d, y, mat);
    B(24, 0.2, 76, sc, 14 + 12, 0, f.grey);                                   // forecourt slab (wx across the road)
    B(13, 0.7, 20, sc, 25, 5.6, f.red); B(13.2, 0.18, 20.2, sc, 25, 5.45, f.white);   // canopy + white underside strip
    for (const dx of [-5.2, 5.2]) for (const dz of [-8, 8]) B(0.6, 5.6, 0.6, sc + dz, 25 + dx, 0.2, f.white);
    for (const dz of [-5, 5]) for (const dx of [-2.2, 2.2]) B(0.8, 1.6, 0.6, sc + dz, 25 + dx, 0.2, f.red);                // pumps
    B(10, 4.4, 16, sc, 41, 0, f.white); B(10.2, 0.9, 16.2, sc, 41, 4.4, f.red);   // shop behind the canopy
    B(0.5, 10, 0.5, sc - 30, 15.5, 0, f.dark);                                // pylon pole
    this.box(g, place, 3.6, 4.4, 0.5, sc - 30, sd * 15.5, 10, this.fuelMat);  // pylon sign (textured on every face)
  }

  /** Bus shelter on the sidewalk: roof, glass back wall, bench. */
  addShelter(g, place, s, sd) {
    const f = this.fx, B = (wx, h, wz, ds, d, y, mat) => this.box(g, place, wx, h, wz, s + ds, sd * d, y, mat);
    const D = SIDEWALK.in + 2.4;
    B(2.6, 0.18, 6, 0, D, 2.6, f.dark);
    for (const dz of [-2.8, 2.8]) B(0.16, 2.6, 0.16, dz, D - 1.1, 0, f.dark);
    B(0.06, 2.3, 6, 0, D + 1.2, 0.3, f.glass, false); B(0.7, 0.12, 4.4, 0, D + 0.8, 0.55, f.dark);
  }

  /** Adds the roadside scenery of chunk `i` to group `g`. `place(s, d, y, sx, sy, sz, yaw)` is World's matrix helper. */
  addChunk(g, i, q, place, s0, CH) {
    const rng = mulberry(i * 6151 + 29), zn = zoneOf(i), z = ZONES[zn], town = zn === 'town', R = (a, b) => a + rng() * (b - a), side = () => (rng() < 0.5 ? -1 : 1);
    const batches = new Map(), tint = new THREE.Color();
    const sub = {};
    const pick = (setName, n = 2) => { // each chunk uses only a few variants of a set -> fewer draw calls, still varied from chunk to chunk
      if (!sub[setName]) sub[setName] = SETS[setName].names.filter((nm) => this.lib[nm]).sort(() => rng() - 0.5).slice(0, n);
      return sub[setName].length ? sub[setName][Math.floor(rng() * sub[setName].length)] : null;
    };
    const put = (name, s, d, sc, opts = {}) => {
      if (!name) return;
      let b = batches.get(name); if (!b) { b = { mats: [], cols: [], shadow: !!opts.shadow }; batches.set(name, b); }
      const ad = Math.abs(d), y = (town ? SIDEWALK.h : -0.5 * Math.min(1, Math.max(0, (ad - 13.4) / 4.6))) + (opts.dy || 0); // town: paved ground at sidewalk height; country: ground dips from the shoulder to -0.5 m
      b.mats.push(place(s, d, y, sc, sc * (opts.sy || 1), sc, opts.yaw != null ? opts.yaw : rng() * 6.283));
      b.cols.push(opts.color ? opts.color.clone() : tint.setScalar(opts.tint != null ? opts.tint : 0.85 + rng() * 0.28).clone());
    };
    const scale = (setName) => R(...SETS[setName].scale);
    const face = (sd) => -sd * Math.PI / 2; // models face +Z; turn the front towards the road

    if (town && this.has('shops')) {
      const stationSide = i % BLOCK === 2 && this.fx ? side() : 0, sc0 = s0 + 38, sc1 = sc0 + 84; // one petrol station per town block
      if (stationSide) this.addStation(g, place, (sc0 + sc1) / 2, stationSide);
      for (const sd of [-1, 1]) {
        const skip = (a, b) => sd === stationSide && b > sc0 - 4 && a < sc1 + 4;
        // continuous row of shops / apartment blocks right behind the sidewalk
        let cur = s0 + R(0, 3);
        while (cur < s0 + CH - 8) {
          const opts = (sub.shops || (pick('shops', 5), sub.shops)).filter((n) => this.lib[n].w * 11.5 + 0.5 <= s0 + CH - cur);
          if (!opts.length) break;
          const name = opts[Math.floor(rng() * opts.length)], e = this.lib[name], sc = Math.min(scale('shops'), (s0 + CH - cur - 0.4) / e.w), w = e.w * sc, sMid = cur + w / 2;
          if (!skip(cur, cur + w)) {
            put(name, sMid, sd * (FRONT + (e.d * sc) / 2), sc, { yaw: face(sd), sy: R(1, 1.12), dy: -0.2, color: WALLS[Math.floor(rng() * WALLS.length)], shadow: true });
            if (rng() < 0.75 && this.signMats.length) this.plane(g, place, Math.min(7, w * 0.8), 1.25, sMid, sd * (FRONT - 0.1), 3.6, face(sd), this.signMats[Math.floor(rng() * this.signMats.length)]);
            if (rng() < 0.4) { const pn = pick('parasols'); if (pn) for (let k = 0; k < 2; k++) put(pn, sMid + (k - 0.5) * 4, sd * (FRONT - 2.1), scale('parasols'), { tint: 1, shadow: true }); }
            if (rng() < 0.5) put(pick('planters'), sMid + w * 0.35, sd * (FRONT - 0.7), scale('planters'), { yaw: face(sd), tint: 1 });
          }
          cur += w + R(0.3, 2.2);
        }
        // street trees along the kerb, staggered between the two sides
        const step = q.trees >= 60 ? 21 : 30;
        for (let s = s0 + 6 + (sd > 0 ? step / 2 : 0); s < s0 + CH - 4; s += step) {
          if (skip(s, s)) continue;
          const setName = rng() < 0.6 ? 'palms' : 'broadleaf';
          put(pick(setName), s, sd * (SIDEWALK.in + 1.6), scale(setName), { shadow: true });
        }
        const bs = s0 + R(10, CH - 10); if (rng() < 0.3 && !skip(bs - 4, bs + 4)) this.addShelter(g, place, bs, sd);
        // second row: taller towers / blocks further back give the skyline depth
        if (q.buildings >= 3) for (let k = 0, n = Math.round((q.buildings / 6) * 2.2); k < n; k++) {
          const name = pick(rng() < 0.55 ? 'towers' : 'shops', 4), sc = scale('towers') * R(1, 1.2);
          put(name, s0 + (CH / n) * (k + R(0.15, 0.85)), sd * R(58, 105), sc, { yaw: face(sd) + R(-0.05, 0.05), sy: R(1, 1.3), dy: -0.2, color: WALLS[Math.floor(rng() * WALLS.length)] });
        }
        // a few trees behind the buildings
        for (let k = 0, n = Math.round(q.trees / 12); k < n; k++) put(pick('broadleaf'), s0 + rng() * CH, sd * R(52, 120), scale('broadleaf'), { shadow: true });
      }
    } else if (!town) {
      // trees
      if (this.hasTrees) {
        const n = Math.round(q.trees * 0.6 * z.treeK), sets = Object.entries(z.tree);
        for (let k = 0; k < n; k++) {
          let r = rng(), setName = sets[sets.length - 1][0]; for (const [nm, w] of sets) { if (r < w) { setName = nm; break; } r -= w; }
          put(pick(setName), s0 + rng() * CH, side() * (16.5 + Math.pow(rng(), 1.7) * 105), scale(setName), { shadow: true });
        }
      }
      // bushes, grass tufts, flowers along the verge
      const dens = Math.max(0.35, q.trees / 60);
      for (let k = 0, n = Math.round(z.bush * dens * 2); k < n; k++) put(pick('bushes'), s0 + rng() * CH, side() * (15.8 + Math.pow(rng(), 1.5) * 40), scale('bushes'), { shadow: true });
      for (let k = 0, n = Math.round(70 * z.tuft * dens); k < n; k++) { const f = rng() < 0.2, setName = f ? 'flowers' : 'tufts'; put(pick(setName), s0 + rng() * CH, side() * (14.8 + Math.pow(rng(), 2) * 32), scale(setName)); }
      for (let k = 0, n = Math.round(z.rock * 5 * (0.5 + rng())); k < n; k++) put(pick('rocks'), s0 + rng() * CH, side() * R(17, 75), scale('rocks'), { sy: R(0.7, 1), shadow: true, tint: R(0.8, 1) });
      // corn / wheat field
      if (z.crop && this.loaded.crops && rng() < 0.85) {
        const sd = side(), d0 = R(30, 70), len = R(30, 60), wid = R(16, 30), sp = q.trees >= 60 ? 2.4 : 3.2, name = rng() < 0.6 ? (rng() < 0.5 ? 'Corn_1' : 'Corn_2') : 'Wheat', cs = name === 'Wheat' ? R(1.2, 1.6) : R(1.0, 1.25), sc0 = s0 + rng() * (CH - len);
        let cnt = 0;
        for (let a = 0; a < len && cnt < 320; a += sp) for (let b = 0; b < wid && cnt < 320; b += sp, cnt++) if (this.lib[name]) put(name, sc0 + a + R(-0.4, 0.4), sd * (d0 + b + R(-0.4, 0.4)), cs * R(0.9, 1.1), { tint: R(0.85, 1.05) });
      }
      // countryside houses, front facing the road
      if (this.has('houses') && z.bld > 0) {
        const bq = z.bld * q.buildings / 6, n = Math.floor(bq) + (rng() < bq % 1 ? 1 : 0), slot = CH / Math.max(1, n);
        for (let k = 0; k < n; k++) { const sd = side(); put(pick('houses', 3), s0 + slot * (k + 0.2 + rng() * 0.6), sd * R(45, 120), scale('houses'), { yaw: face(sd) + R(-0.12, 0.12), dy: -0.05, color: WALLS[Math.floor(rng() * WALLS.length)] }); }
      }
    }

    for (const [name, b] of batches) {
      const e = this.lib[name], m = new THREE.InstancedMesh(e.geo, e.mats, b.mats.length);
      b.mats.forEach((mx, k) => { m.setMatrixAt(k, mx); m.setColorAt(k, b.cols[k]); });
      m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; m.castShadow = b.shadow; m.receiveShadow = true; m.frustumCulled = true;
      g.add(m);
    }
  }
}
