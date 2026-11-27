// 캡슐: 아래 반쪽은 주제 색, 위 반쪽은 반투명. 물리는 공 하나.
import * as THREE from 'three';
import { CAPSULE, CAPSULE_KINDS, MACHINE as M } from './config.js';

const R = CAPSULE.r;
const bottomGeo = new THREE.SphereGeometry(R, 28, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
const topGeo = new THREE.SphereGeometry(R, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2);
const bandGeo = new THREE.TorusGeometry(R, 0.018, 6, 32);
const topMat = new THREE.MeshStandardMaterial({
  color: '#ffffff', transparent: true, opacity: 0.38, roughness: 0.1, depthWrite: false,
});
const bandMat = new THREE.MeshStandardMaterial({ color: '#FFFDF6', roughness: 0.5 });
const bottomMats = Object.fromEntries(CAPSULE_KINDS.map((k) => [
  k.key,
  new THREE.MeshStandardMaterial({
    color: k.color,
    roughness: k.key === 'gold' ? 0.3 : 0.45,
    metalness: k.key === 'gold' ? 0.25 : 0,
    emissive: k.key === 'gold' ? '#7A5A10' : '#000000',
    side: THREE.DoubleSide, // 위가 투명해서 안쪽 면도 보여야 함
  }),
]));

// 비율대로 정확한 개수를 만든 뒤 섞는다 (금색이 0개가 되는 일 없게)
function makeKindList(n) {
  const total = CAPSULE_KINDS.reduce((s, k) => s + k.weight, 0);
  const list = [];
  for (const k of CAPSULE_KINDS) {
    const c = Math.max(1, Math.round((n * k.weight) / total));
    for (let i = 0; i < c; i++) list.push(k);
  }
  while (list.length > n) list.splice(list.findIndex((k) => k.key !== 'gold'), 1);
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function makeCapsuleMesh(kind) {
  const g = new THREE.Group();
  const bottom = new THREE.Mesh(bottomGeo, bottomMats[kind.key]);
  const top = new THREE.Mesh(topGeo, topMat);
  const band = new THREE.Mesh(bandGeo, bandMat);
  band.rotation.x = Math.PI / 2;
  bottom.castShadow = true;
  bottom.receiveShadow = true;
  g.add(bottom, top, band);
  return g;
}

export function spawnCapsules(scene, world, RAPIER) {
  const kinds = makeKindList(CAPSULE.count);
  const capsules = [];
  // 더미 쪽 안에 격자로 쌓아 놓고 떨어뜨린다
  const step = R * 2.15;
  const x0 = -M.halfW + R + 0.05;
  const z0 = M.backZ + R + 0.05;
  const nx = Math.floor((M.halfW * 2 - 2 * R - 0.1) / step) + 1;
  const nz = Math.floor((M.barrierZ - M.backZ - 2 * R - 0.1) / step) + 1;
  let i = 0;
  for (let layer = 0; i < kinds.length; layer++) {
    for (let a = 0; a < nx && i < kinds.length; a++) {
      for (let b = 0; b < nz && i < kinds.length; b++) {
        const jitter = () => (Math.random() - 0.5) * 0.06;
        const x = x0 + a * step + jitter();
        const z = z0 + b * step + jitter();
        const y = R + 0.05 + layer * step;
        const kind = kinds[i++];
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(x, y, z)
            .setRotation(randomQuat())
            .setLinearDamping(0.15)
            .setAngularDamping(0.4)
            .setCcdEnabled(true),
        );
        world.createCollider(
          RAPIER.ColliderDesc.ball(R).setRestitution(0.25).setFriction(0.6).setDensity(1),
          body,
        );
        const mesh = makeCapsuleMesh(kind);
        scene.add(mesh);
        capsules.push({ kind, body, mesh, held: false, gone: false });
      }
    }
  }
  return capsules;
}

function randomQuat() {
  const q = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28),
  );
  return { x: q.x, y: q.y, z: q.z, w: q.w };
}

// 물리 결과를 화면에 옮기기
export function syncCapsules(capsules) {
  for (const c of capsules) {
    if (c.gone) continue;
    const p = c.body.translation();
    const q = c.body.rotation();
    c.mesh.position.set(p.x, p.y, p.z);
    c.mesh.quaternion.set(q.x, q.y, q.z, q.w);
  }
}

// (x,z) 둘레 radius 안에서 가장 위에 있는 캡슐
export function highestNear(capsules, x, z, radius) {
  let best = null;
  let bestY = -Infinity;
  for (const c of capsules) {
    if (c.gone || c.held) continue;
    const p = c.body.translation();
    if (p.z > M.barrierZ) continue; // 출구 띠에 있는 건 제외
    const dx = p.x - x;
    const dz = p.z - z;
    if (dx * dx + dz * dz > radius * radius) continue;
    if (p.y > bestY) { bestY = p.y; best = c; }
  }
  return best;
}

// 출구로 나간 캡슐을 기계 위에서 다시 떨어뜨린다 (하루 종일 더미가 줄지 않게)
export function recycleCapsule(c) {
  c.dropped = false;
  c.held = false;
  const x = (Math.random() * 2 - 1) * (M.halfW - R - 0.1);
  const z = M.backZ + R + 0.1 + Math.random() * (M.barrierZ - M.backZ - 2 * R - 0.3);
  c.body.setTranslation({ x, y: M.glassH - R - 0.15, z }, true);
  c.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  c.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
}
