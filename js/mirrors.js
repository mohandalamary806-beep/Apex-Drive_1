// Real mirrors: the two side mirrors and the rear-view mirror show a live render of what is behind the car.
//
// How it works: for every mirror we place a virtual camera where the viewer's eye would be if it were mirrored
// *through* the glass, and give it an off-axis frustum that passes exactly through the mirror rectangle. The picture is
// drawn into a small render target which is then shown on the mirror glass (flipped left-right, as in real life).
// Because the frustum is fitted to the glass, every texel lands on the mirror (no pixels wasted on the rest of the screen)
// and the reflection is physically right from any camera (cockpit, chase, cinematic).
//
// Quality (Settings > Graphics > Mirror quality) sets the texture size, how often it refreshes and how far it sees.
import * as THREE from '../vendor/three.module.js';

const V = THREE.Vector3;
export const MIRROR_LEVELS = ['off', 'low', 'medium', 'high', 'ultra'];
// px = texture size of the longer side, every = refresh every N frames (mirrors are staggered), far = view distance (m), samples = MSAA
const LEVELS = {
  low: { px: 256, every: 3, far: 220, samples: 0 },
  medium: { px: 512, every: 2, far: 450, samples: 0 },
  high: { px: 1024, every: 1, far: 800, samples: 4 },
  ultra: { px: 1536, every: 1, far: 1400, samples: 4 },
};
const SIDE_OUT = 0.24;   // side mirrors are turned ~14 degrees outwards (rad): the driver sees the car's flank and the lane beside it
const REAR_DOWN = 0.04;  // the rear-view mirror looks slightly down at the road

const _e = new V(), _n = new V(), _x = new V(), _y = new V(), _p = new V(), _c = new V(), _v = new V(), _r = new V();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _fr = new THREE.Frustum(), _pm = new THREE.Matrix4();

export class Mirrors {
  constructor(renderer, scene) {
    this.renderer = renderer; this.scene = scene;
    this.level = 'high'; this.car = null; this.items = []; this.frame = 0;
    this.cam = new THREE.PerspectiveCamera(); this.cam.matrixAutoUpdate = true;
    this.off = new THREE.MeshStandardMaterial({ color: 0x7d8993, metalness: 1, roughness: 0.06, envMapIntensity: 1 }); // used when mirrors are switched off
  }

