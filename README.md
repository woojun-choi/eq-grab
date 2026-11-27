# eq-grab — 응답하라 질문 뽑기

[응답하라](https://eungdap-770f5.web.app) 전시 부스용 체험물.
큰 화면에 동그란 캡슐이 가득 든 뽑기 기계를 띄우고, 관람객은 QR로 자기 폰을 게임 패드로 써서 캡슐 하나를 집습니다.
캡슐을 열면 **오늘 저녁 가족에게 물어볼 질문**이 들어 있어요.

- 기획·요구사항: [docs/PRD.md](docs/PRD.md)
- 자료조사(레퍼런스: 기아 Lucky Grab, 아이엠파인): [docs/기획.md](docs/기획.md)

## 돌려 보기

```bash
python3 -m http.server 8123
```

브라우저에서 `http://localhost:8123/` → **시안 비교 페이지**(3D·2D 나란히). 각각 따로 보려면 `screen.html`(3D, 방향키/WASD + Space), `screen2d.html`(2D, ←→ + Space).
라이브러리(Three.js, Rapier)와 글꼴은 지금 CDN에서 받음 — 인터넷이 필요함 (D8에 로컬로 옮길 예정).

## 구성

| 파일 | 하는 일 |
| --- | --- |
| `screen.html` + `src/` | 큰 화면 — Three.js 3D 기계 + Rapier 물리, 게임 상태의 주인 (`config.js` 숫자 · `machine.js` 기계 · `capsules.js` 캡슐 · `claw.js` 집게 · `screen.js` 묶기) |
| `play.html` | 관람객 폰 — 가로 패드(십자키 + GRAB), 캡슐 열기, 질문 카드 |
| `questions.json` | 전시용 질문 — **지금은 임시 질문 27개**(`tmp-` 번호). 사용자가 새로 써 주면 이 파일만 바꿈 |
| `index.html` | 3D·2D 시안 비교 페이지 |
| `screen2d.html` + `src/screen2d.js` | 2D 시안 (Canvas 2D + Rapier 2D, 좌우만) |
| `assets/` | Google Flow로 만든 그림·텍스처 (PRD 8장) |

실시간 연결은 Supabase Realtime 채널(`grab:{room}`, 테이블 없음), 배포는 GitHub Pages. 진행자 메뉴는 `screen.html` 안에 숨겨 둠.
