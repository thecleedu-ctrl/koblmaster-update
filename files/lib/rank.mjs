// 관내 학교별 검색어로 네이버 블로그 검색을 읽어 우리 블로그가 몇 번째인지 본다.
// 로그인 없이 공개 검색 결과를 읽기만 한다. 검색어 사이에 쉬어 가며 천천히 읽는다.
import * as store from './store.mjs';
import * as engine from './engine.mjs';
import * as naver from './naver.mjs';
import * as draft from './draft.mjs';
import * as voc from './voc.mjs';
import * as learn from './learn.mjs';
import { parseDateText } from './structure.mjs';

const HISTORY = '순위기록.json';
const STRATEGY = '전략.md';
const DEPTH = 30;
const H = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36', 'Accept-Language': 'ko-KR' };

export function subjectWord(s) {
  if (s.rankSubject) return s.rankSubject;
  const m = String(s.subject || '').match(/영어|수학|국어|과학|사회|논술|코딩/);
  return m ? m[0] : '영어';
}
export function keywords(s) {
  const sub = subjectWord(s);
  const out = [];
  for (const school of [...(s.schools?.high || []), ...(s.schools?.middle || [])]) {
    out.push({ school, keyword: `${school} ${sub}` }, { school, keyword: `${school} ${sub} 내신` });
  }
  const place = s.region?.dong || s.region?.gu || '';
  if (place) out.push({ school: '지역', keyword: `${place} ${sub}학원` });
  for (const k of s.rankKeywords || []) if (k && !out.some((o) => o.keyword === k)) out.push({ school: '직접 넣은 검색어', keyword: k });
  return out;
}

