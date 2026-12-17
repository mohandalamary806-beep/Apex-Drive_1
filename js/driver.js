// Seated driver: Mixamo pose from assets/characters/driver.glb. Every frame:
//  - the hands grip the steering wheel rim and turn with it through its whole range (about 345 deg each way). Like a real
//    driver they shuffle hand over hand: when a hand has been dragged too far round it lets go and re-grips further back;
//  - the right hand leaves the wheel for the gear lever when the gear changes;
//  - the feet are placed on the pedals / footrest (two-bone leg IK) so the legs stay inside the car.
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
function setWorldQuat(bone, q) { // put the bone's world rotation to `q`
  bone.quaternion.copy(bone.parent.getWorldQuaternion(new Q()).invert().multiply(q));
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

// hand-over-hand steering: a hand follows the rim until it is `lim` rad away from where it started, then re-grips `step` rad back
const HANDS = [{ base: Math.PI - 0.25, lim: 1.25, step: 2.0 }, { base: 0.25, lim: 1.05, step: 1.7 }]; // left, right (angles on the wheel, 0 = 3 o'clock, counter-clockwise)
const REGRIP = 0.16;         // seconds a hand needs to let go and take the rim again
const FOOT = [{ x: -0.17, dz: -0.2, drop: 0.45 }, { x: 0.1, dz: -0.3, drop: 0.5 }]; // left footrest, right pedal: offset from the wheel hub, drop = height under the hub

// Mixamo hand frame (measured from the finger bones, metres): fingers run along +Y, curl towards the palm side +Z and the fist axis is X
// (index finger on -X for the left hand, +X for the right). The wheel rim must pass through the middle of the curled fingers:
const FIST = new V(0, 0.088, 0.022);   // centre of the hollow of the fist, relative to the wrist bone, in the hand's own axes
const GRIP_TILT = 0.5;                 // how far the palm turns towards the dash (0 = palm faces the hub, larger = more from behind the rim)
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
  const arms = ['Left', 'Right'].map((s) => [find(s + 'Arm'), find(s + 'ForeArm'), find(s + 'Hand')]), hands = arms.map((a) => a[2]);
  const legs = ['Left', 'Right'].map((s) => [find(s + 'UpLeg'), find(s + 'Leg'), find(s + 'Foot')]);
  const rest = [...arms.flat(), ...legs.flat()].map((b) => b.quaternion.clone());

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
  const hand = HANDS.map(() => ({ off: 0, t: 9, last: null, from: new V() })); // per-hand shuffle state
  return {
    attach(c) {
      car = c; gear = null; t = 9; hand.forEach((h) => { h.off = 0; h.t = 9; h.last = null; });
      car.tilt.add(root);
      body.position.copy(car.driverAt || car.eye).add(new V(0, -0.07, 0.07)).sub(headAt);
      lever.position.copy(car.gearPos); lever.position.y -= KNOB_H;
    },
    detach() { root.removeFromParent(); car = null; },
    sync() { gear = null; t = 9; }, // the car was reset / teleported: adopt its gear without playing a gear-change animation
    update(dt, veh, hideHead) {
      if (!car) return;
      if (veh.gear !== gear) { if (gear !== null && dt > 0) { t = 0; dir = veh.gear > gear ? 1 : -1; } gear = veh.gear; }
      t += dt;
      const w = THREE.MathUtils.smoothstep(Math.min(t, 0.9 - t) / 0.25, 0, 1); // right hand: wheel <-> lever
      stick.rotation.z = -dir * 0.3 * Math.sin(clamp((t - 0.25) / 0.4, 0, 1) * Math.PI);
      neck.scale.setScalar(hideHead ? 0.001 : 1); // keeps the head out of the cockpit camera
      [...arms.flat(), ...legs.flat()].forEach((b, i) => b.quaternion.copy(rest[i]));
      car.tilt.updateWorldMatrix(true, true);

      const { pos, radius, tilt } = car.wheelRig;
      const theta = -veh.steer * 11; // the wheel's real angle: the same value that turns the wheel mesh
      const up = new V(0, Math.cos(tilt), -Math.sin(tilt)), toDriver = new V(0, Math.sin(tilt), Math.cos(tilt));
      const q = car.tilt.getWorldQuaternion(new Q());
      const rim = (a) => car.tilt.localToWorld(pos.clone().add(new V(Math.cos(a) * radius, 0, 0.05)).addScaledVector(up, Math.sin(a) * radius));
      const grip = HANDS.map((H, i) => {
        const h = hand[i];
        if (theta - h.off > H.lim) { h.off += H.step; h.t = 0; h.from.copy(h.last || rim(H.base)); } // dragged too far round: let go, re-grip further back
        else if (theta - h.off < -H.lim) { h.off -= H.step; h.t = 0; h.from.copy(h.last || rim(H.base)); }
        const ang = H.base + theta - h.off, target = rim(ang);
        if (dt > 0) h.t += dt;
        if (h.t < REGRIP) { const k = THREE.MathUtils.smoothstep(h.t / REGRIP, 0, 1); target.lerp(h.from, 1 - k).addScaledVector(car.tilt.localToWorld(toDriver.clone()).sub(car.tilt.localToWorld(new V())), Math.sin(Math.PI * k) * 0.06); }
        h.last = target.clone();
        // hand orientation: fist axis (X) along the rim, palm (Z) turned in towards the rim and the dash, fingers (Y) wrapping round it
        const a = new V(1, 0, 0).multiplyScalar(-Math.sin(ang)).addScaledVector(up, Math.cos(ang)).applyQuaternion(q);                              // rim tangent
        const rad = new V(Math.cos(ang), 0, 0).addScaledVector(up, Math.sin(ang)).applyQuaternion(q), nrm = toDriver.clone().applyQuaternion(q);   // radial / towards the driver
        const c = rad.multiplyScalar(-1).addScaledVector(nrm, -GRIP_TILT).normalize(), f = new V().crossVectors(c, a);
        const quat = new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(a, f, c));
        return { target, quat, wrist: target.clone().sub(FIST.clone().applyQuaternion(quat)) }; // wrist position that puts the fist on the rim
      });
      reach(arms[0], grip[0].wrist, new V(-0.6, -1, 0.2).applyQuaternion(q));
      setWorldQuat(hands[0], grip[0].quat);
      const right = grip[1].wrist;
      if (w > 0) right.lerp(car.tilt.worldToLocal(wp(knob)).add(new V(0, 0.04, 0.05)).applyMatrix4(car.tilt.matrixWorld), w);
      reach(arms[1], right, new V(0.6, -1, 0.2).applyQuaternion(q));
      setWorldQuat(hands[1], w > 0 ? hands[1].getWorldQuaternion(new Q()).slerp(grip[1].quat, 1 - w) : grip[1].quat);

      // legs: feet on the pedals (never below the cabin floor), knees pointing up and a little outwards
      const floor = car.floorY != null ? car.floorY : 0.28;
      FOOT.forEach((F, i) => {
        const target = car.tilt.localToWorld(new V(pos.x + F.x, Math.max(floor + 0.07, pos.y - F.drop), pos.z + F.dz));
        reach(legs[i], target, new V((i ? 1 : -1) * 0.25, 1, 0).applyQuaternion(q));
      });
    },
  };
}
