// 펑 할 때 꽃가루. 물리 엔진 없이 간단히 떨어뜨린다.
import * as THREE from 'three';
import { CAPSULE } from './config.js';

const bursts = [];
const geo = new THREE.PlaneGeometry(.16, .26);

export function burst(scene, at, gold = false) {
  const n = gold ? 260 : 140;
  const colors = gold ? ['#FFC21F', '#FFD34A', '#FFE9A8', '#FFFDF6'] : [...CAPSULE.COLORS, '#FFFDF6', '#FFFDF6'];
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .6, metalness: gold ? .3 : 0 }), n);
  const parts = [];
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, up = Math.random() * .9 + .2, sp = 3 + Math.random() * (gold ? 8 : 5);
    parts.push({
      p: at.clone(),
      v: new THREE.Vector3(Math.cos(a) * sp * .9, up * sp, Math.sin(a) * sp * .4 + 1.5),
      r: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
      w: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10),
    });
    mesh.setColorAt(i, c.set(colors[i % colors.length]));
  }
  scene.add(mesh);
  bursts.push({ mesh, parts, life: 3, scene });
}

const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
export function stepConfetti(dt) {
  for (let b = bursts.length - 1; b >= 0; b--) {
    const B = bursts[b];
    B.life -= dt;
    B.parts.forEach((P, i) => {
      P.v.y -= 7 * dt; P.v.multiplyScalar(1 - 1.6 * dt);      // 공기 저항으로 하늘하늘
      P.p.addScaledVector(P.v, dt);
      P.r.x += P.w.x * dt; P.r.y += P.w.y * dt; P.r.z += P.w.z * dt;
      m.compose(P.p, q.setFromEuler(P.r), one.setScalar(Math.min(1, B.life)));
      B.mesh.setMatrixAt(i, m);
    });
    B.mesh.instanceMatrix.needsUpdate = true;
    if (B.life <= 0) { B.scene.remove(B.mesh); B.mesh.dispose(); bursts.splice(b, 1); }
  }
}
