// 큰 화면 설정 값. 숫자는 여기서만 바꾼다. (PRD v0.6)

// 상자 안쪽 크기 (월드 단위). 앞 테두리 두께 FR.
export const BOX = { W: 16, H: 8.4, D: 7, FR: 0.6 };

// 캡슐: 반지름, 개수, 색(앱 키트를 화면용으로 맑게), 무늬
export const CAPSULE = {
  R: 0.6,
  COUNT: 150,
  COLORS: ['#FF9B73', '#FFD34A', '#6EC3F2', '#8CD46A'],
  KINDS: ['half', 'half', 'slice', 'band', 'dot', 'solid'],
};

// 자리 2개. 색은 집게 머리·이름표·폰 테두리.
export const SEATS = [
  { color: '#F2645A', keys: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', grab: 'Space', join: 'Digit1' } },
  { color: '#3F8EF0', keys: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', grab: 'Enter', join: 'Digit2' } },
];

// 시간 (초)
export const TIME = {
  join: 10,       // 첫 사람이 들어오면 모집
  count: 3,       // 3·2·1
  play: 30,       // 한 번의 기회에 조작 시간
  again: 2,       // "아깝다! 한 번 더" 보여 주는 시간
  pop: 1.6,       // 꼭대기에서 두구두구 → 펑까지
  card: 7,        // 마지막 카드가 머무는 시간
  demoEvery: 12,  // 대기 중 데모 뽑기 간격
};

// 기회와 놓침
export const TRIES = 2;
export const MISS_CHANCE = [0.3, 0];    // 잡은 뒤 올라가다 떨어뜨릴 확률 (첫 번째, 두 번째 기회)
// 마지막 기회는 꼭 잡힌다 (claw.grab의 sure). 첫 번째는 놓칠 수도 있다: 재미 요소.

// 집게
export const CLAW = {
  topY: 6.9,         // 머리 높이 (위에서 기다릴 때)
  speed: 4.2,        // 좌우·앞뒤 속도
  downSpeed: 4.5,
  upSpeed: 3.2,
  reach: 0.95,       // 집게 중심에서 이 거리 안의 캡슐만 잡힘
  tipOffset: 1.4,    // 머리에서 발끝까지
  holdY: .92,        // 잡은 캡슐 중심: 머리에서 이만큼 아래(발 세 개가 감싸는 자리)
};

// 기프티콘: 하루 딱 하나, 이 시간 안에 꼭 나온다
export const GIFT = { start: '12:00', end: '14:00', storageKey: 'eqgrab.gift' };

// 폰 ↔ 큰 화면 연결: Firebase Realtime Database (eq-grab 프로젝트, 앱과 별개).
// 웹용 설정 값이라 공개돼도 됨. 쓸 수 있는 범위는 DB 규칙(grab/ 아래만)이 막는다.
export const FIREBASE = {
  apiKey: 'AIzaSyCMx4CATm0grBYiAj_j0aVmahDFsRGq6gE',
  authDomain: 'eq-grab.firebaseapp.com',
  databaseURL: 'https://eq-grab-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'eq-grab',
  storageBucket: 'eq-grab.firebasestorage.app',
  messagingSenderId: '693210404278',
  appId: '1:693210404278:web:f83c5cb6252b11db931d17',
};

// 앱 받기 (폰에서 씀)
export const APP_LINKS = {
  ios: 'https://apps.apple.com/kr/app/id6840417142',
  android: 'https://eungdap-770f5.web.app',
};
