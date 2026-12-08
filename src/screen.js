// 큰 화면: 판 흐름 + 글자 층. 큰 화면이 게임 상태의 주인이다.
// 판: attract(대기·데모) → join(모집) → count(3·2·1) → play(각자 기회 최대 2번) → 카드 → attract
import * as THREE from 'three';
import { BOX, CAPSULE, SEATS, TIME, TRIES, MISS_CHANCE, CLAW } from './config.js';
import { createStage } from './scene.js';
import { createCapsules } from './capsules.js';
import { Claw } from './claw.js';
import { loadDeck, createGift } from './draws.js';
import { burst, stepConfetti } from './confetti.js';
import { ROOM, screenNet, onConnection } from './net.js';
import qrcode from '../vendor/qrcode.js';
import { withSubject } from './text.js';
import { sound, motor, bgm } from './sound.js';

const { W, D } = BOX;
const $ = id => document.getElementById(id);
const quality = new URLSearchParams(location.search).get('q') || 'high';

// ---------- 준비
const stage = createStage($('gl'), { quality });
const caps = await createCapsules(stage.scene);
caps.fill(CAPSULE.COUNT);
const deck = await loadDeck();
const gift = createGift();

const NEUTRAL = '#CFC6B8';
const seats = SEATS.map((s, i) => {
  const claw = new Claw(stage.scene, caps, NEUTRAL);
  claw.x = i === 0 ? -W / 4 : W / 4;
  claw.onEvent = e => { if (claw.root.visible && game.phase !== 'attract') sound.play({ close: 'clack', catch: 'catch', drop: 'drop' }[e]); };
  return { i, ...s, claw, player: null, motor: motor() };
});

// 글자 층 크기 맞추기
function fitUI() {
  const k = Math.min(innerWidth / 1920, innerHeight / 1080);
  $('ui').style.transform = `translate(${(innerWidth - 1920 * k) / 2}px,${(innerHeight - 1080 * k) / 2}px) scale(${k})`;
}
fitUI(); addEventListener('resize', fitUI);

