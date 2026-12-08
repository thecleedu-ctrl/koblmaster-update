// 글 살리기: 이미 쓴 글을 진단하고, 검색 위쪽 글과 견주고, 계획을 승인받은 뒤 다시 쓴다.
// (진단 → 위쪽 글 비교 → 빈틈 표 → 개선 계획 → 승인 → 다시 쓰기)
import fs from 'node:fs';
import path from 'node:path';
import * as store from './store.mjs';
import * as engine from './engine.mjs';
import * as naver from './naver.mjs';
import * as draft from './draft.mjs';
import * as rank from './rank.mjs';
import * as voc from './voc.mjs';
import * as slots from './slots.mjs';
import * as geo from './geo.mjs';
import * as learn from './learn.mjs';
import { paths } from './paths-bridge.mjs';

const dir = () => path.join(paths.home(), '갱신');
const fileOf = (sid) => path.join(dir(), `${sid}.json`);
const nowYear = (d = new Date()) => d.getFullYear();

// ── 현재 글 진단 (글자만으로 재는 객관 지표)
export function audit(old, now = new Date()) {
  const text = String(old.text || '');
  const md = Boolean(old.md);
  const parsed = md ? slots.parse(text) : null;
  const body = md ? parsed.body : text;
  const lines = body.split('\n');
  const chars = body.replace(/\s/g, '').length;
  const headings = md ? parsed.headings.length : null;
  const qHeads = md ? parsed.headings.filter((h) => /\?\s*$/.test(h)).length : lines.filter((l) => /\?\s*$/.test(l.trim()) && l.trim().length < 60).length;
  const tables = md ? (/^\|.*\|$/m.test(body) ? 1 : 0) : old.tables || 0;
  const photos = md ? parsed.slots.length : old.images || 0;
  const dated = /(작성|수정|업데이트|기준)\s*[:일]?\s*20\d\d/.test(body);
  const years = [...new Set([...body.matchAll(/\b(20\d\d)\s*(?:년|학년도)?/g)].map((m) => Number(m[1])))].filter((y) => y >= 2000 && y <= 2100);
  const stale = years.filter((y) => y < nowYear(now) - 0).sort();
  const ageDays = old.date && !Number.isNaN(new Date(old.date).getTime()) ? Math.floor((now - new Date(old.date)) / 86400000) : null;
  const issues = [];
  if (chars < 1500) issues.push(`글이 ${chars}자로 짧습니다 (권장 1,500자 이상)`);
  if (md && headings < 3) issues.push(`소제목이 ${headings}개뿐입니다`);
  if (qHeads < 3) issues.push(`질문형 소제목(또는 질문 줄)이 ${qHeads}개입니다`);
  if (!tables) issues.push('표가 없습니다 (정리할 내용이 있다면 표가 잘 읽힙니다)');
  if (photos < 3) issues.push(`사진이 ${photos}장입니다`);
  if (!dated) issues.push('작성·수정 날짜 표기가 없습니다');
  if (stale.length) issues.push(`지난 연도 표기가 있습니다 (${stale.slice(-3).join(', ')}년). 지금 기준으로 맞는지 확인이 필요합니다`);
  if (ageDays !== null && ageDays > 180) issues.push(`쓴 지 ${ageDays}일이 지났습니다`);
  const out = { chars, headings, qHeads, tables, photos, dated, years, ageDays, issues };
  if (md) out.geo = geo.check(text, store.settings()).filter((g) => !g.ok).map((g) => g.name);
  return out;
}

export function guessKeyword(title, s = store.settings()) {
  const sub = rank.subjectWord(s);
  const names = [...(s.schools?.high || []), ...(s.schools?.middle || [])];
  const hit = names.find((n) => String(title).includes(n));
  if (hit) return `${hit} ${sub}`;
  const place = s.region?.dong || s.region?.gu || '';
  return place ? `${place} ${sub}학원` : `${s.academy} ${sub}`;
}

