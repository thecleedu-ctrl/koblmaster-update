// 1위 학습 저장소: 탑 3·급상승 글의 짜임새 기록, 우리 글의 실험 결과, 학습 규칙, 설계도.
// 모델을 다시 훈련하는 것이 아니라, 쌓인 자료로 규칙과 설계도를 갱신해 다음 글과 전략에 넣는다.
import * as store from './store.mjs';
import * as S from './structure.mjs';

const SAMPLES = '학습/구조기록.json';
const EXPERIMENTS = '학습/실험.json';
const RULES = '학습/학습규칙.json';
const STATE = '학습/상태.json';
const SNAPS = '순위스냅샷.json';
const FRESH_DAYS = 30;
const nz = (s) => String(s || '').replace(/\s+/g, '').toLowerCase();
const day = (d = new Date()) => new Date(d).toISOString();

export const state = () => store.readJson(STATE, { lastLearnAt: null, samplesAtLearn: 0, outcomesAtLearn: 0, sampledAt: {}, runs: 0 });
const saveState = (s) => store.writeJson(STATE, s);
export const samples = () => store.readJson(SAMPLES, []);
export const experiments = () => store.readJson(EXPERIMENTS, []);
export const rulesDoc = () => store.readJson(RULES, { rules: [], history: [] });
export const snapshots = () => store.readJson(SNAPS, []);

// ── 순위 스냅샷 (검색어마다 위 30개)
export function saveSnapshot(date, snap) {
  const all = snapshots();
  all.push({ date, snap });
  store.writeJson(SNAPS, all.slice(-8));
}
// 급상승 글: 최근 30일 안에 올라와 10위 안에 든 글('new'), 지난 확인보다 5계단 이상 오른 글('up')
export function risersFor(keyword, found, now = new Date()) {
  const snaps = snapshots();
  let prev = null;
  if (snaps.length) {
    const last = snaps.at(-1);
    prev = now - new Date(last.date) < 30 * 60000 && snaps.length > 1 ? snaps.at(-2) : last;
  }
  const prevRank = new Map((prev?.snap?.[keyword] || []).map((r) => [r.url, r.rank]));
  const out = new Map();
  for (const f of (found || []).slice(0, 15)) {
    const age = f.pub ? Math.floor((now - new Date(f.pub)) / 86400000) : null;
    const was = prevRank.has(f.url) ? prevRank.get(f.url) : prev ? 31 : null;
    const delta = was == null ? null : was - f.rank;
    if (age != null && age >= 0 && age <= FRESH_DAYS && f.rank <= 10) out.set(f.url, { kind: 'new', delta, age });
    else if (delta != null && delta >= 5) out.set(f.url, { kind: 'up', delta, age });
  }
  return out;
}

