// 카드뉴스(인스타 카드): 완성한 글의 요점을 표지 1장 + 요점 3~5장 + 마무리 1장으로 뽑는다.
// 카드마다 글에 맞는 실사 사진을 챗지피티로 새로 만들고(cards/bg-NN.png), 글자는 화면(canvas)이 그 위에 얹는다.
// 고정 디자인 틀(벨벳·캐릭터·초록 크림)은 카드에 쓰지 않는다 (원장 지시 2026-12-05).
import fs from 'node:fs';
import path from 'node:path';
import * as autoimage from './autoimage.mjs';
import * as draft from './draft.mjs';
import * as engine from './engine.mjs';
import * as identity from './identity.mjs';
import * as lint from './lint.mjs';
import * as slots from './slots.mjs';
import * as store from './store.mjs';

export const RATIOS = ['4:5', '1:1', '9:16'];
const file = (id) => path.join(draft.imagesDir(id), 'cards.json');
const cut = (s, n) => String(s ?? '').replace(/\r/g, '').trim().slice(0, n);
const slidesOf = (plan) => [plan.cover, ...plan.points, plan.closing];
const bgName = (k) => `cards/bg-${String(k + 1).padStart(2, '0')}.png`;

export function parsePlan(text) {
  let t = String(text).trim().replace(/^```[a-z]*\n/i, '').replace(/\n```\s*$/, '');
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  let j;
  try {
    j = JSON.parse(t.slice(a, b + 1));
  } catch {
    return null;
  }
  const points = (Array.isArray(j.points) ? j.points : [])
    .map((p) => ({ heading: cut(p?.heading, 40), body: cut(p?.body, 120), scene: cut(p?.scene, 300) }))
    .filter((p) => p.heading)
    .slice(0, 5);
  if (points.length < 3 || !j.cover?.heading) return null;
  return {
    cover: { tag: cut(j.cover.tag, 24), heading: cut(j.cover.heading, 50), sub: cut(j.cover.sub, 60), scene: cut(j.cover.scene, 300) },
    points,
    closing: { heading: cut(j.closing?.heading, 40), sub: cut(j.closing?.sub, 50), cta: cut(j.closing?.cta, 24) || '블로그에서 전체 글 보기', scene: cut(j.closing?.scene, 300) },
  };
}

export function planPrompt(post) {
  const s = store.settings();
  const body = slots.parse(post.md).body.split('\n').filter((l) => !/^>?\s*(📷|⚠)/u.test(l.trim())).join('\n');
  return `아래 블로그 글의 요점으로 인스타그램 카드뉴스 내용을 짜 주세요. 카드는 표지 1장, 요점 3~5장, 마무리 1장입니다.

규칙:
- 글에 적힌 내용만 씁니다. 글에 없는 수치·날짜·학교 이름·실적을 새로 넣지 않습니다. 「⚠️ 확인필요」 로 남긴 부분은 쓰지 않습니다.
- 한 카드에 한 가지 메시지. 큰 글자로 읽히도록 짧게 씁니다.
- heading 은 줄바꿈(\\n)으로 최대 3줄, 한 줄은 12자 안팎입니다. body 는 한두 문장, 70자 이내입니다.
- 과장·결과 단정 표현(${(s.banned || []).concat(['무조건', '100%', '1등']).join(', ')})을 쓰지 않고, 광고처럼 들리는 말을 피합니다.
- 학원 이름 「${s.academy}」 은 마무리 카드의 sub 에만 한 번 씁니다.
- 카드마다 배경 사진으로 쓸 장면(scene)을 영어 한두 문장으로 짓습니다. 그 카드의 메시지가 한눈에 느껴지는 실제 사진 장면입니다(물건·손·자세·장소·빛을 구체적으로). 카드끼리 장면이 겹치지 않게 하고, 전문적이면서 따뜻하고 친근한 분위기로 짓습니다. 사람이 자연스러우면 a Korean student, a Korean mother 처럼 넣어도 되지만 실존 인물을 닮게 하지 않습니다. 교과서 표지·출판사·학교 이름·명찰·읽히는 글자가 나오는 장면은 짓지 않습니다.
- 아래 JSON 만 출력합니다. 설명이나 코드 울타리를 붙이지 않습니다.

{"cover":{"tag":"짧은 말머리(학교·학년·주제)","heading":"표지 제목","sub":"한 줄 소개","scene":"English photo scene"},
 "points":[{"heading":"요점 제목","body":"풀이 한두 문장","scene":"English photo scene"}],
 "closing":{"heading":"마무리 한마디","sub":"${s.academy}","cta":"블로그에서 전체 글 보기","scene":"English photo scene"}}

[글]
${body}`;
}