const DATE_RE = />\s*(\d{4}\.\s?\d{1,2}\.\s?\d{1,2}\.?|\d+\s?(?:분|시간|일|주|개월)\s?전|어제|방금 전)\s*</;
export function parseSearch(html, now = new Date()) {
  const text = (h) => naver.strip(h).replace(/새 창 열림/g, '').trim();
  const titles = new Map();
  for (const m of String(html).matchAll(/<a [^>]*href="(https:\/\/(?:m\.)?blog\.naver\.com\/([A-Za-z0-9_-]+)\/(\d+))"[^>]*>\s*<span class="[^"]*headline1[^"]*">([\s\S]*?)<\/span>/g)) {
    if (!titles.has(m[1])) titles.set(m[1], text(m[4]));
  }
  const seen = [];
  for (const m of String(html).matchAll(/href="(https:\/\/(?:m\.)?blog\.naver\.com\/([A-Za-z0-9_-]+)\/(\d+))"/g)) {
    if (!seen.some((x) => x.url === m[1])) seen.push({ url: m[1], blogId: m[2], title: titles.get(m[1]) || '' });
  }
  const pos = seen.map((x) => String(html).indexOf(`href="${x.url}"`));
  seen.forEach((x, i) => {
    const seg = String(html).slice(pos[i], pos[i + 1] > pos[i] ? pos[i + 1] : pos[i] + 6000);
    x.pub = parseDateText((seg.match(DATE_RE) || [])[1], now);
  });
  return seen.slice(0, DEPTH).map((x, i) => ({ rank: i + 1, ...x }));
}
export async function search(keyword) {
  const res = await fetch(`https://search.naver.com/search.naver?ssc=tab.blog.all&sm=tab_jum&query=${encodeURIComponent(keyword)}`, { headers: H, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`검색 결과를 읽지 못했습니다 (${res.status}).`);
  return parseSearch(await res.text());
}

export const history = () => store.readJson(HISTORY, []);
export const latest = () => history().at(-1) || null;

export async function check(onStage = () => {}, { wait = 1300, searcher = search } = {}) {
  const s = store.settings();
  const myId = naver.blogId(s.blogUrl);
  if (!myId) return { ok: false, message: '내 블로그 주소가 없습니다. 블로그 주소를 먼저 적어 주세요.' };
  const list = keywords(s);
  if (!list.length) return { ok: false, message: '관내 학교가 비어 있습니다. 「정체성」 에서 학교를 먼저 적어 주세요.' };
  const rows = [];
  const snap = {};
  let failed = 0;
  for (const [i, k] of list.entries()) {
    onStage(`${i + 1} / ${list.length} 「${k.keyword}」`);
    try {
      const found = await searcher(k.keyword);
      snap[k.keyword] = found.map(({ rank, blogId, url, title, pub }) => ({ rank, blogId, url, title, pub }));
      const mine = found.find((f) => f.blogId === myId);
      rows.push({ ...k, rank: mine ? mine.rank : null, myTitle: mine ? mine.title : '', myUrl: mine ? mine.url : '', count: found.length, top: found.slice(0, 5).map(({ rank, blogId, title }) => ({ rank, blogId, title })) });
    } catch {
      failed += 1;
      rows.push({ ...k, rank: null, myTitle: '', count: 0, top: [], failed: true });
    }
    if (i < list.length - 1 && wait) await new Promise((r) => setTimeout(r, wait));
  }
  if (failed === list.length) return { ok: false, message: '네이버 검색 결과를 읽지 못했습니다. 잠시 뒤에 다시 눌러 주세요.' };
  const entry = { date: new Date().toISOString(), blogId: myId, depth: DEPTH, rows };
  const h = history();
  h.push(entry);
  store.writeJson(HISTORY, h.slice(-60));
  try { learn.saveSnapshot(entry.date, snap); learn.afterRankCheck(entry); } catch {}
  store.log(`순위 확인 ${rows.filter((r) => r.rank).length}/${rows.length} 검색어에서 ${DEPTH}위 안`);
  return { ok: true, entry };
}

// 직전 기록과 견줘 오르내림을 붙인다. delta 가 양수면 올랐다.
export function withTrend(entry = latest(), prev = history().at(-2) || null) {
  if (!entry) return null;
  const old = new Map((prev?.rows || []).map((r) => [r.keyword, r]));
  const rows = entry.rows.map((r) => {
    const o = old.get(r.keyword);
    let trend = 'same';
    let delta = 0;
    if (!o) trend = 'first';
    else if (r.rank && !o.rank) trend = 'in';
    else if (!r.rank && o.rank) trend = 'out';
    else if (r.rank && o.rank && r.rank !== o.rank) {
      delta = o.rank - r.rank;
      trend = delta > 0 ? 'up' : 'down';
    }
    return { ...r, trend, delta, before: o ? o.rank : undefined };
  });
  return { ...entry, rows, prevDate: prev?.date || null };
}

export const strategy = () => store.readText(STRATEGY);
function section(md, head) {
  const m = String(md).match(new RegExp(`## ${head}[^\\n]*\\n([\\s\\S]*?)(?=\\n## |$)`));
  return m ? m[1].trim() : '';
}
// 글을 쓸 때마다 지시문에 넣는 부분.
export function writingRules() {
  return section(strategy(), '글 쓸 때 지킬 것');
}
export function suggestions() {
  return section(strategy(), '다음에 쓸 글')
    .split('\n')
    .map((l) => l.replace(/^\s*(?:[-*]|\d+[.)])\s+/, '').split('|').map((x) => x.trim()))
    .filter((p) => p[0] && p.length >= 3)
    .map((p) => {
      // 제목 안에 「|」 가 들어 있을 수 있으므로 칸을 오른쪽 끝부터 읽는다.
      const newer = p.length >= 8 && /\d\s*\/\s*\d\s*\/\s*\d\s*\/\s*\d/.test(p[p.length - 1]);
      let title, target, keyword, need, kindRaw = '', stageRaw = '', angle = '', scoreRaw = '';
      if (newer) {
        const r = p.slice(-7);
        title = p.slice(0, p.length - 7).join(' | ');
        [target, keyword, need, kindRaw, stageRaw, angle, scoreRaw] = r;
      } else {
        title = p.slice(0, p.length - 3).join(' | ');
        [target, keyword, need] = p.slice(-3);
      }
      const nums = (scoreRaw.match(/\d+(?:\.\d+)?/g) || []).map(Number).slice(0, 4);
      const scores = nums.length === 4 ? nums : null;
      const total = scores ? Math.round((scores[0] * 4 + scores[1] * 3 + scores[2] * 2 + scores[3]) * 10) / 100 : null;
      return {
        title, target, keyword,
        needsMaterial: /자료\s*필요/.test(need || ''),
        kind: /공유/.test(kindRaw) ? '공유형' : /실험/.test(kindRaw) ? '실험' : kindRaw ? '검색형' : '',
        stage: (stageRaw.match(/인지|비교|결정|실행/) || [''])[0],
        angle, scores, total,
      };
    })
    .map((x, i) => ({ ...x, _i: i }))
    .sort((a, b) => (b.total ?? -1) - (a.total ?? -1) || a._i - b._i)
    .map(({ _i, ...x }) => x);
}

