// 소리: 파일 없이 Web Audio로 직접 만든다 (저작권 걱정 없음, 인터넷 필요 없음).
// 브라우저는 사람이 한 번 누르기 전엔 소리를 막는다 → unlock()을 첫 클릭·키에 건다.
const KEY = 'eqgrab.sound';
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();

let ctx = null, master = null, sfxBus = null, bgmBus = null;
const opts = { on: saved.on ?? true, bgm: saved.bgm ?? true, vol: saved.vol ?? .8 };
const save = () => localStorage.setItem(KEY, JSON.stringify(opts));

function init() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  // 아이폰: 'ambient' = 무음 스위치를 따르고, 듣던 음악도 끊지 않는다.
  try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch {}
  ctx = new AC();
  master = ctx.createGain(); master.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(master);
  sfxBus = ctx.createGain(); sfxBus.connect(comp);
  bgmBus = ctx.createGain(); bgmBus.gain.value = .16; bgmBus.connect(comp);
  apply();
  return ctx;
}
function apply() {
  if (!ctx) return;
  master.gain.setTargetAtTime(opts.on ? opts.vol : 0, ctx.currentTime, .05);
  bgmBus.gain.setTargetAtTime(opts.bgm ? .16 : 0, ctx.currentTime, .3);
}

export const sound = {
  get ready() { return !!ctx && ctx.state === 'running'; },
  get opts() { return { ...opts }; },
  unlock() { init(); if (ctx?.state === 'suspended') ctx.resume(); },
  set(k, v) { opts[k] = v; save(); apply(); },
  play(name, arg) { if (!this.ready || !opts.on) return; try { SFX[name]?.(ctx.currentTime, arg); } catch {} },
};

// ---------- 재료
const midi = n => 440 * 2 ** ((n - 69) / 12);
function tone(t, { f = 440, f2, type = 'sine', dur = .15, vol = .3, a = .005, bus = sfxBus, detune = 0 }) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a);
  g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + .05);
}
let noiseBuf = null;
function noise(t, { dur = .1, vol = .3, freq = 2000, q = 1, type = 'bandpass', f2, bus = sfxBus }) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; fl.type = type; fl.frequency.setValueAtTime(freq, t); fl.Q.value = q;
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(bus); s.start(t); s.stop(t + dur + .05);
}
// 맑은 실로폰 느낌
const bell = (t, n, vol = .22, dur = .5) => { tone(t, { f: midi(n), dur, vol, type: 'sine' }); tone(t, { f: midi(n) * 4, dur: dur * .3, vol: vol * .25, type: 'sine' }); };

// ---------- 효과음
const SFX = {
  join(t) { bell(t, 76); bell(t + .09, 83); },
  tick(t) { tone(t, { f: 880, dur: .12, vol: .25, type: 'triangle' }); },
  go(t) { [72, 76, 79, 84].forEach((n, i) => bell(t + i * .06, n, .2, .6)); },
  grab(t) { tone(t, { f: 520, f2: 260, dur: .18, vol: .2, type: 'square' }); },
  clack(t) { noise(t, { dur: .06, vol: .5, freq: 3200, q: 3 }); tone(t, { f: 180, dur: .07, vol: .25, type: 'triangle' }); },
  catch(t) { bell(t, 79, .18, .3); bell(t + .07, 84, .18, .4); },
  drop(t) { tone(t, { f: 392, f2: 370, dur: .28, vol: .2, type: 'triangle' }); tone(t + .3, { f: 349, f2: 330, dur: .28, vol: .2, type: 'triangle' }); tone(t + .6, { f: 311, f2: 220, dur: .6, vol: .22, type: 'triangle' }); },
  empty(t) { tone(t, { f: 330, f2: 247, dur: .35, vol: .18, type: 'triangle' }); },
  thud(t) { tone(t, { f: 140, f2: 60, dur: .18, vol: .35 }); noise(t, { dur: .08, vol: .15, freq: 600 }); },
  wobble(t) { for (let i = 0; i < 6; i++) tone(t + i * .2, { f: 600 + i * 90, dur: .08, vol: .1 + i * .02, type: 'triangle' }); },
  pop(t) { noise(t, { dur: .25, vol: .7, freq: 1800, f2: 300, q: .7, type: 'lowpass' }); tone(t, { f: 900, f2: 120, dur: .12, vol: .35 });
    [84, 88, 91, 96].forEach((n, i) => bell(t + .08 + i * .07, n, .14, .7)); },
  gift(t) { // 팡파레
    const seq = [[72, 0], [76, .12], [79, .24], [84, .36], [79, .6], [84, .72]];
    seq.forEach(([n, d]) => { tone(t + d, { f: midi(n), dur: .35, vol: .16, type: 'sawtooth' }); bell(t + d, n + 12, .14, .5); });
    [0, 4, 7, 12].forEach(k => tone(t + .9, { f: midi(72 + k), dur: 1.4, vol: .09, type: 'triangle' }));
  },
  out(t) { bell(t, 72, .15, .5); bell(t + .14, 67, .15, .7); },
  card(t) { noise(t, { dur: .18, vol: .2, freq: 4000, f2: 1500, q: .5 }); bell(t + .05, 88, .12, .4); },
};

