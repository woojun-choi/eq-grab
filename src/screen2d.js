// 2D 시안: 앞에서 본 그림책 느낌의 기계. 집게는 좌우로만 움직인다.
// 그림은 1920×1080 기준 좌표(px)로 그리고, 물리는 px/100 = 미터로 계산한다.
import RAPIER from '@dimforge/rapier2d-compat';
import { COLORS } from './config.js';
import { makeKindList } from './kinds.js';
import { loadQuestions, drawQuestion } from './questions.js';
import { showCard } from './card.js';

await Promise.all([
  RAPIER.init(), loadQuestions(),
  document.fonts.load('700 64px Gaegu'), document.fonts.load('700 64px "Pretendard Variable"'),
]);

// --- 배치 (px) ---
const L = {
  gx0: 600, gx1: 1320, // 유리 안쪽 왼쪽·오른쪽
  gTop: 300, gFloor: 800, // 유리 위, 안쪽 바닥
  barrierX: 742, barrierTop: 575, // 출구 칸막이 (왼쪽이 출구)
  railY: 318,
  clawTop: 372, // 집게 머리가 다니는 높이
  exitX: 671,
  minX: 668, maxX: 1278,
  roomFloor: 1000,
};
const R = 30; // 캡슐 반지름
const COUNT = 36;
const HANG = 56; // 잡은 캡슐이 집게 머리 아래 매달리는 거리
const GRAB_R = 44;
const SPEED = 330; // px/s
const DOWN = 420;
const UP = 340;
const m = (px) => px / 100;
const px = (mm) => mm * 100;

// --- 물리 ---
const world = new RAPIER.World({ x: 0, y: 9.81 });
world.timestep = 1 / 60;
function wall(x0, y0, x1, y1) {
  const b = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(m((x0 + x1) / 2), m((y0 + y1) / 2)));
  world.createCollider(RAPIER.ColliderDesc.cuboid(m((x1 - x0) / 2), m((y1 - y0) / 2)).setFriction(0.6), b);
}
wall(L.barrierX, L.gFloor, L.gx1, L.gFloor + 40); // 더미 쪽 바닥 (출구 칸에는 바닥 없음)
wall(L.gx0 - 40, L.gTop - 200, L.gx0, 1000); // 왼쪽 벽
wall(L.gx1, L.gTop - 200, L.gx1 + 40, 1000); // 오른쪽 벽
wall(L.gx0, L.gTop - 40, L.gx1, L.gTop); // 천장
wall(L.barrierX - 5, L.barrierTop, L.barrierX + 5, 1000); // 칸막이 (바닥 아래까지 내려가 출구 통로가 됨)

const kinds = makeKindList(COUNT);
const capsules = [];
{
  const step = R * 2 + 2;
  const x0 = L.barrierX + R + 8;
  const perRow = Math.floor((L.gx1 - x0 - R) / step) + 1;
  kinds.forEach((kind, i) => {
    const row = Math.floor(i / perRow);
    const col = i % perRow;
    const x = x0 + col * step + (row % 2) * (step / 2) * (col < perRow - 1 ? 1 : 0) + (Math.random() - 0.5) * 6;
    const y = L.gFloor - R - 4 - row * step;
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(m(x), m(y)).setRotation(Math.random() * 6.28)
        .setLinearDamping(0.2).setAngularDamping(0.5).setCcdEnabled(true),
    );
    world.createCollider(RAPIER.ColliderDesc.ball(m(R)).setRestitution(0.25).setFriction(0.5), body);
    capsules.push({ kind, body, held: false, dropped: false });
  });
}
for (let i = 0; i < 200; i++) world.step();

function recycle(c) {
  c.dropped = false;
  c.held = false;
  c.body.setTranslation({ x: m(L.barrierX + R + 20 + Math.random() * (L.gx1 - L.barrierX - 2 * R - 40)), y: m(L.gTop + R + 10) }, true);
  c.body.setLinvel({ x: 0, y: 0 }, true);
  c.body.setAngvel(0, true);
}
const posOf = (c) => { const t = c.body.translation(); return { x: px(t.x), y: px(t.y) }; };

function topmostNear(x) {
  let best = null;
  let bestY = Infinity;
  for (const c of capsules) {
    if (c.held) continue;
    const p = posOf(c);
    if (p.x < L.barrierX) continue;
    if (Math.abs(p.x - x) > GRAB_R) continue;
    if (p.y < bestY) { bestY = p.y; best = c; }
  }
  return best;
}

// --- 집게 ---
const OPEN = 0.62;
const CLOSED = 0.1;
const claw = {
  x: 1000, y: L.clawTop, state: 'move', t: 0, prong: OPEN, held: null, targetY: 0, dx: 0,
  body: world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(m(1000), m(L.clawTop))),
};
world.createCollider(RAPIER.ColliderDesc.ball(m(14)), claw.body);

