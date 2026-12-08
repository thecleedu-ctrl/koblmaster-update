// 1위 학습 실행: 탑 3·급상승 글 읽기 → 짜임새 기록 → 클로드가 규칙 갱신을 제안 → 코드가 근거로 적용.
import * as store from './store.mjs';
import * as engine from './engine.mjs';
import * as rank from './rank.mjs';
import * as naver from './naver.mjs';
import * as learn from './learn.mjs';

// 한 검색어: 위 5개 + 급상승 글(최근 올라와 10위 안, 또는 지난 확인보다 5계단 이상 상승)을 읽는다. 우리 글도 포함한다.
export async function crawl(keyword, { n = 5, extra = 4, wait = 1000, searcher = rank.search, fetcher = naver.fetchPost, onStage = () => {} } = {}) {
  let found;
  try {
    found = await searcher(keyword);
  } catch {
    return { keyword, results: [], searched: false };
  }
  const risers = learn.risersFor(keyword, found);
  const byUrl = new Map(found.map((f) => [f.url, f]));
  const picks = new Map();
  for (const f of found.slice(0, n)) picks.set(f.url, f);
  for (const u of [...risers.keys()].slice(0, extra)) if (byUrl.get(u)) picks.set(u, byUrl.get(u));
  const list = [...picks.values()].sort((a, b) => a.rank - b.rank);
  const results = [];
  for (const [i, f] of list.entries()) {
    onStage(`「${keyword}」 ${f.rank}위 글 짜임새 읽기 (${i + 1} / ${list.length})`);
    let p = null;
    try {
      p = await fetcher(f.url, keyword);
    } catch {}
    results.push({ rank: f.rank, title: f.title, blogId: f.blogId, url: f.url, pub: f.pub || p?.date || null, fetched: Boolean(p), chars: p?.st?.chars ?? p?.chars, images: p?.st?.images ?? p?.images, tables: p?.st?.tables ?? p?.tables, questions: p?.questions, st: p?.st || null, riser: risers.get(f.url) || null });
    if (i < list.length - 1 && wait) await new Promise((r) => setTimeout(r, wait));
  }
  return { keyword, results, searched: true };
}

// 오래 안 본 검색어부터 읽는다.
export async function collect({ max = 3, per = 5, onStage = () => {}, deps = {} } = {}) {
  const entry = rank.latest();
  if (!entry) return { ok: false, message: '먼저 [순위 확인] 을 눌러 주세요.', added: 0 };
  const st = learn.state();
  const rows = entry.rows
    .filter((r) => !r.failed)
    .sort((a, b) => String(st.sampledAt[a.keyword] || '').localeCompare(String(st.sampledAt[b.keyword] || '')) || (b.rank ?? 99) - (a.rank ?? 99))
    .slice(0, max);
  let added = 0;
  let risers = 0;
  for (const r of rows) {
    const c = await crawl(r.keyword, { n: per, onStage, ...deps });
    added += learn.recordSamples(r.keyword, c.results);
    risers += c.results.filter((x) => x.riser).length;
  }
  return { ok: true, added, risers, keywords: rows.map((r) => r.keyword) };
}

