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
import { sound, motor, bgm, bgmPreviewSet, bgmPreviewGet } from './sound.js';

const { W, D } = BOX;
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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
  const seat = { i, ...s, claw, player: null, motor: motor() };
  claw.onEvent = e => { if (seat.player) sound.play({ close: 'clack', catch: 'catch', drop: 'drop' }[e]); };
  return seat;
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
{ const q = qrcode(0, 'M'); q.addData(playURL); q.make(); $('qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 16, scalable: true }); }

// ---------- 상태
// 자리마다 따로 돈다: 들어오면 바로 3·2·1 → 조작(기회 최대 2번) → 카드 → 자리 비움 → 줄 선 다음 사람.
// 자리 상태: count → play → grab → (again → play → grab) → pop → done / out
const game = { demoTimer: 4, t: 0, joins: {}, inputs: {}, seq: 0, online: false };
const players = () => seats.filter(s => s.player);
const phaseOf = () => (players().length ? 'play' : 'attract');
const NAMES = ['지민', '하준', '서아', '도윤', '하윤', '시우', '지호', '수아'];  // 키보드 시험용

// 칸은 늘 반씩 (한 명이 하는 중에 옆자리에 들어와도 칸이 바뀌지 않게)
const laneOf = i => (i === 0 ? { x0: -W / 2 + .9, x1: -.5 } : { x0: .5, x1: W / 2 - .9 });
const laneX = i => (laneOf(i).x0 + laneOf(i).x1) / 2;
for (const s of seats) { s.claw.bounds = laneOf(s.i); s.claw.x = laneX(s.i); }

// 입장: 빈자리에 앉자마자 그 자리만 3·2·1
function join(i, name, id = 'kb' + i) {
  const s = seats[i];
  if (s.player) return false;
  endDemo();
  s.player = { id, sid: ++game.seq, name: name || NAMES[Math.floor(Math.random() * NAMES.length)], tries: 0, state: 'count', timer: TIME.count,
    bubble: null, lastG: 0, cnt: null };
  s.claw.setColor(s.color);
  s.claw.auto = { x: laneX(i), z: -D / 2 };
  caps.pour(6, 1.2);
  render(); popSeat(i); sound.play('join');
  return true;
}

function startTry(s) {
  const p = s.player;
  p.tries++; p.state = 'play'; p.timer = TIME.play; p.bubble = null;
  s.claw.auto = null; s.claw.enable();
  if (p.tries === 1) sound.play('go');
  render();
}

function doGrab(s) {
  const p = s.player;
  if (!p || p.state !== 'play') return;
  p.state = 'grab';
  s.claw.disable();
  s.claw.grab(MISS_CHANCE[p.tries - 1] ?? 0, p.tries >= TRIES);   // 마지막 기회는 꼭 잡힘
  sound.play('grab');
  s.claw.onDone = res => grabbed(s, res);
  render();
}

function grabbed(s, { cap, dropped }) {
  const p = s.player;
  if (!p) { s.claw.dropHeld(); return; }        // 그사이 자리가 끝남(진행자가 끝내기)
  if (cap) {
    p.state = 'pop'; p.timer = TIME.pop;
    p.cap = s.claw.takeHeld();
    p.isGift = gift.roll();
    if (p.isGift) gift.markGiven();
    else {
      // 옆자리에 떠 있는 질문과 겹치지 않게
      const other = seats.filter(o => o !== s && o.player?.q).map(o => o.player.q.id);
      p.q = deck.next(other);
    }
    p.bubble = null; sound.play('wobble');
  } else if (p.tries < TRIES) {
    p.state = 'again'; p.timer = TIME.again; p.bubble = '아깝다! 한 번 더';
    if (!dropped) sound.play('empty');
  } else {
    p.state = 'out'; p.timer = TIME.card; p.bubble = '다음에 또 만나요'; sound.play('out');
  }
  render();
}

// 꼭대기에서 캡슐이 커지며 흔들리다 펑
function updatePop(s) {
  const p = s.player, c = p.cap;
  const k = 1 - p.timer / TIME.pop;                       // 0 → 1
  const scale = 1 + Math.min(k * 1.6, 1) * .9;
  const wob = Math.sin(game.t * 40) * .12 * k;
  c.mesh.scale.setScalar(scale);
  const x = s.claw.x + wob, y = CLAW.topY - CLAW.holdY - k * .6, z = s.claw.z + k * 1.8;
  caps.moveHeld(c, x, y, z);
  if (p.timer <= 0) {
    burst(stage.scene, c.mesh.position.clone(), p.isGift);
    sound.play('pop'); if (p.isGift) setTimeout(() => sound.play('gift'), 250);
    caps.remove(c); p.cap = null;
    caps.pour(1, .1);                                     // 하나 나간 만큼 위에서 채움
    p.state = 'done'; p.timer = TIME.card;
    if (p.isGift) { $('flash').classList.remove('on'); void $('flash').offsetWidth; $('flash').classList.add('on'); }
    render();
  }
}

// 그 자리 끝: 폰을 줄에서 빼고(카드 보다가 다시 줄 선 폰은 그대로) 다음 사람을 앉힌다
function finishSeat(s) {
  const p = s.player; if (!p) return;
  if (!p.id.startsWith('kb') && game.joins[p.id]?.after !== p.sid) { screenNet.kick(p.id); delete game.joins[p.id]; }
  if (p.cap) { caps.remove(p.cap); p.cap = null; }   // 펑 도중에 끝났으면 커진 캡슐 치우기
  s.player = null; s.claw.onDone = () => s.claw.dropHeld(); s.claw.disable(); s.claw.dropHeld(); s.claw.setColor(NEUTRAL);
  s.claw.auto = { x: laneX(s.i), z: -D / 2 };
  if (!players().length) game.demoTimer = 6;
  fillSeats();
}
function endAll() { for (const s of seats) finishSeat(s); }

// ---------- 대기 중 데모: 아무도 없을 때 집게가 혼자 해 보는데, 늘 놓친다
let demo = null;
function startDemo() {
  const s = seats[Math.floor(Math.random() * seats.length)], b = s.claw.bounds;
  demo = s;
  s.claw.auto = { x: b.x0 + Math.random() * (b.x1 - b.x0), z: -1.5 - Math.random() * (D - 3), done: () => {
    if (demo !== s) return;
    s.claw.grab(1);                                       // 잡아도 올라오다 꼭 떨어뜨림
    s.claw.onDone = () => { s.claw.dropHeld(); if (demo === s) demo = null; };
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
  if (!players().length) {
    if (!demo && (game.demoTimer -= dt) <= 0) { startDemo(); game.demoTimer = TIME.demoEvery; }
  }
  for (const s of players()) {
    const p = s.player;
    p.timer -= dt;
    if (p.state === 'count') { if (p.timer <= 0 && !s.claw.busy) startTry(s); }
    else if (p.state === 'play') {
      if (p.id.startsWith('kb')) Object.assign(s.claw.input, keyboardInput(s));
      else { const inp = game.inputs[p.id]; s.claw.input.dx = clamp1(inp?.dx); s.claw.input.dz = clamp1(inp?.dz); }
      if (p.timer <= 0) doGrab(s);
    }
    else if (p.state === 'again') { if (p.timer <= 0) startTry(s); }
    else if (p.state === 'pop') updatePop(s);
    else if (p.state === 'done' || p.state === 'out') { if (p.timer <= 0) finishSeat(s); }
  }
  for (const s of seats) {
    s.claw.update(dt);
    // 모터 소리: 움직일 때 웅, 내려가고 올라갈 때 더 높게. 대기 데모는 작게.
    const c = s.claw, mv = Math.min(Math.hypot(c.vx, c.vz) / CLAW.speed, 1);
    const lvl = c.state === 'down' ? .9 : c.state === 'up' ? 1 : mv * .8;
    s.motor.set(s.player ? lvl : lvl * .35, c.state === 'down' ? 1.25 : c.state === 'up' ? 1.45 : 1);
  }
  // 누가 하고 있으면 뽑기 곡, 아니면 연말 곡. 조작 시간이 8초 안 남으면 조금 빠르게.
  const ps = players();
  bgm(sound.opts.bgm, ps.length ? 'play' : 'warm', ps.some(s => s.player.state === 'play' && s.player.timer <= 8));
  caps.step(dt);
  stepConfetti(dt);
  if ((game.pubTimer -= dt) <= 0) { game.pubTimer = .25; publish(); }
}

// ---------- 글자 층
function popSeat(i) { const el = $('seats').children[i]; el?.classList.remove('pop'); void el?.offsetWidth; el?.classList.add('pop'); }

function render() {
  $('seats').innerHTML = seats.map(s => s.player
    ? `<div class="pill frost"><div class="dot" style="background:${s.color}">${s.i + 1}</div>${esc(s.player.name)}</div>`
    : `<div class="pill frost off"><div class="dot" style="background:#EFEAE1;color:#8F877F">${s.i + 1}</div>빈자리</div>`).join('');

  const busy = players().length > 0, free = seats.some(s => !s.player);
  $('join').classList.toggle('small', busy);
  const q = queueIds().length;
  $('joinTitle').textContent = !busy ? 'QR을 찍고 오늘의 질문을 뽑아 보세요' : free ? 'QR을 찍고 옆자리에서 같이 해요' : 'QR을 찍고 줄을 서요';
  $('joinSub').textContent = !busy ? '내 폰이 게임 패드가 돼요 · 기회는 두 번' : free ? '바로 들어올 수 있어요' : (q ? `줄 ${q}명 · 금방 차례가 와요` : '금방 차례가 와요');
  $('giftHint').textContent = gift.state.given ? '🎁 오늘의 기프티콘은 주인을 찾았어요' : '🎁 캡슐 중에 기프티콘 하나가 숨어 있어요';

  // 카드
  // 카드는 자리마다 제자리(1번 왼쪽, 2번 오른쪽): 둘이 동시에 떠도 겹치지 않는다
  const done = players().filter(s => s.player.state === 'done');
  const two = true;
  $('cards').innerHTML = done.map(s => {
    const p = s.player, cx = two ? (s.i === 0 ? 500 : 1420) : 960;
    const who = `<div class="who"><div class="dot" style="background:${s.color}">${s.i + 1}</div>${esc(withSubject(p.name))} 뽑은 ${p.isGift ? '캡슐' : '질문'}</div>`;
    const tapes = `<div class="tape" style="left:56px;background-color:#FFD34A;transform:rotate(-6deg)"></div><div class="tape" style="right:56px;background-color:#FF9B73;transform:rotate(5deg)"></div>`;
    if (p.isGift) return `<div class="card gift ${two ? 'two' : ''}" style="left:${cx}px">${tapes}${who}
      <div class="q"><span class="big">🎁</span><br>오늘 단 하나,<br>기프티콘 당첨!</div><div class="s">부스 스태프에게 폰 화면을 보여 주세요</div></div>`;
    const how = { photo: '📷 사진으로 답해요', voice: '🎙️ 목소리로 답해요' }[p.q.type];
    const ch = p.q.choices ? `<div class="ch">${p.q.choices.map(c => `<span>${c}</span>`).join('')}</div>` : how ? `<div class="how ${p.q.type}">${how}</div>` : '';
    return `<div class="card ${two ? 'two' : ''}" style="left:${cx}px">${tapes}${who}<div class="q">${p.q.text}</div>${p.q.note ? `<div class="note">${p.q.note}</div>` : ''}${ch}<div class="s">오늘 저녁, 가족에게 물어보세요</div></div>`;
  }).join('');
  // 카드가 이미 그려진 것은 다시 튀지 않게
  for (const el of $('cards').children) if (cardSeen.has(el.textContent)) el.style.animation = 'none'; else { cardSeen.add(el.textContent); setTimeout(() => sound.play('card'), 350); }
  if (!done.length) cardSeen.clear();
  renderAdmin();
}
const cardSeen = new Set();

// 집게를 따라다니는 이름표·남은 시간·말풍선 (매 프레임)
function renderFloat() {
  let html = '';
  for (const s of seats) {
    const p = s.player; if (!p || !s.claw.root.visible) continue;
    const [x, y] = stage.toScreen(s.claw.x, s.claw.y + .75, s.claw.z);
    const tries = Array.from({ length: TRIES }, (_, k) => `<span class="${k < p.tries ? 'used' : ''}"></span>`).join('');
    html += `<div class="tag frost" style="left:${x}px;top:${y}px;color:#3D3833"><div class="dot" style="background:${s.color}">${s.i + 1}</div>${esc(p.name)}<span class="tries" style="color:${s.color}">${tries}</span></div>`;
    if (p.state === 'play') {
      const [sx, sy] = stage.toScreen(s.claw.x + 1.05, s.claw.y + .1, s.claw.z);
      const sec = Math.ceil(p.timer);
      html += `<div class="sec ${sec <= 5 ? 'hurry' : ''}" style="left:${sx}px;top:${sy}px;border-color:${s.color};color:${s.color}">${sec}</div>`;
    }
    if (p.bubble) html += `<div class="bub" style="left:${x}px;top:${y - 52}px;color:${s.color};border-color:${s.color}">${p.bubble}</div>`;
    // 3·2·1: 그 자리 칸 가운데에 크게
    if (p.state === 'count') {
      const n = Math.ceil(p.timer), label = n > 0 ? String(n) : '';
      const [cx, cy] = stage.toScreen(laneX(s.i), 4.2, -D / 2);
      if (label) html += `<div class="cnt" style="left:${cx}px;top:${cy}px;color:${s.color}">${label}</div>`;
      if (label !== p.cnt) { if (label) sound.play('tick'); p.cnt = label; }
    }
  }
  $('float').innerHTML = html;
}

// ---------- 진행자 화면 (O 키)
function renderAdmin() {
  const el = $('admin'); if (el.hidden) return;
  const g = gift.state;
  el.innerHTML = `<h3>진행자</h3>
    자리 ${players().length}/2 · 줄 ${queueIds().length} · 방 <b>${ROOM}</b> · 연결 ${game.online ? '🟢' : '🔴'}${sound.ready ? '' : ' · <b style="color:#F2645A">소리 꺼짐: 화면을 한 번 클릭</b>'}<br>
    폰 주소: <span style="font-size:15px">${playURL}</span><br>
    기프티콘: <b>${g.given ? '나감 (' + new Date(g.at).toLocaleTimeString('ko-KR') + ')' : g.forceNext ? '다음 판에 나옴' : '아직'}</b> · 시간 ${g.start}~${g.end}<br>
    <button data-a="force">다음에 잡는 캡슐을 기프티콘으로</button><button data-a="giftReset">기프티콘 다시 (오늘 처음처럼)</button><br>
    소리: <button data-a="snd">${sound.opts.on ? '🔊 켜짐' : '🔇 꺼짐'}</button><button data-a="bgm">배경음악 ${sound.opts.bgm ? '켜짐' : '꺼짐'}</button><button data-a="vol-">－</button><b>${Math.round(sound.opts.vol * 10)}</b><button data-a="vol+">＋</button><br>
    음악 미리 듣기: ${[['warm', '연말 곡'], ['play', '뽑기 곡'], ['', '자동']].map(([m, t]) => `<button data-a="bgmp" data-m="${m}"${(bgmPreviewGet() || '') === m ? ' style="background:#3D3833;color:#fff"' : ''}>${t}</button>`).join('')}<br>
    <button data-a="end">모두 끝내기</button><button data-a="pour">캡슐 와르르</button><br>
    <span style="color:#736B63;font-size:16px"><kbd>1</kbd><kbd>2</kbd> 입장 · 1P <kbd>WASD</kbd>+<kbd>Space</kbd> · 2P <kbd>방향키</kbd>+<kbd>Enter</kbd> · <kbd>O</kbd> 닫기</span>`;
}
$('admin').addEventListener('click', e => {
  const a = e.target.dataset.a;
  if (a === 'force') gift.forceNext(true);
  if (a === 'giftReset') gift.reset();
  if (a === 'end') endAll();
  if (a === 'pour') caps.pour(12, 1.2);
  if (a === 'snd') sound.set('on', !sound.opts.on);
  if (a === 'bgm') sound.set('bgm', !sound.opts.bgm);
  if (a === 'bgmp') { bgmPreviewSet(e.target.dataset.m || null); if (!sound.opts.bgm) sound.set('bgm', true); }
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
  // 3·2·1 도중에 나간 폰은 자리 비우기 (시작한 뒤엔 끝까지 둔다: 화면이 꺼져도 TV는 계속)
  for (const s of seats) {
    const p = s.player;
    if (p && p.state === 'count' && !p.id.startsWith('kb') && !game.joins[p.id]) { s.player = null; s.claw.setColor(NEUTRAL); }
  }
  for (const id of queueIds()) {
    const s = seats.find(x => !x.player); if (!s) break;
    join(s.i, String(game.joins[id].name || '').slice(0, 8) || null, id);
  }
  render();
}
screenNet.onJoins(j => { game.joins = j; fillSeats(); });
screenNet.onInput(all => {
  game.inputs = all;
  for (const s of players()) {
    const p = s.player, inp = all[p.id];
    // 이 자리(sid)에서 새로 누른 GRAB만. 지난 자리·새로고침 전의 누름은 무시
    if (inp && inp.sid === p.sid && (inp.g || 0) > p.lastG) { p.lastG = inp.g; doGrab(s); }
  }
});
onConnection(ok => { game.online = ok; renderAdmin(); });

let lastPub = '';
function publish() {
  const state = {
    phase: phaseOf(),
    seats: seats.map(s => {
      const p = s.player; if (!p) return null;
      const r = p.state === 'done' ? (p.isGift ? { gift: true } : { text: p.q.text, choices: p.q.choices || null, type: p.q.type || null, note: p.q.note || null }) : null;
      return { id: p.id, sid: p.sid, name: p.name, color: s.color, n: s.i + 1, state: p.state, tries: p.tries, t: Math.max(0, Math.ceil(p.timer)), result: r };
    }),
    queue: queueIds(), given: !!gift.state.given,
  };
  const json = JSON.stringify(state);
  if (json !== lastPub) { lastPub = json; screenNet.publish(state).catch(e => console.warn('publish', e)); }
}

render();
requestAnimationFrame(frame);

// 시험용 손잡이 (콘솔에서 window.__grab)
window.__grab = { game, seats, caps, gift, join, doGrab, finishSeat, endAll, tick };

// ---------- 소리 켜기: 브라우저는 한 번 누르거나 키를 쳐야 소리를 낸다
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => sound.unlock());
