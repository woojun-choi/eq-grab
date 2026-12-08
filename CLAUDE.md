# eq-grab

응답하라 앱의 전시용 질문 뽑기 체험물. 요구사항은 `docs/PRD.md`가 기준.

- 세션을 시작하면 `HANDOFF.md` 맨 위 항목을 먼저 읽고, 지금 상태와 남은 일을 사용자에게 두세 문장으로 말한 뒤 시작한다.
- 대화와 문서는 한국어. 쉬운 말로.
- 레퍼런스 재현판(github.com/yeon51422777-maker/lucky-grab)의 코드·에셋은 복사하지 않는다.
- 색·글꼴·캐릭터는 응답하라 저장소(issean99/eungdap)의 `app/design_ref/v0.11/` 디자인 키트를 따른다.

## 커밋 규칙

- 메시지는 영어 한 줄, `영역: 무엇을 했는지` 꼴. 예: `PRD v0.5: lock game rules`, `Wireframes: fewer, bigger capsules`, `Handoff: …`.
  - 영역 예: `PRD`, `Wireframes`, `Handoff`, `App`, `Questions`, `Docs`.
- 한 커밋에는 한 가지 일만. 필요하면 빈 줄 뒤에 본문으로 이유를 적는다.
- 비밀 키는 커밋하지 않는다. Firebase 웹 설정 값(apiKey 등)은 공개용이라 코드에 둬도 된다. 서비스 계정 키는 절대 넣지 않는다.
- 작업은 브랜치에서 하고, main에는 PR로 합친다. 푸시는 사용자가 요청할 때만.
- PR은 Claude가 알아서 main에 합쳐도 된다(사용자 승인, 2026-12-07). 합치는 방식은 merge commit(커밋 기록 유지). 합친 뒤 사용자에게 알린다.
- 세션을 마칠 때 `HANDOFF.md` 맨 위에 기록을 남기고 `Handoff: …` 커밋으로 올린다.