export function analyzePrompt(entry, myTitles, s) {
  const t = withTrend(entry) || entry;
  const table = t.rows
    .map((r) => `- [${r.school}] 「${r.keyword}」 내 순위: ${r.failed ? '읽지 못함' : r.rank ? `${r.rank}위${r.trend === 'up' ? ` (지난번보다 ${r.delta}계단 오름)` : r.trend === 'down' ? ` (지난번보다 ${-r.delta}계단 내림)` : ''}${r.myTitle ? ` · 노출된 내 글: ${r.myTitle}` : ''}` : `${entry.depth}위 안에 없음`}\n${r.top.map((x) => `    ${x.rank}위 ${x.title || '(제목 못 읽음)'}`).join('\n')}`)
    .join('\n');
  return `당신은 학원 블로그의 검색 노출을 돕는 편집자입니다. 「${s.academy}」 블로그가 관내 학교 검색어에서 더 위에 보이도록 전략을 세워 주세요.

[자료 1] 검색어별 네이버 블로그 검색 순위 (로그인하지 않은 검색의 위에서 ${entry.depth}번째까지, ${entry.date.slice(0, 10)} 기준)
각 검색어 아래는 그 검색어의 위쪽 다섯 글 제목입니다.
${table}

[자료 2] 우리 블로그의 최근 글 제목
${myTitles.length ? myTitles.map((x) => `- ${x}`).join('\n') : '(읽지 못함)'}

[자료 3] 관내 학교: ${[...(s.schools.high || []), ...(s.schools.middle || [])].join(', ')}

[자료 4] 학부모가 자주 묻는 말 (원장이 적어 둔 상담 질문의 패턴)
${voc.read() || '(아직 없음)'}

${learn.promptBlock() || '[자료 5] 학습된 1위 요건: 아직 쌓이지 않았습니다'}

규칙:
- 위 자료에 있는 것만 근거로 씁니다. 조회수·방문자 수·경쟁 블로그의 속사정처럼 자료에 없는 것은 지어내지 않습니다.
- 순위는 한 번 본 값이라 날마다 달라질 수 있다는 점을 전제로 씁니다. 「반드시 1위」 같은 약속을 하지 않습니다.
- 위쪽 글에서는 제목의 꼴(학교·학년·시기·주제를 어떻게 넣었는지)만 배웁니다. 내용이나 문장을 따라 쓰자고 하지 않습니다. 다른 학원이나 블로그의 이름은 적지 않습니다.
- 시험 범위·문항 수·일정처럼 실제 자료가 있어야 쓸 수 있는 글은 「자료 필요」 로 표시합니다.
- 아래 다섯 개의 소제목을 이 순서, 이 이름 그대로 씁니다. 다른 소제목이나 머리말·맺음말을 붙이지 않습니다.
- 같은 검색어로 이미 위쪽에 나와 있는 글의 복사본이 되지 않도록, 글감마다 「이 글만 줄 수 있는 내용」 을 한 문장으로 쓸 수 있어야 합니다. 쓸 수 없는 글감은 넣지 않습니다.

## 한눈에 보기
(3~5줄. 어느 학교 검색어에서 보이고 어느 학교에서 안 보이는지, 지난번보다 무엇이 달라졌는지)

## 기둥 주제
(3~5줄. 이 블로그가 계속 이어서 다룰 큰 주제 3~5개를 한 줄에 하나씩, 「- 기둥 이름: 이어 쓸 글 방향 2~3개 (우리 글 지금 N편)」 꼴로. 학교별 시험 분석, 학년별 학습법, 서술형·어법 같은 유형, 시즌 안내처럼 학부모가 찾아오는 줄기입니다. 우리 글이 아직 없는 기둥도 적습니다)

## 학교별 진단
(학교마다 2~3줄. 지금 순위, 위쪽 글의 제목 꼴과 우리 글의 차이, 먼저 손댈 한 가지)

## 다음에 쓸 글
(8~10줄. 한 줄에 하나, 꼭 이 꼴로: - 제목 | 대상 학교 | 노리는 검색어 | 자료 필요 또는 자료 불필요 | 검색형·공유형·실험 중 하나 | 인지·비교·결정·실행 중 하나 | 차별점 한 문장 | 영향/적합/검색/자원 점수)
- 배분은 검색형 6 : 공유형 3 : 실험 1 정도로 맞춥니다. 검색형은 학부모가 검색창에 치는 질문에 답하는 글, 공유형은 공감을 얻어 널리 읽히는 글(실제 사례를 지어내지 않고 흔한 상황과 마음을 그림), 실험은 표 중심 정리·Q&A 모음 같은 새 형식입니다. 학교별 시험 구성을 표로 정리해 갱신해 가는 글은 자료가 있을 때만 한 편 넣습니다.
- 독자 단계: 인지(시험 준비 방법을 찾는 때), 비교(학원·방법을 견주는 때), 결정(상담·등록을 생각하는 때), 실행(집에서 해 볼 방법을 찾는 때).
- 제목 안에는 「|」 를 쓰지 않습니다(구분이 필요하면 「ㅣ」 를 씁니다).
- 점수는 1~10 정수 네 개를 「8/7/6/9」 꼴로 씁니다. 영향(자료 4의 질문이나 순위에서 자주 나오는가), 적합(우리가 정체성 문서의 사실로 줄 수 있는가), 검색(순위를 올릴 여지가 큰가), 자원(자료와 시간이 적게 드는가, 높을수록 쉬움). 자료 필요인데 자료가 없으면 자원 점수를 낮게 줍니다.
- 차별점은 위쪽에 나온 글 제목으로 볼 때 아직 비어 있는 내용 한 문장입니다.

## 글 쓸 때 지킬 것
(5~8줄의 짧은 규칙. 앞으로 모든 글의 지시문에 그대로 들어갑니다. 제목에 무엇을 넣을지, 본문 어디에 학교 이름과 검색어를 둘지, 어떤 글을 이어서 쓸지처럼 바로 따를 수 있는 것만)`;
}

