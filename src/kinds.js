import { CAPSULE_KINDS } from './config.js';

// 비율대로 정확한 개수를 만든 뒤 섞는다 (금색이 0개가 되는 일 없게)
export function makeKindList(n) {
  const total = CAPSULE_KINDS.reduce((s, k) => s + k.weight, 0);
  const list = [];
  for (const k of CAPSULE_KINDS) {
    const c = Math.max(1, Math.round((n * k.weight) / total));
    for (let i = 0; i < c; i++) list.push(k);
  }
  while (list.length > n) list.splice(list.findIndex((k) => k.key !== 'gold'), 1);
  while (list.length < n) list.push(CAPSULE_KINDS[list.length % 4]);
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