// ── 제목의 꼴
export function titleFeatures(title, keyword = '') {
  const t = String(title || '');
  const tc = nz(t);
  const tokens = String(keyword).split(/\s+/).filter(Boolean).map(nz);
  const early = tokens.length > 0 && tokens.every((k) => {
    const i = tc.indexOf(k);
    return i >= 0 && i <= 16;
  });
  return {
    kwEarly: early,
    year: /20\d\d/.test(t),
    grade: /[1-3]\s?학년|중\s?[1-3]|고\s?[1-3]/.test(t),
    exam: /(중간|기말|모의|수행|지필|시험)/.test(t),
    analysis: /(분석|총평|정리|비교|결과)/.test(t),
    prep: /(대비|준비|순서|방법|전략|공부법)/.test(t),
    question: /(\?|까요|나요|인가|일까)/.test(t),
    digit: /\d/.test(t),
    sep: /[|ㅣ｜]/.test(t),
    bracket: /^\s*[\[(【]/.test(t),
    len: t.length,
  };
}
export const TF_LABELS = { kwEarly: '제목 앞쪽에 검색어', year: '연도 표기', grade: '학년 표기', exam: '시험 종류 표기', analysis: '분석·정리형 제목', prep: '대비·방법형 제목', question: '질문형 제목', digit: '숫자 포함', sep: '구분자(|) 사용', bracket: '대괄호로 시작' };

export function postFeatures(md, keyword = '') {
  const st = S.analyzeMd(md, keyword);
  const m = String(md).match(/^제목:\s*(.+)$/m);
  const h = String(md).match(/^#\s+(.+)$/m);
  const title = (m && m[1].trim()) || (h && h[1].trim()) || '';
  return { title, chars: st.chars, images: st.images, tables: st.tables ? 1 : 0, questions: st.qHeads, st, tf: titleFeatures(title, keyword) };
}

// ── 짜임새 기록: 읽을 때마다 쌓는다
export function recordSamples(keyword, results, now = new Date()) {
  const rows = (results || []).filter((r) => r.fetched && r.chars);
  if (!rows.length) return 0;
  const byUrl = new Map(samples().map((s) => [s.url, s]));
  for (const r of rows) {
    byUrl.set(r.url, { date: day(now), keyword, rank: r.rank, blogId: r.blogId, url: r.url, title: r.title, pub: r.pub || null, chars: r.chars, images: r.images, tables: r.tables ? 1 : 0, questions: r.questions, tf: titleFeatures(r.title, keyword), st: r.st || null, riser: r.riser?.kind || null, delta: r.riser?.delta ?? null, age: r.riser?.age ?? null });
  }
  store.writeJson(SAMPLES, [...byUrl.values()].slice(-900));
  const st = state();
  st.sampledAt = { ...st.sampledAt, [keyword]: day(now) };
  saveState(st);
  return rows.length;
}

// ── 통계
const sorted = (a) => a.filter((x) => x != null && !Number.isNaN(x)).sort((x, y) => x - y);
const quant = (a, q) => { const s = sorted(a); return s.length ? s[Math.min(s.length - 1, Math.floor((s.length - 1) * q))] : null; };
const rate = (a) => (a.length ? a.filter(Boolean).length / a.length : 0);
const pct = (x) => `${Math.round(x * 100)}%`;
export const NUMS = [
  ['chars', '글자 수', '자', 0.25, 'rel'], ['sections', '소제목 수', '개', 2, 'abs'], ['qHeads', '질문형 소제목', '개', 2, 'abs'], ['avgPara', '문단 평균 길이', '자', 0.25, 'rel'],
  ['introChars', '도입 길이', '자', 0.3, 'rel'], ['firstImagePos', '첫 사진까지 글자 수', '자', 0.3, 'rel'], ['imageGap', '사진 사이 글자 수', '자', 0.3, 'rel'], ['images', '사진 수', '장', 2, 'abs'],
  ['listRate', '목록형 문단 비율', '%', 0.15, 'pct'], ['boldPer1k', '강조 횟수(1000자당)', '회', 3, 'abs'], ['numPer1k', '숫자 개수(1000자당)', '개', 3, 'abs'], ['kwDensity', '검색어 등장(1000자당)', '회', 1, 'abs'],
];
const val = (s, k) => (k === 'chars' || k === 'images' ? s.st?.[k] ?? s[k] : s.st?.[k]);
function summarize(list) {
  const num = {};
  for (const [k] of NUMS) num[k] = quant(list.map((s) => val(s, k)), 0.5);
  const dist = (key) => {
    const v = list.map((s) => s.st?.[key]).filter(Boolean);
    return Object.fromEntries([...new Set(v)].map((t) => [t, v.filter((x) => x === t).length / v.length]));
  };
  return {
    n: list.length, num,
    tables: rate(list.map((s) => (s.st ? s.st.tables > 0 : s.tables))),
    kwIntro: rate(list.filter((s) => s.st?.kwIntro != null).map((s) => s.st.kwIntro)),
    tf: Object.fromEntries(Object.keys(TF_LABELS).map((k) => [k, rate(list.map((s) => s.tf?.[k]))])),
    introType: dist('introType'), outroType: dist('outroType'),
  };
}
export function benchmarks(list = samples()) {
  const g = { top: summarize(list.filter((s) => s.rank <= 3)), riser: summarize(list.filter((s) => s.riser)), rest: summarize(list.filter((s) => s.rank > 3 && !s.riser)), first: summarize(list.filter((s) => s.rank === 1)) };
  const insights = [];
  const fmt = (v, unit) => (v == null ? '-' : unit === '%' ? pct(v) : `${v}${unit}`);
  if (g.rest.n >= 4 && (g.top.n >= 4 || g.riser.n >= 3)) {
    const C = g.rest;
    const A = g.top.n >= 4 ? g.top : null;
    const R = g.riser.n >= 3 ? g.riser : null;
    const differs = (x, c, thr, kind) => x != null && c != null && (kind === 'rel' ? Math.abs(x - c) >= thr * Math.max(c, 1) : Math.abs(x - c) >= thr);
    const line = (label, a, r, c, unit) => `${label}: ${A ? `1~3위 ${fmt(a, unit)}` : ''}${A && R ? ' · ' : ''}${R ? `급상승 ${fmt(r, unit)}` : ''} · 4위 이하 ${fmt(c, unit)}`;
    for (const [k, label, unit, thr, kind] of NUMS) {
      const a = A?.num[k];
      const r = R?.num[k];
      const c = C.num[k];
      if (differs(a, c, thr, kind) || differs(r, c, thr, kind)) insights.push(line(label, a, r, c, unit));
    }
    if (differs(A?.tables, C.tables, 0.25, 'pct') || differs(R?.tables, C.tables, 0.25, 'pct')) insights.push(line('표가 있는 글', A?.tables, R?.tables, C.tables, '%'));
    if (differs(A?.kwIntro, C.kwIntro, 0.3, 'pct') || differs(R?.kwIntro, C.kwIntro, 0.3, 'pct')) insights.push(line('도입에 검색어 포함', A?.kwIntro, R?.kwIntro, C.kwIntro, '%'));
    for (const k of Object.keys(TF_LABELS)) if (differs(A?.tf[k], C.tf[k], 0.3, 'pct') || differs(R?.tf[k], C.tf[k], 0.3, 'pct')) insights.push(line(TF_LABELS[k], A?.tf[k], R?.tf[k], C.tf[k], '%'));
    for (const [key, name] of [['introType', '도입 방식'], ['outroType', '마무리 방식']]) {
      for (const t of new Set([...Object.keys(A?.[key] || {}), ...Object.keys(R?.[key] || {})])) {
        const a = A?.[key][t] || 0;
        const r = R?.[key][t] || 0;
        const c = C[key][t] || 0;
        if (Math.max(a, r) >= 0.5 && Math.max(a, r) - c >= 0.25) insights.push(`${name}: ${t} ${A ? `1~3위 ${pct(a)}` : ''}${A && R ? ' · ' : ''}${R ? `급상승 ${pct(r)}` : ''} · 4위 이하 ${pct(c)}`);
      }
    }
  }
  const rows = [...NUMS.map(([k, label, unit]) => ({ label, unit, top: g.top.num[k], riser: g.riser.num[k], rest: g.rest.num[k] })), { label: '표가 있는 글', unit: '%', top: g.top.tables, riser: g.riser.tables, rest: g.rest.tables }, { label: '도입에 검색어 포함', unit: '%', top: g.top.kwIntro, riser: g.riser.kwIntro, rest: g.rest.kwIntro }];
  return { n: list.length, structured: list.filter((s) => s.st).length, keywords: new Set(list.map((s) => s.keyword)).size, groups: g, top: g.top, rest: g.rest, riser: g.riser, first: g.first, insights, rows, enough: g.rest.n >= 4 && (g.top.n >= 4 || g.riser.n >= 3) };
}

// ── 설계도: 탑 3와 급상승 글의 짜임새에서 뽑은 권장 범위
const BP_KEYS = [['chars', '글자 수', '자'], ['sections', '소제목 수', '개'], ['qHeads', '질문형 소제목', '개'], ['avgPara', '문단 평균 길이', '자'], ['introChars', '도입 길이', '자'], ['firstImagePos', '첫 사진까지 글자 수', '자'], ['imageGap', '사진 사이 글자 수', '자'], ['images', '사진 수', '장']];
const mode = (arr) => {
  const v = arr.filter(Boolean);
  if (!v.length) return null;
  const c = new Map();
  v.forEach((x) => c.set(x, (c.get(x) || 0) + 1));
  const [t, n] = [...c.entries()].sort((a, b) => b[1] - a[1])[0];
  return { type: t, rate: n / v.length };
};
export function blueprint(list = samples()) {
  const ref = list.filter((s) => s.st && (s.rank <= 3 || s.riser));
  if (ref.length < 4) return null;
  const items = BP_KEYS.map(([k, label, unit]) => ({ key: k, label, unit, lo: quant(ref.map((s) => s.st[k]), 0.25), mid: quant(ref.map((s) => s.st[k]), 0.5), hi: quant(ref.map((s) => s.st[k]), 0.75) })).filter((i) => i.mid != null);
  return {
    n: ref.length, top: ref.filter((s) => s.rank <= 3).length, riser: ref.filter((s) => s.riser).length, items,
    tables: rate(ref.map((s) => s.st.tables > 0)), kwIntro: rate(ref.filter((s) => s.st.kwIntro != null).map((s) => s.st.kwIntro)),
    listRate: quant(ref.map((s) => s.st.listRate), 0.5), boldPer1k: quant(ref.map((s) => s.st.boldPer1k), 0.5),
    introType: mode(ref.map((s) => s.st.introType)), outroType: mode(ref.map((s) => s.st.outroType)),
  };
}
export function blueprintLines(bp) {
  if (!bp) return [];
  const it = (k) => bp.items.find((i) => i.key === k);
  const rng = (k) => { const i = it(k); return i ? `${i.lo}~${i.hi}${i.unit}(중앙 ${i.mid}${i.unit})` : null; };
  const L = [];
  if (rng('chars')) L.push(`글자 수 ${rng('chars')}`);
  if (rng('sections')) L.push(`소제목 ${rng('sections')}${rng('qHeads') ? `, 그중 질문형 ${rng('qHeads')}` : ''}`);
  if (rng('introChars')) L.push(`도입 ${rng('introChars')}${bp.introType ? `, 방식은 「${bp.introType.type}」 (${pct(bp.introType.rate)})` : ''}`);
  if (rng('avgPara')) L.push(`문단 평균 ${rng('avgPara')}`);
  if (rng('firstImagePos')) L.push(`첫 사진은 글자 ${rng('firstImagePos')} 지점`);
  if (rng('images')) L.push(`사진 ${rng('images')}${rng('imageGap') ? `, 사진 사이 ${rng('imageGap')}` : ''}`);
  L.push(`표 ${bp.tables >= 0.5 ? '있음' : '없어도 됨'} (${pct(bp.tables)}가 사용)`);
  if (bp.kwIntro >= 0.5) L.push(`도입 300자 안에 검색어를 넣음 (${pct(bp.kwIntro)})`);
  if (bp.outroType) L.push(`마무리 방식은 「${bp.outroType.type}」 (${pct(bp.outroType.rate)})`);
  return L;
}
// 우리 글을 설계도와 견준다 (범위는 사분위 범위에 15% 여유)
export function structureCheck(md, keyword = '') {
  const bp = blueprint();
  if (!bp) return [];
  const st = S.analyzeMd(md, keyword);
  const out = [];
  for (const i of bp.items) {
    const v = st[i.key];
    const lo = Math.floor(i.lo * 0.85);
    const hi = Math.ceil(i.hi * 1.15);
    const ok = v != null && v >= lo && (i.key === 'qHeads' || v <= hi); // 질문형은 많아도 해롭지 않아 모자랄 때만 지적
    out.push({ ok, name: `${i.label}`, detail: `우리 글 ${v == null ? '잴 수 없음' : v + i.unit} / 1위권 글 ${i.lo}~${i.hi}${i.unit} (중앙 ${i.mid}${i.unit})` });
  }
  if (keyword) { const tf = titleFeatures(S.analyzeMd(md, keyword) && (md.match(/^제목:\s*(.+)$/m) || md.match(/^#\s+(.+)$/m) || [])[1] || '', keyword); out.push({ ok: tf.kwEarly, name: '제목 앞쪽에 검색어', detail: `1위권 글처럼 「${keyword}」 의 낱말을 제목 앞 16자 안에 둡니다` }); }
  if (bp.tables >= 0.5) out.push({ ok: st.tables > 0, name: '표', detail: `우리 글 ${st.tables}개 / 1위권 글의 ${pct(bp.tables)}가 표를 씀` });
  if (bp.kwIntro >= 0.5 && keyword) out.push({ ok: st.kwIntro === true, name: '도입에 검색어', detail: `1위권 글의 ${pct(bp.kwIntro)}가 도입 300자 안에 검색어를 둠` });
  if (bp.introType && bp.introType.rate >= 0.5) out.push({ ok: st.introType === bp.introType.type, name: '도입 방식', detail: `우리 글 「${st.introType || '알 수 없음'}」 / 1위권 글 「${bp.introType.type}」 ${pct(bp.introType.rate)}` });
  return out;
}

// ── 실험: 1위 만들기·글 살리기로 쓴 글이 순위를 움직였는지 추적한다
const rankOf = (r) => (r == null ? 31 : r);
function latestRow(keyword) {
  const h = store.readJson('순위기록.json', []);
  return h.at(-1)?.rows.find((r) => r.keyword === keyword) || null;
}
export function registerExperiment({ id, keyword, md, kind = '1위 만들기', now = new Date() }) {
  const row = latestRow(keyword);
  const f = postFeatures(md, keyword);
  const all = experiments().filter((e) => e.id !== id);
  all.push({ id, kind, keyword, school: row?.school || '', title: f.title, startRank: row ? rankOf(row.rank) : 31, writtenAt: day(now), publishedAt: null, features: { chars: f.chars, images: f.images, tables: f.tables, questions: f.questions, sections: f.st.sections, introType: f.st.introType, tf: f.tf }, checks: [], outcome: null });
  store.writeJson(EXPERIMENTS, all.slice(-120));
}
export function setPublished(id, on, now = new Date()) {
  const all = experiments();
  const e = all.find((x) => x.id === id);
  if (!e) return false;
  e.publishedAt = on ? day(now) : null;
  e.checks = [];
  e.outcome = null;
  store.writeJson(EXPERIMENTS, all);
  return true;
}
export function afterRankCheck(entry) {
  const all = experiments();
  let changed = false;
  for (const e of all) {
    const row = entry.rows.find((r) => r.keyword === e.keyword);
    if (!row) continue;
    const match = row.myTitle && nz(row.myTitle).includes(nz(e.title).slice(0, 14));
    if (!e.publishedAt && match) { e.publishedAt = entry.date; changed = true; }
    if (!e.publishedAt) continue;
    e.checks.push({ date: entry.date, rank: rankOf(row.rank), mine: Boolean(match) });
    e.checks = e.checks.slice(-12);
    const days = Math.floor((new Date(entry.date) - new Date(e.publishedAt)) / 86400000);
    if (days >= 7) {
      const delta = e.startRank - rankOf(row.rank);
      e.outcome = { days, now: rankOf(row.rank), delta, mine: Boolean(match), verdict: delta >= 3 ? '올랐다' : delta <= -3 ? '내렸다' : '비슷' };
    }
    changed = true;
  }
  if (changed) store.writeJson(EXPERIMENTS, all);
}

// ── 학습 규칙: 코드가 근거 수로 상태를 정한다 (클로드는 제안만 한다)
const status = (r) => (r.dropped ? '폐기' : r.support >= 3 && r.against * 3 <= r.support ? '확인' : r.against >= 2 && r.against > r.support ? '폐기' : '가설');
export function applyUpdates(updates = [], note = '', now = new Date()) {
  const doc = rulesDoc();
  let n = 0;
  const live = () => doc.rules.filter((r) => status(r) !== '폐기').length;
  for (const u of Array.isArray(updates) ? updates : []) {
    const text = String(u?.text || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (u?.op === 'add' && text.length >= 6 && live() < 24 && !doc.rules.some((r) => nz(r.text) === nz(text))) {
      doc.rules.push({ id: 'r' + (Math.max(0, ...doc.rules.map((r) => Number(r.id.slice(1)))) + 1), text, support: 1, against: 0, born: day(now), why: String(u.why || '').slice(0, 160) });
      n += 1;
      continue;
    }
    const r = doc.rules.find((x) => x.id === u?.id);
    if (!r) continue;
    if (u.op === 'support') r.support += 1;
    else if (u.op === 'against') r.against += 1;
    else if (u.op === 'drop') r.dropped = true;
    else continue;
    n += 1;
  }
  doc.rules = doc.rules.map((r) => ({ ...r, status: status(r) }));
  doc.history.push({ date: day(now), changes: n, note: String(note || '').slice(0, 400) });
  doc.history = doc.history.slice(-40);
  store.writeJson(RULES, doc);
  return n;
}
export const activeRules = () => rulesDoc().rules.filter((r) => status(r) !== '폐기').map((r) => ({ ...r, status: status(r) }));

// ── 글 쓰기·계획·전략 지시문에 넣을 글
export function promptBlock(keyword = '') {
  const b = benchmarks();
  const bpLines = blueprintLines(blueprint());
  const rules = activeRules().sort((x, y) => (y.status === '확인') - (x.status === '확인') || y.support - x.support).slice(0, 10);
  const exps = experiments().filter((e) => e.outcome && (!keyword || e.keyword === keyword)).slice(-4);
  if (!b.insights.length && !rules.length && !exps.length && !bpLines.length) return '';
  const lines = ['## 학습된 1위 요건 (이 블로그에서 쌓인 측정과 실험입니다. 사실 규칙과 부딪치면 사실 규칙이 먼저입니다)'];
  if (bpLines.length) lines.push('탑 3와 급상승 글의 짜임새 설계도 (실제로 읽은 글에서 잰 값):', ...bpLines.map((x) => `- ${x}`));
  if (b.insights.length) lines.push('1위권 글이 아래쪽 글과 다른 점:', ...b.insights.slice(0, 6).map((x) => `- ${x}`));
  if (rules.length) lines.push('학습한 규칙:', ...rules.map((r) => `- [${r.status}] ${r.text} (근거 ${r.support}건${r.against ? `, 어긋난 경우 ${r.against}건` : ''})`));
  if (exps.length) lines.push(keyword ? `「${keyword}」 에서 지난 시도:` : '지난 시도:', ...exps.map((e) => `- 「${e.title.slice(0, 40)}」 ${e.startRank > 30 ? '30위 밖' : e.startRank + '위'} → ${e.outcome.now > 30 ? '30위 밖' : e.outcome.now + '위'} (${e.outcome.verdict}, ${e.outcome.days}일 뒤)`));
  lines.push('설계도의 수치는 따라야 할 정답이 아니라 1위권 글의 범위입니다. 「가설」 규칙은 참고만 하고 「확인」 규칙은 따릅니다.');
  return lines.join('\n');
}
export function counts() {
  const e = experiments();
  const r = activeRules();
  const s = samples();
  return { samples: s.length, structured: s.filter((x) => x.st).length, risers: s.filter((x) => x.riser).length, keywords: new Set(s.map((x) => x.keyword)).size, experiments: e.length, published: e.filter((x) => x.publishedAt).length, outcomes: e.filter((x) => x.outcome).length, rules: r.length, confirmed: r.filter((x) => x.status === '확인').length, runs: state().runs, lastLearnAt: state().lastLearnAt };
}
export function needsLearning() {
  const s = state();
  const c = counts();
  return c.samples - (s.samplesAtLearn || 0) >= 3 || c.outcomes > (s.outcomesAtLearn || 0);
}
export function markLearned(now = new Date()) {
  const c = counts();
  saveState({ ...state(), lastLearnAt: day(now), samplesAtLearn: c.samples, outcomesAtLearn: c.outcomes, runs: state().runs + 1 });
}
