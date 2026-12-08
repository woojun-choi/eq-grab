// 폰: 입장 → 줄/자리 → 3·2·1 → 패드 → (놓침·한 번 더) → 질문 카드 / 기프티콘 → 다시 줄 서기
// 폰은 입력만 보내고, 화면은 큰 화면이 보내는 state를 따라 그린다.
import { ROOM, phoneId, phoneNet, onConnection } from './net.js';
import { APP_LINKS, TRIES } from './config.js';
import { withSubject, DEFAULT_NAME } from './text.js';
import { sound } from './sound.js';
import { preload3d, mountPad3d } from './pad3d.js';

const id = phoneId();
const app = document.getElementById('app');
// 확대 막기: 십자키·GRAB을 빨리 연달아 누르면 아이폰이 '두 번 탭 확대'로 알아듣는다.
// 손가락 두 개로 벌리는 확대(gesture)와 짧은 간격의 두 번째 탭을 막는다. (버튼은 pointerdown으로 받아서 영향 없음)
document.addEventListener('gesturestart', e => e.preventDefault(), { passive: false });
document.addEventListener('gesturechange', e => e.preventDefault(), { passive: false });
let lastTouchEnd = 0;
document.addEventListener('touchend', e => {
  const now = Date.now();
  if (now - lastTouchEnd < 350 && !e.target.closest('input,a')) e.preventDefault();
  lastTouchEnd = now;
}, { passive: false });
const band = document.getElementById('appband');
// 진동: 안드로이드는 vibrate. 아이폰은 웹 진동이 막혀 있어서, iOS 18 사파리의
// "스위치 체크박스를 누르면 톡 진동" 동작을 빌린다. 손가락으로 누르는 순간에만 울린다(GRAB·십자키·참여).
// 소리는 무음 모드를 따른다(전시장에서 갑자기 폰 소리가 나지 않게).
function iosTap() {
  const label = document.createElement('label'), input = document.createElement('input');
  input.type = 'checkbox'; input.setAttribute('switch', '');
  label.setAttribute('aria-hidden', 'true'); label.style.display = 'none';
  label.appendChild(input); document.body.appendChild(label);
  label.click(); label.remove();
}
const buzz = p => {
  try {
    if (navigator.vibrate) navigator.vibrate(p);
    else if (/iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) iosTap();
  } catch {}
};
const ping = (name, p) => { buzz(p); sound.play(name); };
for (const ev of ['pointerdown', 'touchend']) addEventListener(ev, () => sound.unlock(), { passive: true });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let st = null;                       // 큰 화면이 보낸 판 상태
let online = false;
let joined = sessionStorage.getItem('eqgrab.joined') === ROOM;
let myJoin = null;
let mine = null;                     // 이번에 받은 결과 {result | out, name, n, color, at}
// GRAB 누름: 누른 시각(ms)과 그때 내 자리 번호(sid)를 같이 보낸다.
// 큰 화면은 '이번 자리에서, 전보다 나중에 누른 것'만 GRAB으로 친다 → 새로고침·다시 참여해도 예전 누름이 따라오지 않는다.
let g = 0, gSid = null;
let name = localStorage.getItem('eqgrab.name') || '';
let lastKey = '', lastSeatState = '', lastT = null;
let skipSid = null;                   // 카드 보다가 다시 줄 선 경우: 끝난 그 자리(sid)는 무시

const ua = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = /Android/i.test(ua);
const inKakao = /KAKAOTALK/i.test(ua);
const appURL = isIOS ? APP_LINKS.ios : `${APP_LINKS.android}/?utm_source=exhibit`;

// ---------- 연결
onConnection(ok => { online = ok; draw(); });
phoneNet.onState(s => { st = s; draw(); });
phoneNet.onMyJoin(id, j => {
  const had = myJoin; myJoin = j;
  if (!j && had && joined) { joined = false; sessionStorage.removeItem('eqgrab.joined'); }  // 판이 끝나 큰 화면이 줄에서 뺌
  draw();
});
if (joined) phoneNet.join(id, name || DEFAULT_NAME);   // 새로고침해도 자리·줄 유지