// 카드 한 장의 배경 사진 주문. 글자는 화면이 얹으므로 사진에는 글자를 넣지 않고, 글자가 놓일 아래쪽을 차분하게 비운다.
const FRAME = { '4:5': '4:5 portrait', '1:1': '1:1 square', '9:16': '9:16 vertical' };
export function photoPrompt(slide, ratio = '4:5') {
  const scene = slide.scene || `a scene that visually expresses this message from an English academy blog: «${[slide.heading, slide.body || slide.sub].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()}»`;
  return `Create an image: Photorealistic photo of ${scene.replace(/\.\s*$/, '')}. Professional yet warm and friendly mood, natural soft light, real-life detail, editorial magazine quality, ${FRAME[ratio] || FRAME['4:5']} composition with calm, uncluttered space in the lower half for a text overlay. No text, no letters, no numbers, no captions in the image; any printed or handwritten text is blurred and unreadable. No names, no logos, no brand marks, no watermark.`;
}
export function bgFiles(id) {
  const cdir = path.join(draft.imagesDir(id), 'cards');
  try {
    return fs.readdirSync(cdir).filter((f) => /^bg-\d{2}\.png$/.test(f)).sort().map((f) => `cards/${f}`);
  } catch {
    return [];
  }
}
function dropBg(id, pick = () => true) {
  const cdir = path.join(draft.imagesDir(id), 'cards');
  if (!fs.existsSync(cdir)) return;
  for (const f of fs.readdirSync(cdir)) {
    const m = f.match(/^bg-(\d{2})\.png$/);
    if (m && pick(Number(m[1]) - 1)) fs.unlinkSync(path.join(cdir, f));
  }
}

// 카드마다 배경 사진을 챗지피티로 만든다. 이미 있는 장은 건너뛴다. 계속해도 같은 결과가 날 문제는 바로 멈춘다.
export async function makePhotos(id, onStage = () => {}, { one = autoimage.generateOne, redo = false } = {}) {
  const cd = read(id);
  if (!cd.plan) return { ok: false, made: 0, message: '먼저 카드뉴스 내용을 만들어 주세요.' };
  if (redo) dropBg(id);
  await autoimage.downloadsAccess(onStage);
  const have = new Set(bgFiles(id));
  const todo = slidesOf(cd.plan).map((s, k) => ({ n: k + 1, file: bgName(k), prompt: photoPrompt(s, cd.ratio), caption: String(s.heading).replace(/\n/g, ' ') })).filter((s) => !have.has(s.file));
  if (!todo.length) return { ok: true, made: 0, total: 0, message: '카드 사진이 모두 있습니다.' };
  let made = 0;
  const notes = [];
  for (const [i, s] of todo.entries()) {
    onStage(`카드 사진 ${i + 1} / ${todo.length} 「${s.caption.slice(0, 20)}」 만드는 중 (장당 1~2분)`);
    const r = await one(id, s);
    if (r.ok) { made += 1; continue; }
    store.log(`카드 사진 실패 ${id} ${s.n}번 ${r.code}`);
    if (['LOGGED_OUT', 'NO_CHROME', 'LIMIT', 'CLAUDE_LIMIT', 'ENGINE'].includes(r.code)) return { ok: false, made, total: todo.length, message: r.message || '사진을 만들지 못했습니다.' };
    notes.push(`${s.n}번 카드: ${r.code === 'REFUSED' ? '챗지피티가 이 장면을 거절했습니다' : r.code === 'TIMEOUT' ? '시간 안에 끝나지 않았습니다' : r.message || '만들지 못했습니다'}`);
  }
  store.log(`카드 사진 ${id} ${made}/${todo.length}`);
  if (!made) return { ok: false, made, total: todo.length, message: `사진을 만들지 못했습니다. ${notes.join(' / ')}` };
  return { ok: true, made, total: todo.length, message: notes.length ? `${made}장을 만들었고 ${notes.length}장은 만들지 못했습니다. ${notes.join(' / ')}` : `${made}장을 모두 만들었습니다.` };
}

