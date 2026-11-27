// 큰 화면 질문 카드 (2D·3D 시안 공통). 모양은 assets/ui.css
let el;
let timer;

function ensure() {
  if (el) return el;
  el = document.createElement('div');
  el.className = 'qcard';
  el.innerHTML = `
    <div class="qcard__box">
      <div class="qcard__head">
        <span class="qcard__capsule"></span>
        <span class="qcard__topic"></span>
        <span class="qcard__tmp">임시 질문</span>
      </div>
      <p class="qcard__text"></p>
      <div class="qcard__choices"></div>
      <p class="qcard__foot">오늘 저녁, 가족에게 물어보세요</p>
    </div>`;
  document.body.appendChild(el);
  return el;
}

export function showCard(kind, q, ms = 5500) {
  const e = ensure();
  e.style.setProperty('--topic', kind.color);
  e.classList.toggle('is-gold', kind.key === 'gold');
  e.querySelector('.qcard__topic').textContent = kind.label;
  e.querySelector('.qcard__text').textContent = q.text;
  e.querySelector('.qcard__tmp').hidden = !q.id.startsWith('tmp');
  const ch = e.querySelector('.qcard__choices');
  ch.innerHTML = '';
  if (q.choices) {
    ch.innerHTML = `<span>${q.choices[0]}</span><b>vs</b><span>${q.choices[1]}</span>`;
  }
  e.classList.remove('show');
  void e.offsetWidth; // 애니메이션 다시 시작
  e.classList.add('show');
  clearTimeout(timer);
  timer = setTimeout(() => e.classList.remove('show'), ms);
}

export function isCardOpen() {
  return el?.classList.contains('show');
}
