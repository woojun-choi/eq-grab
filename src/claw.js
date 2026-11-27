// 집게 하나. D2에서 자리마다 하나씩 만든다.
// 입력: claw.input = { dx, dz } (-1~1, 누르는 동안), claw.pressGrab()
import * as THREE from 'three';
import { CLAW as C, MACHINE as M, COLORS } from './config.js';
import { highestNear } from './capsules.js';

const HANG = 0.33; // 잡은 캡슐 중심이 집게 머리 아래로 내려오는 거리
const OPEN = -0.62;
const CLOSED = -0.06;

export class Claw {
  constructor({ scene, world, RAPIER, capsules, color, start, exit, name = '' }) {
    this.scene = scene;
    this.RAPIER = RAPIER;
    this.capsules = capsules;
    this.exit = exit; // { x, z }
    this.pos = new THREE.Vector3(start.x, C.topY, start.z);
    this.bounds = { minX: C.minX, maxX: C.maxX, minZ: C.minZ, maxZ: C.maxZ };
    this.input = { dx: 0, dz: 0 };
    this.state = 'move';
    this.t = 0; // 지금 상태에서 지난 시간
    this.prong = OPEN;
    this.held = null;
    this.targetY = 0;
    this.onDrop = null; // (capsule) => {}
    this.onEmpty = null; // () => {}

    this.buildMesh(color, name);
    // 집게 머리가 캡슐을 살짝 밀어내도록 움직이는 충돌체
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(this.pos.x, this.pos.y, this.pos.z),
    );
    world.createCollider(RAPIER.ColliderDesc.ball(0.1), this.body);
  }

  buildMesh(color, name) {
    const metal = new THREE.MeshStandardMaterial({ color: '#E9E2D6', roughness: 0.35, metalness: 0.5 });
    const accent = new THREE.MeshStandardMaterial({ color, roughness: 0.5 });
    const g = new THREE.Group();

    this.carriage = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.42), accent);
    this.carriage.castShadow = true;
    this.cable = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 8), metal);
    this.head = new THREE.Group();
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.14, 20), accent);
    hub.castShadow = true;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), accent);
    cap.position.y = 0.07;
    this.head.add(hub, cap);

    this.tilts = [];
    for (let i = 0; i < 3; i++) {
      const yaw = new THREE.Group();
      yaw.rotation.y = (i * Math.PI * 2) / 3;
      const tilt = new THREE.Group();
      tilt.position.set(0, -0.05, 0.09);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.3, 0.035), metal);
      arm.position.y = -0.15;
      arm.castShadow = true;
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.14, 0.035), metal);
      tip.position.set(0, -0.33, -0.04);
      tip.rotation.x = 0.7; // 끝이 안쪽으로 굽음
      tip.castShadow = true;
      tilt.add(arm, tip);
      yaw.add(tilt);
      this.head.add(yaw);
      this.tilts.push(tilt);
    }

    // 조준 표시: 집게 아래 캡슐 더미 위에 뜨는 고리
    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.2, 0.27, 40),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.marker.rotation.x = -Math.PI / 2;

    // 이름표 (D2에서 자리 이름)
    if (name) {
      this.label = makeLabel(name, color);
      this.label.position.y = 0.32;
      this.carriage.add(this.label);
    }

    g.add(this.carriage, this.cable, this.head, this.marker);
    this.scene.add(g);
    this.group = g;
  }

  pressGrab() {
    if (this.state !== 'move') return;
    this.setState('down');
    const c = highestNear(this.capsules, this.pos.x, this.pos.z, C.grabRadius);
    // 캡슐이 있으면 그 캡슐이 매달릴 높이까지, 없으면 바닥 근처까지
    this.targetY = c ? c.body.translation().y + HANG : 0.42;
  }

  setState(s) {
    this.state = s;
    this.t = 0;
  }

  update(dt) {
    this.t += dt;
    const p = this.pos;
    switch (this.state) {
      case 'move': {
        p.x = clamp(p.x + this.input.dx * C.speed * dt, this.bounds.minX, this.bounds.maxX);
        p.z = clamp(p.z + this.input.dz * C.speed * dt, this.bounds.minZ, this.bounds.maxZ);
        this.prong = approach(this.prong, OPEN, dt * 3);
        break;
      }
      case 'down': {
        p.y -= C.downSpeed * dt;
        if (p.y <= this.targetY) { p.y = this.targetY; this.setState('close'); }
        break;
      }
      case 'close': {
        this.prong = approach(this.prong, CLOSED, dt * 3);
        if (this.t > 0.35) {
          this.grabNearest();
          this.setState('up');
        }
        break;
      }
      case 'up': {
        p.y += C.upSpeed * dt;
        if (p.y >= C.topY) {
          p.y = C.topY;
          if (this.held) this.setState('carry');
          else {
            this.setState('move');
            this.onEmpty?.();
          }
        }
        break;
      }
      case 'carry': {
        const dx = this.exit.x - p.x;
        const dz = this.exit.z - p.z;
        const d = Math.hypot(dx, dz);
        const step = C.speed * 0.9 * dt;
        if (d <= step) { p.x = this.exit.x; p.z = this.exit.z; this.setState('drop'); }
        else { p.x += (dx / d) * step; p.z += (dz / d) * step; }
        break;
      }
      case 'drop': {
        this.prong = approach(this.prong, OPEN, dt * 3);
        if (this.held && this.t > 0.15) this.release();
        if (this.t > 0.7) this.setState('move');
        break;
      }
    }

    if (this.held) {
      this.held.body.setNextKinematicTranslation({ x: p.x, y: p.y - HANG, z: p.z });
    }
    this.body.setNextKinematicTranslation({ x: p.x, y: p.y, z: p.z });
  }

  grabNearest() {
    const p = this.pos;
    let best = null;
    let bestY = -Infinity;
    for (const c of this.capsules) {
      if (c.gone || c.held) continue;
      const q = c.body.translation();
      const dx = q.x - p.x;
      const dz = q.z - p.z;
      if (dx * dx + dz * dz > C.grabRadius * C.grabRadius) continue;
      if (q.y > p.y || q.y < p.y - HANG - 0.35) continue;
      if (q.y > bestY) { bestY = q.y; best = c; }
    }
    if (!best) return;
    best.held = true;
    best.body.setBodyType(this.RAPIER.RigidBodyType.KinematicPositionBased, true);
    this.held = best;
  }

  release() {
    const c = this.held;
    this.held = null;
    c.body.setBodyType(this.RAPIER.RigidBodyType.Dynamic, true);
    c.body.setLinvel({ x: 0, y: -0.6, z: 0 }, true);
    c.held = false;
    c.dropped = true;
    this.onDrop?.(c);
  }

  // 화면 갱신 (물리 스텝 뒤)
  render() {
    const p = this.pos;
    const railY = M.glassH - 0.08;
    this.carriage.position.set(p.x, railY - 0.1, p.z);
    const len = railY - 0.17 - (p.y + 0.07);
    this.cable.scale.y = Math.max(len, 0.01);
    this.cable.position.set(p.x, p.y + 0.07 + len / 2, p.z);
    this.head.position.copy(p);
    for (const t of this.tilts) t.rotation.x = this.prong;

    const showMarker = this.state === 'move';
    this.marker.visible = showMarker;
    if (showMarker) {
      const c = highestNear(this.capsules, p.x, p.z, C.grabRadius);
      const y = c ? c.body.translation().y + 0.24 : 0.04;
      this.marker.position.set(p.x, y, p.z);
      const s = 1 + Math.sin(performance.now() / 180) * 0.06;
      this.marker.scale.set(s, s, s);
    }
  }
}

function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
function approach(v, target, step) {
  return v < target ? Math.min(target, v + step) : Math.max(target, v - step);
}

function makeLabel(text, color) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d');
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(6, 6, 500, 148, 70);
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = COLORS.outline;
  ctx.stroke();
  ctx.fillStyle = COLORS.ink;
  ctx.font = '700 84px "Pretendard Variable", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 84);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  s.scale.set(0.8, 0.25, 1);
  s.renderOrder = 10;
  return s;
}