export function warnings(plan) {
  const all = [plan.cover.tag, plan.cover.heading, plan.cover.sub, ...plan.points.flatMap((p) => [p.heading, p.body]), plan.closing.heading, plan.closing.sub, plan.closing.cta].join('\n');
  const opt = { banned: identity.bannedWords(), schools: identity.schoolNames(), phoneAllow: store.settings().phones || [] };
  return lint.run(`# 카드\n\n${all}\n`, opt).filter((l) => ['banned', 'hype', 'phone', 'school'].includes(l.code)).map((l) => l.message);
}

export function read(id) {
  try {
    return JSON.parse(fs.readFileSync(file(id), 'utf8'));
  } catch {
    return { plan: null, ratio: '4:5' };
  }
}
export function savePlan(id, plan, ratio, { fresh = false } = {}) {
  draft.read(id);
  // 사진은 비싸므로 글자만 고치면 그대로 두고, 장면이 바뀐 장(또는 새 내용)만 지운다.
  const old = read(id).plan;
  const scenes = (p) => (p ? slidesOf(p).map((s) => s.scene || '') : []);
  const a = scenes(old), b = scenes(plan);
  if (fresh || !plan || a.length !== b.length) dropBg(id); // 장 수가 바뀌면 자리가 밀리므로 모두 새로
  else dropBg(id, (k) => a[k] !== b[k]);
  const dir = draft.imagesDir(id);
  fs.mkdirSync(dir, { recursive: true });
  const r = RATIOS.includes(ratio) ? ratio : '4:5';
  fs.writeFileSync(file(id), JSON.stringify({ plan, ratio: r }, null, 2));
  // 내용이 바뀌면 예전 카드 그림은 지운다 (화면이 새로 그려 올린다).
  const cdir = path.join(dir, 'cards');
  if (fs.existsSync(cdir)) for (const f of fs.readdirSync(cdir)) if (/^card-\d{2}\.png$/.test(f)) fs.unlinkSync(path.join(cdir, f));
  return { plan, ratio: r, warnings: plan ? warnings(plan) : [] };
}
export function files(id) {
  const cdir = path.join(draft.imagesDir(id), 'cards');
  try {
    return fs.readdirSync(cdir).filter((f) => /^card-\d{2}\.png$/.test(f)).sort().map((f) => `cards/${f}`);
  } catch {
    return [];
  }
}

export async function make(id, ratio = '4:5') {
  const post = draft.read(id);
  const r = await engine.ask(planPrompt(post), { timeoutMs: 300000 });
  if (!r.ok) return { ok: false, engineError: r };
  const plan = parsePlan(r.text);
  if (!plan) return { ok: false, engineError: { message: '카드 내용을 짜지 못했습니다. 다시 눌러 주세요.' } };
  store.log(`카드뉴스 내용 짬 ${id}`);
  return { ok: true, ...savePlan(id, plan, ratio, { fresh: true }) };
}
