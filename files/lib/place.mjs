// 네이버 플레이스·구글 비즈니스 프로필에 올릴 글을 짓는다. 근거는 «플레이스 정보» 메모와 설정(학원명·주소·연락)뿐이다.
// 올리기는 원장이 직접 한다. 리뷰 원문은 이름이 들어 있을 수 있어 저장하지도, 기록에 남기지도 않는다.
import * as engine from './engine.mjs';
import * as store from './store.mjs';
import * as identity from './identity.mjs';
import { HYPE } from './lint.mjs';

// 글자 수 한도: 구글 설명 750자·게시물 1,500자, 네이버 대표 키워드 5개 — 업계 글로 확인한 값(공식 도움말 대조 전, 2026-12-17). 네이버 상세설명 한도는 확인하지 못해 묶지 않고, 프롬프트의 600·300자는 권하는 분량이다.
export const LIMIT = { googleDesc: 750, googlePost: 1500, keywords: 5 };
const BAD = [...HYPE, /1위/, /적중/];

export const NAVER_RE = /^https:\/\/(naver\.me|m\.place\.naver\.com|map\.naver\.com|pcmap\.place\.naver\.com)\//;
export const info = () => ({ name: '', facts: '', naverUrl: '', googleUrl: '', hours: '', ...(store.settings().place || {}) });
export function saveInfo(b) {
  const cut = (v, n) => String(v || '').trim().slice(0, n);
  store.saveSettings({ place: { name: cut(b.name, 80), facts: cut(b.facts, 4000), naverUrl: cut(b.naverUrl, 300), googleUrl: cut(b.googleUrl, 300), hours: cut(b.hours, 300) } });
}
const where = (s) => s.address || [s.region.si, s.region.gu, s.region.dong].filter(Boolean).join(' ');
// 연락 칸은 «상담 010-… / 문의 052-…» 처럼 적혀 있어 첫 전화번호만 꺼낸다.
export const phone = (t) => (String(t || '').match(/0\d{1,2}-\d{3,4}-\d{4}/) || [''])[0];
const tel = (s) => (s.phones || [])[0] || phone(s.contact);
const NAVER = NAVER_RE;
const GOOGLE = /^https:\/\/(g\.page|maps\.app\.goo\.gl|www\.google\.com\/maps|maps\.google\.com|business\.google\.com|g\.co\/kgs)\b/;

// 순위 요소(적합도·인기도·거리·정보 충실성) 가운데 이 화면에서 채울 수 있는 것만 점검한다.
export function checklist(s = store.settings(), p = info()) {
  return [
    { ok: Boolean(nameOf(s, p)), label: '학원 이름', why: '세 곳(플레이스·구글·홈페이지)에 한 글자도 다르지 않게 씁니다. 아래 «플레이스에 등록된 이름» 칸에 적습니다(비우면 정체성의 학원 이름).' },
    { ok: Boolean(s.address), label: '도로명 주소', why: '동 이름만으로는 부족합니다. 이름·주소·전화가 어디서나 같아야 검색이 같은 학원으로 묶습니다. «정체성» 의 도로명 주소 칸에 적습니다.' },
    { ok: Boolean(tel(s)), label: '전화번호', why: '정체성에서 적습니다.' },
    { ok: Boolean(p.facts.trim()), label: '플레이스 정보 메모', why: '소개글·키워드·소식은 이 메모에 적힌 사실로만 짓습니다.' },
    { ok: NAVER.test(p.naverUrl), label: '네이버 플레이스 주소', why: '스마트플레이스 «공유» 로 얻은 주소(naver.me/…). 홈페이지 구조화 데이터와 블로그 글 끝에 씁니다.' },
    { ok: GOOGLE.test(p.googleUrl), label: '구글 비즈니스 프로필 주소', why: '구글 지도에서 «공유» 로 얻은 주소(maps.app.goo.gl/…).' },
    { ok: Boolean(p.hours.trim()), label: '수업·상담 시간', why: '정보 충실성 항목입니다. 두 곳에 같은 시간을 적습니다.' },
  ];
}

// 플레이스에 등록된 이름이 블로그용 학원 이름과 다를 수 있어 따로 둔다(비우면 학원 이름).
export const nameOf = (s = store.settings(), p = info()) => p.name || s.academy;
const facts = (s, p) => `학원 이름(이 표기 그대로만 씁니다): ${nameOf(s, p)}
주소: ${where(s) || '(없음)'}
연락: ${s.contact || '(없음)'}
과목·대상: ${s.subject || '(없음)'}
관내 학교: ${[...s.schools.high, ...s.schools.middle, ...s.schools.elementary].join(', ') || '(없음)'}
수업·상담 시간: ${p.hours || '(없음)'}
원장이 적은 사실:
${p.facts}

[정체성 문서 — 학원 기본·강점 부분의 사실만 씁니다. «(적어 주세요)» 같은 빈칸은 무시합니다]
${identity.text().slice(0, 4000)}`;