  /** Builds the mirror glass for `car.mirrorRig` = [{ id, pos, w, h, side, interiorOnly }] (positions in the car's `tilt` frame). */
  attach(car) {
    this.detach(); this.car = car;
    const eye = car.eye;
    for (const spec of car.mirrorRig || []) {
      // aim the glass with the law of reflection: normal = (direction to the eye) + (direction the driver wants to look)
      let n;
      if (spec.normal) n = spec.normal.clone().normalize(); // the model's own glass angle
      else {
        const u = _v.copy(eye).sub(spec.pos).normalize();
        const look = spec.side ? _r.set(spec.side * Math.sin(SIDE_OUT), 0, Math.cos(SIDE_OUT)) : _r.set(0, -REAR_DOWN, 1);
        n = u.clone().add(look.normalize()).normalize();
      }
      const up = _y.set(0, 1, 0), yAxis = up.addScaledVector(n, -up.dot(n)).normalize(), xAxis = new V().crossVectors(yAxis, n);
      const geo = new THREE.PlaneGeometry(spec.w, spec.h), uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); // a mirror image is flipped left-right
      const mesh = new THREE.Mesh(geo, this.off);
      mesh.position.copy(spec.pos); mesh.quaternion.setFromRotationMatrix(_m.makeBasis(xAxis, yAxis, n));
      mesh.userData.mirror = true; mesh.renderOrder = 2;
      car.tilt.add(mesh);
      this.items.push({ spec, mesh, rt: null, mat: null });
    }
    this.build();
  }

  detach() {
    for (const it of this.items) { it.mesh.removeFromParent(); it.mesh.geometry.dispose(); if (it.rt) it.rt.dispose(); if (it.mat) it.mat.dispose(); }
    this.items = []; this.car = null;
  }

  setQuality(level) { this.level = LEVELS[level] ? level : 'off'; this.build(); }

  /** (Re)creates the render targets for the current quality. */
  build() {
    const L = LEVELS[this.level], max = this.renderer.capabilities.maxSamples || 0;
    for (const it of this.items) {
      if (it.rt) { it.rt.dispose(); it.rt = null; }
      if (it.mat) { it.mat.dispose(); it.mat = null; }
      if (!L) { it.mesh.material = this.off; continue; }
      const long = Math.max(it.spec.w, it.spec.h), w = Math.max(64, Math.round(L.px * it.spec.w / long)), h = Math.max(32, Math.round(L.px * it.spec.h / long));
      it.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: Math.min(L.samples, max), depthBuffer: true, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
      it.mat = new THREE.MeshBasicMaterial({ map: it.rt.texture, color: 0xdfe6ec }); // slight tint like real mirror glass; tone mapped like the rest of the scene
      it.mesh.material = it.mat; it.dirty = true;
    }
  }

  /** Call once per frame before the main render. `interior` = the cockpit camera is active (full rate), otherwise only close, visible mirrors update. */
  update(camera) {
    const L = LEVELS[this.level], car = this.car;
    if (!car) return;
    for (const it of this.items) it.mesh.visible = !it.spec.interiorOnly || car.isInterior !== false;
    if (!L) return;
    this.frame++;
    camera.updateMatrixWorld(); car.root.updateMatrixWorld(true);
    _pm.multiplyMatrices(camera.projectionMatrix, _m.copy(camera.matrixWorld).invert()); _fr.setFromProjectionMatrix(_pm);
    camera.getWorldPosition(_e);
    const cockpit = car.isInterior !== false, jobs = [];
    this.items.forEach((it, i) => {
      if (!it.mesh.visible || !it.rt) return;
      const every = cockpit ? L.every : L.every + 1;
      if (!it.dirty && (this.frame + i) % every) return;
      if (!_fr.intersectsObject(it.mesh)) return;                       // not on screen
      if (!cockpit && it.mesh.getWorldPosition(_c).distanceTo(_e) > 30) return; // far away in the chase / cinematic views
      jobs.push(it);
    });
    if (!jobs.length) return;

    const r = this.renderer, saved = { rt: r.getRenderTarget(), shadow: r.shadowMap.autoUpdate, xr: r.xr.enabled };
    r.shadowMap.autoUpdate = false; // keep this frame's shadow maps, only the main pass refreshes them
    for (const it of this.items) it.mesh.visible = false; // a mirror never shows another mirror
    for (const it of jobs) this.render(it, L);
    for (const it of this.items) it.mesh.visible = !it.spec.interiorOnly || car.isInterior !== false;
    r.setRenderTarget(saved.rt); r.shadowMap.autoUpdate = saved.shadow;
  }

  render(it, L) {
    const { mesh, spec, rt } = it, cam = this.cam;
    mesh.updateWorldMatrix(true, false);
    const P = _p.setFromMatrixPosition(mesh.matrixWorld);
    _x.setFromMatrixColumn(mesh.matrixWorld, 0).normalize(); _y.setFromMatrixColumn(mesh.matrixWorld, 1).normalize(); _n.setFromMatrixColumn(mesh.matrixWorld, 2).normalize();
    _v.copy(_e).sub(P);
    const d = _v.dot(_n);
    if (d < 0.03) return;                                   // the viewer is behind the glass
    const ex = _v.dot(_x), ey = _v.dot(_y), w = spec.w, h = spec.h;
    // virtual eye = the real eye reflected through the glass; it looks along the glass normal with its right axis flipped
    cam.position.copy(_e).addScaledVector(_n, -2 * d);
    cam.quaternion.setFromRotationMatrix(_m.makeBasis(_x.clone().negate(), _y, _n.clone().negate()));
    cam.updateMatrixWorld(true);
    const near = d; // the near plane IS the glass: nothing behind it (the housing, the car body) is drawn
    cam.near = near; cam.far = L.far;
    cam.projectionMatrix.makePerspective(near * (ex - w / 2) / d, near * (ex + w / 2) / d, near * (h / 2 - ey) / d, near * (-h / 2 - ey) / d, near, L.far);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    this.renderer.setRenderTarget(rt); this.renderer.clear();
    this.renderer.render(this.scene, cam);
    it.dirty = false;
  }
}
