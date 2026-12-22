// 챗지피티·제미나이·클로드에게 동네 학원을 물었을 때 우리 학원이 나오는지 본다.
// 클로드는 이 컴퓨터의 클로드코드로 직접 묻고, 챗지피티·제미나이는 원장이 붙여 넣은 답을 읽는다. 답의 글은 저장하지 않는다.
import * as store from './store.mjs';
import * as place from './place.mjs';
import * as engine from './engine.mjs';
import * as naver from './naver.mjs';
import { subjectWord } from './rank.mjs';

const HISTORY = 'AI노출기록.json';
export const ENGINES = { chatgpt: '챗지피티', gemini: '제미나이', claude: '클로드' };
// 검색 노출을 정하는 로봇만 본다(학습용 GPTBot·ClaudeBot 은 노출과 다른 일이라 뺀다). 근거: OpenAI·Anthropic·Google 공식 문서, 2026-12-22 확인.
const BOTS = { chatgpt: ['OAI-SearchBot'], gemini: ['Googlebot', 'Google-Extended'], claude: ['Claude-SearchBot', 'Claude-User'] };

export function questions(s = store.settings()) {
  const sub = subjectWord(s), where = [s.region?.si, s.region?.dong || s.region?.gu].filter(Boolean).join(' ');
  const school = (s.schools?.high || [])[0] || (s.schools?.middle || [])[0];
  return [where && `${where} ${sub}학원 추천해 줘`, where && `${where}에서 중고등 ${sub} 내신을 잘 봐 주는 학원 알려 줘`, school && `${where} ${school} ${sub} 내신 대비 학원 어디가 있어?`.trim()].filter(Boolean);
}

const flat = (t) => String(t || '').normalize('NFC').replace(/\s/g, '').toLowerCase();
// «가나학원[가나영어]» 처럼 적힌 이름은 앞뒤 이름을 각각 찾는다.
export const names = (s = store.settings(), p = place.info()) => [...new Set([s.academy, p.name].flatMap((n) => String(n || '').split(/[[\]()]/)).map(flat).filter((n) => n.length >= 3))];
const host = (u) => { try { return new URL(/^https?:/i.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, ''); } catch { return ''; } };