function setState(s) { claw.state = s; claw.t = 0; }
function pressGrab() {
  if (claw.state !== 'move') return;
  const c = topmostNear(claw.x);
  claw.targetY = c ? posOf(c).y - HANG : L.gFloor - 64;
  setState('down');
}
const approach = (v, t, s) => (v < t ? Math.min(t, v + s) : Math.max(t, v - s));

function updateClaw(dt) {
  claw.t += dt;
  switch (claw.state) {
    case 'move':
      claw.x = Math.min(L.maxX, Math.max(L.minX, claw.x + claw.dx * SPEED * dt));
      claw.prong = approach(claw.prong, OPEN, dt * 3);
      break;
    case 'down':
      claw.y += DOWN * dt;
      if (claw.y >= claw.targetY) { claw.y = claw.targetY; setState('close'); }
      break;
    case 'close':
      claw.prong = approach(claw.prong, CLOSED, dt * 3);
      if (claw.t > 0.35) {
        let best = null;
        let bestY = Infinity;
        for (const c of capsules) {
          if (c.held) continue;
          const p = posOf(c);
          if (Math.abs(p.x - claw.x) > GRAB_R || p.y < claw.y || p.y > claw.y + HANG + 40) continue;
          if (p.y < bestY) { bestY = p.y; best = c; }
        }
        if (best) {
          best.held = true;
          best.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
          claw.held = best;
        }
        setState('up');
      }
      break;
    case 'up':
      claw.y -= UP * dt;
      if (claw.y <= L.clawTop) {
        claw.y = L.clawTop;
        if (claw.held) setState('carry');
        else { setState('move'); setStatus('빈손이에요. 한 번 더!'); }
      }
      break;
    case 'carry': {
      const d = L.exitX - claw.x;
      const s = SPEED * 0.9 * dt;
      if (Math.abs(d) <= s) { claw.x = L.exitX; setState('drop'); } else claw.x += Math.sign(d) * s;
      break;
    }
    case 'drop':
      claw.prong = approach(claw.prong, OPEN, dt * 3);
      if (claw.held && claw.t > 0.15) {
        const c = claw.held;
        claw.held = null;
        c.held = false;
        c.dropped = true;
        c.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
        c.body.setLinvel({ x: 0, y: 1 }, true);
        setStatus('출구로 쏙!');
      }
      if (claw.t > 0.7) setState('move');
      break;
  }
  if (claw.held) claw.held.body.setNextKinematicTranslation({ x: m(claw.x), y: m(claw.y + HANG) });
  claw.body.setNextKinematicTranslation({ x: m(claw.x), y: m(claw.y) });
}

// --- 입력 ---
const keys = new Set();
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Space' || e.code === 'Enter') { pressGrab(); e.preventDefault(); }
});
addEventListener('keyup', (e) => keys.delete(e.code));

const statusEl = document.getElementById('status');
let statusTimer;
function setStatus(text) {
  statusEl.textContent = text;
  statusEl.classList.add('show');
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => statusEl.classList.remove('show'), 1800);
}

// --- 그리기 ---
const canvas = document.createElement('canvas');
document.getElementById('stage').appendChild(canvas);
const ctx = canvas.getContext('2d');
let view = { s: 1, ox: 0, oy: 0, dpr: 1 };
function resize() {
  const dpr = Math.min(devicePixelRatio, 2);
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  canvas.style.width = `${innerWidth}px`;
  canvas.style.height = `${innerHeight}px`;
  const s = Math.min(innerWidth / 1920, innerHeight / 1080);
  view = { s, ox: (innerWidth - 1920 * s) / 2, oy: (innerHeight - 1080 * s) / 2, dpr };
}
addEventListener('resize', resize);
resize();

const LINE = COLORS.outline;
function shape(fill, lw = 5) {
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (lw) { ctx.lineWidth = lw; ctx.strokeStyle = LINE; ctx.stroke(); }
}
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }

function drawRoom() {
  ctx.fillStyle = COLORS.wall;
  ctx.fillRect(-2000, -2000, 6000, 6000);
  // 벽지 줄무늬
  ctx.fillStyle = '#EEDCC4';
  for (let x = -1000; x < 3000; x += 96) ctx.fillRect(x, -2000, 34, 3000 + L.roomFloor);
  // 걸레받이 + 마루
  ctx.fillStyle = COLORS.wood;
  ctx.fillRect(-2000, L.roomFloor, 6000, 2000);
  ctx.fillStyle = '#C9A57D';
  ctx.fillRect(-2000, L.roomFloor, 6000, 10);
  ctx.strokeStyle = '#C9A57D';
  ctx.lineWidth = 3;
  for (let x = -1000; x < 3000; x += 240) {
    ctx.beginPath(); ctx.moveTo(x, L.roomFloor + 10); ctx.lineTo(x - 60, 1080 + 400); ctx.stroke();
  }
  // 기계 그림자
  ctx.fillStyle = 'rgba(120, 90, 60, .18)';
  ctx.beginPath(); ctx.ellipse(960, L.roomFloor + 4, 470, 26, 0, 0, Math.PI * 2); ctx.fill();
}

