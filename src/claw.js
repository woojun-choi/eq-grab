// 집게 하나. 상태: idle(위에서 대기) → move(조작) → down → close → up → idle
import * as THREE from 'three';
import { BOX, CAPSULE, CLAW } from './config.js';

const { W, H, D } = BOX;
const metal = new THREE.MeshPhysicalMaterial({ color: '#E9E4DB', metalness: .55, roughness: .28, clearcoat: .6 });
const cableMat = new THREE.MeshStandardMaterial({ color: '#B9AFA2' });

export class Claw {
  constructor(scene, caps, color) {
    this.caps = caps;
    this.x = 0; this.z = -D / 2; this.y = CLAW.topY;
    this.bounds = { x0: -W / 2 + .9, x1: W / 2 - .9 };
    this.input = { dx: 0, dz: 0 };
    this.state = 'idle';
    this.open = .55; this.openTarget = .55;
    this.vx = 0; this.vz = 0; this.tiltX = 0; this.tiltZ = 0;
    this.auto = null;        // {x, z} 데모·자리 옮기기용 목표
    this.held = null; this.dropAt = Infinity;
    this.onDone = null;      // ({cap, dropped}) => {}
    this.onEvent = null;     // 'close' | 'catch' | 'drop' (소리용)
    this.pusher = caps.makePusher(.38);

    this.root = new THREE.Group(); scene.add(this.root);
    this.carriage = new THREE.Mesh(new THREE.BoxGeometry(.7, .28, .5), metal); this.root.add(this.carriage);
    this.cable = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, 1, 8), cableMat); this.root.add(this.cable);
    this.head = new THREE.Group(); this.root.add(this.head);
    this.setColor(color);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.4, .05, 12, 40), metal); ring.rotation.x = Math.PI / 2; ring.position.y = -.1; this.head.add(ring);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(.3, -.1, 0), new THREE.Vector3(.6, -.48, 0), new THREE.Vector3(.7, -.98, 0), new THREE.Vector3(.4, -1.36, 0)]);   // 캡슐(반지름 .6)을 감쌀 만큼 크게
    const prongGeo = new THREE.TubeGeometry(curve, 24, .065, 10);
    this.pivots = [];
    for (let i = 0; i < 3; i++) {
      const turn = new THREE.Group(); turn.rotation.y = i * Math.PI * 2 / 3 + .4;
      const pivot = new THREE.Group(); pivot.position.set(.28, -.1, 0);
      const prong = new THREE.Mesh(prongGeo, metal); prong.position.set(-.28, .1, 0);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(.085, 16, 12), metal); tip.position.set(.12, -1.26, 0);
      pivot.add(prong, tip); turn.add(pivot); this.head.add(turn); this.pivots.push(pivot);
    }
    this.root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  }

  setColor(color) {
    if (this.hub) this.head.remove(this.hub, this.cap);
    const mat = new THREE.MeshPhysicalMaterial({ color, roughness: .3, clearcoat: 1 });
    this.hub = new THREE.Mesh(new THREE.CylinderGeometry(.36, .42, .42, 32), mat); this.hub.position.y = .12;
    this.cap = new THREE.Mesh(new THREE.SphereGeometry(.36, 32, 16, 0, 6.283, 0, Math.PI / 2), mat); this.cap.position.y = .33;
    this.hub.castShadow = this.cap.castShadow = true;
    this.head.add(this.hub, this.cap);
  }

  get busy() { return this.state !== 'idle' && this.state !== 'move'; }

  // 조작 시작 / 멈춤
  enable() { if (this.state === 'idle') this.state = 'move'; }
  disable() { if (this.state === 'move') this.state = 'idle'; this.input.dx = this.input.dz = 0; }

  // GRAB: missChance 확률로 올라가다 떨어뜨린다.
  // sure면 꼭 잡는다: 내려가며 가까운 캡슐 쪽으로 슬쩍 끌려가고, 떨어뜨리지 않는다.
  grab(missChance = 0, sure = false) {
    if (this.state !== 'move' && this.state !== 'idle') return false;
    this.state = 'down'; this.missChance = sure ? 0 : missChance; this.sure = sure; this.openTarget = 1; this.auto = null;
    this.target = sure ? this.pickTarget() : null;
    this.input.dx = this.input.dz = 0;
    return true;
  }

  // 꼭 잡기용 목표: 내 칸 안에서, 가깝고 위에 있는 캡슐
  pickTarget() {
    let best = null, bestScore = Infinity;
    for (const c of this.caps.list) {
      if (c.held) continue;
      const p = c.body.translation();
      if (p.x < this.bounds.x0 - .2 || p.x > this.bounds.x1 + .2 || p.z < -D + .7 || p.z > -.7) continue;
      const score = Math.hypot(p.x - this.x, p.z - this.z) - p.y * .8;
      if (score < bestScore) { bestScore = score; best = c; }
    }
    return best;
  }

  // 놓지 않고 꼭대기에 매달고 있던 캡슐을 넘겨줌 (펑 연출에 씀)
  takeHeld() { const c = this.held; this.held = null; this.openTarget = .55; return c; }
  dropHeld() { if (this.held) { this.caps.release(this.held); this.held = null; } this.openTarget = .55; }

  update(dt) {
    const tx = this.x, tz = this.z;
    // 이동
    let dx = this.input.dx, dz = this.input.dz;
    if (this.auto && (this.state === 'move' || this.state === 'idle')) {
      const ex = this.auto.x - this.x, ez = this.auto.z - this.z, d = Math.hypot(ex, ez);
      if (d < .05) { this.auto.done?.(); this.auto = null; dx = dz = 0; } else { dx = ex / Math.max(d, .5); dz = ez / Math.max(d, .5); }
    } else if (this.state !== 'move') { dx = dz = 0; }
    this.x = THREE.MathUtils.clamp(this.x + dx * CLAW.speed * dt, this.bounds.x0, this.bounds.x1);
    this.z = THREE.MathUtils.clamp(this.z + dz * CLAW.speed * dt, -D + .9, -.9);

    if (this.state === 'down') {
      if (this.target) {                                   // 꼭 잡기: 목표 캡슐 바로 위로 천천히 맞춘다
        const p = this.target.body.translation(), k = 1 - Math.exp(-dt * 4);
        this.x = THREE.MathUtils.clamp(this.x + (p.x - this.x) * k, this.bounds.x0, this.bounds.x1);
        this.z = THREE.MathUtils.clamp(this.z + (p.z - this.z) * k, -D + .9, -.9);
      }
      const floor = Math.max(this.caps.surfaceY(this.x, this.z) + CLAW.tipOffset - CAPSULE.R * 1.1, CLAW.tipOffset + .05);
      this.y -= CLAW.downSpeed * Math.min(1, Math.max(.5, (this.y - floor) / 1.2)) * dt;   // 더미 가까이 오면 천천히(캡슐이 덜 튄다)
      if (this.y <= floor + .01) { this.y = Math.max(this.y, floor); this.state = 'close'; this.timer = .45; this.openTarget = .05; this.onEvent?.('close'); }
    } else if (this.state === 'close') {
      this.timer -= dt;
      if (this.timer <= 0) {
        let cap = this.caps.nearest(this.x, this.y - CLAW.tipOffset + CAPSULE.R, this.z, CLAW.reach);
        if (!cap && this.sure) cap = (this.target && !this.target.held && this.target) || this.caps.nearest(this.x, this.y - CLAW.tipOffset + CAPSULE.R, this.z, 4);
        this.target = null;
        if (cap) {
          this.held = cap; this.caps.hold(cap); this.openTarget = .12; this.onEvent?.('catch'); this.holdK = 0;
          this.dropAt = Math.random() < this.missChance ? this.y + (CLAW.topY - this.y) * (.35 + Math.random() * .35) : Infinity;
        }
        this.dropped = false;
        this.state = 'grip'; this.timer = this.held ? .35 : .15; this.upV = 0;
      }
    } else if (this.state === 'grip') {           // 꽉 쥐고 잠깐 멈췄다가
      this.timer -= dt; if (this.timer <= 0) this.state = 'up';
    } else if (this.state === 'up') {
      this.upV = Math.min(CLAW.upSpeed, (this.upV || 0) + CLAW.upSpeed * 2.5 * dt);   // 천천히 출발
      this.y += this.upV * dt;
      if (this.held && this.y >= this.dropAt) { this.caps.release(this.held); this.held = null; this.dropped = true; this.openTarget = .45; this.onEvent?.('drop'); }
      if (this.y >= CLAW.topY) {
        this.y = CLAW.topY; this.state = 'idle';
        if (!this.held) this.openTarget = .55;
        this.onDone?.({ cap: this.held, dropped: this.dropped });
      }
    }

    // 흔들림: 속도 변화만큼 기울였다가 돌아옴
    this.vx = THREE.MathUtils.lerp(this.vx, (this.x - tx) / Math.max(dt, 1e-3), .2);
    this.vz = THREE.MathUtils.lerp(this.vz, (this.z - tz) / Math.max(dt, 1e-3), .2);
    this.tiltZ = THREE.MathUtils.lerp(this.tiltZ, -this.vx * .03, .08);
    this.tiltX = THREE.MathUtils.lerp(this.tiltX, this.vz * .03, .08);
    this.open = THREE.MathUtils.lerp(this.open, this.openTarget, 1 - Math.exp(-dt * 10));

    // 모양 맞추기
    const top = H - .45;
    this.carriage.position.set(this.x, top, this.z);
    this.head.position.set(this.x, this.y, this.z);
    this.head.rotation.set(this.tiltX, 0, this.tiltZ);
    const len = top - (this.y + .5);
    this.cable.position.set(this.x, this.y + .5 + len / 2, this.z); this.cable.scale.y = Math.max(len, .01);
    for (const p of this.pivots) p.rotation.z = this.open * .55 - .1;
    if (this.held) {
      const r = CLAW.holdY, hx = this.x + Math.sin(this.tiltZ) * r, hz = this.z - Math.sin(this.tiltX) * r, hy = this.y - r;
      this.holdK = Math.min(1, (this.holdK ?? 1) + dt * 4);            // 잡는 순간 순간이동하지 않고 발 사이로 스르륵
      const p = this.held.body.translation(), k = this.holdK < 1 ? 1 - Math.exp(-dt * 14) : 1;
      this.caps.moveHeld(this.held, p.x + (hx - p.x) * k, p.y + (hy - p.y) * k, p.z + (hz - p.z) * k);
    }
    const busy = this.state === 'down' || this.state === 'close' || this.state === 'grip' || this.state === 'up';
    this.pusher.set(this.x, busy ? this.y - .8 : H + 3, this.z);
  }
}
