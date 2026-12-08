// 1위 만들기: 한 검색어의 위쪽 글을 살펴보고, 그 검색어에서 더 위로 가기 위한 글 계획을 세운다.
// 순위를 약속하지 않는다. 사실 규칙은 그대로 지킨다.
import fs from 'node:fs';
import path from 'node:path';
import * as store from './store.mjs';
import * as engine from './engine.mjs';
import * as naver from './naver.mjs';
import * as rank from './rank.mjs';
import * as voc from './voc.mjs';
import * as refresh from './refresh.mjs';
import * as learn from './learn.mjs';
import * as p from './paths.mjs';

const dir = () => path.join(p.home(), '1위만들기');
const fileOf = (sid) => path.join(dir(), `${sid}.json`);
export const load = (sid) => {
  if (!/^[a-z0-9]{6,12}$/.test(String(sid))) throw new Error('작업 번호가 올바르지 않습니다.');
  return JSON.parse(fs.readFileSync(fileOf(sid), 'utf8'));
};

export function briefPrompt(row, comp, s = store.settings()) {
  const compText = comp.results.length
    ? comp.results.map((c) => `### 검색 ${c.rank}위 「${c.title}」${c.fetched ? `\n글자 수 ${c.chars}자 · 사진 ${c.images}장 · 표 ${c.tables ? '있음' : '없음'} · 질문 줄 ${c.questions}개\n${c.excerpt}` : '\n(본문을 읽지 못했습니다. 제목만 참고합니다)'}`).join('\n\n')
    : '(검색 결과를 읽지 못했습니다)';
  return `당신은 학원 블로그 편집자입니다. 「${s.academy}」 블로그가 네이버 블로그 검색어 「${row.keyword}」 에서 지금보다 위에 보이도록, 새로 쓸 글 한 편의 계획을 세워 주세요.

[지금 상태] 우리 블로그: ${row.rank ? `${row.rank}위 (걸린 글: ${row.myTitle || '제목 모름'})` : '30위 안에 없음'} / 대상: ${row.school}

[검색 위쪽 글의 구조 — 참고용]
${compText}

[학부모가 자주 묻는 말]
${voc.read() || '(없음)'}

${learn.promptBlock(row.keyword) || ''}

규칙:
- 위 자료만 근거로 판단합니다. 순위가 오른다는 약속을 하지 않습니다.
- 위쪽 글에서는 제목의 꼴, 다루는 주제, 분량과 구조만 봅니다. 문장·예시·수치를 가져오지 않고, 다른 학원이나 블로그의 이름을 적지 않습니다.
- 제목은 검색어 「${row.keyword}」 의 낱말을 띄어쓰기 그대로 앞쪽에 두고, 학년·연도·시기·주제를 이어 붙입니다. 「|」 는 쓰지 않습니다.
- 위쪽 글이 모두 다루는 주제는 빠뜨리지 않고, 위쪽 글에 없는 내용 하나를 차별점으로 삼습니다.
- 시험 범위·문항 수·배점·일정처럼 실제 자료가 있어야 쓸 수 있는 내용은 need 에 「원장이 준비할 자료」 로 적습니다. 자료 없이도 쓸 수 있는 구성을 기본으로 합니다.
- 아래 JSON 만 출력합니다. 설명이나 코드 울타리를 붙이지 않습니다.

{"why":["지금 위쪽 글이 위에 있는 이유 2~3개 (제목 꼴·분량·다루는 주제 등 자료에서 보이는 것만)"],
 "titles":["제목 후보 3개"],
 "angle":"위쪽 글에 없는, 이 글만 줄 수 있는 내용 한 문장",
 "outline":[{"heading":"소제목 (3개 이상은 질문형)","note":"무엇을 쓸지 한 줄"}],
 "need":["원장이 준비하면 글이 훨씬 강해지는 자료 0~4개"],
 "targetChars":2200,
 "photos":4}`;
}

export function parseBrief(text) {
  const t = String(text).trim().replace(/^```[a-z]*\n/i, '').replace(/\n```\s*$/, '');
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  let j;
  try {
    j = JSON.parse(t.slice(a, b + 1));
  } catch {
    return null;
  }
  const arr = (x, n, len) => (Array.isArray(x) ? x : []).map((v) => String(v ?? '').replace(/\|/g, 'ㅣ').trim().slice(0, len)).filter(Boolean).slice(0, n);
  const outline = (Array.isArray(j.outline) ? j.outline : []).map((o) => ({ heading: String(o?.heading || '').trim().slice(0, 80), note: String(o?.note || '').trim().slice(0, 140) })).filter((o) => o.heading).slice(0, 8);
  const titles = arr(j.titles, 3, 90);
  if (!titles.length || outline.length < 3) return null;
  return { why: arr(j.why, 3, 160), titles, angle: String(j.angle || '').trim().slice(0, 160), outline, need: arr(j.need, 4, 120), targetChars: Math.max(1500, Math.min(5000, parseInt(j.targetChars, 10) || 2200)), photos: Math.max(3, Math.min(8, parseInt(j.photos, 10) || 4)) };
}

