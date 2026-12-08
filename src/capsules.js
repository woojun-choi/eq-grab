// 캡슐 물리 (Rapier). 상자 벽·바닥은 고정, 캡슐은 공, 집게 머리는 움직이는 공.
import * as THREE from 'three';
import RAPIER from '../vendor/rapier.es.js';
import { BOX, CAPSULE } from './config.js';

const { W, H, D } = BOX;
const { R } = CAPSULE;
const CREAM = '#FFFDF6';
const MAXV = 7;   // 캡슐 최고 속도(아래로 떨어질 땐 충분, 옆·위로 튀는 건 막음)

function capTexture(kind, color) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
  if (kind === 'half') {
    g.fillStyle = CREAM; g.fillRect(0, 0, 512, 128); g.fillStyle = color; g.fillRect(0, 128, 512, 128);
    g.fillStyle = 'rgba(160,142,125,.9)'; g.fillRect(0, 124, 512, 8);
  } else if (kind === 'slice') {
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? CREAM : color; g.fillRect(i * 64, 0, 64, 256); }
  } else if (kind === 'band') {
    g.fillStyle = color; g.fillRect(0, 0, 512, 256); g.fillStyle = CREAM;
    for (let i = 1; i < 8; i += 2) g.fillRect(0, i * 32, 512, 14);
  } else if (kind === 'dot') {
    g.fillStyle = color; g.fillRect(0, 0, 512, 256); g.fillStyle = CREAM;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 12; x++) {
      g.beginPath();
      g.ellipse(x * 44 + (y % 2) * 22 + 10, y * 32 + 16, 9 / Math.max(.35, Math.sin((y * 32 + 16) / 256 * Math.PI)), 9, 0, 0, 6.28);
      g.fill();
    }
  } else { g.fillStyle = color; g.fillRect(0, 0, 512, 256); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export async function createCapsules(scene) {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -14, z: 0 });
  world.timestep = 1 / 60;

  // 고정 벽 (두께 1, 안쪽 면이 상자 안쪽에 맞게)
  const fixed = (hx, hy, hz, x, y, z) => world.createCollider(
    RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(.5).setRestitution(.05));
  fixed(W / 2 + 1, .5, D / 2 + 1, 0, -.5, -D / 2);         // 바닥
  fixed(.5, H, D / 2 + 1, -W / 2 - .5, H / 2, -D / 2);      // 왼쪽
  fixed(.5, H, D / 2 + 1, W / 2 + .5, H / 2, -D / 2);       // 오른쪽
  fixed(W / 2 + 1, H, .5, 0, H / 2, -D - .5);               // 뒤
  fixed(W / 2 + 1, H, .5, 0, H / 2, .5);                    // 앞 (보이지 않는 유리)
  fixed(W / 2 + 1, .5, D / 2 + 1, 0, H + .5, -D / 2);       // 천장: 위로 튀어 화면 밖으로 나가지 않게

  const sphere = new THREE.SphereGeometry(R, 40, 28);
  const mats = new Map();
  const material = (kind, color) => {
    const k = kind + color;
    // 코팅을 너무 매끈하게 하면 가장자리 반사가 픽셀 크기로 깨져 테두리가 지글거린다 → 살짝 무르게
    if (!mats.has(k)) mats.set(k, new THREE.MeshPhysicalMaterial({ map: capTexture(kind, color), roughness: .42, clearcoat: .5, clearcoatRoughness: .3 }));
    return mats.get(k);
  };

  const list = [];
  const pick = a => a[Math.floor(Math.random() * a.length)];

  function spawn(x, y, z, kind = pick(CAPSULE.KINDS), color = pick(CAPSULE.COLORS)) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z)
      .setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6)))
      .setLinearDamping(.35).setAngularDamping(.9).setCcdEnabled(true));
    world.createCollider(RAPIER.ColliderDesc.ball(R).setFriction(.5).setRestitution(.08).setDensity(1), body);
    const mesh = new THREE.Mesh(sphere, material(kind, color));
    mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh);
    const cap = { body, mesh, kind, color, held: false };
    list.push(cap); sync(cap); return cap;
  }

  function remove(cap) {
    world.removeRigidBody(cap.body); scene.remove(cap.mesh);
    list.splice(list.indexOf(cap), 1);
  }

  function sync(cap) {
    const p = cap.body.translation(), q = cap.body.rotation();
    cap.mesh.position.set(p.x, p.y, p.z); cap.mesh.quaternion.set(q.x, q.y, q.z, q.w);
  }

  // 위에서 와르르: n개를 time초에 걸쳐 떨어뜨린다.
  // 전체 개수는 CAPSULE.COUNT로 유지: 넘치는 만큼 더미 맨 아래(안 보이는 곳)에서 조용히 뺀다.
  const queue = [];
  function pour(n, time = 1.5) {
    const extra = list.length + queue.length + n - CAPSULE.COUNT;
    if (extra > 0) {
      const buried = list.filter(c => !c.held).sort((a, b) => a.body.translation().y - b.body.translation().y || a.body.translation().z - b.body.translation().z);
      buried.slice(0, extra).forEach(remove);
    }
    for (let i = 0; i < n; i++) queue.push(i / n * time);
  }
  let clock = 0;
  const dropOne = () => spawn((Math.random() - .5) * (W - 2 * R), H - R - .3 - Math.random() * .6, -R - Math.random() * (D - 2 * R));

  // 들고 있는 캡슐: 집게를 따라가는 운동학 몸체로 바꾼다
  function hold(cap) {
    cap.held = true;
    cap.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
  }
  function moveHeld(cap, x, y, z) { cap.body.setNextKinematicTranslation({ x, y, z }); }
  function release(cap) {
    cap.held = false;
    cap.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    cap.body.setLinvel({ x: (Math.random() - .5) * .6, y: -.5, z: (Math.random() - .5) * .4 }, true);
  }

  // 집게 머리: 더미를 밀어내는 운동학 공
  function makePusher(radius) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, H + 3, -D / 2));
    world.createCollider(RAPIER.ColliderDesc.ball(radius).setFriction(.3), body);
    return { set: (x, y, z) => body.setNextKinematicTranslation({ x, y, z }) };
  }

  // 이 (x,z) 위 더미의 가장 높은 캡슐 꼭대기 (들고 있는 것 빼고)
  function surfaceY(x, z, ignore) {
    let y = 0;
    for (const c of list) {
      if (c.held || c === ignore) continue;
      const p = c.body.translation(); const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d2 < R * R) y = Math.max(y, p.y + Math.sqrt(R * R - d2));
      else if (d2 < (R * 1.6) ** 2) y = Math.max(y, p.y + R * .2);
    }
    return y;
  }

  // 집을 캡슐 고르기: 집게 중심에서 reach 안, 가장 위
  function nearest(x, y, z, reach) {
    let best = null, bestScore = Infinity;
    for (const c of list) {
      if (c.held) continue;
      const p = c.body.translation();
      const dh = Math.hypot(p.x - x, p.z - z);
      if (dh > reach || p.y < y - 1.4 || p.y > y + .8) continue;
      const score = dh - p.y * .5;
      if (score < bestScore) { bestScore = score; best = c; }
    }
    return best;
  }

  function step(dt) {
    clock += dt;
    for (let i = queue.length - 1; i >= 0; i--) { queue[i] -= dt; if (queue[i] <= 0) { queue.splice(i, 1); dropOne(); } }
    world.step();
    // 집게·든 캡슐에 밀려 총알처럼 튀지 않게 속도 상한
    for (const c of list) {
      if (c.held) continue;
      const v = c.body.linvel(), s = Math.hypot(v.x, v.y, v.z);
      if (s > MAXV) c.body.setLinvel({ x: v.x / s * MAXV, y: v.y / s * MAXV, z: v.z / s * MAXV }, true);
      if (v.y > 3) c.body.setLinvel({ x: v.x, y: 3, z: v.z }, true);
    }
    for (const c of list) sync(c);
    // 상자 밖으로 튄 캡슐은 다시 위로
    for (const c of list) { const p = c.body.translation(); if (p.y < -2 || Math.abs(p.x) > W / 2 + 1) c.body.setTranslation({ x: 0, y: H - 1, z: -D / 2 }, true); }
  }

  // 처음 채우기: 격자로 놓고 물리를 미리 돌려 쌓아 둔다
  function fill(n) {
    const cols = Math.floor((W - 2 * R) / (2.05 * R)), rows = Math.floor((D - 2 * R) / (2.05 * R));
    for (let i = 0; i < n; i++) {
      const layer = Math.floor(i / (cols * rows)), k = i % (cols * rows);
      const x = -W / 2 + R + .1 + (k % cols) * 2.05 * R + (layer % 2) * R * .5;
      const z = -R - .1 - Math.floor(k / cols) * 2.05 * R;
      spawn(Math.min(x, W / 2 - R), R + .05 + layer * 2.1 * R, z);
    }
    for (let i = 0; i < 360; i++) world.step();
    for (const c of list) { sync(c); c.body.sleep(); }
  }

  return { world, list, spawn, remove, pour, fill, hold, moveHeld, release, makePusher, surfaceY, nearest, step };
}