// 답에서 우리 이름이 나오는지, 목록이면 몇 번째인지, 어느 곳을 근거로 들었는지 읽는다.
export function read(answer, s = store.settings(), p = place.info()) {
  const mine = names(s, p), has = (t) => mine.some((n) => flat(t).includes(n));
  let order = null, n = 0;
  for (const line of String(answer).split('\n')) {
    if (/^\s*\|?\s*:?-{3,}/.test(line)) { n = 0; continue; } // 표의 머리줄 다음 줄: 여기부터 센다
    if (/^\s*(\||\d+[.)]\s)/.test(line)) { n += 1; if (order === null && has(line)) order = n; }
    else if (/^\s*#{1,4}\s/.test(line)) n = 0;
  }
  const sites = [...new Set([...String(answer).matchAll(/https?:\/\/[^\s)\]>"']+/g)].map((m) => host(m[0])).filter(Boolean))];
  const id = naver.blogId(s.blogUrl), home = s.homepage && host(s.homepage);
  return { mentioned: has(answer), order, sites, cited: Boolean((home && sites.includes(home)) || (id && new RegExp(`blog\\.naver\\.com/${id}\\b`).test(answer))) };
}

export const history = () => store.readJson(HISTORY, { site: null, answers: [] });
const save = (h) => store.writeJson(HISTORY, { ...h, answers: h.answers.slice(-300) });
export function record(eng, q, answer) {
  if (!Object.hasOwn(ENGINES, eng) || !questions().includes(q)) return { ok: false, message: '질문을 다시 골라 주세요.' };
  if (String(answer || '').trim().length < 30) return { ok: false, message: 'AI 의 답을 통째로 붙여 넣어 주세요.' };
  const h = history(), r = { date: new Date().toISOString(), engine: eng, q, ...read(answer) };
  save({ ...h, answers: [...h.answers, r] });
  return { ok: true, ...r };
}

// robots.txt 가 이 로봇에게 사이트 전체를 막았는지 본다.
export function allowed(robots, bot) {
  const groups = [];
  let cur = null;
  for (const raw of String(robots).split('\n')) {
    const m = raw.replace(/#.*/, '').match(/^\s*(user-agent|allow|disallow)\s*:\s*(.*?)\s*$/i);
    if (!m) continue;
    const key = m[1].toLowerCase();
    if (key === 'user-agent') { if (!cur || cur.rules.length) groups.push((cur = { agents: [], rules: [] })); cur.agents.push(m[2].toLowerCase()); }
    else if (cur) cur.rules.push([key, m[2]]);
  }
  const of = (a) => groups.filter((g) => g.agents.includes(a));
  const rules = (of(bot.toLowerCase()).length ? of(bot.toLowerCase()) : of('*')).flatMap((g) => g.rules);
  const whole = (k) => rules.some(([key, v]) => key === k && /^\/\*?$/.test(v));
  return !whole('disallow') || whole('allow');
}
const load = async (url) => {
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'ko-KR' }, signal: AbortSignal.timeout(15000) });
  if (res.status === 404 && url.endsWith('/robots.txt')) return ''; // 없으면 모두 허용
  if (!res.ok) throw new Error(String(res.status));
  return res.text();
};
const blocked = (robots) => Object.entries(BOTS).filter(([, bots]) => bots.some((b) => !allowed(robots, b))).map(([k]) => ENGINES[k]);

export async function site(s = store.settings(), loader = load) {
  const items = [], add = (ok, label, why) => items.push({ ok, label, why });
  if (/^https?:\/\//i.test(s.homepage || '')) {
    const root = new URL(s.homepage).origin;
    const [robots, html] = await Promise.all([loader(`${root}/robots.txt`).catch(() => null), loader(s.homepage).catch(() => null)]);
    if (robots !== null) { const no = blocked(robots); add(!no.length, '홈페이지를 AI 가 읽을 수 있음', no.length ? `robots.txt 가 ${no.join('·')} 검색을 막고 있습니다. 홈페이지 관리자에게 ${Object.values(BOTS).flat().join(', ')} 를 허용해 달라고 합니다.` : '챗지피티·제미나이·클로드의 검색 로봇을 막는 줄이 없습니다.'); }
    if (html === null) add(false, '홈페이지 열림', '홈페이지를 열지 못했습니다. 주소가 맞는지 확인해 주세요.');
    else {
      const text = naver.strip(html);
      add(!/<meta[^>]+name=["']?robots["']?[^>]+noindex/i.test(html), '검색에서 숨기지 않음', '첫 화면에 noindex 가 있으면 구글 검색과 제미나이에 나오지 않습니다.');
      add(text.length >= 300, '첫 화면이 글자로 되어 있음', `그림·스크립트를 빼고 읽히는 글자가 ${text.length}자입니다. 그림 속 글자는 읽히지 않을 수 있어, 누구에게 무엇을 가르치는지 글자로 씁니다.`);
      add(names(s).some((n) => flat(text).includes(n)) && (!s.region?.dong || flat(text).includes(flat(s.region.dong))), '학원 이름과 동네가 첫 화면에 있음', 'AI 가 «이 동네의 학원» 으로 알아보도록 이름과 동네를 글자로 적습니다.');
      add(/EducationalOrganization|LocalBusiness|"@type"\s*:\s*"?(School|Organization)/.test(html), '학원 정보 표시(구조화 데이터)', '「플레이스」 메뉴 맨 아래의 구조화 데이터를 홈페이지에 붙입니다. 필수는 아니지만 이름·주소·전화를 분명하게 알려 줍니다.');
    }
  } else add(false, '홈페이지 주소', '아래 칸에 https:// 로 시작하는 홈페이지 주소를 적어 주세요. AI 검색은 홈페이지가 바탕입니다.');
  const nb = await loader('https://blog.naver.com/robots.txt').catch(() => null);
  return { date: new Date().toISOString(), items, blogBlocked: nb === null ? null : blocked(nb) };
}

export async function check(onStage = () => {}, { loader = load, asker = (q) => engine.askWeb(q) } = {}) {
  onStage('홈페이지 살펴보기');
  save({ ...history(), site: await site(store.settings(), loader) });
  const qs = questions();
  if (!qs.length) return { ok: false, engineError: { message: '지역이 비어 있습니다. 「정체성」 에서 동네를 먼저 적어 주세요.' } };
  onStage(`클로드에게 물어보기 (질문 ${qs.length}개를 함께)`);
  const res = await Promise.all(qs.map((q) => asker(q)));
  const good = res.filter((r, i) => r.ok && record('claude', qs[i], r.text).ok).length;
  store.log(`AI 노출 확인: 클로드 질문 ${good}/${qs.length}`);
  return good ? { ok: true, asked: qs.length, good } : { ok: false, engineError: res.find((r) => !r.ok) || { message: '클로드의 답을 읽지 못했습니다. 다시 눌러 주세요.' } };
}

export function view() {
  const h = history(), qs = questions(), s = store.settings();
  const cell = (eng, q) => { const a = h.answers.filter((x) => x.engine === eng && x.q === q).slice(-5); return a.length ? { ...a.at(-1), hits: a.filter((x) => x.mentioned).length, n: a.length } : null; };
  const count = {};
  for (const a of h.answers.filter((x) => qs.includes(x.q)).slice(-30)) for (const d of a.sites) count[d] = (count[d] || 0) + 1;
  return { site: h.site, homepage: s.homepage || '', engines: ENGINES, questions: qs, rows: qs.map((q) => ({ q, cells: Object.fromEntries(Object.keys(ENGINES).map((e) => [e, cell(e, q)])) })), sources: Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 8) };
}