export async function start(keyword, onStage = () => {}, deps = {}) {
  const s = store.settings();
  const entry = rank.latest();
  const row = entry?.rows.find((r) => r.keyword === keyword);
  if (!row) return { ok: false, message: '순위표에 없는 검색어입니다. 먼저 [순위 확인] 을 눌러 주세요.' };
  onStage('위쪽 글 살펴보기');
  const comp = await refresh.competitors(keyword, naver.blogId(s.blogUrl), { n: 5, ...deps, onStage });
  onStage('1위 계획 세우기');
  const r = await engine.ask(briefPrompt(row, comp, s), { timeoutMs: 420000 });
  if (!r.ok) return { ok: false, engineError: r };
  const brief = parseBrief(r.text);
  if (!brief) return { ok: false, engineError: { message: '계획을 세우지 못했습니다. 다시 눌러 주세요.' } };
  learn.recordSamples(keyword, comp.results);
  const fetched = comp.results.filter((c) => c.fetched);
  // 분량·사진 수는 위쪽 글의 평균보다 모자라지 않게 맞춘다.
  if (fetched.length) {
    const avg = (k) => Math.round(fetched.reduce((x, c) => x + c[k], 0) / fetched.length);
    brief.targetChars = Math.max(brief.targetChars, Math.min(avg('chars'), 4500));
    brief.photos = Math.max(brief.photos, Math.min(avg('images'), 8));
  }
  const bp = learn.blueprint();
  const bpImages = bp?.items.find((i) => i.key === 'images')?.mid;
  if (bpImages) brief.photos = Math.max(brief.photos, Math.min(bpImages, 8));
  const sid = Math.random().toString(36).slice(2, 10);
  fs.mkdirSync(dir(), { recursive: true });
  fs.writeFileSync(fileOf(sid), JSON.stringify({ sid, created: new Date().toISOString(), keyword, school: row.school, rank: row.rank, myTitle: row.myTitle, myUrl: row.myUrl || '', comp: { ...comp, results: comp.results.map(({ excerpt, ...c }) => c) }, brief }, null, 2));
  store.log(`1위 만들기 계획 ${sid} 「${keyword}」`);
  return { ok: true, sid };
}

// 승인된 계획을 글 쓰기 요청으로 바꾼다. 계획은 지시문에 들어갈 글(planBlock)로 싣는다.
export function requestFor(sid, approved = {}) {
  const ses = load(sid);
  const b = ses.brief;
  const title = String(approved.title || b.titles[0]).trim();
  const planBlock = `## 이번 글의 목표: 네이버 블로그 검색어 「${ses.keyword}」 에서 지금보다 위에 보이기
- 제목은 「${ses.keyword}」 의 낱말을 띄어쓰기 그대로 앞쪽에 둡니다. 첫 문단에 이 검색어를 한 번, 소제목 하나와 마지막 문단에 한 번씩 자연스럽게 씁니다. 그 이상 되풀이하지 않습니다.
- 한 글에는 한 학교(또는 한 주제)만 다룹니다.
- 목표 분량은 공백 제외 약 ${b.targetChars}자, 사진 자리는 ${b.photos}곳입니다. 표를 하나 이상 넣습니다. 사실 규칙이 먼저이므로 근거 없이 늘리지 않습니다.
- 아래 소제목 구성을 따릅니다. 자료가 없어 쓸 수 없는 소제목은 「⚠️ 확인필요」 로 남기고 일반적인 안내로 채웁니다.
${b.outline.map((o) => `  - ${o.heading}${o.note ? ` — ${o.note}` : ''}`).join('\n')}
- 검색 위쪽 글의 문장이나 예시를 가져오지 않습니다. 순위를 약속하는 표현을 쓰지 않습니다.`;
  return { title, topic: '1위 만들기', target: ses.school === '지역' || ses.school === '직접 넣은 검색어' ? '' : ses.school, content: '', extras: [], memo: String(approved.memo || '').trim(), angle: String(approved.angle ?? b.angle).trim(), needsMaterial: false, planBlock, top1: { sid, keyword: ses.keyword } };
}