export function prompt(s = store.settings(), p = info()) {
  return `학원의 네이버 플레이스와 구글 비즈니스 프로필에 올릴 글을 써 주세요. 동네 학부모가 «${s.region.dong || s.region.gu || '우리 동네'} ${s.subject || '학원'}» 처럼 검색했을 때 이 학원이 무엇을 하는 곳인지 바로 알 수 있게 합니다.

[확인된 사실 — 이것만 씁니다]
${facts(s, p)}

규칙:
- 위 사실에 없는 수치·실적·합격·강사 경력·시설·가격·이벤트를 새로 넣지 않습니다. 모르면 쓰지 않습니다.
- 과장·보장 표현(무조건·100%·1등·1위·최고·보장·적중·합격 확실)을 쓰지 않습니다. 학생 이름·성적은 쓰지 않습니다.
- 리뷰를 부탁하거나 리뷰에 보상을 약속하는 문장을 쓰지 않습니다(플랫폼 규정 위반).
- 지역명과 과목·대상 낱말을 자연스럽게 넣되 같은 낱말을 억지로 되풀이하지 않습니다.
- naver.keywords 는 학부모가 실제로 칠 검색어 5개(지역명만 있는 낱말 제외).
- naver.intro 는 네이버 플레이스 상세설명: 첫 두 문장에 누구를 무엇을 어떻게 가르치는지, 이어서 사실에 있는 수업 방식·대상·시간. 600자 안팎.
- naver.directions 는 찾아오는 길: 주소와 사실에 있는 표지만. 사실에 없으면 주소 한 줄.
- naver.news 는 플레이스 «소식» 글 3개: 사실에 있는 내용(수업 안내·시험 대비 방식·상담 안내)으로, 제목 30자 안, 본문 300자 안.
- google.description 은 구글 프로필 설명: 750자를 넘지 않고, 첫 250자 안에 핵심(누구·무엇·어디)을 씁니다. 연락처·링크는 넣지 않습니다(구글 규정).
- google.posts 는 구글 프로필 게시물 3개, 각각 1,500자를 넘지 않고 300자 안팎.
- 출력은 아래 꼴의 JSON 하나뿐입니다. 설명·코드 울타리를 붙이지 않습니다.
{"naver":{"keywords":["",""],"intro":"","directions":"","news":[{"title":"","body":""}]},"google":{"description":"","posts":[""]}}`;
}

// 받은 글을 검사해 고칠 점을 붙인다. 한도를 넘은 글은 자르지 않고 알린다(자르면 문장이 깨진다).
export function check(d) {
  const warn = [];
  const all = [d.naver.intro, d.naver.directions, ...d.naver.news.flatMap((n) => [n.title, n.body]), d.google.description, ...d.google.posts, ...d.naver.keywords].join('\n');
  for (const re of BAD) if (re.test(all)) warn.push(`과장·보장으로 읽히는 말(${String(re).slice(1, -1)})이 있습니다. 올리기 전에 지워 주세요.`);
  if (d.naver.keywords.length > LIMIT.keywords) warn.push(`대표 키워드가 ${d.naver.keywords.length}개입니다. 5개만 고릅니다.`);
  if (d.google.description.length > LIMIT.googleDesc) warn.push(`구글 설명이 ${d.google.description.length}자로 750자를 넘습니다.`);
  d.google.posts.forEach((x, i) => { if (x.length > LIMIT.googlePost) warn.push(`구글 게시물 ${i + 1} 이 1,500자를 넘습니다.`); });
  if (/(https?:\/\/|\d{2,3}-\d{3,4}-\d{4})/.test(d.google.description)) warn.push('구글 설명에 링크나 전화번호가 있습니다. 구글 규정상 설명에는 넣지 않습니다.');
  return warn;
}
const arr = (v) => (Array.isArray(v) ? v : []);
export function parse(text) {
  const m = String(text).match(/\{[\s\S]*\}/);
  if (!m) return null;
  let j;
  try { j = JSON.parse(m[0]); } catch { return null; }
  const str = (v) => String(v || '').trim();
  return {
    naver: { keywords: arr(j.naver?.keywords).map(str).filter(Boolean), intro: str(j.naver?.intro), directions: str(j.naver?.directions), news: arr(j.naver?.news).map((n) => ({ title: str(n?.title), body: str(n?.body) })).filter((n) => n.body) },
    google: { description: str(j.google?.description), posts: arr(j.google?.posts).map(str).filter(Boolean) },
  };
}

