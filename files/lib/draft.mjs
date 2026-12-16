import fs from 'node:fs';
import path from 'node:path';
import { appDir, postsDir } from './paths.mjs';
import * as store from './store.mjs';
import * as engine from './engine.mjs';
import * as identity from './identity.mjs';
import * as slots from './slots.mjs';
import * as reportfigs from './reportfigs.mjs';
import * as lint from './lint.mjs';
import * as geo from './geo.mjs';
import { NAVER_RE } from './place.mjs';
import * as seo from './seo.mjs';
import * as faq from './faq.mjs';
import { josa } from './titles.mjs';
import * as voc from './voc.mjs';
import * as refresh from './refresh.mjs';
import * as learn from './learn.mjs';

const nfc = (s) => String(s).normalize('NFC');
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const styleRules = () => fs.readFileSync(path.join(appDir, 'data', '문체규칙.md'), 'utf8');
const stealthRules = () => fs.readFileSync(path.join(appDir, 'data', '스텔스규칙.md'), 'utf8');
const geoRules = (today) => {
  const s = store.settings();
  const place = [s.region?.si, s.region?.gu, s.region?.dong].filter(Boolean).join(' ');
  // 플레이스 주소가 없거나 꼴이 맞지 않으면 13번 줄을 아예 뺀다(«없음» 을 두고 모델이 건너뛰기를 바라지 않는다).
  const naver = s.place && NAVER_RE.test(s.place.naverUrl || '') ? s.place.naverUrl : '';
  let rules = fs.readFileSync(path.join(appDir, 'data', 'GEO규칙.md'), 'utf8');
  if (!naver) rules = rules.split('\n').filter((l) => !l.includes('{플레이스주소}')).join('\n');
  return josa(rules.replace(/\{학원명\}/g, s.academy || '학원').replace(/\{지역\}/g, place || '지역').replace(/\{과목·대상\}/g, s.subject || '과목·대상').replace(/\{오늘 날짜\}/g, ymd(today)).replace(/\{플레이스주소\}/g, naver));
};

export function lintOptions() {
  const s = store.settings();
  return { banned: identity.bannedWords(), schools: identity.schoolNames(), phoneAllow: s.phones || [], academy: s.academy, noNameInFirstLines: Boolean(s.noNameInFirstLines) };
}