// ---------- 모터 소리: 집게마다 하나. 움직이는 정도(0~1)와 상태로 높낮이를 바꾼다.
export function motor() {
  let o, g, lfo;
  return {
    set(level, pitch = 1) {
      if (!sound.ready) return;
      if (!o) {
        o = ctx.createOscillator(); o.type = 'sawtooth'; g = ctx.createGain(); g.gain.value = 0;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
        lfo = ctx.createOscillator(); lfo.frequency.value = 22; const lg = ctx.createGain(); lg.gain.value = 6; lfo.connect(lg); lg.connect(o.frequency);
        o.connect(lp); lp.connect(g); g.connect(sfxBus); o.start(); lfo.start();
      }
      o.frequency.setTargetAtTime(70 * pitch, ctx.currentTime, .05);
      g.gain.setTargetAtTime(Math.min(level, 1) * .07, ctx.currentTime, .06);
    },
  };
}

// ---------- 배경 음악: 직접 지은 두 곡 (기존 곡을 따라 하지 않음)
// warm: 기다릴 때. 연말 오르골 왈츠(3/4), 방울 소리, 약 1분.
// play: 누가 뽑는 중일 때. 통통 튀는 오락실 느낌(4/4).
// 상태가 바뀌면 두 곡을 천천히 엇갈려 바꾼다(크로스페이드).
// 음 표기: [음(MIDI), 길이(8분음표)], 음이 null이면 쉼.
const CH = { C: [60, 64, 67], Am: [57, 60, 64], F: [57, 60, 65], G: [55, 59, 62], Dm: [57, 62, 65], Em: [55, 59, 64], G7: [53, 59, 62] };
const ROOT = { C: 48, Am: 45, F: 41, G: 43, Dm: 50, Em: 52, G7: 43 };

// 오르골 한 음: 맑은 기본음 + 두 옥타브 위 반짝임
const mbox = (t, n, vol, bus, dur = 1.4) => {
  tone(t, { f: midi(n), dur, vol, type: 'sine', bus });
  tone(t, { f: midi(n) * 4, dur: dur * .22, vol: vol * .14, type: 'sine', bus });
  tone(t, { f: midi(n) * 2, dur: dur * .5, vol: vol * .1, type: 'sine', bus, detune: 4 });
};
const sleigh = (t, vol, bus) => { for (let k = 0; k < 3; k++) noise(t + k * .028, { dur: .09, vol: vol * (1 - k * .25), freq: 7500, q: 1.2, type: 'highpass', bus }); };