export async function analyze(onStage = () => {}) {
  const entry = latest();
  if (!entry) return { ok: false, message: '먼저 [순위 확인] 을 눌러 주세요.' };
  const s = store.settings();
  onStage('내 블로그 글 제목 읽기');
  let mine = [];
  try {
    mine = (await naver.fetchPosts(entry.blogId, 20, 0)).map((p) => p.title);
  } catch {}
  if (!mine.length) mine = draft.list().slice(0, 20).map((p) => p.title);
  onStage('전략 세우기');
  const r = await engine.ask(analyzePrompt(entry, mine, s), { timeoutMs: 420000 });
  if (!r.ok) return { ok: false, engineError: r };
  const md = r.text.replace(/^```[a-z]*\n|\n```\s*$/g, '').trim();
  if (!section(md, '글 쓸 때 지킬 것')) return { ok: false, message: '전략 문서의 꼴이 맞지 않아 저장하지 않았습니다. 다시 눌러 주세요.' };
  store.writeText(STRATEGY, `<!-- ${entry.date.slice(0, 10)} 순위 기준 -->\n${md}\n`);
  store.log('전략 문서 새로 씀');
  return { ok: true, text: strategy() };
}
export function saveStrategy(text) {
  store.writeText(STRATEGY, String(text));
}
