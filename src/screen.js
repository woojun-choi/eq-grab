// 큰 화면: 장면·물리·집게를 묶고 키보드로 조작한다 (D1)
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { COLORS, EXIT, MACHINE as M } from './config.js';
import { buildMachine } from './machine.js';
import { spawnCapsules, syncCapsules, recycleCapsule } from './capsules.js';
import { Claw } from './claw.js';

await Promise.all([RAPIER.init(), document.fonts.load('700 64px Gaegu'), document.fonts.load('700 64px "Pretendard Variable"')]);

// --- 장면 ---
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.getElementById('stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(COLORS.wall);

const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 100);
camera.position.set(0, 3.2, 11.6);
camera.lookAt(0, 1.75, 0);

scene.add(new THREE.HemisphereLight('#FFF6E8', '#C9B29A', 1.6));
const sun = new THREE.DirectionalLight('#FFF1DC', 2.2);
sun.position.set(3.5, 8, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 6, bottom: -3, near: 1, far: 20 });
sun.shadow.bias = -0.0005;
scene.add(sun);

// 방 바닥
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(40, 20),
  new THREE.MeshStandardMaterial({ color: '#E6CFAF', roughness: 0.9 }),
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -M.baseH - 0.06;
floor.receiveShadow = true;
scene.add(floor);

// --- 물리 ---
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
world.timestep = 1 / 60;
buildMachine(scene, world, RAPIER);
const capsules = spawnCapsules(scene, world, RAPIER);
// 시작하자마자 더미가 자리 잡도록 미리 굴려 둔다
for (let i = 0; i < 240; i++) world.step();
syncCapsules(capsules);

// --- 집게 (D1: 하나) ---
const claw = new Claw({
  scene, world, RAPIER, capsules,
  color: '#EBA88F',
  name: '1',
  start: { x: 0, z: 0 },
  exit: { x: EXIT.x, z: EXIT.z },
});
claw.onDrop = () => setStatus('출구로 쏙!');
claw.onEmpty = () => setStatus('빈손이에요. 한 번 더!');

// --- 키보드 ---
const keys = new Set();
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Space' || e.code === 'Enter') { claw.pressGrab(); e.preventDefault(); }
});
addEventListener('keyup', (e) => keys.delete(e.code));
function readKeys() {
  const k = (a, b) => (keys.has(a) || keys.has(b) ? 1 : 0);
  claw.input.dx = k('ArrowRight', 'KeyD') - k('ArrowLeft', 'KeyA');
  claw.input.dz = k('ArrowDown', 'KeyS') - k('ArrowUp', 'KeyW');
}

// --- 결과 ---
const statusEl = document.getElementById('status');
const resultEl = document.getElementById('result');
let statusTimer;
function setStatus(text) {
  statusEl.textContent = text;
  statusEl.classList.add('show');
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => statusEl.classList.remove('show'), 1800);
}
function showResult(kind) {
  resultEl.querySelector('.dot').style.background = kind.color;
  resultEl.querySelector('.label').textContent = kind.label;
  resultEl.classList.add('show');
  setTimeout(() => resultEl.classList.remove('show'), 3000);
}

// --- 크기 ---
function resize() {
  const w = innerWidth;
  const h = innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  // 좁은 창에서도 기계 전체가 들어오게 시야를 넓힌다
  camera.fov = w / h < 16 / 9 ? 36 * (16 / 9) / (w / h) ** 0.85 : 36;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// --- 돌리기 ---
const clock = new THREE.Clock();
let acc = 0;
const fpsEl = document.getElementById('fps');
let frames = 0;
let fpsT = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  readKeys();
  acc += dt;
  while (acc >= world.timestep) {
    claw.update(world.timestep);
    world.step();
    acc -= world.timestep;
  }
  // 출구 구멍으로 떨어진 캡슐: 집게가 놓은 것만 결과로, 그리고 다시 기계 안으로
  for (const c of capsules) {
    const p = c.body.translation();
    if (p.y < -0.7) {
      if (c.dropped) showResult(c.kind);
      recycleCapsule(c);
    } else if (!c.held && !c.dropped && p.z > M.barrierZ + 0.05) {
      recycleCapsule(c); // 더미에서 넘어와 출구 띠에 굴러온 캡슐은 다시 안으로
    }
  }
  syncCapsules(capsules);
  claw.render();
  renderer.render(scene, camera);

  frames++;
  fpsT += dt;
  if (fpsT > 0.5) { fpsEl.textContent = `${Math.round(frames / fpsT)} fps`; frames = 0; fpsT = 0; }
});

// 확인용
window.__grab = { claw, capsules, world };
