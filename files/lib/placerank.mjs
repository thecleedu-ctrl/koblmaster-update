// 네이버 플레이스 순위를 공개 목록에서 읽고, 상위 3곳과 견줘 먼저 할 일을 뽑는다. 로그인·쓰기는 하지 않는다.
// 리뷰 글·사진은 읽더라도 남기지 않고, 번호·이름·업종·개수만 저장한다.
import * as store from './store.mjs';
import * as place from './place.mjs';
import { subjectWord, withTrend } from './rank.mjs';

const HISTORY = '플레이스순위.json';
export const DEPTH = 50;
const H = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36', 'Accept-Language': 'ko-KR' };
const num = (v) => Number(String(v ?? '').replace(/,/g, '')) || 0;

export function keywords(s = store.settings()) {
  const sub = subjectWord(s), { si = '', gu = '', dong = '' } = s.region || {};
  const out = [dong && `${dong} ${sub}학원`, dong && `${dong} 학원`, gu && `${[si, gu].filter(Boolean).join(' ')} ${sub}학원`, ...(s.placeKeywords || [])];
  return [...new Set(out.filter(Boolean))];
}

// 화면에 심어 둔 자료(__APOLLO_STATE__)만 꺼낸다. 꼴이 바뀌어 못 읽으면 null.
export function state(html) {
  const mark = '__APOLLO_STATE__ = ', t = String(html), from = t.indexOf(mark);
  if (from < 0) return null;
  const start = from + mark.length;
  let depth = 0, quoted = false;
  for (let i = start; i < t.length; i += 1) {
    const c = t[i];
    if (quoted) { if (c === '\\') i += 1; else if (c === '"') quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === '{') depth += 1;
    else if (c === '}' && --depth === 0) { try { return JSON.parse(t.slice(start, i + 1)); } catch { return null; } }
  }
  return null;
}
// 광고(adBusinesses)는 빼고 일반 목록의 순서만 읽는다. 못 읽으면 null, 결과가 없으면 [].
export function parseList(html) {
  const a = state(html);
  const key = Object.keys(a?.ROOT_QUERY || {}).find((k) => k.startsWith('placeList('));
  const items = key && a.ROOT_QUERY[key]?.businesses?.items;
  if (!Array.isArray(items)) return null;
  return items.map((x) => a[x.__ref]).filter((x) => x?.id).slice(0, DEPTH)
    .map((x, i) => ({ rank: i + 1, id: String(x.id), name: String(x.name || ''), category: String(x.category || ''), blog: num(x.blogCafeReviewCount), photos: num(x.imageCount) }));
}
export function parseDetail(html, id) {
  const b = state(html)?.[`PlaceDetailBase:${id}`];
  if (!b) return null;
  const m = b.missingInfo || {};
  const filled = (v) => (typeof v === 'boolean' ? !v : null);
  return { id, name: String(b.name || ''), category: String(b.category || ''), visitor: num(b.visitorReviewsTotal), blog: num(b.cafeBlogReviewsTotal), description: filled(m.isDescriptionMissing), directions: filled(m.isAccessorMissing), conveniences: filled(m.isConveniencesMissing) };
}

const get = async (url) => {
  const res = await fetch(url, { headers: H, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`플레이스를 읽지 못했습니다 (${res.status}).`);
  return res;
};
export const search = async (kw) => parseList(await (await get(`https://pcmap.place.naver.com/place/list?query=${encodeURIComponent(kw)}`)).text());
export const detail = async (id) => parseDetail(await (await get(`https://m.place.naver.com/place/${id}/home`)).text(), id);
export const idOf = (url) => (String(url).match(/\/(?:place|restaurant|hospital|hairshop|accommodation)\/(\d{5,})/) || [])[1] || null;
// «공유» 로 받은 naver.me 주소에는 번호가 없어 한 번 따라가 본다.
export async function resolveId(url) {
  if (!place.NAVER_RE.test(url)) return null;
  return idOf(url) || idOf((await get(url)).url);
}

// 목록에 많이 쓰인 업종 셋. 상위 3곳만 보면 토익 학원처럼 대상이 다른 곳에 치우칠 수 있다.
function common(found) {
  const n = {};
  for (const x of found) if (x.category) n[x.category] = (n[x.category] || 0) + 1;
  return Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k);
}
export const history = () => store.readJson(HISTORY, []);

