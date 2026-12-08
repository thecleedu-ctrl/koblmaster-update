// 한 번 쓴 글을 다른 곳에도 쓰기: 소제목 게시물, 인스타그램 캡션, 학부모 카카오톡 안내.
import fs from 'node:fs';
import path from 'node:path';
import * as draft from './draft.mjs';
import * as engine from './engine.mjs';
import * as slots from './slots.mjs';
import * as store from './store.mjs';
import * as cards from './cards.mjs';

const file = (id) => path.join(draft.imagesDir(id), 'shares.json');
const cut = (s, n) => String(s ?? '').replace(/\r/g, '').trim().slice(0, n);

export function parse(text) {
  const t = String(text).trim().replace(/^```[a-z]*\n/i, '').replace(/\n```\s*$/, '');
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  let j;
  try {
    j = JSON.parse(t.slice(a, b + 1));
  } catch {
    return null;
  }
  const subheads = (Array.isArray(j.subheads) ? j.subheads : []).map((x) => cut(x, 80)).filter(Boolean).slice(0, 5);
  const caption = cut(j.instagram?.caption, 600);
  const kakao = cut(j.kakao, 500);
  if (!caption || !kakao || subheads.length < 2) return null;
  const hashtags = (Array.isArray(j.instagram?.hashtags) ? j.instagram.hashtags : []).map((h) => '#' + String(h).replace(/^#+/, '').replace(/\s+/g, '')).filter((h) => h.length > 1).slice(0, 10);
  return { subheads, instagram: { caption, hashtags }, kakao };
}

export function prompt(post) {
  const s = store.settings();
  const body = slots.parse(post.md).body.split('\n').filter((l) => !/^>?\s*(📷|⚠)/u.test(l.trim())).join('\n');
  const home = s.blogUrl ? `「${s.blogUrl}」` : '블로그';
  return `완성된 블로그 글 한 편을 다른 곳에도 쓸 수 있게 잘라 주세요. 새 글을 쓰는 것이 아니라 이 글을 줄이고 나누는 일입니다.

규칙:
- 글에 적힌 내용만 씁니다. 글에 없는 수치·날짜·학교 이름·실적을 새로 넣지 않고, 「⚠️ 확인필요」 로 남긴 부분은 쓰지 않습니다.
- 과장·결과 단정 표현(${(s.banned || []).concat(['무조건', '100%', '1등']).join(', ')})과 광고처럼 들리는 말을 쓰지 않습니다. 학생 이름은 쓰지 않습니다.
- subheads: 글의 소제목과 핵심 문장을 그것만 읽어도 도움이 되는 한 줄 게시물로 3~5개. 40자 안팎.
- instagram.caption: 3~5줄, 마지막 줄은 「전체 글은 ${home} 에서 보실 수 있습니다」. hashtags 는 5~8개(학교·지역·주제).
- kakao: 학부모에게 보내는 카카오톡 안내 3~4줄. 존댓말, 이모티콘 없이, 학원 이름 「${s.academy}」 은 한 번만, 마지막 줄은 블로그에서 전체 글을 볼 수 있다는 안내.
- 아래 JSON 만 출력합니다. 설명이나 코드 울타리를 붙이지 않습니다.

{"subheads":["..."],"instagram":{"caption":"...","hashtags":["..."]},"kakao":"..."}

[글]
${body}`;
}

export function read(id) {
  try {
    return JSON.parse(fs.readFileSync(file(id), 'utf8'));
  } catch {
    return null;
  }
}
export function warnings(shares) {
  const plan = { cover: { tag: '', heading: shares.subheads[0], sub: '' }, points: shares.subheads.map((h) => ({ heading: h, body: '' })), closing: { heading: shares.instagram.caption, sub: shares.kakao, cta: '' } };
  return cards.warnings(plan);
}
export async function make(id) {
  const post = draft.read(id);
  const r = await engine.ask(prompt(post), { timeoutMs: 300000 });
  if (!r.ok) return { ok: false, engineError: r };
  const shares = parse(r.text);
  if (!shares) return { ok: false, engineError: { message: '공유 문구를 짜지 못했습니다. 다시 눌러 주세요.' } };
  fs.mkdirSync(draft.imagesDir(id), { recursive: true });
  fs.writeFileSync(file(id), JSON.stringify(shares, null, 2));
  store.log(`공유 문구 만듦 ${id}`);
  return { ok: true, shares, warnings: warnings(shares) };
}