const WARM_A = [
  ['C', [[76, 2], [79, 2], [84, 2]]],
  ['Am', [[81, 3], [79, 1], [76, 2]]],
  ['F', [[77, 2], [81, 2], [84, 2]]],
  ['G', [[86, 4], [83, 2]]],
  ['C', [[84, 2], [79, 2], [76, 2]]],
  ['Am', [[81, 2], [84, 2], [88, 2]]],
  [['Dm', 'G'], [[86, 2], [84, 1], [83, 1], [81, 1], [83, 1]]],
  ['C', [[84, 6]]],
];
const WARM_A2 = [...WARM_A.slice(0, 6),
  [['Dm', 'G7'], [[77, 2], [76, 1], [74, 1], [71, 2]]],
  ['C', [[72, 4], [null, 2]]],
];
const WARM_B = [
  ['F', [[81, 3], [84, 1], [81, 2]]],
  ['G', [[79, 3], [83, 1], [86, 2]]],
  ['Em', [[88, 2], [86, 2], [83, 2]]],
  ['Am', [[84, 4], [81, 2]]],
  ['Dm', [[77, 2], [81, 2], [86, 2]]],
  ['G', [[86, 2], [84, 2], [83, 2]]],
  ['C', [[84, 2], [88, 2], [91, 2]]],
  ['G7', [[91, 4], [null, 2]]],
];
const WARM = {
  bar: 6, eighth: .33, bars: [...WARM_A, ...WARM_A2, ...WARM_B, ...WARM_A2],
  note(t, n, len, e, bus) { mbox(t, n, .42, bus, Math.max(1.1, len * e * 1.6)); },
  beat(t, pos, chord, bi, e, bus) {
    const c = CH[chord];
    if (pos === 0) { tone(t, { f: midi(ROOT[chord]), dur: e * 5, vol: .32, type: 'triangle', bus });
      c.forEach(n => tone(t, { f: midi(n), dur: e * 6.5, vol: .045, type: 'triangle', a: .25, bus })); }   // 은은한 바탕 화음
    if (pos === 2 || pos === 4) c.forEach((n, k) => mbox(t + k * .012, n + 12, .06, bus, .7));          // 쿵-짝-짝
    if (pos === 2 || pos === 4) sleigh(t, bi % 2 ? .05 : .035, bus);
  },
};

const PLAY_A = [
  ['C', [[79, 1], [76, 1], [79, 1], [84, 2], [79, 1], [76, 1], [79, 1]]],
  ['C', [[81, 1], [79, 1], [76, 1], [72, 2], [null, 1], [74, 1], [76, 1]]],
  ['F', [[77, 1], [81, 1], [84, 1], [81, 1], [77, 2], [81, 1], [84, 1]]],
  ['G', [[86, 2], [83, 1], [79, 1], [83, 2], [86, 2]]],
  ['Am', [[84, 1], [81, 1], [76, 1], [81, 1], [84, 2], [88, 2]]],
  ['F', [[86, 1], [84, 1], [81, 1], [77, 1], [81, 2], [84, 2]]],
  ['G', [[83, 1], [86, 1], [91, 2], [89, 1], [88, 1], [86, 1], [83, 1]]],
  ['G', [[86, 4], [null, 2], [83, 1], [86, 1]]],
];
const PLAY_B = [
  ['F', [[84, 1], [null, 1], [84, 1], [81, 1], [77, 2], [81, 2]]],
  ['G', [[83, 1], [null, 1], [83, 1], [86, 1], [91, 2], [86, 2]]],
  ['Em', [[88, 1], [86, 1], [83, 1], [79, 1], [83, 2], [76, 2]]],
  ['Am', [[81, 2], [84, 2], [88, 4]]],
  ['F', [[89, 1], [88, 1], [86, 1], [84, 1], [81, 2], [77, 2]]],
  ['G', [[79, 1], [83, 1], [86, 1], [89, 1], [88, 2], [86, 2]]],
  ['C', [[84, 2], [79, 1], [76, 1], [72, 2], [76, 1], [79, 1]]],
  ['C', [[84, 4], [null, 4]]],
];
const PLAY = {
  bar: 8, eighth: .23, bars: [...PLAY_A, ...PLAY_B],
  note(t, n, len, e, bus) {
    tone(t, { f: midi(n), dur: Math.min(len, 2) * e * .9, vol: .3, type: 'triangle', bus });
    tone(t, { f: midi(n), dur: e * .5, vol: .045, type: 'square', bus });                     // 오락실 느낌 살짝
  },
  beat(t, pos, chord, bi, e, bus) {
    const r = ROOT[chord];
    tone(t, { f: midi(pos % 2 ? r + 12 : r), dur: e * .8, vol: .3, type: 'triangle', bus });   // 통통 튀는 베이스
    if (pos % 4 === 0) tone(t, { f: 150, f2: 45, dur: .16, vol: .55, bus });                   // 쿵
    if (pos % 4 === 2) noise(t, { dur: .1, vol: .16, freq: 1900, q: .8, bus });                // 탁
    if (pos % 2 === 1) noise(t, { dur: .035, vol: .07, freq: 9000, q: 1, type: 'highpass', bus }); // 칫
    if (pos === 0 && bi % 4 === 0) sleigh(t, .04, bus);
  },
};