const f1 = (v, u = '') => (v == null ? '-' : `${v}${u}`);
export function learnPrompt() {
  const b = learn.benchmarks();
  const bp = learn.blueprintLines(learn.blueprint());
  const rules = learn.activeRules();
  const exps = learn.experiments().filter((e) => e.outcome);
  const waiting = learn.experiments().filter((e) => !e.outcome).length;
  const recent = learn.samples().filter((s) => s.st && (s.rank <= 3 || s.riser)).sort((x, y) => String(y.date).localeCompare(String(x.date))).slice(0, 16);
  const row = (s) => `- ${s.keyword} ${s.rank}위${s.riser ? `(급상승 ${s.riser === 'new' ? '신규' : '상승'})` : ''} 「${s.title.slice(0, 36)}」 | ${s.st.chars}자 소제목${s.st.sections}(질문${s.st.qHeads}) 문단${f1(s.st.avgPara, '자')} 도입${s.st.introChars}자(${s.st.introType || '-'}) 첫사진${f1(s.st.firstImagePos)} 사진${s.st.images} 표${s.st.tables} 마무리:${s.st.outroType || '-'} 설계도:${s.st.seq}`;
  return `당신은 학원 블로그의 검색 순위를 연구하는 분석가입니다. 이 블로그가 읽은 탑 3 글과 급상승 글의 짜임새로 「1위가 되는 요건」 규칙을 갱신해 주세요.

[표본] 위쪽 글 ${b.n}편(검색어 ${b.keywords}개, 짜임새를 잰 것 ${b.structured}편). 1~3위 ${b.top.n}편, 급상승 ${b.riser.n}편, 4위 이하 ${b.rest.n}편. ${b.enough ? '' : '아직 표본이 적어 비교가 어렵습니다.'}
[1위권 글이 아래쪽 글과 다른 점 (코드가 잰 것)]
${b.insights.length ? b.insights.map((x) => `- ${x}`).join('\n') : '(뚜렷한 차이가 아직 없습니다)'}
[탑 3·급상승 글의 평균 설계도]
${bp.length ? bp.map((x) => `- ${x}`).join('\n') : '(아직 만들 수 없습니다)'}

[최근에 읽은 탑 3·급상승 글의 짜임새] (설계도 P=본문 H=소제목 I=사진 T=표 Q=인용 -=구분선)
${recent.length ? recent.map(row).join('\n') : '(아직 없음)'}

[우리 글 실험 결과] (1위 만들기·글 살리기로 쓴 글이 발행된 뒤 순위가 어떻게 되었는지. 발행 대기 ${waiting}건)
${exps.length ? exps.map((e) => `- 「${e.title.slice(0, 40)}」 검색어 「${e.keyword}」 ${e.startRank > 30 ? '30위 밖' : e.startRank + '위'} → ${e.outcome.now > 30 ? '30위 밖' : e.outcome.now + '위'} (${e.outcome.verdict}, ${e.outcome.days}일 뒤, 글 ${e.features.chars}자·소제목 ${e.features.sections ?? '-'}·사진 ${e.features.images}장·표 ${e.features.tables ? '있음' : '없음'}, 제목 앞쪽에 검색어 ${e.features.tf?.kwEarly ? '있음' : '없음'})`).join('\n') : '(아직 결과가 나온 실험이 없습니다)'}

[지금의 학습 규칙]
${rules.length ? rules.map((r) => `- ${r.id} [${r.status}] ${r.text} (근거 ${r.support}, 어긋남 ${r.against})`).join('\n') : '(아직 없음)'}

규칙:
- 위 자료에 보이는 것만 근거로 삼습니다. 네이버의 실제 계산식을 안다고 가정하지 않고, 상관을 원인처럼 단정하지 않습니다.
- 글 구조(도입 방식, 소제목 구성, 문단 길이, 사진 배치, 표, 마무리)에서 탑 3와 급상승 글이 공통으로 보이는 짜임새를 찾아 「글을 이렇게 짠다」 꼴의 규칙으로 만듭니다.
- 표본이 작으면 add 는 최대 2개까지만 하고 「가설」 로 둡니다. 기존 규칙과 같은 방향의 새 근거가 보이면 support, 반대 근거가 보이면 against, 반복해서 어긋난 규칙은 drop 합니다.
- 규칙은 글 쓸 때 바로 따를 수 있는 한 문장(예: 「소제목 아래 첫 문장에 답을 먼저 쓰고 표로 정리한다」)이며, 이 블로그의 자료에서 나온 것만 씁니다. 학교 이름이나 다른 블로그 이름을 넣지 않습니다.
- 한 번에 add 3개, 변경 전체 8개를 넘기지 않습니다.
- 아래 JSON 만 출력합니다. 설명이나 코드 울타리를 붙이지 않습니다.

{"updates":[{"op":"add","text":"규칙 문장","why":"근거 한 줄"},{"op":"support","id":"r1"},{"op":"against","id":"r2"},{"op":"drop","id":"r3"}],
 "note":"이번 학습에서 알게 된 것 2~3줄",
 "next":["다음에 시험해 볼 가설 1~3개"]}`;
}

export function parseLearn(text) {
  const t = String(text).trim().replace(/^```[a-z]*\n/i, '').replace(/\n```\s*$/, '');
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try {
    const j = JSON.parse(t.slice(a, b + 1));
    if (!Array.isArray(j.updates)) return null;
    return { updates: j.updates.slice(0, 8), note: String(j.note || '').slice(0, 400), next: (Array.isArray(j.next) ? j.next : []).map((x) => String(x).slice(0, 140)).slice(0, 3) };
  } catch {
    return null;
  }
}

export async function learnNow(onStage = () => {}) {
  onStage('1위 요건 학습 중');
  const r = await engine.ask(learnPrompt(), { timeoutMs: 300000 });
  if (!r.ok) return { ok: false, engineError: r };
  const p = parseLearn(r.text);
  if (!p) return { ok: false, engineError: { message: '학습 결과를 읽지 못했습니다. 다시 눌러 주세요.' } };
  const changed = learn.applyUpdates(p.updates, p.note);
  learn.markLearned();
  store.writeJson('학습/다음가설.json', { date: new Date().toISOString(), next: p.next });
  store.log(`1위 학습 ${changed}건 반영`);
  return { ok: true, changed, note: p.note, next: p.next };
}

// 한 번의 학습 주기: 읽기 → (새 자료가 있으면) 학습
export async function cycle({ onStage = () => {}, deps = {}, force = false, max = 4, per = 5 } = {}) {
  const c = await collect({ onStage, deps, max, per });
  if (!c.ok) return c;
  if (!force && !learn.needsLearning()) return { ok: true, added: c.added, risers: c.risers, learned: false, message: '새 자료가 적어 학습은 건너뛰었습니다.' };
  const l = await learnNow(onStage);
  return { ...l, added: c.added, risers: c.risers, learned: Boolean(l.ok) };
}
