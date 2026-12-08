// 이름 뒤 조사: "지민이", "서아가". 한글이 아니면 "(이)가".
export function withSubject(name) {
  const last = String(name).trim().slice(-1);
  const code = last.charCodeAt(0) - 0xAC00;
  if (code < 0 || code > 11171) return `${name}(이)가`;
  return code % 28 ? `${name}이` : `${name}가`;
}

export const DEFAULT_NAME = '손님';