// ── 검색 위쪽 글 살펴보기 (공개 글 읽기만, 글 사이에 쉼)
export async function competitors(keyword, ownId, { n = 4, wait = 1300, searcher = rank.search, fetcher = naver.fetchPost, onStage = () => {} } = {}) {
  let found = [];
  try {
    found = await searcher(keyword);
  } catch {
    return { keyword, results: [], searched: false };
  }
  const picks = found.filter((f) => !ownId || f.blogId !== ownId).slice(0, n);
  const results = [];
  for (const [i, f] of picks.entries()) {
    onStage(`위쪽 글 살펴보기 ${i + 1} / ${picks.length}`);
    let r = { rank: f.rank, title: f.title, blogId: f.blogId, url: f.url, fetched: false };
    try {
      const p = await fetcher(f.url, keyword);
      r = { ...r, pub: f.pub || p.date || null, st: p.st || null, fetched: true, chars: p.chars, images: p.images, tables: p.tables, questions: p.questions, excerpt: p.text.slice(0, 1400) + (p.text.length > 1700 ? '\n…\n' + p.text.slice(-300) : '') };
    } catch {}
    results.push(r);
    if (i < picks.length - 1 && wait) await new Promise((res) => setTimeout(res, wait));
  }
  return { keyword, results, searched: true, total: found.length };
}

export function planPrompt(old, a, comp, s = store.settings()) {
  const heads = old.md ? slots.parse(old.text).headings : [];
  const oldBody = (old.md ? slots.parse(old.text).body : old.text).slice(0, 4500);
  const compText = comp.results.length
    ? comp.results.map((c) => `### 검색 ${c.rank}위 「${c.title}」${c.fetched ? `\n글자 수 ${c.chars}자 · 사진 ${c.images}장 · 표 ${c.tables ? '있음' : '없음'} · 질문 줄 ${c.questions}개\n${c.excerpt}` : '\n(본문을 읽지 못했습니다. 제목만 참고합니다)'}`).join('\n\n')
    : '(검색 결과를 읽지 못했습니다)';
  const nFetched = comp.results.filter((c) => c.fetched).length;
  return `당신은 학원 블로그 편집자입니다. 이미 쓴 글 한 편을 검색에서 더 잘 보이게 살리는 계획을 세워 주세요. 글을 새로 쓰는 것이 아니라 먼저 진단하고 계획만 냅니다.

[우리 글] 제목 「${old.title}」 / 노리는 검색어 「${comp.keyword}」
진단 지표: 글자 수 ${a.chars}자, 소제목 ${a.headings ?? '알 수 없음'}개, 질문형 ${a.qHeads}개, 표 ${a.tables ? '있음' : '없음'}, 사진 ${a.photos}장, 날짜 표기 ${a.dated ? '있음' : '없음'}${a.ageDays !== null ? `, 쓴 지 ${a.ageDays}일` : ''}
${heads.length ? `소제목: ${heads.join(' / ')}\n` : ''}본문(앞부분):
${oldBody}

[검색 위쪽 글 ${nFetched}편의 구조 — 참고용]
${compText}

[학부모가 자주 묻는 말]
${voc.read() || '(없음)'}

규칙:
- 위 자료에 있는 것만 근거로 판단합니다. 조회수·방문자 수·순위 변화를 지어내지 않고, 순위가 오른다는 약속을 하지 않습니다.
- 위쪽 글에서는 다루는 주제와 구조만 봅니다. 문장·예시·수치를 가져오자고 하지 않습니다. 다른 학원이나 블로그의 이름을 적지 않습니다.
- 우리 글의 잘된 부분(유지할 소제목·문단)과 말투는 지키는 것이 원칙입니다.
- 시험 범위·문항 수·일정처럼 자료가 있어야 쓸 수 있는 항목은 「자료 필요」 라고 note 에 적습니다.
- 위쪽 글을 읽지 못했다면 gaps 는 제목 비교로만 짧게 쓰고 그 사실을 weaknesses 에 한 줄 남깁니다.
- 아래 JSON 만 출력합니다. 설명이나 코드 울타리를 붙이지 않습니다.

{"strengths":["잘된 점 2~4개"],
 "weaknesses":["약한 점 2~5개"],
 "quick":["바로 고칠 것 3~6개 (지난 수치 확인, 날짜 표기, 답부터 쓰는 첫 문장, 표 추가 등)"],
 "gaps":[{"topic":"위쪽 글이 다루는 주제 하나","ours":"있음 또는 부족 또는 없음","comp":"위쪽 글 중 이 주제를 다루는 글의 수(정수)"}],
 "titles":["제목 후보 3개: 학교·학년·시기 + 주제, 검색어 그대로 / 답을 앞세운 꼴 / 우리만의 각도"],
 "outline":[{"heading":"새 글의 소제목","mark":"유지 또는 수정 또는 새로","note":"무엇을 어떻게"}],
 "targetChars":2000,
 "angle":"위쪽 글에 없는, 이 글만 줄 수 있는 내용 한 문장"}`;
}