async function doJoin() {
  const v = (document.getElementById('nm')?.value || '').trim().slice(0, 8);
  name = v; localStorage.setItem('eqgrab.name', v);
  mine = null; joined = true; sessionStorage.setItem('eqgrab.joined', ROOM);
  const seatNow = st?.seats?.find(s => s && s.id === id);
  skipSid = seatNow && ['done', 'out'].includes(seatNow.state) ? seatNow.sid : null;
  hideBand(); buzz(30);
  await phoneNet.join(id, v || DEFAULT_NAME, skipSid);
  draw();
}
function leave() { joined = false; sessionStorage.removeItem('eqgrab.joined'); phoneNet.leave(id); draw(); }

// ---------- 지금 보여 줄 화면 정하기
function current() {
  let seat = st?.seats?.find(s => s && s.id === id) || null;
  if (seat && skipSid === seat.sid && ['done', 'out'].includes(seat.state)) seat = null;
  if (seat) {
    if (seat.state === 'done' && seat.result) {
      if (!mine || mine.sid !== seat.sid) mine = { result: seat.result, name: seat.name, n: seat.n, color: seat.color, sid: seat.sid, at: new Date() };
      return { v: seat.result.gift ? 'gift' : 'card', seat };
    }
    if (seat.state === 'out') { if (!mine || mine.sid !== seat.sid) mine = { out: true, sid: seat.sid }; return { v: 'out', seat }; }
    if (seat.state === 'count') return { v: 'count', seat };
    return { v: { play: 'pad', grab: 'grab', pop: 'pop', again: 'again' }[seat.state] || 'grab', seat };
  }
  if (joined) return { v: 'queue' };
  if (mine) return { v: mine.out ? 'out' : mine.result.gift ? 'gift' : 'card' };
  return { v: 'enter' };
}