export const FILE = '플레이스글.json';
export const last = () => store.readJson(FILE, null);
export async function make(now = new Date()) {
  const s = store.settings(), p = info();
  if (!s.academy || !p.facts.trim()) return { ok: false, engineError: { message: '학원 이름과 «플레이스 정보» 메모를 먼저 적어 주세요. 적힌 사실로만 글을 짓습니다.' } };
  const r = await engine.ask(prompt(s, p), { timeoutMs: 300000 });
  if (!r.ok) return { ok: false, engineError: r };
  const d = parse(r.text);
  if (!d || !d.naver.intro || !d.google.description) return { ok: false, engineError: { message: '글을 짜지 못했습니다. 다시 눌러 주세요.' } };
  const out = { ...d, warn: check(d), date: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}` };
  store.writeJson(FILE, out);
  store.log('플레이스 글 만듦');
  return { ok: true, ...out };
}

// 리뷰 답글 초안. 리뷰는 받은 자리에서만 쓰고 버린다.
export function replyPrompt(platform, review, s = store.settings()) {
  return `${s.academy || '학원'} 원장이 ${platform === 'google' ? '구글' : '네이버 플레이스'} 리뷰에 달 답글 초안을 두 가지 써 주세요.

[리뷰]
${review}

규칙:
- 리뷰에 적힌 구체적인 내용 한두 가지를 짚어 고마움을 전합니다. 리뷰에 없는 일을 지어내지 않습니다.
- 학생·학부모 이름, 성적, 반 이름 같은 개인 정보는 리뷰에 있어도 답글에 옮기지 않습니다.
- 불만 리뷰면 변명하지 않고 사과와 고칠 점, 직접 이야기할 수 있는 방법(학원으로 연락)을 짧게 씁니다.
- 과장·보장 표현과 광고 문구, 다른 리뷰를 부탁하는 말을 쓰지 않습니다.
- 지역명이나 과목 낱말은 어울릴 때만 한 번 씁니다.
- 각 답글은 2~4문장, 따뜻한 존댓말.
- 출력은 {"replies":["",""]} JSON 하나뿐입니다.`;
}
export async function reply(platform, review) {
  const text = String(review || '').trim().slice(0, 3000);
  if (!text) return { ok: false, engineError: { message: '리뷰 내용을 붙여 넣어 주세요.' } };
  const r = await engine.ask(replyPrompt(platform, text), { timeoutMs: 180000, noPersist: true });
  if (!r.ok) return { ok: false, engineError: r };
  let replies = [];
  try { replies = arr(JSON.parse((r.text.match(/\{[\s\S]*\}/) || ['{}'])[0]).replies).map((x) => String(x).trim()).filter(Boolean); } catch {}
  if (!replies.length) return { ok: false, engineError: { message: '답글을 짓지 못했습니다. 다시 눌러 주세요.' } };
  return { ok: true, replies, warn: replies.some((x) => BAD.some((re) => re.test(x))) ? ['과장·보장으로 읽히는 말이 있습니다. 고친 뒤 올려 주세요.'] : [] };
}

// 홈페이지 <head> 에 붙일 구조화 데이터. 확인된 값만 넣는다(좌표·시간 형식은 원장이 확인한 것만).
export function jsonLd(s = store.settings(), p = info()) {
  const same = [s.blogUrl, NAVER.test(p.naverUrl) && p.naverUrl, GOOGLE.test(p.googleUrl) && p.googleUrl].filter(Boolean);
  const o = {
    '@context': 'https://schema.org',
    '@type': 'EducationalOrganization',
    name: nameOf(s, p),
    ...(s.homepage ? { url: s.homepage } : {}),
    ...(tel(s) ? { telephone: tel(s) } : {}),
    ...(s.address ? { address: { '@type': 'PostalAddress', streetAddress: s.address, addressLocality: s.region.gu || undefined, addressRegion: s.region.si || undefined, addressCountry: 'KR' } } : {}),
    ...(s.region.dong || s.region.gu ? { areaServed: [s.region.si, s.region.gu, s.region.dong].filter(Boolean).join(' ') } : {}),
    ...(GOOGLE.test(p.googleUrl) ? { hasMap: p.googleUrl } : {}),
    ...(same.length ? { sameAs: same } : {}),
  };
  return `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
}
