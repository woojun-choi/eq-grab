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
function noise(t, { dur = .1, vol = .3, freq = 2000, q = 1, type = 'bandpass', f2 }) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; fl.type = type; fl.frequency.setValueAtTime(freq, t); fl.Q.value = q;
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(sfxBus); s.start(t); s.stop(t + dur + .05);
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

// ---------- 배경 음악: 오르골 느낌의 짧은 반복 (직접 지은 4마디)
const MELODY = [ // [음, 길이(8분음표)]
  [76, 1], [79, 1], [81, 2], [79, 1], [76, 1], [74, 2],
  [72, 1], [74, 1], [76, 2], [79, 2], [74, 2],
  [76, 1], [79, 1], [81, 2], [84, 1], [81, 1], [79, 2],
  [76, 1], [74, 1], [72, 2], [72, 4],
];
const BASS = [48, 55, 52, 55, 45, 52, 48, 55, 41, 48, 45, 48, 43, 50, 48, 48];
let bgmTimer = null, bgmNext = 0, bgmStep = 0, bgmTempo = 1;
export function bgm(play, fast = false) {
  bgmTempo = fast ? .78 : 1;
  if (!play) { clearInterval(bgmTimer); bgmTimer = null; return; }
  if (bgmTimer) return;
  bgmTimer = setInterval(() => {
    if (!sound.ready) return;
    const eighth = .26 * bgmTempo;
    if (bgmNext < ctx.currentTime) bgmNext = ctx.currentTime + .05;
    while (bgmNext < ctx.currentTime + .4) {
      const total = MELODY.reduce((s, m) => s + m[1], 0);
      let pos = bgmStep % total, i = 0; while (pos >= MELODY[i][1]) { pos -= MELODY[i][1]; i++; }
      if (pos === 0) { const [n, len] = MELODY[i]; tone(bgmNext, { f: midi(n), dur: eighth * len * 1.6, vol: .5, bus: bgmBus }); tone(bgmNext, { f: midi(n) * 3, dur: eighth * .8, vol: .08, bus: bgmBus }); }
      if (bgmStep % 2 === 0) tone(bgmNext, { f: midi(BASS[(bgmStep / 2) % BASS.length]), dur: eighth * 2, vol: .35, type: 'triangle', bus: bgmBus });
      bgmStep++; bgmNext += eighth;
    }
  }, 100);
}