export function parsePlan(text, nFetched = 4) {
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
  const arr = (x, n, len) => (Array.isArray(x) ? x : []).map((v) => String(v ?? '').trim().slice(0, len)).filter(Boolean).slice(0, n);
  const priority = (c) => {
    const hi = Math.max(2, Math.ceil(nFetched * 0.6));
    return c >= hi ? '높음' : c >= 2 ? '보통' : c === 1 ? '낮음' : '새 각도';
  };
  const gaps = (Array.isArray(j.gaps) ? j.gaps : [])
    .map((g) => {
      const comp = Math.max(0, Math.min(nFetched || 9, parseInt(g?.comp, 10) || 0));
      return { topic: String(g?.topic || '').trim().slice(0, 60), ours: /부족/.test(g?.ours) ? '부족' : /없/.test(g?.ours) ? '없음' : '있음', comp, priority: priority(comp) };
    })
    .filter((g) => g.topic)
    .slice(0, 10);
  const outline = (Array.isArray(j.outline) ? j.outline : [])
    .map((o) => ({ heading: String(o?.heading || '').trim().slice(0, 80), mark: /새/.test(o?.mark) ? '새로' : /수정/.test(o?.mark) ? '수정' : '유지', note: String(o?.note || '').trim().slice(0, 140) }))
    .filter((o) => o.heading)
    .slice(0, 10);
  const titles = arr(j.titles, 3, 90);
  if (!titles.length || !outline.length) return null;
  return {
    strengths: arr(j.strengths, 4, 120),
    weaknesses: arr(j.weaknesses, 5, 140),
    quick: arr(j.quick, 6, 140),
    gaps, titles, outline,
    targetChars: Math.max(1200, Math.min(4000, parseInt(j.targetChars, 10) || 2000)),
    angle: String(j.angle || '').trim().slice(0, 160),
  };
}

export const load = (sid) => {
  if (!/^[a-z0-9]{6,12}$/.test(String(sid))) throw new Error('작업 번호가 올바르지 않습니다.');
  return JSON.parse(fs.readFileSync(fileOf(sid), 'utf8'));
};
const save = (s) => {
  fs.mkdirSync(dir(), { recursive: true });
  fs.writeFileSync(fileOf(s.sid), JSON.stringify(s, null, 2));
};

