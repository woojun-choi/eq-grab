// 질문: 주제별 덱을 섞어 순서대로 꺼낸다 (같은 날 같은 질문이 덜 겹치게, PRD 5-4)
let all = [];
const decks = {};

export async function loadQuestions() {
  all = await (await fetch('questions.json')).json();
}

export function drawQuestion(topic) {
  if (!decks[topic]?.length) {
    const list = all.filter((q) => q.topic === topic);
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    decks[topic] = list;
  }
  return decks[topic].pop() ?? { id: '-', topic, text: '질문을 준비 중이에요' };
}
