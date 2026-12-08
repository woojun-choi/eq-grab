// 무엇이 나올지 정하기: 질문 덱 + 하루 하나 기프티콘.
import { GIFT } from './config.js';

// ---------- 질문: 섞어서 순서대로 꺼낸다. 다 쓰면 다시 섞는다.
export async function loadDeck(url = './questions.json') {
  const all = await (await fetch(url)).json();
  let deck = [];
  const shuffle = () => { deck = all.slice(); for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; } };
  return {
    // 같은 판에서 이미 나온 id는 피한다
    next(avoid = []) {
      if (!deck.length) shuffle();
      let i = deck.findIndex(q => !avoid.includes(q.id));
      if (i < 0) i = 0;
      return deck.splice(i, 1)[0];
    },
  };
}

// ---------- 기프티콘: 하루 딱 하나, start~end 사이에 꼭 나온다.
// 캡슐에 미리 숨기지 않고, 잡은 순간 정한다.
const minutes = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
// 한국 시간 기준 날짜. (toISOString은 UTC라 아침 9시 전엔 전날로 나온다.)
const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function createGift({ start = GIFT.start, end = GIFT.end, key = GIFT.storageKey } = {}) {
  const load = () => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } };
  const save = s => localStorage.setItem(key, JSON.stringify(s));
  let s = load();
  // 날이 바뀌면 새로 시작. 창의 시각은 그대로 둔다. TV를 밤새 켜 둬도 다음 날 다시 하나가 나온다.
  const fresh = () => { s = { day: today(), given: false, forceNext: false, start: s.start ?? start, end: s.end ?? end }; save(s); };
  if (s.day !== today()) fresh();

  return {
    get state() { return { ...s }; },
    // 잡을 때마다 부른다. true면 이 캡슐이 기프티콘.
    roll(now = new Date()) {
      if (s.day !== today(now)) fresh();
      if (s.given) return false;
      if (s.forceNext) return true;
      const t = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
      const a = minutes(s.start), b = minutes(s.end);
      if (t < a) return false;
      if (t >= b - 1) return true;                       // 끝나기 1분 전부터는 무조건
      // 나오는 시각이 시간 창 안에 고르게 퍼지도록: 지난번 뽑기 뒤 흐른 시간 ÷ 남은 시간.
      // 이렇게 하면 사람이 많든 적든 "몇 시쯤 나올지"가 창 안에서 고르다.
      const from = Math.max(a, s.last ?? a);
      const p = (t - from) / Math.max(b - from, 1e-6);
      s.last = t; save(s);
      return Math.random() < p;
    },
    markGiven() { s.given = true; s.forceNext = false; s.at = new Date().toISOString(); save(s); },
    forceNext(on = true) { s.forceNext = on; save(s); },
    setWindow(a, b) { s.start = a; s.end = b; save(s); },
    reset() { s = { day: today(), given: false, forceNext: false, start, end }; save(s); },
  };
}