// ---------- 그리기
function draw() {
  const { v, seat } = current();
  const color = seat?.color || mine?.color || 'transparent';
  app.style.borderColor = seat ? color : 'transparent';

  // 진동: 자리 상태가 바뀔 때
  const ss = v + (seat?.state || '');
  if (ss !== lastSeatState) {
    if (v === 'count') ping('join', [40, 60, 40]);
    if (v === 'pad') ping('go', 60);
    if (v === 'pop') ping('catch', [30, 30, 30, 30, 30, 30, 200]);   // 잡았다! 두근두근
    if (v === 'again') ping('empty', [60, 60, 60]);
    if (v === 'out') ping('out', 200);
    if (v === 'card') ping('card', [30, 40, 140]);
    if (v === 'gift') ping('gift', [100, 60, 100, 60, 400]);
    lastSeatState = ss;
  }
  if (v === 'count' && seat.t !== lastT) { ping('tick', 40); lastT = seat.t; }
  // 게임 중 화면(3·2·1~펑)은 가로로 든 채로 보도록 가로 배치
  app.classList.toggle('play', ['count', 'pad', 'grab', 'again', 'pop'].includes(v));

  // 패드는 누르고 있는 중에 다시 그리면 안 되니 글자만 바꾼다
  // 카드·기프티콘은 한 번만 그린다(남은 시간이 1초마다 와도 다시 그리면 카드가 계속 새로 올라옴)
  const key = v === 'pad' ? `pad${seat.tries}`
    : v === 'card' || v === 'gift' ? `${v}|${mine?.sid}|${online}`
    : `${v}|${v === 'count' ? seat?.t : ''}|${st?.queue?.indexOf(id)}|${seat?.state}|${online}|${st?.seats?.filter(Boolean).length}`;
  if (key === lastKey) { if (v === 'pad') hud(seat); return; }
  lastKey = key;

  // 카드·기프티콘인데 폰이 아직 가로면 세로로 돌리라고 덮어 둔다 (CSS가 가로일 때만 보여 줌)
  const turnBack = `<div class="turnback"><span class="rot back">📱</span><h1>폰을 세로로 돌려 주세요</h1><p>질문 카드가 나왔어요</p></div>`;
  const top = `<div class="top">${logo(30)}<div>오늘의 질문 뽑기<small>가족에게 물어볼 질문 하나</small></div>
    ${online ? '' : '<span style="margin-left:auto;font-size:13px;color:#F2645A">연결 중…</span>'}</div>`;

  if (v === 'enter') {
    const wait = (st?.queue?.length || 0) + (st?.seats?.filter(Boolean).length || 0);
    app.innerHTML = `${top}<div class="mid"><div class="cap wobble"></div>
      <h1>폰이 게임 패드가 돼요</h1><p>캡슐을 집으면 TV에<br>오늘 저녁 가족에게 물어볼 질문이 떠요</p></div>
      <div class="col"><input id="nm" class="name" maxlength="8" placeholder="내 이름" value="${esc(name)}" autocomplete="off">
      <button class="btn" id="go">참여하기</button>
      ${wait ? `<div class="note">지금 ${wait}명이 하고 있거나 기다려요</div>` : ''}</div>`;
    document.getElementById('go').onclick = doJoin;
    document.getElementById('nm').onkeydown = e => { if (e.key === 'Enter') doJoin(); };
  } else if (v === 'queue') {
    const pos = (st?.queue?.indexOf(id) ?? -1) + 1;
    app.innerHTML = `${top}<div class="mid"><div class="cap wobble"></div>
      <h1>${pos ? `줄 ${pos}번째예요` : '곧 자리가 나요'}</h1><p>차례가 되면 진동이 울려요<br>그동안 TV에서 다른 가족을 응원해 주세요</p></div>
      <button class="btn sub" id="out">줄에서 나가기</button>`;
    document.getElementById('out').onclick = leave;
  } else if (v === 'count') {
    preload3d().catch(() => {});
    app.innerHTML = `${top}<div class="mid"><div class="side"><span class="dot" style="background:${seat.color}">${seat.n}</span><h1>${seat.n}번 집게예요</h1></div>
      <div class="big" style="color:${seat.color}">${seat.t || '시작!'}</div>
      <div class="side"><div class="rot">📱</div><p><b>폰을 가로로 들어 주세요</b></p></div></div>`;
  } else if (v === 'pad') {
    app.innerHTML = `<div class="hud"><span style="display:flex;align-items:center;gap:8px"><span class="dot" style="width:34px;height:34px;font-size:16px;background:${seat.color}">${seat.n}</span>${esc(seat.name)}
      <span class="tries" id="tries" style="color:${seat.color}"></span></span><span class="sec" id="sec"></span></div>
      <div class="pad" style="--c:${seat.color}"><div class="well"><div class="dpad" id="dpad">${crossSVG}</div></div>
      <div class="gwell"><button class="grab" id="grab"><span>GRAB</span></button></div></div>`;
    bindPad();
    pad3d = null; mountPad3d(app.querySelector('.pad'), seat.color).then(p => { pad3d = p; });
    hud(seat);
  } else if (v === 'grab') {
    app.innerHTML = `${top}<div class="mid"><div class="cap wobble" style="background:linear-gradient(180deg,#FFFDF6 0 48%,#A08E7D 48% 51%,${seat.color} 51%)"></div>
      <div class="side"><h1>집게가 움직여요…</h1><p>잡았을까? TV를 봐요</p></div></div>`;
  } else if (v === 'pop') {
    app.innerHTML = `${top}<div class="mid"><div class="cap pop" style="background:linear-gradient(180deg,#FFFDF6 0 48%,#A08E7D 48% 51%,${seat.color} 51%)"></div>
      <div class="side"><h1>펑! 잡았어요</h1><p>질문 카드가 곧 나와요</p>
      <div class="turn"><span class="rot back">📱</span><b>이제 폰을 세로로 돌려 주세요</b></div></div></div>`;
  } else if (v === 'again') {
    app.innerHTML = `${top}<div class="mid" style="flex-direction:column;gap:14px"><div class="big" style="font-size:64px;color:${seat.color}">아깝다!</div><h1>한 번 더 할 수 있어요</h1></div>`;
  } else if (v === 'out') {
    app.innerHTML = `${top}<div class="mid"><div class="big" style="font-size:64px">다음에 또!</div><h1>이번엔 놓쳤어요</h1><p>줄을 다시 서면 또 할 수 있어요</p></div>
      <div class="col"><button class="btn" id="again">다시 줄 서기</button></div><div class="spacer"></div>`;
    document.getElementById('again').onclick = doJoin;
    showBand();
  } else if (v === 'card') {
    const r = mine.result;
    const ch = r.choices ? `<div class="ch"><span>${esc(r.choices[0])}</span><em>vs</em><span>${esc(r.choices[1] ?? '')}</span></div>`
      : HOW[r.type] ? `<div class="how ${r.type}">${HOW[r.type]}</div>` : '';
    app.innerHTML = `${top}<div class="mid stage">
      <div class="slot"><div class="card paper"><div class="tape" style="left:22px;background-color:#FFD34A;transform:rotate(-7deg)"></div><div class="tape" style="right:22px;background-color:#FF9B73;transform:rotate(6deg)"></div>
        <span class="who"><i style="background:${mine.color}">${mine.n}</i>${esc(withSubject(mine.name))} 뽑은 질문</span>
        <div class="q">${esc(r.text)}</div>${r.note ? `<div class="note">${esc(r.note)}</div>` : ''}${ch}
        <div class="s">오늘 저녁, 가족에게 물어보세요</div></div></div></div>
      <div class="col acts"><button class="btn" id="share">${icon.share}가족 단톡방에 공유하기</button>
        <button class="btn sub" id="save">${icon.save}이미지 저장</button></div><div class="spacer"></div>${turnBack}`;
    document.getElementById('share').onclick = () => shareCard(r, mine);
    document.getElementById('save').onclick = () => saveCard(r, mine);
    showBand();
  } else if (v === 'gift') {
    const at = mine.at.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const bits = Array.from({ length: 26 }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${['#FFC21F', '#F2645A', '#3F8EF0', '#6CC28C', '#FF9B73'][i % 5]};animation-delay:${(i * .23) % 3}s;animation-duration:${2.6 + (i % 4) * .5}s"></i>`).join('');
    app.innerHTML = `${top}<div class="confetti" aria-hidden="true">${bits}</div><div class="mid stage">
      <div class="ticket"><div class="t-top"><div class="box"><span class="lid"></span><span class="body"></span><span class="bow"></span></div>
          <small>오늘 단 하나</small><div class="q">기프티콘 당첨!</div></div>
        <div class="t-cut"></div>
        <div class="t-bot"><b>부스 스태프에게 이 화면을 보여 주세요</b>
          <div class="live">당첨 <b>${at}</b></div></div></div></div>
      <div class="spacer"></div>${turnBack}`;
    showBand();
  }
}

// 답하는 방식 표시(사진·목소리 질문)
const HOW = { photo: '📷 사진으로 답해요', voice: '🎙️ 목소리로 답해요' };
const HOW_COL = { photo: ['#FFF1C7', '#9A6A00'], voice: ['#FFE3DE', '#D9443F'] };
const icon = {
  share: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5"/><path d="M5 12v6.5A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V12"/></svg>',
  save: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m0 0-4.5-4.5M12 15l4.5-4.5"/><path d="M4 19.5h16"/></svg>',
};


// ---------- 패드
function hud(seat) {
  const sec = document.getElementById('sec'), tr = document.getElementById('tries');
  if (sec) { sec.textContent = seat.t; sec.className = 'sec' + (seat.t <= 5 ? ' hurry' : ''); }
  if (tr) tr.innerHTML = Array.from({ length: TRIES }, (_, k) => `<span class="${k < seat.tries ? 'used' : ''}"></span>`).join('');
}
let dx = 0, dz = 0, pad3d = null;
const sideways = () => matchMedia('(orientation: portrait)').matches;
function send() { phoneNet.input(id, dx, dz, g, gSid); }
// 입체 십자키: 옆면(아래로 밀린 같은 모양) + 윗면 + 새긴 화살표
const crossSVG = (() => {
  const R = (y = 0, a = '') => `<rect x="33" y="${6 + y}" width="34" height="88" rx="10" ${a}/><rect x="6" y="${33 + y}" width="88" height="34" rx="10" ${a}/>`;
  const chev = d => `<path d="${d}" class="cv"/><path d="${d}" class="cvl" transform="translate(0 1.2)"/>`;
  return `<svg class="cross" viewBox="0 0 100 106" aria-hidden="true">
    <defs><linearGradient id="cTop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF9EE"/><stop offset="1" stop-color="#F3E4CC"/></linearGradient>
    <radialGradient id="cDim" cx=".5" cy=".4" r=".6"><stop offset="0" stop-color="#E9D6B8"/><stop offset="1" stop-color="#FBF2E2"/></radialGradient></defs>
    <g class="sd">${R(7, 'fill="#D9C19E" stroke="#8D7558" stroke-width="2.4"')}${R(7, 'fill="#D9C19E"')}</g>
    <g>${R(0, 'fill="none" stroke="#8D7558" stroke-width="2.4"')}${R(0, 'fill="url(#cTop)"')}</g>
    <circle cx="50" cy="50" r="10" fill="url(#cDim)"/>
    <g class="arw">${chev('M44 21 50 15 56 21')}${chev('M44 79 50 85 56 79')}${chev('M21 44 15 50 21 56')}${chev('M79 44 85 50 79 56')}</g>
    <g class="hl"><rect data-d="u" x="35.5" y="8.5" width="29" height="30" rx="8"/><rect data-d="d" x="35.5" y="61.5" width="29" height="30" rx="8"/>
    <rect data-d="l" x="8.5" y="35.5" width="30" height="29" rx="8"/><rect data-d="r" x="61.5" y="35.5" width="30" height="29" rx="8"/></g></svg>`;
})();
function bindPad() {
  const pad = document.getElementById('dpad'), cross = pad.firstElementChild, grab = document.getElementById('grab');
  // 패드 칸 안에서는 브라우저 동작(확대·스크롤)을 전부 끈다. 누르기는 pointer 이벤트로 이미 받았다.
  pad.closest('.pad').addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  const setDir = (nx, nz) => {
    if (nx === dx && nz === dz) return;
    dx = nx; dz = nz; buzz(12); send(); pad3d?.dir(dx, dz);
    cross.style.transform = `rotateX(${-dz * 16}deg) rotateY(${dx * 16}deg)`;
    pad.dataset.dir = (dz < 0 ? 'u' : dz > 0 ? 'd' : '') + (dx < 0 ? 'l' : dx > 0 ? 'r' : '');
  };
  const fromPointer = e => {
    const r = pad.getBoundingClientRect();
    let x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1;
    if (sideways()) [x, y] = [y, -x];                        // 화면을 90° 돌려 그린 중이면 손가락 방향도 돌린다
    if (Math.hypot(x, y) < .22) return setDir(0, 0);
    const a = Math.atan2(y, x), s = Math.PI / 8;              // 8방향
    setDir(Math.abs(a) < 3 * s ? 1 : Math.abs(a) > 5 * s ? -1 : 0, a > s && a < 7 * s ? 1 : a < -s && a > -7 * s ? -1 : 0);
  };
  pad.onpointerdown = e => { pad.setPointerCapture(e.pointerId); fromPointer(e); };
  pad.onpointermove = e => { if (pad.hasPointerCapture(e.pointerId)) fromPointer(e); };
  pad.onpointerup = pad.onpointercancel = () => setDir(0, 0);
  grab.onpointerdown = e => {
    e.preventDefault(); grab.classList.add('down'); pad3d?.press(true);
    g = Date.now(); gSid = current().seat?.sid ?? null; dx = dz = 0; ping('grab', 90); send();
  };
  grab.onpointerup = grab.onpointercancel = () => { grab.classList.remove('down'); pad3d?.press(false); };
}

// ---------- 앱 받기 띠
function showBand() {
  if (band.dataset.closed === '1') return;
  const steps = isIOS ? '' : `<div class="how">${inKakao ? '먼저 오른쪽 아래 <b>⋯</b> → <b>다른 브라우저로 열기</b>. ' : ''}
    응답하라가 열리면 크롬은 <b>⋮ → 홈 화면에 추가</b>, 삼성 인터넷은 <b>≡ → 페이지 추가 → 홈 화면</b></div>`;
  band.innerHTML = `<button class="x" aria-label="닫기">×</button><div class="row">${logo(48, 'icon')}
    <div><b>응답하라</b><p>매일 가족에게 질문 하나, 다 같이 답하면 열려요</p></div>
    <a class="get" href="${appURL}" target="_blank" rel="noopener">${isIOS ? '앱 받기' : isAndroid ? '홈 화면에 추가' : '앱 받기'}</a></div>${steps}`;
  band.hidden = false;
  band.querySelector('.x').onclick = () => { band.dataset.closed = '1'; hideBand(); };
  requestAnimationFrame(() => document.documentElement.style.setProperty('--band', band.offsetHeight + 16 + 'px'));
}
function hideBand() { band.hidden = true; document.documentElement.style.setProperty('--band', '0px'); }

// ---------- 카드 이미지 (세로 1080×1350, 단톡방용)
function logo(size, cls = '') {
  return `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 560 560"><rect width="560" height="560" rx="124" fill="#FFF5EA"/><path d="M280 105 455 238V405H235L158 470V405H105V238ZM368 133H392V200H368Z" fill="#FF5A55" stroke="#FF5A55" stroke-width="20" stroke-linejoin="round"/><path d="M280 368C246 342 211 320 211 291 211 268 228 255 246 255 262 255 274 264 280 276 286 264 298 255 314 255 332 255 349 268 349 291 349 320 314 342 280 368Z" fill="#FFF5EA"/></svg>`;
}
function wrap(ctx, text, maxW) {
  const lines = []; let line = '';
  for (const word of text.split(' ')) {
    const tryLine = line ? line + ' ' + word : word;
    if (ctx.measureText(tryLine).width <= maxW) { line = tryLine; continue; }
    if (line) lines.push(line);
    line = '';
    for (const ch of word) { if (ctx.measureText(line + ch).width > maxW) { lines.push(line); line = ch; } else line += ch; }
  }
  if (line) lines.push(line);
  return lines;
}
async function cardBlob(r, m) {
  // 글꼴 파일이 글자 조각으로 나뉘어 있어서, 카드에 쓸 글자를 미리 불러 둔다.
  const all = `오늘의 질문 0123456789. ${withSubject(m.name)} 뽑은 질문 ${r.text} ${(r.choices || []).join(' vs ')} ${HOW[r.type] || ''} ${r.note || ''} 응답하라 매일 가족에게 질문 하나, 다 같이 답하면 열려요`;
  await Promise.all([
    document.fonts.load(`800 76px 'Pretendard Variable'`, all),
    document.fonts.load(`700 46px Gaegu`, '오늘 저녁, 가족에게 물어보세요'),
  ]).catch(() => {});
  await document.fonts.ready;
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  const F = `'Pretendard Variable', Pretendard, sans-serif`, G = `Gaegu, cursive`;
  // 바탕: 따뜻한 종이 + 아주 옅은 점무늬
  x.fillStyle = '#F4EFE6'; x.fillRect(0, 0, W, H);
  x.fillStyle = 'rgba(160,142,125,.13)';
  for (let yy = 30; yy < H; yy += 40) for (let xx = 30 + (yy / 40 % 2) * 20; xx < W; xx += 40) { x.beginPath(); x.arc(xx, yy, 2.2, 0, 7); x.fill(); }
  // 머리: 로고 + 오늘의 질문 + 날짜
  const img = new Image(); img.src = 'data:image/svg+xml,' + encodeURIComponent(logo(48).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));
  await img.decode().catch(() => {});
  x.drawImage(img, 80, 66, 68, 68);
  x.textBaseline = 'middle'; x.fillStyle = '#3D3833'; x.font = `800 42px ${F}`; x.fillText('오늘의 질문', 166, 100);
  const d = new Date(); x.textAlign = 'right'; x.font = `700 30px ${F}`; x.fillStyle = '#8F877F';
  x.fillText(`${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}`, W - 80, 100);
  // 카드(살짝 기울인 종이 쪽지)
  // 긴 질문은 글자를 줄여 카드가 아래 띠를 덮지 않게
  let qs = 80; x.font = `800 ${qs}px ${F}`;
  let lines = wrap(x, r.text, W - 180 - 160);
  if (lines.length > 3) { qs = 62; x.font = `800 ${qs}px ${F}`; lines = wrap(x, r.text, W - 180 - 140); }
  lines = lines.slice(0, 5);
  const lh = qs * 1.32, cx0 = 90, cw = W - 180, nh = r.note ? 70 : 0, chh = 400 + lines.length * lh + nh + (r.choices || HOW[r.type] ? 130 : 0);
  const cy0 = 170 + Math.max(30, (1050 - 170 - chh) / 2);
  x.save(); x.translate(W / 2, cy0 + chh / 2); x.rotate(-.018); x.translate(-W / 2, -(cy0 + chh / 2));
  x.save(); x.shadowColor = 'rgba(61,56,51,.16)'; x.shadowBlur = 60; x.shadowOffsetY = 28;
  const pg = x.createLinearGradient(0, cy0, 0, cy0 + chh); pg.addColorStop(0, '#FFFEF9'); pg.addColorStop(1, '#FBF5E9');
  x.fillStyle = pg; x.beginPath(); x.roundRect(cx0, cy0, cw, chh, 48); x.fill(); x.restore();
  x.strokeStyle = 'rgba(160,142,125,.25)'; x.lineWidth = 3; x.beginPath(); x.roundRect(cx0, cy0, cw, chh, 48); x.stroke();
  const tape = (tx, rot, col) => { x.save(); x.translate(tx, cy0); x.rotate(rot); x.globalAlpha = .88; x.fillStyle = col; x.beginPath(); x.roundRect(-95, -26, 190, 52, 6); x.fill();
    x.globalAlpha = .3; x.fillStyle = '#fff'; for (let k = -95; k < 95; k += 28) { x.beginPath(); x.moveTo(k, 26); x.lineTo(k + 14, 26); x.lineTo(k + 40, -26); x.lineTo(k + 26, -26); x.fill(); } x.restore(); };
  tape(cx0 + 150, -.12, '#FFD34A'); tape(cx0 + cw - 150, .1, '#FF9B73');
  // 뽑은 사람 칩(자리 색 번호)
  x.textAlign = 'left'; x.font = `800 32px ${F}`;
  const who = `${withSubject(m.name)} 뽑은 질문`, ww = x.measureText(who).width, chipW = ww + 110, chipX = W / 2 - chipW / 2, chipY = cy0 + 96;
  x.fillStyle = '#F3EEE5'; x.beginPath(); x.roundRect(chipX, chipY - 32, chipW, 64, 32); x.fill();
  x.fillStyle = m.color; x.beginPath(); x.arc(chipX + 38, chipY, 22, 0, 7); x.fill();
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = `800 26px ${F}`; x.fillText(String(m.n), chipX + 38, chipY + 1);
  x.fillStyle = '#3D3833'; x.textAlign = 'left'; x.font = `800 32px ${F}`; x.fillText(who, chipX + 76, chipY + 1);
  // 질문
  x.textAlign = 'center'; x.font = `800 ${qs}px ${F}`; x.fillStyle = '#3D3833';
  const y0 = cy0 + 200 + lh / 2;
  lines.forEach((l, i) => x.fillText(l, W / 2, y0 + i * lh));
  if (r.note) { x.font = `700 38px ${F}`; x.fillStyle = '#8F877F'; x.fillText(r.note, W / 2, y0 + lines.length * lh + 6); }
  if (r.choices) {
    x.font = `800 40px ${F}`;
    const [a, b] = r.choices, aw = x.measureText(a).width + 64, bw = x.measureText(b ?? '').width + 64, gap = 90, cy = y0 + lines.length * lh + nh + 30;
    const ax = W / 2 - gap / 2 - aw, bx = W / 2 + gap / 2;
    [[a, ax, aw], [b, bx, bw]].forEach(([t, px, pw]) => { x.fillStyle = '#E5DCCD'; x.beginPath(); x.roundRect(px, cy - 36, pw, 80, 24); x.fill();
      x.fillStyle = '#F3EEE5'; x.beginPath(); x.roundRect(px, cy - 40, pw, 76, 24); x.fill(); x.fillStyle = '#3D3833'; x.fillText(t ?? '', px + pw / 2, cy - 1); });
    x.font = `800 28px ${F}`; x.fillStyle = '#B4ABA0'; x.fillText('vs', W / 2, cy);
  } else if (HOW[r.type]) {
    const [bg, fg] = HOW_COL[r.type], t = HOW[r.type], cy = y0 + lines.length * lh + nh + 30;
    x.font = `800 40px ${F}`; const pw = x.measureText(t).width + 72;
    x.fillStyle = bg; x.beginPath(); x.roundRect(W / 2 - pw / 2, cy - 40, pw, 80, 40); x.fill();
    x.fillStyle = fg; x.fillText(t, W / 2, cy);
  }
  // 점선 + 손글씨
  x.setLineDash([12, 12]); x.strokeStyle = '#E5DCCD'; x.lineWidth = 3; x.beginPath(); x.moveTo(cx0 + 80, cy0 + chh - 130); x.lineTo(cx0 + cw - 80, cy0 + chh - 130); x.stroke(); x.setLineDash([]);
  x.font = `700 48px ${G}`; x.fillStyle = '#736B63'; x.fillText('오늘 저녁, 가족에게 물어보세요', W / 2, cy0 + chh - 66);
  x.restore();
  // 아래: 앱 받기 띠(어두운 판 + QR)
  const by = 1090, bh = 200;
  x.fillStyle = '#3D3833'; x.beginPath(); x.roundRect(80, by, W - 160, bh, 40); x.fill();
  // 앱 아이콘(QR 대신): 큼직하게 + 이름 + 한 줄 소개
  const ic = 150, ix = 125, iy = by + 25;
  x.save(); x.shadowColor = 'rgba(0,0,0,.25)'; x.shadowBlur = 16; x.shadowOffsetY = 6; x.drawImage(img, ix, iy, ic, ic); x.restore();
  x.textAlign = 'left'; x.fillStyle = '#FFFDF6'; x.font = `800 48px ${F}`; x.fillText('응답하라', ix + ic + 44, by + 58);   // 글 묶음 가운데를 아이콘 가운데(by+100)에 맞춤
  x.font = `600 30px ${F}`; x.fillStyle = '#D9D2C6';
  x.fillText('매일 가족에게 질문 하나,', ix + ic + 44, by + 114); x.fillText('다 같이 답하면 열려요', ix + ic + 44, by + 152);
  return new Promise(res => c.toBlob(res, 'image/png'));
}
// 단톡방으로: 질문 그림 + 응답하라 설치 링크(기기에 맞는 스토어로 보내 주는 주소). 질문 글은 그림에 있으니 따로 안 보낸다.
const installURL = new URL('play.html?go=app', location.href).href.split('#')[0];
async function shareCard(r, m) {
  const blob = await cardBlob(r, m);
  const file = new File([blob], '오늘의질문.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], text: `응답하라 앱 받기 ${installURL}` }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  download(blob);
  const copied = await navigator.clipboard?.writeText(installURL).then(() => true, () => false);
  alert(copied ? '이미지를 저장하고 앱 설치 링크를 복사했어요. 가족 단톡방에 이미지와 링크를 같이 보내 주세요!'
    : '이미지를 저장했어요. 사진첩에서 가족 단톡방에 보내 주세요!');
}
async function saveCard(r, m) { download(await cardBlob(r, m)); }
function download(blob) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = '오늘의질문.png';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

draw();
window.__play = { id, get st() { return st; }, cardBlob };
