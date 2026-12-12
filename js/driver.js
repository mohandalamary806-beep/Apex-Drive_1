// Seated driver: Mixamo pose from assets/characters/driver.glb, arms solved every frame
// so the hands follow the steering wheel and the right hand reaches for the gear lever.
import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/addons/GLTFLoader.js';

const V = THREE.Vector3, Q = THREE.Quaternion;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const wp = (o) => o.getWorldPosition(new V());

function aim(bone, from, to) { // turn the bone so that world direction `from` becomes `to`
  const q = new Q().setFromUnitVectors(from.normalize(), to.normalize());
  const world = bone.getWorldQuaternion(new Q()), parent = bone.parent.getWorldQuaternion(new Q());
  bone.quaternion.copy(parent.invert().multiply(q).multiply(world));
  bone.updateWorldMatrix(false, true);
}
function reach([upper, fore, hand], target, pole) { // two-bone IK
  const s = wp(upper), e = wp(fore), a = s.distanceTo(e), b = e.distanceTo(wp(hand));
  const dir = target.clone().sub(s), d = clamp(dir.length(), Math.abs(a - b) + 0.01, a + b - 0.005);
  dir.normalize();
  const side = pole.addScaledVector(dir, -pole.dot(dir)).normalize();
  const cos = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
  const elbow = s.clone().addScaledVector(dir, a * cos).addScaledVector(side, a * Math.sqrt(1 - cos * cos));
  aim(upper, e.sub(s), elbow.sub(s));
  const e2 = wp(fore);
  aim(fore, wp(hand).sub(e2), s.addScaledVector(dir, d).sub(e2));
}

const GEAR_SCALE = 0.06, KNOB_H = 0.137; // selector size and knob height above its base (metres)

export async function loadDriver(url, gearUrl) {
  const [gltf, sel] = await Promise.all([url, gearUrl].map((u) => new GLTFLoader().loadAsync(u)));
  const model = gltf.scene;
  if (gltf.animations[0]) { const mixer = new THREE.AnimationMixer(model); mixer.clipAction(gltf.animations[0]).play(); mixer.setTime(0.5); }
  const find = (name) => { let hit = null; model.traverse((o) => { if (!hit && o.name.endsWith(name)) hit = o; }); if (!hit) throw new Error('driver bone missing: ' + name); return hit; };
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false; o.castShadow = true;
    Object.assign(o.material, { transparent: false, alphaTest: 0.5, depthWrite: true, metalness: 0, roughness: 0.8 });
  });
  const head = find('Head'), neck = find('Neck'), hips = find('Hips');
  const arms = ['Left', 'Right'].map((s) => [find(s + 'Arm'), find(s + 'ForeArm'), find(s + 'Hand')]);
  const rest = arms.flat().map((b) => b.quaternion.clone());

  // normalise size (hips to head = 0.6 m) and face the road (-Z)
  const body = new THREE.Group(); body.add(model);
  body.updateMatrixWorld(true);
  body.scale.setScalar(0.6 / (wp(head).y - wp(hips).y));
  body.rotation.y = Math.PI;
  body.updateMatrixWorld(true);
  const headAt = wp(head);

  // gear selector (CC BY, see assets/CREDITS): turned so its travel runs fore-aft, stick at the group origin
  const lever = new THREE.Group(), selector = sel.scene;
  let stick = null;
  selector.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material.name === 'Material.014') o.visible = false; // presentation ground plane
    if (o.material.name === 'Material.013') stick = o.parent;
  });
  if (!stick) throw new Error('gear stick missing');
  const knob = new THREE.Object3D(); knob.position.y = 15; stick.add(knob);
  selector.scale.setScalar(GEAR_SCALE); selector.rotation.y = -Math.PI / 2;
  selector.position.set(-0.088, 0.18, -0.541).multiplyScalar(GEAR_SCALE);
  lever.add(selector);
  const root = new THREE.Group(); root.add(body, lever);

  let car = null, gear = null, t = 9, dir = 0;
  return {
    attach(c) {
      car = c; gear = null; t = 9;
      car.tilt.add(root);
      body.position.copy(car.eye).add(new V(0, -0.07, 0.07)).sub(headAt);
      lever.position.copy(car.gearPos); lever.position.y -= KNOB_H;
    },
    detach() { root.removeFromParent(); car = null; },
    update(dt, veh, hideHead) {
      if (!car) return;
      if (veh.gear !== gear) { if (gear !== null && dt > 0) { t = 0; dir = veh.gear > gear ? 1 : -1; } gear = veh.gear; }
      t += dt;
      const w = THREE.MathUtils.smoothstep(Math.min(t, 0.9 - t) / 0.25, 0, 1); // right hand: wheel <-> lever
      stick.rotation.z = -dir * 0.3 * Math.sin(clamp((t - 0.25) / 0.4, 0, 1) * Math.PI);
      neck.scale.setScalar(hideHead ? 0.001 : 1); // keeps the head out of the cockpit camera
      arms.flat().forEach((b, i) => b.quaternion.copy(rest[i]));
      car.tilt.updateWorldMatrix(true, true);

      const { pos, radius, tilt } = car.wheelRig;
      const turn = clamp(-veh.steer * 11, -1.6, 1.6), up = new V(0, Math.cos(tilt), -Math.sin(tilt));
      const grip = (a) => car.tilt.localToWorld(pos.clone().add(new V(Math.cos(a + turn) * radius, 0, 0.05)).addScaledVector(up, Math.sin(a + turn) * radius));
      const q = car.tilt.getWorldQuaternion(new Q());
      reach(arms[0], grip(Math.PI - 0.25), new V(-0.6, -1, 0.2).applyQuaternion(q));
      const right = grip(0.25);
      if (w > 0) right.lerp(car.tilt.worldToLocal(wp(knob)).add(new V(0, 0.04, 0.05)).applyMatrix4(car.tilt.matrixWorld), w);
      reach(arms[1], right, new V(0.6, -1, 0.2).applyQuaternion(q));
    },
  };
}