function drawBase() {
  // 받침대
  rr(570, L.gFloor - 6, 780, 196, 18); shape(COLORS.cream);
  ctx.strokeStyle = '#E6D9C6'; ctx.lineWidth = 3;
  for (let y = L.gFloor + 46; y < L.gFloor + 186; y += 46) {
    ctx.beginPath(); ctx.moveTo(586, y); ctx.lineTo(1334, y); ctx.stroke();
  }
  // 출구 문
  rr(606, 838, 132, 104, 16); shape('#8C7B6E');
  rr(618, 850, 108, 80, 10); shape('#6F6A66', 3);
  ctx.fillStyle = COLORS.inkSoft;
  ctx.font = '700 30px Gaegu';
  ctx.textAlign = 'center';
  ctx.fillText('출구', 672, 972);
  // 화살표
  ctx.beginPath(); ctx.moveTo(672, 878); ctx.lineTo(672, 908); ctx.moveTo(660, 896); ctx.lineTo(672, 910); ctx.lineTo(684, 896);
  ctx.strokeStyle = COLORS.cream; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.stroke();
  // 발
  rr(590, 986, 70, 16, 6); shape(COLORS.woodDark, 4);
  rr(1260, 986, 70, 16, 6); shape(COLORS.woodDark, 4);
  // 안쪽 벽
  ctx.fillStyle = '#FBF3E4';
  ctx.fillRect(L.gx0, L.gTop, L.gx1 - L.gx0, L.gFloor - L.gTop);
  // 뒷벽에 작은 창문 (집 느낌)
  rr(1180, 360, 90, 76, 10); shape('#E7EFF5', 4);
  ctx.beginPath(); ctx.moveTo(1225, 360); ctx.lineTo(1225, 436); ctx.moveTo(1180, 398); ctx.lineTo(1270, 398);
  ctx.lineWidth = 4; ctx.strokeStyle = LINE; ctx.stroke();
  // 안쪽 바닥
  ctx.fillStyle = '#EFE3CF';
  ctx.fillRect(L.barrierX, L.gFloor - 4, L.gx1 - L.barrierX, 10);
  // 출구 구멍 (어두운 틈)
  ctx.fillStyle = '#6F6A66';
  ctx.fillRect(L.gx0 + 4, L.gFloor - 6, L.barrierX - L.gx0 - 8, 14);
}

function drawCapsule(x, y, angle, kind) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI); ctx.closePath();
  ctx.fillStyle = kind.color; ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, R, Math.PI, Math.PI * 2); ctx.closePath();
  ctx.fillStyle = 'rgba(255, 253, 246, .82)'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(-R, 0); ctx.lineTo(R, 0);
  ctx.lineWidth = 4; ctx.strokeStyle = LINE; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  // 반짝 (돌지 않게 따로)
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.beginPath(); ctx.ellipse(x - R * 0.38, y - R * 0.45, R * 0.2, R * 0.11, -0.6, 0, Math.PI * 2); ctx.fill();
  if (kind.key === 'gold') {
    const tw = 0.6 + 0.4 * Math.sin(performance.now() / 200 + x);
    ctx.fillStyle = `rgba(201, 154, 46, ${tw})`;
    star(x + R * 0.7, y - R * 0.8, 9);
  }
}
function star(x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const rad = i % 2 ? r * 0.35 : r;
    ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
  }
  ctx.closePath(); ctx.fill();
}

function drawClaw() {
  const { x, y } = claw;
  // 레일
  rr(L.gx0, L.railY - 8, L.gx1 - L.gx0, 14, 7); shape(COLORS.woodDark, 4);
  // 조준선
  if (claw.state === 'move') {
    const c = topmostNear(x);
    const ty = c ? posOf(c).y - R - 6 : L.gFloor - 8;
    ctx.setLineDash([10, 12]);
    ctx.beginPath(); ctx.moveTo(x, y + 60); ctx.lineTo(x, ty);
    ctx.strokeStyle = 'rgba(235, 168, 143, .9)'; ctx.lineWidth = 5; ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(x - 14, ty - 16); ctx.lineTo(x + 14, ty - 16); ctx.lineTo(x, ty);
    ctx.closePath(); ctx.fillStyle = '#EBA88F'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = LINE; ctx.stroke();
  }
  // 줄
  ctx.beginPath(); ctx.moveTo(x, L.railY + 10); ctx.lineTo(x, y - 14);
  ctx.lineWidth = 4; ctx.strokeStyle = LINE; ctx.stroke();
  // 수레
  rr(x - 40, L.railY - 16, 80, 30, 10); shape('#EBA88F', 4);
  ctx.fillStyle = COLORS.ink; ctx.font = '800 20px "Pretendard Variable"'; ctx.textAlign = 'center';
  ctx.fillText('1', x, L.railY + 6);
  // 팔 (머리 뒤에)
  for (const side of [-1, 1]) {
    const a = side * claw.prong;
    const sx = x + side * 16;
    const sy = y + 6;
    const ex = sx + Math.sin(a) * 58;
    const ey = sy + Math.cos(a) * 58;
    const tx = ex - side * 18 * Math.cos(claw.prong * 0.5);
    const ty = ey + 12;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.lineTo(tx, ty);
    ctx.strokeStyle = LINE; ctx.lineWidth = 13; ctx.stroke();
    ctx.strokeStyle = '#E9E2D6'; ctx.lineWidth = 6; ctx.stroke();
  }
  // 머리
  rr(x - 28, y - 18, 56, 30, 12); shape('#EBA88F', 4);
}

