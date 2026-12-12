// Roadside scenery built from real models (Quaternius CC0 packs, see assets/CREDITS).
//   assets/props/stylized_nature/    trees, bushes, grass / flowers, rocks   (Stylized Nature MegaKit)
//   assets/props/quaternius_nature/  palm trees, corn / wheat               (Ultimate Nature Pack)
//   assets/props/downtown_city/      buildings for the town skyline         (Downtown City MegaKit)
// The highway is split into "zones" (green / palm / town / wild, ~800 m each) that decide what grows beside the road.
// World.buildChunk() calls addChunk() for every road chunk; everything is instanced, one InstancedMesh per model.
import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/addons/GLTFLoader.js';
import { mergeGeometries } from '../vendor/addons/BufferGeometryUtils.js';

const FILES = {
  trees: 'stylized_nature/trees.glb',
  undergrowth: 'stylized_nature/undergrowth.glb',
  rocks: 'stylized_nature/rocks.glb',
  palms: 'quaternius_nature/palms.glb',
  crops: 'quaternius_nature/crops.glb',
  buildings: 'downtown_city/buildings.glb',
};

// model names inside the GLBs, grouped by role. `scale` = random uniform scale range (the models are authored at different sizes).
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
  buildings: { names: ['Building_Large_2', 'Building_Medium_2_001', 'Building_Small_1'], scale: [1.0, 1.7] },
};

// What each zone grows. tree = share of each tree set, treeK = tree density factor, bush / tuft / rock = densities,
// crop = 1 if corn / wheat fields appear, bld = average number of buildings per 160 m chunk.
const ZONES = {
  green: { tree: { broadleaf: 0.6, pines: 0.24, twisted: 0.1, dead: 0.06 }, treeK: 1.0, bush: 8, tuft: 1.0, rock: 0.15, crop: 0, bld: 0.7 },
  palm: { tree: { palms: 0.75, broadleaf: 0.2, twisted: 0.05 }, treeK: 0.8, bush: 5, tuft: 0.8, rock: 0.1, crop: 1, bld: 0.6 },
  town: { tree: { palms: 0.4, broadleaf: 0.5, pines: 0.1 }, treeK: 0.45, bush: 6, tuft: 0.6, rock: 0, crop: 0, bld: 2.6 },
  wild: { tree: { pines: 0.55, dead: 0.25, broadleaf: 0.1, twisted: 0.1 }, treeK: 1.1, bush: 3, tuft: 0.7, rock: 1.2, crop: 0, bld: 0 },
};

const BLOCK = 5; // chunks per zone block
const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export function zoneOf(i) {
  const b = Math.floor(i / BLOCK);
  if (b === 0) return 'green'; // the start of the road is always the leafy zone
  const r = mulberry(b * 7351 + 11)();
  return r < 0.36 ? 'green' : r < 0.66 ? 'palm' : r < 0.86 ? 'town' : 'wild';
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
  constructor() { this.lib = {}; this.geos = new Set(); this.lit = []; this.all = []; this.loaded = {}; this.ready = false; }
  has(setName) { return SETS[setName].names.some((n) => this.lib[n]); }
  get hasTrees() { return this.has('broadleaf') || this.has('palms'); }
  get hasBuildings() { return this.has('buildings'); }
  owns(geometry) { return this.geos.has(geometry); }

  /** Loads every GLB; a missing file only disables its own models (the world falls back to its procedural art). */
  async load(baseUrl, progress) {
    const loader = new GLTFLoader(), keys = Object.keys(FILES); let done = 0;
    for (const key of keys) {
      try { this.addPack(await loader.loadAsync(baseUrl + FILES[key]), key); this.loaded[key] = true; } catch (e) { console.warn('Scenery pack not loaded:', FILES[key], e); }
      if (progress) progress(++done / keys.length);
    }
    this.ready = Object.keys(this.lib).length > 0;
  }

  addPack(gltf, key) {
    gltf.scene.updateMatrixWorld(true);
    const foliage = key !== 'buildings';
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
        if (/^Bark/.test(m.name)) m.color.setRGB(0.78, 0.7, 0.64); // the pack's bark is quite saturated; tone it down for a realistic roadside
        if (foliage && m.side === THREE.DoubleSide && !m.userData.apex) prepFoliage(m);
        if (m.emissiveMap && !m.userData.apex) { m.emissive.setScalar(1); m.emissiveIntensity = 0; this.lit.push(m); } // lit windows glow at night
        if (!m.userData.apex) { m.userData.base = m.color.clone(); this.all.push(m); }
        m.userData.apex = true;
      }
      const geo = geos.length > 1 ? mergeGeometries(geos, true) : geos[0];
      if (geos.length === 1) geo.addGroup(0, geo.index.count, 0);
      geo.computeBoundingBox(); this.geos.add(geo);
      this.lib[node.name] = { geo, mats };
    }
  }

  setNight(n) { // lit windows glow, everything else is a bit darker so the roadside does not look floodlit
    for (const m of this.lit) m.emissiveIntensity = n * 1.6;
    for (const m of this.all) m.color.copy(m.userData.base).multiplyScalar(1 - 0.45 * n);
  }

  /** Adds the roadside scenery of chunk `i` to group `g`. `place(s, d, y, sx, sy, sz, yaw)` is World's matrix helper. */
  addChunk(g, i, q, place, s0, CH) {
    const rng = mulberry(i * 6151 + 29), z = ZONES[zoneOf(i)], R = (a, b) => a + rng() * (b - a), side = () => (rng() < 0.5 ? -1 : 1);
    const batches = new Map(), tint = new THREE.Color();
    const sub = {};
    const pick = (setName) => { // each chunk uses only 2 variants of a set -> fewer draw calls, still varied from chunk to chunk
      if (!sub[setName]) sub[setName] = SETS[setName].names.filter((n) => this.lib[n]).sort(() => rng() - 0.5).slice(0, 2);
      return sub[setName].length ? sub[setName][Math.floor(rng() * sub[setName].length)] : null;
    };
    const put = (name, s, d, sc, opts = {}) => {
      if (!name) return;
      let b = batches.get(name); if (!b) { b = { mats: [], cols: [], shadow: !!opts.shadow }; batches.set(name, b); }
      const ad = Math.abs(d), y = -0.5 * Math.min(1, Math.max(0, (ad - 13.4) / 4.6)) + (opts.dy || 0); // ground dips from the shoulder to -0.5 m
      b.mats.push(place(s, d, y, sc, sc * (opts.sy || 1), sc, opts.yaw != null ? opts.yaw : rng() * 6.283));
      b.cols.push(tint.setScalar(opts.tint != null ? opts.tint : 0.85 + rng() * 0.28).clone());
    };
    const scale = (setName) => R(...SETS[setName].scale);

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
    // buildings (town skyline), front faces the road
    if (this.hasBuildings && z.bld > 0) {  // q.buildings scales with graphics quality (high = 6)
      const bq = z.bld * q.buildings / 6, n = Math.floor(bq) + (rng() < bq % 1 ? 1 : 0), slot = CH / Math.max(1, n);
      for (let k = 0; k < n; k++) {
        const sd = side(), sc = scale('buildings'), name = pick('buildings');
        put(name, s0 + slot * (k + 0.2 + rng() * 0.6), sd * R(95, 215), sc, { sy: R(1, 1.35), yaw: -sd * Math.PI / 2 + R(-0.1, 0.1), tint: R(0.88, 1.05) });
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
