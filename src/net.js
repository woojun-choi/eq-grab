// 폰 ↔ 큰 화면 연결 (Firebase Realtime Database). 큰 화면이 게임 상태의 주인.
// grab/{room}/joins/{id}  폰: 줄 서기 {name, at}. 연결이 끊기면 저절로 지워짐.
// grab/{room}/input/{id}  폰: 패드 {dx, dz, g}  (g는 GRAB 누른 횟수)
// grab/{room}/state       큰 화면: 판 상태 (자리·줄·남은 시간·결과)
import { initializeApp, getDatabase, ref, set, remove, onValue, onDisconnect, serverTimestamp } from '../vendor/firebase.js';
import { FIREBASE } from './config.js';

export const ROOM = (new URLSearchParams(location.search).get('room') || 'booth').replace(/[^a-z0-9-]/gi, '').slice(0, 20) || 'booth';

const db = getDatabase(initializeApp(FIREBASE));
const path = p => ref(db, `grab/${ROOM}/${p}`);

// 연결 상태 (true/false)
export function onConnection(cb) { onValue(ref(db, '.info/connected'), s => cb(!!s.val())); }

// ---------- 큰 화면
export const screenNet = {
  onJoins(cb) { onValue(path('joins'), s => cb(s.val() || {})); },
  onInput(cb) { onValue(path('input'), s => cb(s.val() || {})); },
  publish(state) { return set(path('state'), state); },
  kick(id) { remove(path(`joins/${id}`)); remove(path(`input/${id}`)); },
};

// ---------- 폰
export function phoneId() {
  let id = localStorage.getItem('eqgrab.id');
  if (!id) { id = Math.random().toString(36).slice(2, 10); localStorage.setItem('eqgrab.id', id); }
  return id;
}
export const phoneNet = {
  // after: 카드를 보다가 다시 줄 선 경우 그 판 번호 (큰 화면이 판 끝에 줄에서 빼지 않게)
  async join(id, name, after = null) {
    await onDisconnect(path(`joins/${id}`)).remove();
    await onDisconnect(path(`input/${id}`)).remove();
    await set(path(`joins/${id}`), { name: name.slice(0, 8), at: serverTimestamp(), after });
  },
  leave(id) { remove(path(`joins/${id}`)); remove(path(`input/${id}`)); },
  input(id, dx, dz, g, sid = null) { return set(path(`input/${id}`), { dx, dz, g, sid }); },
  onState(cb) { onValue(path('state'), s => cb(s.val())); },
  onMyJoin(id, cb) { onValue(path(`joins/${id}`), s => cb(s.val())); },
};