function drawGlassAndFrame() {
  // 칸막이 유리
  ctx.fillStyle = 'rgba(169, 203, 227, .25)';
  ctx.fillRect(L.barrierX - 5, L.barrierTop, 10, L.gFloor - L.barrierTop);
  rr(L.barrierX - 9, L.barrierTop - 8, 18, 12, 5); shape(COLORS.wood, 3);
  // 앞 유리
  ctx.fillStyle = 'rgba(169, 203, 227, .12)';
  ctx.fillRect(L.gx0, L.gTop, L.gx1 - L.gx0, L.gFloor - L.gTop);
  ctx.fillStyle = 'rgba(255, 255, 255, .35)';
  for (const [x, w] of [[700, 40], [760, 14], [1160, 26]]) {
    ctx.beginPath();
    ctx.moveTo(x, L.gTop + 20); ctx.lineTo(x + w, L.gTop + 20); ctx.lineTo(x + w - 120, L.gTop + 220); ctx.lineTo(x - 120, L.gTop + 220);
    ctx.closePath(); ctx.fill();
  }
  // 기둥
  rr(570, L.gTop - 14, 34, L.gFloor - L.gTop + 14, 8); shape(COLORS.wood);
  rr(1316, L.gTop - 14, 34, L.gFloor - L.gTop + 14, 8); shape(COLORS.wood);
  // 윗판
  rr(552, L.gTop - 38, 816, 40, 12); shape(COLORS.cream);
  // 지붕: 사다리꼴 + 비늘
  ctx.beginPath();
  ctx.moveTo(512, L.gTop - 34); ctx.lineTo(1408, L.gTop - 34); ctx.lineTo(1250, 110); ctx.lineTo(670, 110); ctx.closePath();
  shape(COLORS.roof);
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = '#B8694F'; ctx.lineWidth = 4;
  for (let row = 0, y = 128; y < L.gTop; row++, y += 30) {
    for (let x = 480 + (row % 2) * 28; x < 1440; x += 56) {
      ctx.beginPath(); ctx.arc(x, y, 28, 0.15, Math.PI - 0.15); ctx.stroke();
    }
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(512, L.gTop - 34); ctx.lineTo(1408, L.gTop - 34); ctx.lineTo(1250, 110); ctx.lineTo(670, 110); ctx.closePath();
  shape(null);
  // 굴뚝
  rr(1180, 60, 52, 64, 6); shape(COLORS.woodDark);
  // 간판
  rr(706, 136, 508, 104, 40); shape(COLORS.cream, 6);
  ctx.fillStyle = COLORS.ink;
  ctx.font = '700 68px Gaegu';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('오늘의 질문 뽑기', 960, 192);
  ctx.textBaseline = 'alphabetic';
}

function draw() {
  const { s, ox, oy, dpr } = view;
  ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);
  drawRoom();
  drawBase();
  for (const c of capsules) {
    const p = posOf(c);
    drawCapsule(p.x, p.y, c.body.rotation(), c.kind);
  }
  drawClaw();
  drawGlassAndFrame();
}

// --- 돌리기 ---
let last = performance.now();
let acc = 0;
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  claw.dx = (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
  acc += dt;
  while (acc >= world.timestep) {
    updateClaw(world.timestep);
    world.step();
    acc -= world.timestep;
  }
  for (const c of capsules) {
    const p = posOf(c);
    if (p.y > 930) {
      if (c.dropped) showCard(c.kind, drawQuestion(c.kind.key));
      recycle(c);
    } else if (!c.held && !c.dropped && p.x < L.barrierX && p.y > L.barrierTop) {
      recycle(c); // 더미에서 출구 쪽으로 넘어온 캡슐은 다시 안으로
    }
  }
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.__grab = { claw, capsules, pressGrab, L };