export function buildPrompt(req, today = new Date()) {
  const s = store.settings();
  const schools = identity.schoolNames();
  const memo = String(req.memo || '').trim();
  const lines = [
    `당신은 「${s.academy}」 의 네이버 블로그 담당자입니다. 오늘은 ${ymd(today)} 입니다.`,
    '아래 [정체성] 과 [검색 노출 규칙] 을 지켜 블로그 글 한 편을 씁니다.',
    '',
    '## 이번 글',
    req.title ? `- 제목(이 제목으로 쓰되 정체성 문서의 제목 규칙에 맞게 다듬어도 됩니다): ${req.title}` : '- 제목: 주제에 맞게 직접 짓습니다.',
    `- 주제 갈래: ${req.topic || '(지정 없음)'}`,
    `- 대상: ${req.target || '(지정 없음)'}`,
    `- 꼭 넣을 내용: ${req.content || '(지정 없음)'}`,
    req.angle ? `- 이 글만의 차별점: ${req.angle} (같은 검색어로 이미 나와 있는 글에 없는 내용입니다. 이 점을 글의 중심에 둡니다. 단, 사실 규칙이 먼저입니다)` : '',
    `- 특이점: ${(req.extras || []).join(', ') || '(없음)'}`,
    '',
    '## 사실 규칙 (가장 중요합니다)',
    '- [재료] 와 [정체성] 에 적힌 사실만 씁니다. 거기에 없는 수치·날짜·시험 범위·문항 수·배점·출제 경향·합격 실적·특강 일정은 쓰지 않습니다.',
    '- 지어낸 경험담("한 해에 수십 번 듣습니다"), 출처 없는 통계("열에 여덟은"), 근거 없는 권위("상위권 학생들은 공통으로")를 쓰지 않습니다.',
    '- 꼭 필요한데 확인할 수 없는 부분은 지어내지 말고 그 자리에 「⚠️ 확인필요: 무엇을 확인해야 하는지」 한 줄을 따로 적습니다.',
    '- 사실이 분량보다 먼저입니다. 재료가 적으면 짧게 씁니다. 지어내서 늘리지 않습니다.',
    memo
      ? '- 아래 [재료] 는 원장이 직접 준 자료입니다. 이 자료의 수치와 사실은 그대로 써도 됩니다.'
      : '- 이번에는 원장이 준 재료가 없습니다. 특정 학교의 수치·일정·출제 경향을 쓰지 말고, 학부모와 학생에게 도움이 되는 일반 학습법·안내로 씁니다.',
    '- 제목과 본문에 특정 시험 회차(예: 「2학기 기말고사」)를 못박는 것은 [재료] 가 바로 그 회차를 다룰 때만 합니다. 아니면 「출제 경향」「시험 스타일」 수준으로 씁니다.',
    '- [재료] 에 수업 자료(분석지·워크북·시험지·모의고사·영상)가 여러 종 있으면, 실제로 있는 자료 종류 수만큼 단계로 소개하고(정해진 단계 수가 없습니다) 단계마다 [재료] 에 있는 문항·표현 하나를 그대로 인용해 예로 듭니다. 쪽수·문항 수·회차·영상 길이는 [재료] 의 「자료 실측」 값만 씁니다.',
    `- 학교 이름은 관내 학교 목록에 있는 것만 씁니다: ${schools.length ? schools.join(', ') : '(목록이 비어 있으므로 학교 이름을 쓰지 않습니다)'}`,
    '- 학생 실명·연락처·성적·학부모 정보를 쓰지 않습니다. 사례는 「한 학생」 처럼 익명으로만 씁니다.',
    s.banned?.length ? `- 금지어: ${s.banned.join(', ')}` : '',
    '',
    '## 형식',
    '- 마크다운으로 씁니다. 맨 위에 아래 메타 블록을 붙이고, 바로 이어서 「# 제목」 으로 본문을 시작합니다.',
    '```',
    '---',
    '제목: (네이버에 그대로 붙여 넣을 제목)',
    '제목후보: (고르지 않은 제목 4개를 " / " 로 나눠서)',
    '태그: #키워드1 #키워드2 (5~10개)',
    '확인필요: (확인할 것을 번호로, 없으면 "없음")',
    '---',
    '```',
    '- 소제목은 「## 」 로 3~5개. 문단은 2~3줄로 짧게.',
    '- 사진이 들어갈 자리 3곳 이상에 「> 📷 [이미지 1] 무엇을 찍은 사진인지 한 줄」 꼴로 표시합니다. 번호는 1부터 순서대로, 앞뒤에 빈 줄을 둡니다.',
    '- 분량은 공백 제외 1,500자 이상을 목표로 하되 사실 규칙이 먼저입니다.',
    '- 제목은 열 가지를 속으로 견주어 가장 좋은 것을 고릅니다(학교·학년·시기와 주제가 앞에 오고, 검색하는 말 그대로). 고르지 않은 것 중 가장 좋은 4개를 메타 블록의 「제목후보:」 줄에 " / " 로 나눠 적습니다.',
    '- 정체성 문서에 「하단 고정 안내문」 이 있으면 글 끝에 그대로 붙입니다.',
    '- 글 본문만 출력합니다. 설명·인사·코드 울타리(```)를 붙이지 않습니다.',
    '',
    stealthRules(),
    '',
    geoRules(today),
    '',
    '## 문체 규칙',
    styleRules(),
    '',
    '[정체성]',
    identity.text(),
    '',
    '[검색 노출 규칙]',
    identity.seo(),
    '',
    '[재료]',
    memo || '(없음)',
  ];
  const learned = learn.promptBlock(req.top1?.keyword || '');
  if (learned) lines.splice(lines.indexOf('## 형식'), 0, learned, '');
  if (req.rewrite?.prev) lines.splice(lines.indexOf('## 형식'), 0, [
    '[다시 쓰기] 아래 [이전 글] 과 같은 주제로 글을 다시 씁니다. 바뀐 정보는 위 [재료] 의 「수정 정보」 에 있습니다.',
    '- 주제·제목의 핵심 검색어·글의 짜임새와 말투는 이전 글을 따릅니다. 바뀌지 않은 사실은 이전 글 그대로 둡니다.',
    '- 수정 정보와 이전 글이 부딪치면 수정 정보가 맞습니다. 이전 글에 있던 옛 정보는 남기지 않습니다(날짜·시간·금액·정원·일정·장소 등).',
    '- 수정 정보에 없는 새 사실은 지어내지 않습니다. 확인이 필요하면 「⚠️ 확인필요」 로 표시합니다.',
    '',
    '[이전 글]',
    String(req.rewrite.prev).slice(0, 7000),
  ].join('\n'), '');
  if (req.planBlock) lines.splice(lines.indexOf('## 형식'), 0, String(req.planBlock).slice(0, 3000), '');
  if (req.refresh?.sid) lines.splice(lines.indexOf('## 형식'), 0, refresh.promptBlock(req.refresh, today), '');
  const asked = voc.read();
  if (asked) lines.splice(lines.indexOf('[재료]'), 0, '[학부모가 실제로 하는 말] (후킹과 질문형 소제목에 이 표현을 살려 씁니다. 이 말들은 글의 사실 근거가 아닙니다. 사실은 [재료] 에서만 가져옵니다)', asked, '');
  // 자주 묻는 질문 은행에서 이 글 주제에 맞는 질문 후보를 넣는다 (AI 검색이 질문·답 꼴을 집어 가도록).
  const faqBlock = faq.promptBlock(faq.pick(`${req.title || ''} ${req.topic || ''} ${memo}`));
  if (faqBlock) lines.splice(lines.indexOf('## 형식'), 0, faqBlock, '');
  const pastKw = seo.scan().map((x) => x.keyword).filter(Boolean);
  const past = list().filter((p) => p.title).slice(0, 12).map((p) => `- ${p.title}`);
  if (pastKw.length) lines.splice(lines.indexOf('## 형식'), 0, `- 태그의 첫 번째는 이 글의 핵심 검색어입니다. 제목 앞쪽과 도입에 한 번씩 두고, 우리 블로그의 지난 글이 이미 쓴 핵심 검색어(${[...new Set(pastKw)].slice(0, 20).join(', ')})와 똑같지 않게 학년·시기·자료로 좁힙니다. 같은 검색어 글끼리는 서로 순위를 나눠 먹습니다.`, '');
  if (past.length) lines.splice(lines.indexOf('[재료]'), 0, '[우리 블로그의 지난 글] (같은 학교나 같은 주제의 글이 있으면 글 끝, 다음 글 예고 앞에 「함께 읽으면 좋은 글: 제목」 한 줄로 소개합니다. 없으면 쓰지 않고, 주소는 쓰지 않습니다)', ...past, '');
  // 「전략」 에서 세운 규칙을 앞으로의 모든 글에 반영한다.
  const rules = store.readText('전략.md').match(/## 글 쓸 때 지킬 것[^\n]*\n([\s\S]*?)(?=\n## |$)/);
  if (rules && rules[1].trim()) {
    lines.splice(lines.indexOf('[정체성]'), 0, '## 검색 노출 전략 (우리 블로그의 순위 분석에서 나온 규칙입니다. 사실 규칙과 부딪치면 사실 규칙이 먼저입니다)', rules[1].trim(), '');
  }
  return lines.filter((l) => l !== '').join('\n').replace(/\n(## |\[)/g, '\n\n$1');
}

export function factPrompt(md, req = {}) {
  const s = store.settings();
  return `아래 블로그 글의 근거를 점검해 고쳐 주세요.

[대조 자료]는 두 가지입니다. 정체성 문서와 원장이 준 재료입니다. 글의 모든 사실은 이 둘 중 하나에 있어야 합니다.

규칙:
- 글에서 수치·날짜·시험 범위·문항 수·배점·출제 경향·실적·통계·「한 해에 수십 번」 같은 경험 주장·「상위권 학생들은」 같은 권위 표현을 하나씩 찾아 대조 자료에 있는지 확인합니다.
- 대조 자료에 없는 것은 지우거나 근거 없이도 성립하는 일반적인 말로 바꿉니다. 꼭 필요한 자리라면 그 자리에 「⚠️ 확인필요: 무엇을 확인해야 하는지」 줄을 남깁니다.
- 관내 학교 목록에 없는 학교 이름(${[...(s.schools.high || []), ...(s.schools.middle || []), ...(s.schools.elementary || [])].join(', ') || '목록 없음'})은 지웁니다.
- 대조 자료에서 확인된 문장과 나머지 문장은 한 글자도 바꾸지 않습니다. 메타 블록, 소제목, 사진 자리 줄, 하단 안내문도 그대로 둡니다.
- 고친 글 전체만 출력합니다. 설명이나 코드 울타리를 붙이지 않습니다.

[정체성 문서]
${identity.text()}

[재료]
${String(req.memo || '').trim() || '(없음)'}${req.refresh?.sid ? `\n\n[원문 — 원장이 쓴 옛 글. 여기 있는 사실도 근거로 인정합니다]\n${refresh.promptBlock(req.refresh).split('[원문 — 고칠 글]')[1] || ''}` : ''}

[글]
${md}`;
}

export function polishPrompt(md) {
  return `아래 블로그 글의 문체만 다듬어 주세요.

규칙:
- 사실·수치·날짜·고유명사·학교 이름·제목의 핵심 키워드는 한 글자도 바꾸지 않습니다. 내용을 더하거나 빼지 않습니다.
- 메타 블록(--- 사이), 소제목(##), 「> 📷 [이미지 N] …」 줄, 「⚠️ 확인필요」 줄, 하단 안내문은 그대로 둡니다.
- 아래 문체 규칙에 어긋나는 문장만 고칩니다.
- 고친 글 전체만 출력합니다. 설명·코드 울타리를 붙이지 않습니다.

${styleRules()}

[글]
${md}`;
}

// 엔진이 돌려준 글에서 군더더기를 걷어 낸다.
export function clean(raw) {
  let t = String(raw).replace(/\r\n/g, '\n').trim();
  t = t.replace(/^```[a-z]*\n/i, '').replace(/\n```\s*$/, '');
  const start = t.search(/^(---\n|# )/m);
  if (start > 0) t = t.slice(start);
  return normalize(t);
}
// 사람이 고친 글에도 쓰는 정리: 줄바꿈, 자리 줄 띄우기, 자리 번호.
export function normalize(md) {
  let t = String(md).replace(/\r\n/g, '\n');
  // 사진 자리와 확인필요 줄은 앞뒤를 빈 줄로 띄워 한 덩어리로 읽히게 한다.
  t = t.replace(/^(>?\s*(?:📷|⚠).*)$/gmu, '\n$1\n').replace(/\n{3,}/g, '\n\n');
  return slots.renumber(t).trim() + '\n';
}

function stemFor(title, date) {
  const base = `블로그_${date}_${store.slug(title)}`;
  fs.mkdirSync(postsDir(), { recursive: true });
  const taken = new Set(fs.readdirSync(postsDir()).map(nfc));
  let stem = base;
  for (let i = 2; taken.has(stem + '.md'); i += 1) stem = `${base}_${i}`;
  return stem;
}
const mdPath = (id) => path.join(postsDir(), id + '.md');
export const imagesDir = (id) => path.join(postsDir(), id + '_images');
const sidecar = (id) => path.join(imagesDir(id), 'kobl.json');

function checkId(id) {
  if (!/^블로그_[^/\\]+$/.test(nfc(id)) || /(^|[/\\])\.\.([/\\]|$)/.test(id)) throw new Error('글 이름이 올바르지 않습니다.');
  return id;
}
function readSide(id) {
  try {
    return JSON.parse(fs.readFileSync(sidecar(id), 'utf8'));
  } catch {
    return {};
  }
}
function writeSide(id, obj) {
  fs.mkdirSync(imagesDir(id), { recursive: true });
  fs.writeFileSync(sidecar(id), JSON.stringify({ ...readSide(id), ...obj }, null, 2));
}

export async function write(req, onStage = () => {}, now = new Date()) {
  onStage('초안');
  const first = await engine.ask(buildPrompt(req, now));
  if (!first.ok) return { ok: false, engineError: first };
  let md = clean(first.text);
  // 근거 확인: 재료에 없는 수치·경험담·권위 표현을 걷어 낸다. 구조가 깨지면 확인 전 글을 쓴다.
  onStage('근거 확인');
  let checked = false;
  const third = await engine.ask(factPrompt(md, req));
  if (third.ok) {
    const cand = clean(third.text);
    const a = slots.parse(md);
    const b = slots.parse(cand);
    if (b.title && b.slots.length >= a.slots.length && slots.plainLength(cand) > slots.plainLength(md) * 0.6) {
      md = cand;
      checked = true;
    }
  }
  onStage('문체');
  const second = await engine.ask(polishPrompt(md));
  let polished = false;
  if (second.ok) {
    const cand = clean(second.text);
    // 다듬다가 자리나 제목이 사라졌으면 다듬기 전 글을 쓴다.
    const a = slots.parse(md);
    const b = slots.parse(cand);
    if (b.title && b.slots.length >= a.slots.length && slots.plainLength(cand) > slots.plainLength(md) * 0.7) {
      md = cand;
      polished = true;
    }
  }
  // 1위 만들기: 글의 제목에 검색어가 앞쪽에 없으면, 계획 단계에서 정한 제목(검색어를 앞쪽에 둔 것)으로 되돌린다.
  if (req.top1?.keyword && req.title) {
    const cur = slots.parse(md);
    const title = cur.meta['제목'] || cur.title;
    if (!learn.titleFeatures(title, req.top1.keyword).kwEarly && learn.titleFeatures(req.title, req.top1.keyword).kwEarly) {
      const suffix = store.settings().titleSuffix || '';
      const full = suffix && !req.title.includes(suffix.replace(/^[ㅣ|]\s*/, '')) ? req.title + suffix : req.title;
      const bare = req.title.replace(/\s*[ㅣ|].*$/, '');
      md = md.replace(/^제목:.*$/m, `제목: ${full}`).replace(/^# .*$/m, `# ${bare}`);
    }
  }
  onStage('점검');
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const title = slots.parse(md).title || req.title || req.topic || '글';
  const id = stemFor(req.title || title, date);
  fs.writeFileSync(mdPath(id), md);
  writeSide(id, { req, created: now.toISOString(), date, polished, checked, final: false });
  reportfigs.fill(imagesDir(id), slots.parse(md).slots, req.memo); // 분석리포트 PDF 를 넣었으면 그 도표를 📷 자리에 그대로 넣는다
  // 1위 만들기·글 살리기로 쓴 글은 순위를 움직이는지 추적한다 (학습의 실험 기록).
  try {
    const kw = req.top1?.keyword || (req.refresh?.sid ? refresh.load(req.refresh.sid).keyword : '');
    if (kw) learn.registerExperiment({ id, keyword: kw, md, kind: req.top1 ? '1위 만들기' : '글 살리기', now });
  } catch {}
  store.log(`글 작성 ${id}`);
  return { ok: true, id, file: mdPath(id), lint: lint.run(md, lintOptions()), polishError: second.ok ? null : second.message };
}

// 이미 쓴 글의 주제와 짜임새는 두고, 바뀐 정보를 반영해 새 글로 다시 쓴다. 이전 글은 그대로 남는다.
export async function rewrite(id, changes, onStage = () => {}, now = new Date()) {
  const text = String(changes || '').trim();
  if (!text) return { ok: false, engineError: { message: '바뀐 정보를 적어 주세요.' } };
  const prev = read(id);
  const side = readSide(id);
  const old = side.req || {};
  const req = {
    ...old,
    title: prev.meta['제목'] || prev.title || old.title,
    memo: `${String(old.memo || '').trim()}\n\n[수정 정보 — 원장이 알려 준 바뀐 사실. 이 글의 근거로 인정합니다]\n${text}`.trim(),
    rewrite: { from: id, prev: prev.md, changes: text },
  };
  const r = await write(req, onStage, now);
  if (r.ok) store.log(`다시 쓰기 ${id} → ${r.id}`);
  return r;
}

export function read(id) {
  checkId(id);
  const md = fs.readFileSync(mdPath(id), 'utf8').replace(/\r\n/g, '\n');
  const parsed = slots.parse(md);
  const dir = imagesDir(id);
  const has = (f) => fs.existsSync(path.join(dir, f));
  const side = readSide(id);
  return {
    id,
    md,
    title: parsed.title,
    meta: parsed.meta,
    lint: lint.run(md, lintOptions()),
    geo: geo.check(md, store.settings()),
    structure: learn.structureCheck(md, side.req?.top1?.keyword || (side.req?.refresh?.sid ? (() => { try { return refresh.load(side.req.refresh.sid).keyword; } catch { return ''; } })() : '')),
    slots: parsed.slots.map((s) => ({ ...s, prompt: side.prompts?.[s.n] || '', has: has(s.file), web: `web/${String(s.n).padStart(2, '0')}.jpg`, webHas: has(`web/${String(s.n).padStart(2, '0')}.jpg`) })),
    textImages: slots.textImages(parsed).map((t) => ({ ...t, has: has(t.file) })),
    final: has('완성본.html'),
    req: side.req || {},
    refresh: refreshSummary(side.req, parsed, md),
    date: side.date || (nfc(id).match(/\d{4}-\d{2}-\d{2}/) || [''])[0],
  };
}
function refreshSummary(req, parsed, md) {
  if (!req?.refresh?.sid) return null;
  try {
    const ses = refresh.load(req.refresh.sid);
    const norm = (x) => String(x).replace(/[\s.,!?~·:'"「」()\[\]-]/g, '');
    const oldText = norm(ses.old.text || '');
    const newChars = slots.plainLength(md);
    return {
      from: ses.old.title,
      source: ses.old.source,
      oldChars: ses.audit.chars,
      newChars,
      shrunk: newChars < ses.audit.chars * 0.7,
      keyword: ses.keyword,
      added: parsed.headings.filter((h) => !oldText.includes(norm(h).slice(0, 12))).slice(0, 8),
      topics: req.refresh.topics || [],
    };
  } catch {
    return null;
  }
}
// 그림 모음: 모든 글의 사진(NN.png)을 한 목록으로. 파일은 옮기지 않고 글 폴더에 그대로 둔다.
export function library() {
  if (!fs.existsSync(postsDir())) return [];
  const out = [];
  for (const f of fs.readdirSync(postsDir()).map(nfc).filter((x) => /^블로그_.*\.md$/.test(x)).sort().reverse()) {
    const id = f.slice(0, -3);
    try {
      const parsed = slots.parse(fs.readFileSync(mdPath(id), 'utf8').replace(/\r\n/g, '\n'));
      const side = readSide(id);
      for (const s of parsed.slots) {
        if (!fs.existsSync(path.join(imagesDir(id), s.file))) continue;
        const web = `web/${s.file.replace('.png', '.jpg')}`;
        out.push({ id, n: s.n, file: s.file, thumb: fs.existsSync(path.join(imagesDir(id), web)) ? web : s.file, title: parsed.title, caption: s.caption, heading: s.heading || '', prompt: side.prompts?.[s.n] || '', date: (id.match(/\d{4}-\d{2}-\d{2}/) || [''])[0] });
      }
    } catch {
      // 읽지 못하는 글 하나 때문에 모음 전체가 멈추지 않게 한다
    }
  }
  return out;
}
export function save(id, md) {
  checkId(id);
  if (!fs.existsSync(mdPath(id))) throw new Error('글을 찾지 못했습니다.');
  fs.writeFileSync(mdPath(id), normalize(md));
  return read(id);
}
export function setPrompts(id, prompts) {
  writeSide(checkId(id), { prompts });
}
export function markFinal(id) {
  writeSide(checkId(id), { final: true });
}
export function status(post) {
  if (post.final) return '완성';
  if (post.lint.some((l) => l.level === 'fail' || l.code === 'check')) return '초안';
  return '그림 대기';
}
export function list() {
  if (!fs.existsSync(postsDir())) return [];
  return fs
    .readdirSync(postsDir())
    .map(nfc)
    .filter((f) => /^블로그_.*\.md$/.test(f))
    .map((f) => {
      try {
        const p = read(f.slice(0, -3));
        return { id: p.id, date: p.date, title: p.title, status: status(p), checks: p.lint.filter((l) => l.code === 'check').length };
      } catch {
        return null; // 읽지 못하는 파일 하나 때문에 목록 전체가 멈추지 않게 한다
      }
    })
    .filter(Boolean)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : -1));
}
export function hasToday(now = new Date()) {
  const d = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return list().some((p) => p.date === d);
}

// 실사 자리마다 영어 프롬프트를 한 번에 짓는다.
export async function imagePrompts(id) {
  const p = read(id);
  if (!p.slots.length) return { ok: true, prompts: {} };
  const ask = `블로그 글의 사진 자리마다 실사 사진용 영어 프롬프트를 지어 주세요.

규칙:
- 자리마다 한 줄, 「번호|프롬프트」 꼴로만 답합니다. 다른 말은 붙이지 않습니다.
- 틀: Create an image: Photorealistic photo of [장면, 구체적인 물건·손·각도], Korean school study setting, soft natural window light, shallow depth of field, shot on a 50mm lens, 3:2 landscape. Any printed or handwritten text is blurred and unreadable. No names, no logos, no brand marks, no watermark.
- 설명과 앞뒤 문단이 말하는 바로 그 장면을 그립니다. 자리끼리 각도와 물건이 겹치지 않게 합니다.
- 사람이 자연스러운 장면이면 a Korean student, a Korean mother 처럼 넣어도 됩니다. 실존 인물·연예인을 닮게 하지 않습니다.
- 실제 교과서 표지·출판사 이름·학교 이름·명찰이 보이는 장면은 만들지 않습니다.
- 설명에 「얼굴 나오지 않게」 가 있으면 no faces, seen from behind 를 넣습니다.

${p.slots.map((s) => `[${s.n}] 설명: ${s.caption}\n소제목: ${s.heading}\n앞 문단: ${s.before.slice(0, 300)}\n뒤 문단: ${s.after.slice(0, 300)}`).join('\n\n')}`;
  const r = await engine.ask(ask, { timeoutMs: 300000 });
  if (!r.ok) return r;
  const prompts = {};
  for (const ln of r.text.split('\n')) {
    const m = ln.match(/^\s*\[?(\d+)\]?\s*\|\s*(.+)$/);
    if (m) prompts[Number(m[1])] = m[2].trim();
  }
  setPrompts(id, prompts);
  return { ok: true, prompts };
}
