import * as slots from './slots.mjs';

export const HYPE = [/무조건/, /100\s?%/, /1등(?!급)/, /최고(?!\s?난도)/, /보장/, /합격\s?확실/];
const COMMON_SCHOOL_WORDS = /^(예비|일반|특목|자사|외|과학|영재|국제|특성화|마이스터|인문계|전문계|우리|같은|다른|어느|여|남|공|사립|공립|자율|명문|상위권|중|고|초|집|들|가자)$/;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function bannedRe(word) {
  if (word === '1등') return /1등(?!급)/;
  return new RegExp(esc(word));
}

export function run(md, { banned = [], schools = [], phoneAllow = [], academy = '', noNameInFirstLines = false } = {}) {
  const out = [];
  const add = (level, code, message) => out.push({ level, code, message });
  const p = slots.parse(md);
  const text = p.body;

  if (!p.title) add('fail', 'title', '글 제목(# 으로 시작하는 줄)이 없습니다.');
  for (const w of banned) if (bannedRe(w).test(text)) add('fail', 'banned', `금지어 「${w}」 가 글에 들어 있습니다.`);
  for (const re of HYPE) {
    const m = text.match(re);
    if (m && !banned.some((w) => m[0].includes(w) || w.includes(m[0]))) add('fail', 'hype', `과장 표현 「${m[0]}」 가 글에 들어 있습니다.`);
  }
  const len = slots.plainLength(md);
  if (len < 1500) add('warn', 'short', `분량이 공백 제외 ${len}자입니다. 권장은 1,500자 이상입니다. 근거 자료를 더 넣으면 늘릴 수 있습니다.`);
  if (p.slots.length < 3) add('warn', 'slots', `이미지 자리(📷)가 ${p.slots.length}곳입니다. 3곳 이상을 권장합니다.`);

  const known = new Set(schools);
  const seen = new Set();
  for (const m of text.matchAll(/([가-힣]{1,6}?)(여자고등학교|고등학교|중학교|초등학교|여고|여중|고|중|초)(?=[\s,.·)\]0-9~]|[은는이가을를의에도와과로]|$)/gm)) {
    const stem = m[1];
    const name = stem + m[2];
    if (COMMON_SCHOOL_WORDS.test(stem) || stem.length < 2 || seen.has(name)) continue;
    if (!/(고|중|초|여고|여중|고등학교|중학교|초등학교)$/.test(name)) continue;
    const short = name.replace('고등학교', '고').replace('중학교', '중').replace('초등학교', '초').replace('여자고', '여고');
    if (known.has(name) || known.has(short) || [...known].some((k) => k.endsWith(short) || short.endsWith(k))) continue;
    if (!/[고중초]$/.test(short)) continue;
    // 「집중」「최고」「연중」 같은 보통 낱말을 거른다: 뒤에 학년·시험 낱말이 붙거나 학교 꼴이 뚜렷한 것만.
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 8);
    if (!/^\s?(\d학년|학생|영어|내신|시험|기말|중간|기출|학부모)/.test(after) && !/(고등학교|중학교|초등학교|여고|여중)$/.test(name)) continue;
    seen.add(name);
    add('warn', 'school', `관내 학교 목록에 없는 학교 이름 「${name}」 이 글에 있습니다. 맞는지 확인해 주세요.`);
  }

  const allow = new Set(phoneAllow.map((x) => x.replace(/\D/g, '')));
  for (const m of text.matchAll(/0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}/g)) {
    if (!allow.has(m[0].replace(/\D/g, ''))) add('fail', 'phone', `학원 대표번호가 아닌 전화번호 「${m[0]}」 가 글에 있습니다.`);
  }
  if (noNameInFirstLines && academy) {
    const first = text.split('\n').filter((l) => l.trim() && !l.startsWith('#')).slice(0, 3).join(' ');
    if (first.includes(academy)) add('warn', 'early', `첫 3줄에 학원 이름 「${academy}」 이 들어 있습니다.`);
  }
  // 스텔스 실패 신호: 학원 이름이 너무 많이 나오거나, 자랑·비교·문의 요청으로 끝나는 글
  const bodyText = text.split('\n').filter((l) => !/^#/.test(l.trim())).join('\n');
  const footAt = bodyText.search(/^▶/m);
  const mainText = footAt >= 0 ? bodyText.slice(0, footAt) : bodyText;
  if (academy) {
    const n = mainText.split(academy).length - 1;
    if (n >= 6) add('warn', 'mentions', `본문에 학원 이름 「${academy}」 이 ${n}번 나옵니다. 3~5번이 알맞습니다. 광고처럼 보일 수 있습니다.`);
  }
  if (/(저희|우리)\s*(학원|[가-힣A-Za-z0-9]+학원)(은|는|이)[^.\n]{0,40}(강점|최고|자신|탁월|특별)/.test(mainText)) add('warn', 'boast', '「저희 학원은 ~이 강점입니다」 꼴의 자랑 문장이 있습니다. 「이렇게 가르칩니다」 처럼 방법을 설명하는 말로 바꿔 주세요.');
  if (/(다른|타|옆)\s?학원/.test(mainText)) add('warn', 'compare', '다른 학원을 언급하거나 비교하는 표현이 있습니다.');
  const paras = mainText.split(/\n\s*\n/).map((x) => x.trim()).filter((x) => x && !/^>?\s*(📷|⚠)/u.test(x));
  const last = paras.at(-1) || '';
  if (/(문의|상담)[^.\n]{0,12}(주세요|바랍니다|드립니다|해 보세요)/.test(last) && !/(다음 글|다음에는|자료|보내|공유)/.test(last)) add('warn', 'cta', '마무리가 「문의 주세요」 로만 끝납니다. 다음 글 예고처럼 먼저 도움을 주는 말로 마무리해 보세요.');
  if (p.checkCount) add('warn', 'check', `「⚠️ 확인필요」 가 ${p.checkCount}곳 남아 있습니다. 원장님이 채우거나 지운 뒤 발행해 주세요.`);
  return out;
}
