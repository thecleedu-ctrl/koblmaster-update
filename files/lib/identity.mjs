import fs from 'node:fs';
import path from 'node:path';
import { appDir, edition } from './paths.mjs';
import * as store from './store.mjs';
import * as engine from './engine.mjs';

const ID = '정체성.md';
const SEO = 'SEO.md';

export function editionDir() {
  return path.join(appDir, 'editions', edition().edition === 'academy' ? 'academy' : 'distribution');
}
// 처음 켤 때 판에 든 문서와 설정을 자료 폴더에 깐다. 이미 있으면 건드리지 않는다.
export function ensure() {
  const d = editionDir();
  for (const [from, to] of [['정체성.md', ID], ['SEO.md', SEO], ['참고_작성절차.md', '참고_작성절차.md']]) {
    const src = path.join(d, from);
    if (!store.exists(to) && fs.existsSync(src)) store.writeText(to, fs.readFileSync(src, 'utf8'));
  }
  if (!store.exists(store.SETTINGS)) {
    const src = path.join(d, 'settings.json');
    store.writeJson(store.SETTINGS, { ...store.defaultSettings(), ...(fs.existsSync(src) ? JSON.parse(fs.readFileSync(src, 'utf8')) : {}) });
  }
}
export const text = () => store.readText(ID);
export const seo = () => store.readText(SEO);
export const save = (t) => store.writeText(ID, t);
export function ready() {
  const s = store.settings();
  return Boolean(s.academy && text().trim() && !/\{\{/.test(text()));
}
export function bannedWords() {
  return (store.settings().banned || []).map((w) => String(w).trim()).filter(Boolean);
}
export function schoolNames() {
  const s = store.settings().schools;
  return [...s.high, ...s.middle, ...s.elementary].filter(Boolean);
}

const list = (a) => (a && a.length ? a.join(', ') : '(없음)');
// 화면에서 받은 값으로 정체성 문서를 짓는다. AI 를 쓰지 않는 기본 판.
export function fromForm(s, f = {}) {
  const region = [s.region.si, s.region.gu, s.region.dong].filter(Boolean).join(' ');
  return `# ${s.academy} 블로그 정체성

> 글을 쓰기 전에 가장 먼저 읽는 문서입니다. 화면의 「정체성」 에서 언제든 고칠 수 있습니다.

## 학원 기본
- 학원명: ${s.academy}
- 지역: ${region}
- 과목·대상: ${s.subject || '(적어 주세요)'}
- 관내 고등학교: ${list(s.schools.high)}
- 관내 중학교: ${list(s.schools.middle)}
- 관내 초등학교: ${list(s.schools.elementary)}
- 강점 (사실로 확인된 것만): ${f.strengths || '(적어 주세요. 비워 두면 글에서 학원의 강점을 지어내지 않습니다)'}
- 연락: ${s.contact || '(적어 주세요)'}

## 말투
${f.tone || '따뜻한 존댓말로, 원장이 학부모에게 이야기하듯 씁니다. 단정 대신 근거를 붙이고 광고처럼 들리는 말은 쓰지 않습니다. 문단은 2~3줄로 짧게 끊습니다.'}

## 글 구조
${f.structure || '후킹 → 공감 → 정보(글의 8할) → 해결(우리 학원은 이렇게 가르칩니다) → 안내. 학원 이름은 글 뒷부분에서 자연스럽게 나옵니다.'}

## 후킹 (첫 3줄)
${f.hook || '학부모가 실제로 하는 질문이나 상담에서 자주 듣는 말로 시작합니다.'}

## 금지
- ${list(s.banned)}
- 타 학원 실명, 근거 없는 합격·성적 향상 실적
- 확인되지 않은 시험 범위·문항 수·배점·일정을 추측해서 쓰기

## 노출
- 제목에 핵심 키워드 1회 (지역 + 과목 + 대상)
- 지역 키워드는 본문 전체에서 3~5회 이내로 자연스럽게
- 분량 1,500~2,500자, 소제목 3~5개, 이미지 자리 3곳 이상

## 하단 고정 안내문
\`\`\`
▶ ${s.academy} | ${region}
· 문의: ${s.contact || ''}
\`\`\`
`;
}

// 공개 블로그 글에서 말투·구조·후킹을 뽑는다. 내용은 베끼지 않는다.
// 벤치마킹: 참고 블로그에서 좋은 점만 항목별로 뽑는다. 정체성 문서 틀을 쓰지 않는다. 남의 글을 그대로 옮기지 않는다
export async function benchmarkFrom(posts, s, refName = '') {
  const show = posts.map((p, i) => `(${i + 1}) ${p.title}\n${p.text || p.desc || ''}`).join('\n\n');
  const prompt = `당신은 학원 블로그 편집자입니다. 아래는 참고 블로그「${refName || '참고 블로그'}」의 공개 글입니다.
우리 학원「${s.academy}」가 따라 배울 만한 좋은 점을 항목별로 뽑아 주세요.

규칙:
- 글에 실제로 나타난 특징만 씁니다. 없는 것을 지어내지 않습니다.
- 남의 글을 한 문장 이상 그대로 옮기지 않습니다. 짧은 표현 하나만 인용할 수 있습니다.
- 학원의 실적·숫자·강점을 새로 만들지 않습니다.
- 아래 소제목만 쓰고, 각 항목은 「좋은 점 → 우리 블로그에 적용할 방법」 두 줄로 답합니다. 다른 말은 붙이지 않습니다.

## 제목 짓는 방식
## 첫 3줄 (도입)
## 글 구조 (소제목·문단)
## 사진·표·요약 활용
## 말투
## 마무리 (다음 행동 안내)
## 검색에 잘 걸리게 한 장치

[참고 블로그 글]
${show}`;
  const r = await engine.ask(prompt, { timeoutMs: 300000 });
  if (!r.ok) return r;
  return cleanBenchmark(r.text);
}
// 첫 소제목(## ) 앞에 붙은 말(엔진 안내문 등)은 버린다. 소제목이 하나도 없으면 실패로 돌려준다
export function cleanBenchmark(text) {
  const t = String(text || ''), i = t.search(/^## /m);
  if (i < 0) return { ok: false, kind: 'error', message: '좋은 점을 항목별로 뽑지 못했습니다. 다시 눌러 주세요.' };
  return { ok: true, text: t.slice(i).trim() };
}

// 정체성 문서의 「관내 ○○학교」 줄을 읽어 학교 목록으로 돌려준다. 줄이 없는 학교급은 넣지 않는다
export function schoolsFromText(text) {
  const out = {};
  for (const [k, label] of [['high', '고등학교'], ['middle', '중학교'], ['elementary', '초등학교']]) {
    const m = String(text || '').match(new RegExp(`^- 관내 ${label}:\\s*(.*)$`, 'm'));
    if (!m) continue;
    const v = m[1].trim();
    out[k] = v === '(없음)' ? [] : [...new Set(v.split(/[,，、]/).map((x) => x.trim()).filter(Boolean))];
  }
  return out;
}
