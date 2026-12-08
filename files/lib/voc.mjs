// 학부모가 자주 묻는 말(상담에서 나온 질문의 패턴). 글의 후킹과 질문형 소제목에 표현을 살리는 용도다.
// 이름·연락처·성적은 저장하지 않는다.
import * as store from './store.mjs';

const FILE = '학부모질문.md';
export function sanitize(text) {
  return String(text || '')
    .replace(/\r/g, '')
    .replace(/0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}/g, '')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 60)
    .map((l) => l.slice(0, 160))
    .join('\n');
}
export const read = () => store.readText(FILE).trim();
export function save(text) {
  const t = sanitize(text);
  store.writeText(FILE, t ? t + '\n' : '');
  return t;
}
