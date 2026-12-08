// 검색 노출(SEO) 점검: 핵심 검색어가 제목 앞·도입·소제목에 있는지, 태그 수, 그리고 같은 검색어를 노리는 우리 글끼리 겹치는지(서로 순위를 갉아먹는지)를 잰다.
import fs from 'node:fs';
import path from 'node:path';
import { postsDir } from './paths.mjs';
import * as slots from './slots.mjs';

const nfc = (s) => String(s).normalize('NFC');
const squash = (s) => nfc(s).replace(/[\s·ㅣ|,.:!?()「」"'~-]/g, '').toLowerCase();
export const keyword = (meta) => (String(meta?.['태그'] || '').match(/#([^\s#]+)/) || [])[1] || '';

// 우리 블로그의 다른 글에서 핵심 검색어와 제목만 가볍게 읽는다.
export function scan(dir = postsDir()) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).map(nfc).filter((f) => /^블로그_.*\.md$/.test(f)).map((f) => {
    try {
      const p = slots.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      return { id: f.slice(0, -3), title: p.title, keyword: keyword(p.meta) };
    } catch {
      return null;
    }
  }).filter(Boolean);
}

export function check(md, { id = '', others = [] } = {}) {
  const p = slots.parse(md);
  const res = [];
  const add = (ok, name, detail) => res.push({ ok, name, detail });
  const kw = keyword(p.meta);
  const k = squash(kw);
  if (!kw) {
    add(false, '핵심 검색어(첫 태그)', '메타 블록의 「태그:」 첫 번째가 이 글의 핵심 검색어입니다. 학부모가 실제로 치는 말로 넣어 주세요.');
    return res;
  }
  const head = squash(p.title).slice(0, 25);
  add(head.includes(k), '제목 앞부분에 핵심 검색어', `「${kw}」. 검색 결과에서 제목 뒤쪽은 잘려 보이므로 핵심 검색어는 제목 앞쪽(공백 빼고 25자 안)에 둡니다.`);
  const intro = squash(p.body.split('\n').filter((l) => l.trim() && !/^#/.test(l.trim()) && !/^>?\s*(📷|⚠)/u.test(l.trim())).join(' ').slice(0, 400));
  add(intro.includes(k), '도입 400자 안에 핵심 검색어', '글이 무엇에 답하는지 검색엔진이 앞부분에서 판단합니다. 도입 인사 자리에 한 번 자연스럽게 씁니다.');
  // 검색어를 이루는 낱말: 제목의 띄어 쓴 낱말 가운데 검색어 안에 든 것(좌동·고1·영어). 없으면 글자 덩어리로 자른다.
  const fromTitle = nfc(p.title).split(/[\s·ㅣ|,]+/).map(squash).filter((w) => w.length >= 2 && k.includes(w));
  const parts = fromTitle.length ? [...new Set(fromTitle)] : kw.match(/[가-힣A-Za-z]{2,}\d*|\d+[가-힣]+/g) || [kw];
  add(p.headings.some((h) => parts.some((x) => squash(h).includes(squash(x)))), '소제목에 검색어 낱말', `소제목 가운데 하나 이상에 「${parts.join('」「')}」 가운데 하나를 넣으면 글의 주제가 분명해집니다.`);
  const tags = (String(p.meta['태그'] || '').match(/#[^\s#]+/g) || []).length;
  add(tags >= 5 && tags <= 10, '태그 5~10개', `${tags}개.`);
  const same = others.filter((o) => o.id !== id && o.keyword && squash(o.keyword) === k);
  add(same.length === 0, '우리 글끼리 검색어 겹침 없음', same.length
    ? `같은 검색어 「${kw}」 를 노리는 글이 ${same.length}편 더 있습니다: ${same.slice(0, 3).map((o) => `「${o.title}」`).join(', ')}${same.length > 3 ? ' 등' : ''}. 같은 검색어 글끼리는 서로 순위를 나눠 먹습니다. 이 글은 학년·시기·자료처럼 더 좁은 검색어로 첫 태그를 바꾸거나, 옛 글을 「글 살리기」 로 고쳐 한 편으로 모으세요.`
    : '겹치는 글이 없습니다.');
  return res;
}