// 글 살리기를 시작한다: 가져오기 → 진단 → 위쪽 글 → 계획. 결과는 작업 파일로 저장한다.
export async function start(src, onStage = () => {}, deps = {}) {
  let old;
  if (src.kind === 'draft') {
    const p = draft.read(src.id);
    old = { title: p.title, text: p.md, md: true, date: p.date, source: '보관함', ref: src.id };
  } else if (src.kind === 'blog') {
    onStage('블로그 글 읽기');
    const f = await (deps.fetchPost || naver.fetchPost)(src.link);
    old = { title: src.title || f.title, text: f.text, md: false, date: src.date || '', images: f.images, tables: f.tables, source: '블로그', ref: src.link };
  } else {
    const text = String(src.text || '').trim();
    if (text.length < 200) return { ok: false, message: '글이 너무 짧습니다. 글 전체를 붙여 넣어 주세요.' };
    old = { title: String(src.title || '').trim() || text.split('\n')[0].slice(0, 60), text: text.slice(0, 20000), md: false, date: '', source: '붙여넣기', ref: '' };
  }
  const s = store.settings();
  const keyword = String(src.keyword || '').trim() || guessKeyword(old.title, s);
  onStage('현재 글 진단');
  const a = audit(old);
  const comp = await competitors(keyword, naver.blogId(s.blogUrl), { ...deps, onStage });
  onStage('계획 세우기');
  const r = await engine.ask(planPrompt(old, a, comp, s), { timeoutMs: 420000 });
  if (!r.ok) return { ok: false, engineError: r };
  learn.recordSamples(keyword, comp.results);
  const nFetched = comp.results.filter((c) => c.fetched).length;
  const plan = parsePlan(r.text, nFetched);
  if (!plan) return { ok: false, engineError: { message: '계획을 세우지 못했습니다. 다시 눌러 주세요.' } };
  // 원문보다 짧아지지 않게 목표 분량을 맞춘다.
  plan.targetChars = Math.max(plan.targetChars, Math.min(a.chars, 6000));
  const sid = Math.random().toString(36).slice(2, 10);
  const session = { sid, created: new Date().toISOString(), old, keyword, audit: a, comp: { ...comp, results: comp.results.map(({ excerpt, ...c }) => c) }, plan };
  save(session);
  store.log(`글 살리기 계획 ${sid} 「${old.title.slice(0, 30)}」`);
  return { ok: true, sid };
}

// 승인된 계획을 글 쓰기 요청으로 바꾼다.
export function requestFor(sid, approved = {}) {
  const ses = load(sid);
  const title = String(approved.title || ses.plan.titles[0] || '').trim();
  const topics = (approved.topics || []).map((x) => String(x).trim()).filter(Boolean).slice(0, 8);
  return {
    title,
    topic: '글 살리기',
    target: '',
    content: '',
    extras: [],
    memo: String(approved.memo || '').trim(),
    angle: String(approved.angle ?? ses.plan.angle ?? '').trim(),
    needsMaterial: false,
    refresh: { sid, from: ses.old.title, topics, targetChars: ses.plan.targetChars },
  };
}

// 원문(옛 글)과 계획을 지시문에 넣을 글로 만든다.
export function promptBlock(refreshReq, today = new Date()) {
  if (!refreshReq?.sid) return '';
  const ses = load(refreshReq.sid);
  const body = (ses.old.md ? slots.parse(ses.old.text).body : ses.old.text).slice(0, 12000);
  const ymd = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const outline = ses.plan.outline.map((o) => `- [${o.mark}] ${o.heading}${o.note ? ` — ${o.note}` : ''}`).join('\n');
  return `## 이번 글은 새 글이 아니라 기존 글을 살려 다시 쓰는 일입니다
- 원문의 잘된 부분과 말투는 지킵니다. 「유지」 로 표시된 소제목은 살리고, 「수정」 은 다듬고, 「새로」 는 새로 씁니다.
- 원문에 있는 사실(수치·날짜·시험 범위)은 원장이 직접 쓴 것이라 근거로 쓸 수 있습니다. 다만 시점이 오래됐을 수 있으니 「○○ 기준」 을 붙이고, 지금도 맞는지 알 수 없는 것은 「⚠️ 확인필요: 최신 값으로 확인」 줄로 남깁니다.
- 아래 승인된 계획의 추가 주제를 반드시 다룹니다: ${refreshReq.topics?.length ? refreshReq.topics.join(', ') : '(추가 주제 없음)'}
- 목표 분량은 공백 제외 약 ${Math.max(refreshReq.targetChars || 2000, Math.min(ses.audit.chars, 6000))}자입니다. 원문의 쓸모 있는 문단과 표는 줄이지 말고 살립니다. 사실 규칙이 먼저이므로 근거 없이 늘리지는 않습니다.
- 글 끝(하단 안내문 바로 위)의 「작성: 날짜 기준」 줄은 「수정: ${ymd} 기준」 으로 씁니다. 지난 연도 표기는 그대로 두거나 시점을 밝힙니다.
- 검색 위쪽 글의 문장이나 예시를 가져오지 않습니다.

## 승인된 소제목 구성
${outline}

[원문 — 고칠 글]
${body}
`;
}