// QR: 폰 패드 주소. ?play=로 다른 주소를 줄 수 있음 (예: 로컬 시험 때 PC의 내부 IP)
const params = new URLSearchParams(location.search);
const playBase = params.get('play') || new URL('play.html', location.href).href.split('?')[0];
const playURL = `${playBase}?room=${ROOM}`;
{ const q = qrcode(0, 'M'); q.addData(playURL); q.make(); $('qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); }

// ---------- 상태
const game = { phase: 'attract', timer: 0, demoTimer: 4, usedQ: [], endAt: 0, t: 0, joins: {}, inputs: {}, round: 0 };
const players = () => seats.filter(s => s.player);
const NAMES = ['지민', '하준', '서아', '도윤', '하윤', '시우', '지호', '수아'];  // 키보드 시험용

function setPhase(p, timer = 0) { game.phase = p; game.timer = timer; render(); }

// 입장 (지금은 키보드 1·2. 다음 단계에서 폰 join으로)
function join(i, name, id = 'kb' + i) {
  const s = seats[i];
  if (s.player || !['attract', 'join'].includes(game.phase)) return false;
  s.player = { id, name: name || NAMES[Math.floor(Math.random() * NAMES.length)], tries: 0, state: 'wait', timer: 0, bubble: null,
    lastG: game.inputs[id]?.g ?? 0 };
  s.claw.setColor(s.color);
  s.claw.auto = { x: s.claw.x, z: -D / 2 };
  if (game.phase === 'attract') { endDemo(); setPhase('join', TIME.join); }
  if (players().length === seats.length) game.timer = Math.min(game.timer, 1.5);
  render(); popSeat(i); sound.play('join');
  return true;
}

// 칸 나누기: 1명이면 전체, 2명이면 반씩
function setLanes() {
  const ps = players();
  for (const s of seats) {
    if (!s.player) { s.claw.root.visible = false; continue; }
    s.claw.root.visible = true;
    if (ps.length === 1) { s.claw.bounds = { x0: -W / 2 + .9, x1: W / 2 - .9 }; }
    else s.claw.bounds = s.i === 0 ? { x0: -W / 2 + .9, x1: -.5 } : { x0: .5, x1: W / 2 - .9 };
    const cx = (s.claw.bounds.x0 + s.claw.bounds.x1) / 2;
    s.claw.auto = { x: cx, z: -D / 2 };
  }
}

function startTry(s) {
  const p = s.player;
  p.tries++; p.state = 'play'; p.timer = TIME.play; p.bubble = null;
  s.claw.auto = null; s.claw.enable();
  render();
}

function doGrab(s) {
  const p = s.player;
  if (!p || p.state !== 'play') return;
  p.state = 'grab';
  s.claw.disable();
  s.claw.grab(MISS_CHANCE[p.tries - 1] ?? 0, p.tries >= TRIES);
  sound.play('grab');   // 마지막 기회는 꼭 잡힘
  s.claw.onDone = res => grabbed(s, res);
  render();
}

function grabbed(s, { cap, dropped }) {
  const p = s.player;
  if (cap) {
    p.state = 'pop'; p.timer = TIME.pop;
    p.cap = s.claw.takeHeld();
    p.isGift = gift.roll();
    if (p.isGift) gift.markGiven();
    else { p.q = deck.next(game.usedQ); game.usedQ.push(p.q.id); }
    p.bubble = null; sound.play('wobble');
  } else if (p.tries < TRIES) {
    p.state = 'again'; p.timer = TIME.again; p.bubble = '아깝다! 한 번 더';
    if (!dropped) sound.play('empty');
  } else {
    p.state = 'out'; p.bubble = '다음에 또 만나요'; markDone(p); sound.play('out');
  }
  render();
}

function markDone(p) { p.doneAt = game.t; }

// 꼭대기에서 캡슐이 커지며 흔들리다 펑
function updatePop(s, dt) {
  const p = s.player, c = p.cap;
  const k = 1 - p.timer / TIME.pop;                       // 0 → 1
  const scale = 1 + Math.min(k * 1.6, 1) * .9;
  const wob = Math.sin(game.t * 40) * .12 * k;
  c.mesh.scale.setScalar(scale);
  const x = s.claw.x + wob, y = CLAW.topY - .98 - k * .6, z = s.claw.z + k * 1.8;
  caps.moveHeld(c, x, y, z);
  if (p.timer <= 0) {
    burst(stage.scene, c.mesh.position.clone(), p.isGift);
    sound.play('pop'); if (p.isGift) setTimeout(() => sound.play('gift'), 250);
    caps.remove(c); p.cap = null;
    caps.pour(1, .1);                                     // 하나 나간 만큼 위에서 채움
    p.state = 'done'; markDone(p);
    if (p.isGift) { $('flash').classList.remove('on'); void $('flash').offsetWidth; $('flash').classList.add('on'); }
    render();
  }
}

function endRound() {
  // 이번 판 한 폰은 줄에서 뺀다. 카드 보다가 이미 다시 줄 선 폰(after = 이번 판)은 그대로 둔다.
  for (const s of seats) { const p = s.player; if (p && !p.id.startsWith('kb') && game.joins[p.id]?.after !== game.round) { screenNet.kick(p.id); delete game.joins[p.id]; } }
  for (const s of seats) {
    s.player = null; s.claw.disable(); s.claw.dropHeld(); s.claw.setColor(NEUTRAL);
    s.claw.root.visible = true;
    s.claw.bounds = { x0: -W / 2 + .9, x1: W / 2 - .9 };
    s.claw.auto = { x: s.i === 0 ? -W / 4 : W / 4, z: -D / 2 };
  }
  game.usedQ = []; game.demoTimer = 6; game.round++;
  setPhase('attract');
  fillSeats();
}

// ---------- 대기 중 데모 뽑기: 집었다가 꼭대기에서 떨어뜨림
let demo = null;
function startDemo() {
  const s = seats[Math.floor(Math.random() * seats.length)];
  demo = s;
  s.claw.auto = { x: (Math.random() - .5) * (W - 4), z: -1.5 - Math.random() * (D - 3), done: () => {
    if (demo !== s) return;
    s.claw.grab(0);
    s.claw.onDone = () => setTimeout(() => { if (demo === s) { s.claw.dropHeld(); demo = null; } }, 900);
  } };
}
function endDemo() {
  if (!demo) return;
  const s = demo; demo = null;
  s.claw.auto = null; s.claw.onDone = null;
  if (s.claw.state === 'idle') s.claw.dropHeld();
  else s.claw.onDone = () => s.claw.dropHeld();
}

// ---------- 키보드
const down = new Set();
addEventListener('keydown', e => {
  if (e.repeat) return;
  down.add(e.code);
  seats.forEach((s, i) => {
    if (e.code === s.keys.join) join(i);
    if (e.code === s.keys.grab) doGrab(s);
  });
  if (e.code === 'KeyO') { $('admin').hidden = !$('admin').hidden; renderAdmin(); }
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', e => down.delete(e.code));
function keyboardInput(s) {
  const k = s.keys;
  return { dx: (down.has(k.right) ? 1 : 0) - (down.has(k.left) ? 1 : 0), dz: (down.has(k.down) ? 1 : 0) - (down.has(k.up) ? 1 : 0) };
}

// ---------- 매 프레임
let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 1 / 20); last = now;
  tick(dt);
  stage.renderer.render(stage.scene, stage.camera);
  renderFloat();
  requestAnimationFrame(frame);
}
function tick(dt) {
  game.t += dt;
  game.timer -= dt;
  if (game.phase === 'attract') {
    if (!demo && (game.demoTimer -= dt) <= 0) { startDemo(); game.demoTimer = TIME.demoEvery; }
  } else if (game.phase === 'join' && game.timer <= 0) {
    setLanes(); caps.pour(14, 1.6); setPhase('count', TIME.count);
  } else if (game.phase === 'count' && game.timer <= 0) {
    players().forEach(startTry); setPhase('play'); sound.play('go');
  } else if (game.phase === 'play') {
    for (const s of players()) {
      const p = s.player;
      if (p.state === 'play') {
        if (p.id.startsWith('kb')) Object.assign(s.claw.input, keyboardInput(s));
        else { const inp = game.inputs[p.id]; s.claw.input.dx = clamp1(inp?.dx); s.claw.input.dz = clamp1(inp?.dz); }
        p.timer -= dt; if (p.timer <= 0) doGrab(s);
      } else if (p.state === 'again') { p.timer -= dt; if (p.timer <= 0) startTry(s); }
      else if (p.state === 'pop') { p.timer -= dt; updatePop(s, dt); }
    }
    const ps = players();
    if (ps.every(s => ['done', 'out'].includes(s.player.state))) {
      const lastDone = Math.max(...ps.map(s => s.player.doneAt));
      if (game.t - lastDone >= TIME.card) endRound();
    }
  }
  for (const s of seats) {
    s.claw.update(dt);
    // 모터 소리: 움직일 때 웅, 내려가고 올라갈 때 더 높게. 대기 데모는 작게.
    const c = s.claw, mv = Math.min(Math.hypot(c.vx, c.vz) / CLAW.speed, 1);
    const lvl = !c.root.visible ? 0 : c.state === 'down' ? .9 : c.state === 'up' ? 1 : mv * .8;
    s.motor.set(game.phase === 'attract' ? lvl * .35 : lvl, c.state === 'down' ? 1.25 : c.state === 'up' ? 1.45 : 1);
  }
  bgm(sound.opts.bgm, game.phase === 'play');
  $('sound').hidden = sound.ready || !sound.opts.on;
  caps.step(dt);
  stepConfetti(dt);
  if ((game.pubTimer -= dt) <= 0) { game.pubTimer = .25; publish(); }
}

// ---------- 글자 층
function popSeat(i) { const el = $('seats').children[i]; el?.classList.remove('pop'); void el?.offsetWidth; el?.classList.add('pop'); }

function render() {
  $('seats').innerHTML = seats.map(s => s.player
    ? `<div class="pill frost"><div class="dot" style="background:${s.color}">${s.i + 1}</div>${s.player.name}</div>`
    : `<div class="pill frost off"><div class="dot" style="background:#EFEAE1;color:#8F877F">${s.i + 1}</div>빈자리</div>`).join('');

  const inRound = ['count', 'play'].includes(game.phase);
  $('join').classList.toggle('small', inRound);
  $('joinTitle').textContent = inRound ? 'QR을 찍고 다음 판에 들어와요' : 'QR을 찍고 오늘의 질문을 뽑아 보세요';
  const q = queueIds().length;
  $('joinSub').textContent = inRound ? (q ? `줄 ${q}명 · 금방 차례가 와요` : '금방 차례가 와요') : '내 폰이 게임 패드가 돼요 · 2명까지 같이 · 기회는 두 번';
  $('giftHint').textContent = gift.state.given ? '🎁 오늘의 기프티콘은 주인을 찾았어요' : '🎁 오늘 어딘가에 기프티콘 하나가 숨어 있어요';

  // 카드
  const done = players().filter(s => s.player.state === 'done');
  const two = players().length === 2;
  $('cards').innerHTML = done.map(s => {
    const p = s.player, cx = two ? (s.i === 0 ? 500 : 1420) : 960;
    const who = `<div class="who"><div class="dot" style="background:${s.color}">${s.i + 1}</div>${withSubject(p.name)} 뽑은 ${p.isGift ? '캡슐' : '질문'}</div>`;
    const tapes = `<div class="tape" style="left:56px;background-color:#FFD34A;transform:rotate(-6deg)"></div><div class="tape" style="right:56px;background-color:#FF9B73;transform:rotate(5deg)"></div>`;
    if (p.isGift) return `<div class="card gift ${two ? 'two' : ''}" style="left:${cx}px">${tapes}${who}
      <div class="q"><span class="big">🎁</span><br>오늘 단 하나,<br>기프티콘 당첨!</div><div class="s">부스 스태프에게 폰 화면을 보여 주세요</div></div>`;
    const ch = p.q.choices ? `<div class="ch">${p.q.choices.map(c => `<span>${c}</span>`).join('')}</div>` : '';
    return `<div class="card ${two ? 'two' : ''}" style="left:${cx}px">${tapes}${who}<div class="q">${p.q.text}</div>${ch}<div class="s">오늘 저녁, 가족에게 물어보세요</div></div>`;
  }).join('');
  // 카드가 이미 그려진 것은 다시 튀지 않게
  for (const el of $('cards').children) if (cardSeen.has(el.textContent)) el.style.animation = 'none'; else { cardSeen.add(el.textContent); setTimeout(() => sound.play('card'), 350); }
  if (!done.length) cardSeen.clear();
  renderAdmin();
}
const cardSeen = new Set();

// 집게를 따라다니는 이름표·남은 시간·말풍선 (매 프레임)
let lastCount = null;
function renderFloat() {
  let html = '';
  for (const s of seats) {
    const p = s.player; if (!p || !s.claw.root.visible) continue;
    const [x, y] = stage.toScreen(s.claw.x, s.claw.y + .75, s.claw.z);
    const tries = Array.from({ length: TRIES }, (_, k) => `<span class="${k < p.tries ? 'used' : ''}"></span>`).join('');
    html += `<div class="tag frost" style="left:${x}px;top:${y}px;color:#3D3833"><div class="dot" style="background:${s.color}">${s.i + 1}</div>${p.name}<span class="tries" style="color:${s.color}">${tries}</span></div>`;
    if (p.state === 'play') {
      const [sx, sy] = stage.toScreen(s.claw.x + 1.05, s.claw.y + .1, s.claw.z);
      const sec = Math.ceil(p.timer);
      html += `<div class="sec ${sec <= 5 ? 'hurry' : ''}" style="left:${sx}px;top:${sy}px;border-color:${s.color};color:${s.color}">${sec}</div>`;
    }
    if (p.bubble) html += `<div class="bub" style="left:${x}px;top:${y - 52}px">${p.bubble}</div>`;
  }
  $('float').innerHTML = html;

  const c = game.phase === 'count' ? Math.ceil(game.timer) : game.phase === 'join' ? null : null;
  const label = game.phase === 'count' ? (c > 0 ? String(c) : '') : '';
  if (label !== lastCount) {
    $('count').textContent = label; $('count').classList.remove('go'); void $('count').offsetWidth; if (label) { $('count').classList.add('go'); sound.play('tick'); }
    lastCount = label;
  }
  if (game.phase === 'join') $('joinSub').textContent = `다른 한 명을 기다려요 · ${Math.max(0, Math.ceil(game.timer))}초 뒤 시작`;
}

// ---------- 진행자 화면 (O 키)
function renderAdmin() {
  const el = $('admin'); if (el.hidden) return;
  const g = gift.state;
  el.innerHTML = `<h3>진행자</h3>
    판: <b>${game.phase}</b> · 자리 ${players().length}/2 · 줄 ${queueIds().length} · 방 <b>${ROOM}</b> · 연결 ${game.online ? '🟢' : '🔴'}<br>
    폰 주소: <span style="font-size:15px">${playURL}</span><br>
    기프티콘: <b>${g.given ? '나감 (' + new Date(g.at).toLocaleTimeString('ko-KR') + ')' : g.forceNext ? '다음 판에 나옴' : '아직'}</b> · 시간 ${g.start}~${g.end}<br>
    <button data-a="force">다음에 잡는 캡슐을 기프티콘으로</button><button data-a="giftReset">기프티콘 다시 (오늘 처음처럼)</button><br>
    소리: <button data-a="snd">${sound.opts.on ? '🔊 켜짐' : '🔇 꺼짐'}</button><button data-a="bgm">배경음악 ${sound.opts.bgm ? '켜짐' : '꺼짐'}</button><button data-a="vol-">－</button><b>${Math.round(sound.opts.vol * 10)}</b><button data-a="vol+">＋</button><br>
    <button data-a="start">지금 시작</button><button data-a="end">판 끝내기</button><button data-a="pour">캡슐 와르르</button><br>
    <span style="color:#736B63;font-size:16px"><kbd>1</kbd><kbd>2</kbd> 입장 · 1P <kbd>WASD</kbd>+<kbd>Space</kbd> · 2P <kbd>방향키</kbd>+<kbd>Enter</kbd> · <kbd>O</kbd> 닫기</span>`;
}
$('admin').addEventListener('click', e => {
  const a = e.target.dataset.a;
  if (a === 'force') gift.forceNext(true);
  if (a === 'giftReset') gift.reset();
  if (a === 'start' && game.phase === 'join') game.timer = 0;
  if (a === 'end') endRound();
  if (a === 'pour') caps.pour(12, 1.2);
  if (a === 'snd') sound.set('on', !sound.opts.on);
  if (a === 'bgm') sound.set('bgm', !sound.opts.bgm);
  if (a === 'vol-' || a === 'vol+') sound.set('vol', Math.round(Math.max(.1, Math.min(1, sound.opts.vol + (a === 'vol+' ? .1 : -.1))) * 10) / 10);
  render();
});

// ---------- 폰 연결
const clamp1 = v => Math.max(-1, Math.min(1, Number(v) || 0));
game.pubTimer = 0;

// 줄 선 순서대로 빈자리에 앉힌다 (대기·모집 중에만)
function queueIds() {
  const seated = new Set(players().map(s => s.player.id));
  return Object.entries(game.joins).filter(([id]) => !seated.has(id))
    .sort((a, b) => (a[1].at || 0) - (b[1].at || 0)).map(([id]) => id);
}
function fillSeats() {
  // 모집 중에 나간 사람은 자리 비우기
  if (['attract', 'join'].includes(game.phase)) {
    for (const s of seats) {
      const p = s.player;
      if (p && !p.id.startsWith('kb') && !game.joins[p.id]) { s.player = null; s.claw.setColor(NEUTRAL); }
    }
    if (game.phase === 'join' && !players().length) setPhase('attract');
    for (const id of queueIds()) {
      const s = seats.find(x => !x.player); if (!s) break;
      join(s.i, String(game.joins[id].name || '').slice(0, 8) || null, id);
    }
  }
  render();
}
screenNet.onJoins(j => { game.joins = j; fillSeats(); });
screenNet.onInput(all => {
  game.inputs = all;
  for (const s of players()) {
    const p = s.player, inp = all[p.id];
    if (inp && (inp.g || 0) > p.lastG) { p.lastG = inp.g; doGrab(s); }
  }
});
onConnection(ok => { game.online = ok; renderAdmin(); });

let lastPub = '';
function publish() {
  const state = {
    phase: game.phase, t: Math.max(0, Math.ceil(game.timer)), round: game.round,
    seats: seats.map(s => {
      const p = s.player; if (!p) return null;
      const r = p.state === 'done' ? (p.isGift ? { gift: true } : { text: p.q.text, choices: p.q.choices || null }) : null;
      return { id: p.id, name: p.name, color: s.color, n: s.i + 1, state: p.state, tries: p.tries, t: Math.max(0, Math.ceil(p.timer)), result: r };
    }),
    queue: queueIds(), given: !!gift.state.given,
  };
  const json = JSON.stringify(state);
  if (json !== lastPub) { lastPub = json; screenNet.publish(state).catch(e => console.warn('publish', e)); }
}

render();
requestAnimationFrame(frame);

// 시험용 손잡이 (콘솔에서 window.__grab)
window.__grab = { game, seats, caps, gift, join, doGrab, endRound, tick };

// ---------- 소리 켜기: 브라우저는 한 번 누르거나 키를 쳐야 소리를 낸다
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => sound.unlock());
