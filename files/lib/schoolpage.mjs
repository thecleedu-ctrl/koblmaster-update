// 학교별 홈페이지(GEO) 페이지. 근거는 학교별 메모뿐이다: 학원용 판은 editions/academy/학교정보.json(원장 맥에서 tools/school_profiles.py 로 만듦)이 기본값,
// 어느 판이든 화면에서 적은 메모(설정 schoolNotes)가 우선한다. 메모가 없는 학교는 페이지를 만들지 않는다(지어낸 내용이 들어가지 않게).
import fs from 'node:fs';
import path from 'node:path';
import * as engine from './engine.mjs';
import * as homepage from './homepage.mjs';
import * as identity from './identity.mjs';
import * as store from './store.mjs';
import { file } from './paths.mjs';

export const dir = () => file('학교별페이지');
const strip = (h) => String(h).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const defaults = () => { try { return JSON.parse(fs.readFileSync(path.join(identity.editionDir(), '학교정보.json'), 'utf8')); } catch { return {}; } };
export function schools() {
  const s = store.settings();
  return [...s.schools.high, ...s.schools.middle, ...s.schools.elementary];
}
export function note(name) {
  const own = (store.settings().schoolNotes || {})[name];
  return typeof own === 'string' ? own : defaults()[name] || '';
}
const out = (name) => path.join(dir(), `${store.slug(name)}.html`);
export function list() {
  return schools().map((name) => ({ school: name, note: note(name), url: fs.existsSync(out(name)) ? `/school-pages/${encodeURIComponent(path.basename(out(name)))}` : '' }));
}
export function saveNote(name, text) {
  if (!schools().includes(name)) throw new Error('관내 학교에 없는 이름입니다. 정체성에서 학교를 먼저 적어 주세요.');
  const s = store.settings();
  store.saveSettings({ schoolNotes: { ...(s.schoolNotes || {}), [name]: String(text || '').slice(0, 4000) } });
}

export function prompt(name, facts) {
  const s = store.settings();
  const place = [s.region?.si, s.region?.gu, s.region?.dong].filter(Boolean).join(' ');
  return `학원 홈페이지에 올릴 「${name} 영어 내신」 안내 페이지를 써 주세요. 학부모가 검색하거나 AI 검색에 물었을 때 이 페이지가 답이 되게 합니다.

학원: ${s.academy || '학원'}${place ? ` (${place})` : ''}${s.subject ? ` · ${s.subject}` : ''}

[이 학교에 대해 확인된 사실 — 이것만 씁니다]
${facts}

규칙:
- 위 사실에 없는 수치·날짜·교과서·시험 범위·합격 실적·통계를 새로 넣지 않습니다. 숫자는 위에 적힌 그대로 쓰고, 어느 해 어느 시험 기준인지 함께 밝힙니다.
- 시험 문제 원문을 지어내거나 옮기지 않습니다. 학생 이름은 쓰지 않습니다.
- 과장·보장 표현(무조건·100%·1등·최고·보장·적중)을 쓰지 않습니다.
- <h1> 은 「${name} 영어 내신 대비」 를 앞에 두고 학원 이름을 뒤에 붙입니다.
- 첫 문단 2문장 안에 이 페이지가 무엇을 알려 주는지 답합니다.
- 소제목(h2)은 학부모가 실제로 묻는 질문 꼴로 씁니다(예: 「${name} 영어 시험은 어떻게 나오나요?」). 소제목 바로 아래 첫 문단에 답을 2~3문장으로 먼저 씁니다.
- 시험 구성(문항 수·서술형·유형별 배점)이 사실에 있으면 <table> 로 정리합니다. 대비 방법은 사실에서 바로 따라 나오는 것만 짧게 씁니다(예: 서술형 비중이 크면 서술형 연습).
- 끝에 <section class="faq"><h2>자주 묻는 질문</h2> 를 두고 질문은 <h3>, 답은 바로 뒤 <p> 하나로 3~5개 씁니다. 답은 위 사실로만 씁니다.
- 출력은 <article> 로 시작해 </article> 로 끝나는 HTML 조각 하나뿐입니다. 쓸 수 있는 태그: article h1 h2 h3 p ul ol li table thead tbody tr th td strong em section. 설명·코드 울타리를 붙이지 않습니다.`;
}

export async function make(name, now = new Date()) {
  const facts = note(name).trim();
  if (!facts) return { ok: false, engineError: { message: `${name} 에 적힌 정보가 없어 페이지를 만들지 않았습니다. 메모 칸에 아는 사실을 먼저 적어 주세요.` } };
  const r = await engine.ask(prompt(name, facts), { timeoutMs: 300000 });
  if (!r.ok) return { ok: false, engineError: r };
  const article = homepage.sanitize(r.text);
  if (!article || !/<h1>/.test(article)) return { ok: false, engineError: { message: '페이지를 짜지 못했습니다. 다시 눌러 주세요.' } };
  const title = strip((article.match(/<h1>([\s\S]*?)<\/h1>/) || [])[1]) || `${name} 영어 내신 대비`;
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  fs.mkdirSync(dir(), { recursive: true });
  fs.writeFileSync(out(name), homepage.page(article, { title, date }));
  store.log(`학교별 페이지 만듦 ${name}`);
  return { ok: true, url: list().find((x) => x.school === name).url, faq: homepage.faqPairs(article).length };
}