const SONGS = { warm: WARM, play: PLAY };
const lane = {};   // 곡마다: 소리 크기(gain), 다음 음 시각, 몇 번째 8분음표인지
let bgmTimer = null, bgmMode = 'warm', bgmPreview = null, bgmHurry = false;

function stepSong(key, L, until) {
  const S = SONGS[key], e = S.eighth * (key === 'play' && bgmHurry ? .86 : 1);
  const total = S.bars.length * S.bar;
  while (L.next < until) {
    const k = L.step % total, bi = Math.floor(k / S.bar), pos = k % S.bar;
    const [ch, mel] = S.bars[bi];
    const chord = Array.isArray(ch) ? ch[Math.min(ch.length - 1, Math.floor(pos / (S.bar / ch.length)))] : ch;
    let at = 0; for (const [n, len] of mel) { if (at === pos && n != null) S.note(L.next, n, len, e, L.gain); at += len; }
    S.beat(L.next, pos, chord, bi, e, L.gain);
    L.step++; L.next += e;
  }
}

// play: 배경음악 켬/끔. mode: 'warm'(대기) | 'play'(뽑는 중). hurry: 남은 시간이 얼마 없을 때 조금 빠르게.
export function bgm(play, mode = 'warm', hurry = false) {
  bgmMode = mode; bgmHurry = hurry;
  if (!play) { clearInterval(bgmTimer); bgmTimer = null; for (const L of Object.values(lane)) { L.on = false; L.gain.gain.setTargetAtTime(0, ctx.currentTime, .3); } return; }
  if (bgmTimer) return;
  bgmTimer = setInterval(() => {
    if (!sound.ready) return;
    const now = ctx.currentTime, want = bgmPreview || bgmMode;
    for (const key of Object.keys(SONGS)) {
      let L = lane[key];
      if (!L) { const g = ctx.createGain(); g.gain.value = 0; g.connect(bgmBus); L = lane[key] = { gain: g, next: 0, step: 0, on: false, off: 0 }; }
      const on = key === want;
      if (on && !L.on) { L.on = true; L.gain.gain.cancelScheduledValues(now); L.gain.gain.setTargetAtTime(1, now, .5);
        if (now - L.off > 4) { L.step = 0; L.next = now + .08; } }               // 한참 쉬었으면 처음부터
      if (!on && L.on) { L.on = false; L.off = now; L.gain.gain.cancelScheduledValues(now); L.gain.gain.setTargetAtTime(0, now, .6); }
      const live = L.on || now - L.off < 3.5;                                    // 줄어드는 동안은 계속 연주
      if (!live) continue;
      if (L.next < now) L.next = now + .05;
      stepSong(key, L, now + .4);
    }
  }, 100);
}
// 진행자 패널에서 곡 미리 듣기: 'warm' | 'play' | null(자동)
export function bgmPreviewSet(m) { bgmPreview = m; }
export const bgmPreviewGet = () => bgmPreview;
export const BGM_SONGS = SONGS;
