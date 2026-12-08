// 자주 묻는 질문 은행(data/faq-bank.json): 글 주제에 맞는 질문 2~3개를 골라 글 끝 「자주 묻는 질문」 후보로 넣는다.
import fs from 'node:fs';
import path from 'node:path';
import { appDir } from './paths.mjs';

const FILE = path.join(appDir, 'data', 'faq-bank.json');
const FACTS = new Set(['general', 'academy', 'material']);

export function load(file = FILE) {
  return JSON.parse(fs.readFileSync(file, 'utf8')).items;
}

// 글 주제(제목·태그·주제 갈래)에 든 낱말과 질문 태그가 많이 겹치는 것부터 고른다. 겹치는 것이 모자라면 내신 기본 질문으로 채운다.
export function pick(text, n = 3, items = load()) {
  const s = String(text || '').normalize('NFC');
  const scored = items
    .map((it) => ({ it, score: it.tags.filter((t) => s.includes(t)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.it.id.localeCompare(b.it.id))
    .map((x) => x.it);
  const fallback = items.filter((it) => it.tags.includes('내신') && !scored.includes(it));
  return [...scored, ...fallback].slice(0, n);
}

// 지시문 한 덩어리. 학원 방식(academy)·수치(material) 항목은 정체성·재료에 근거가 있을 때만 쓰게 한다.
export function promptBlock(picked) {
  if (!picked.length) return '';
  return [
    '[자주 묻는 질문 후보] 글 끝 「## 자주 묻는 질문」 소제목 아래에 아래 후보 중 2~3개를 고릅니다.',
    '- 질문은 아래 문장을 그대로 씁니다(질문 끝에 물음표). 답은 2~3문장으로 짧게 씁니다.',
    '- 「학원 안내」 항목(fact=academy)은 [정체성] 에 그 방식이 적혀 있을 때만 씁니다. 없으면 고르지 않습니다.',
    '- 「수치」 항목(fact=material)은 [재료] 에 있는 값만 씁니다. 확인되지 않으면 쓰지 않습니다.',
    ...picked.map((it) => `- (${it.fact}) ${it.q} → ${it.a}`),
  ].join('\n');
}
