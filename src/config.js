// 기계 크기·색·속도 같은 숫자를 한곳에 모아 둔다. 단위는 대략 미터.

export const COLORS = {
  outline: '#A08E7D', // 키트 기본 갈색 선
  cream: '#FFFDF6',
  ink: '#3D3833',
  inkSoft: '#5E5750',
  wall: '#F4E7D4',
  wood: '#D7B48C',
  woodDark: '#B38D78',
  roof: '#C8775A',
};

// 캡슐 색 = 질문 주제 (PRD 5-4). weight는 기계 안 비율.
export const CAPSULE_KINDS = [
  { key: 'memory', label: '추억 · 어린 시절', color: '#EBA88F', weight: 25 },
  { key: 'daily', label: '일상 · 음식', color: '#F6CF6E', weight: 25 },
  { key: 'heart', label: '마음 · 고마움', color: '#A9CBE3', weight: 25 },
  { key: 'fun', label: '재미 · 갈림길', color: '#97B488', weight: 22 },
  { key: 'gold', label: '특별한 질문', color: '#E2B33F', weight: 3 },
];

export const MACHINE = {
  halfW: 2.0, // 안쪽 x: -2 ~ 2
  backZ: -1.3,
  frontZ: 1.3,
  glassH: 3.3, // 바닥(0)부터 유리 위까지
  barrierZ: 0.7, // 캡슐 더미와 출구 띠를 나누는 낮은 유리 벽
  barrierH: 1.2, // 더미보다 높아야 캡슐이 출구로 저절로 넘어가지 않는다
  baseH: 1.4, // 바닥 아래 받침대 높이
};

// 출구 구멍 (D2에서 집게마다 하나씩으로 바뀜)
export const EXIT = { x: 1.35, z: 1.0, w: 0.72 };

export const CAPSULE = { r: 0.22, count: 115 };

export const CLAW = {
  topY: 2.75, // 집게 머리가 다니는 높이
  speed: 1.7, // 좌우·앞뒤
  downSpeed: 1.9,
  upSpeed: 1.5,
  grabRadius: 0.34, // 집게 중심에서 이 거리 안이면 잡힌다 (PRD 5-4 "조금만 맞추면")
  minX: -1.75,
  maxX: 1.75,
  minZ: -1.05,
  maxZ: 1.05,
};
