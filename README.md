# eq-grab — 응답하라 질문 뽑기

[응답하라](https://eungdap-770f5.web.app) 전시 부스용 체험물.
큰 화면에 동그란 캡슐이 가득 든 뽑기 기계를 띄우고, 관람객은 QR로 자기 폰을 게임 패드로 써서 캡슐 하나를 집습니다.
캡슐을 열면 **오늘 저녁 가족에게 물어볼 질문**이 들어 있어요.

- 기획·요구사항: [docs/PRD.md](docs/PRD.md)
- 자료조사(레퍼런스: 기아 Lucky Grab, 아이엠파인): [docs/기획.md](docs/기획.md)

## 지금 상태

기획 단계예요. v0.3 때 만든 3D·2D 시안은 색이 칙칙해서 폐기했고(git `177a126`에 남아 있음), **PRD v0.4**로 방향을 다시 잡았고, 11/29 문답으로 판 규칙까지 정해 **v0.5로 기획을 확정**했어요: 3D, 선명한 색, 화면 가로를 꽉 채운 기계(지붕 없음), 뒤판은 반투명 아크릴 너머 따뜻한 마당, Lucky Grab처럼 모든 순간에 움직임·소리·진동.

남아 있는 파일: `docs/`(기획), `questions.json`(임시 질문 27개, `tmp-` 번호 — 사용자가 새로 써 주면 이 파일만 바꿈).

실시간 연결은 Firebase Realtime Database(별도 프로젝트 `eq-grab`, `grab/{room}/` 아래만), 배포는 GitHub Pages 예정.

- 큰 화면: `screen.html?room=booth` · 폰: `play.html?room=booth` (TV의 QR)
- 로컬 시험: `python -m http.server 8123` → `http://localhost:8123/screen.html`