export async function check(onStage = () => {}, { wait = 1300, searcher = search, detailer = detail, resolver = resolveId } = {}) {
  const url = place.info().naverUrl;
  if (!url) return { ok: false, message: '네이버 플레이스 주소가 없습니다. 「플레이스」 메뉴에 주소를 먼저 적어 주세요.' };
  const list = keywords();
  if (!list.length) return { ok: false, message: '지역이 비어 있습니다. 「정체성」 에서 동네를 먼저 적어 주세요.' };
  const id = await resolver(url).catch(() => null);
  if (!id) return { ok: false, message: '플레이스 주소에서 업체 번호를 찾지 못했습니다. 「플레이스」 메뉴에 m.place.naver.com/place/숫자 꼴의 주소를 넣어 주세요.' };
  const rest = () => new Promise((r) => setTimeout(r, wait));
  const rows = [];
  for (const [i, keyword] of list.entries()) {
    onStage(`${i + 1} / ${list.length} 「${keyword}」`);
    const found = await searcher(keyword).catch(() => null);
    const mine = found?.find((x) => x.id === id);
    rows.push({ keyword, rank: mine?.rank || null, photos: mine?.photos ?? null, count: found?.length || 0, failed: !found, top: (found || []).slice(0, 3), cats: common(found || []) });
    await rest();
  }
  if (rows.every((r) => r.failed)) return { ok: false, message: '네이버 플레이스 목록을 읽지 못했습니다. 잠시 뒤에 다시 눌러 주세요.' };
  onStage('상위 3곳과 견주기');
  const base = rows.find((r) => r.top.length);
  const mine = await detailer(id).catch(() => null);
  const top = [];
  for (const t of base?.top || []) {
    await rest();
    const d = await detailer(t.id).catch(() => null);
    top.push({ ...t, visitor: d ? d.visitor : null });
  }
  const entry = { date: new Date().toISOString(), id, depth: DEPTH, rows, base: base?.keyword || '', mine: mine && { ...mine, photos: rows.find((r) => r.photos !== null)?.photos ?? null }, top };
  store.writeJson(HISTORY, [...history(), entry].slice(-60));
  store.log(`플레이스 순위 확인 ${rows.filter((r) => r.rank).length}/${rows.length} 검색어에서 ${DEPTH}위 안`);
  return { ok: true, entry };
}

// 할 일: 확인된 값만으로 판정한다. 값을 못 읽은 항목은 넣지 않는다.
export function todo(e, registered = place.nameOf()) {
  if (!e?.mine) return [];
  const m = e.mine, out = [];
  const add = (ok, label, why) => out.push({ ok, label, why });
  const cats = e.rows.find((r) => r.keyword === e.base)?.cats || [];
  if (cats.length && m.category) add(cats.includes(m.category), '업종', `지금 «${m.category}», 「${e.base}」 목록에 많은 업종은 «${cats.join('·')}» 입니다. 실제로 하는 수업에 가장 맞는 업종인지 스마트플레이스에서 확인합니다.`);
  if (m.description !== null) add(m.description, '상세설명', '「플레이스」 메뉴에서 지은 상세설명을 스마트플레이스에 붙입니다. 대표 키워드 5개도 함께 넣습니다.');
  if (m.directions !== null) add(m.directions, '찾아오는 길', '건물의 표지와 층, 주차를 적습니다.');
  if (m.conveniences !== null) add(m.conveniences, '편의시설·서비스', '주차, 무선 인터넷, 상담 예약처럼 실제로 있는 것만 고릅니다.');
  add(m.name === registered, '등록 이름', `네이버에는 «${m.name}», 코블마스터에는 «${registered}» 로 되어 있습니다. 플레이스·블로그·홈페이지에서 같아야 합니다.`);
  const compare = (key, label, how) => {
    const v = e.top.map((x) => x[key]).filter((x) => typeof x === 'number');
    if (!v.length || typeof m[key] !== 'number') return;
    const avg = Math.round(v.reduce((a, b) => a + b, 0) / v.length);
    add(m[key] >= avg, label, `우리 ${m[key]}개, 상위 3곳 평균 ${avg}개. ${how}`);
  };
  compare('visitor', '방문자 리뷰', '받은 리뷰에는 빠짐없이 답글을 답니다. 리뷰에 보상을 걸거나 대신 쓰게 하는 일은 규정 위반입니다.');
  compare('blog', '블로그 리뷰', '우리 블로그 글 끝에 플레이스 지도를 넣어 글과 플레이스를 잇습니다.');
  compare('photos', '사진', '교실·교재·수업 자료 사진을 더 올립니다. 학생 얼굴은 동의를 받은 것만 씁니다.');
  return out.sort((a, b) => a.ok - b.ok);
}

export function view() {
  const h = history(), last = h.at(-1) || null;
  // 플레이스 주소를 다른 업체로 바꿨으면 지난 기록과 견주지 않는다.
  const prev = h.at(-2)?.id === last?.id ? h.at(-2) : null;
  return { ranks: last && withTrend(last, prev), todo: todo(last), keywords: keywords(), hasUrl: Boolean(place.info().naverUrl) };
}
