// AI 검색(GEO) 점검: 글이 AI 검색에 인용되기 좋은 꼴인지 항목별로 잰다.
import * as slots from './slots.mjs';

export function check(md, s = {}) {
  const p = slots.parse(md);
  const body = p.body;
  const text = body.split('\n').filter((l) => !/^>?\s*(📷|⚠)/u.test(l.trim())).join('\n');
  const res = [];
  const add = (ok, name, detail) => res.push({ ok, name, detail });
  const lead = text.split('\n').filter((l) => !/^#/.test(l.trim())).join('\n').slice(0, 400);
  const places = [s.region?.dong, s.region?.gu, s.region?.si].filter(Boolean);
  const hasName = s.academy ? lead.includes(s.academy) : true;
  const hasPlace = places.length ? places.some((x) => lead.includes(x)) : true;
  add(hasName && hasPlace, '도입 400자 안에 학원 이름과 지역', '「누가·어디서·무엇을」 소개 문장이 앞에 있어야 AI 가 글과 학원을 묶습니다 (첫 3줄은 피하고 도입 인사 자리에).');
  const qs = p.headings.filter((h) => /\?\s*$/.test(h.trim()) || /^Q[.:)）]/.test(h.trim()));
  add(qs.length >= 3, '질문형 소제목 3개 이상', `${qs.length}개. 학부모가 실제로 치는 질문으로 쓰고, 바로 아래에 답부터 씁니다.`);
  const nums = (text.match(/\d+(?:[.,]\d+)?\s*(?:문항|점|회|개|명|%|분|페이지|쪽|과)/g) || []).length;
  const grounded = /(출처|기준|확인|분석지|시험지|안내문|자료)/.test(text);
  add(nums === 0 || grounded, '숫자에 근거 표기', `숫자 표현 ${nums}곳, 「기준·확인·출처」 표기 ${grounded ? '있음' : '없음'}`);
  add(/(작성|수정|업데이트|기준)\s*[:일]?\s*20\d\d/.test(text) || /20\d\d[.\-년]\s*\d/.test(text), '작성·기준 날짜 표기', 'AI 는 최신 글을 우대합니다. 글 끝에 「작성: 2026-11-22 기준」 한 줄.');
  const described = p.slots.filter((x) => x.caption && x.caption.length >= 4).length;
  add(described >= 3, '사진 3장 이상, 설명 있음', `${described}곳. 사진 설명이 대체 텍스트가 됩니다.`);
  add(/(상담|문의|방문)/.test(text.slice(-500)), '끝에 상담·문의 안내', '한 줄이면 됩니다.');
  const bad = [...new Set([...text.matchAll(/(무조건|100\s*%|1등(?!급)|최고(?!\s?난도)|보장|혁신적|독보적)/g)].map((m) => m[0]))];
  add(bad.length === 0, '과장·보장 표현 없음', bad.length ? bad.join(', ') : '없음');
  // 질문형 소제목 바로 아래 첫 문단이 그것만 떼어 읽어도 답이 되는 짧은 문단인가.
  const paras = body.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const firstAnswers = [];
  paras.forEach((b, i) => {
    if (!/^##+\s/.test(b)) return;
    const h = b.replace(/^##+\s*/, '').split('\n')[0].trim();
    if (!(/\?\s*$/.test(h) || /^Q[.:)）]/.test(h))) return;
    const next = paras.slice(i + 1).find((x) => !/^>?\s*(📷|⚠)/u.test(x));
    firstAnswers.push(next && !/^#/.test(next) ? next.replace(/\s+/g, ' ') : '');
  });
  const longAns = firstAnswers.filter((a) => !a || a.length > 220).length;
  add(firstAnswers.length === 0 || longAns === 0, '질문 아래 첫 문단에 답부터', longAns ? `${longAns}곳은 첫 문단이 없거나 220자를 넘습니다. 질문 바로 아래 2~3문장(80~150자)으로 답을 먼저 쓰면 AI 가 그 문단만 떼어 인용합니다.` : '모두 짧은 답으로 시작합니다.');
  add(/^\s*(\d+[.)]\s|[-*•]\s|\|.+\|)/m.test(text), '번호 목록이나 표 한 곳 이상', '공부 순서는 번호 목록, 비교는 표로 쓰면 AI 와 검색이 그대로 집어 갑니다.');
  // 「자주 묻는 질문」 섹션 안의 질문 수를 센다(소제목만 있고 질문이 없으면 AI 가 떼어 인용할 꼴이 없다).
  const faqAt = body.search(/^##\s*(자주\s*묻는|FAQ|Q\s*&\s*A|궁금)/mi);
  const faqSec = faqAt < 0 ? '' : body.slice(faqAt).replace(/^##[^\n]*\n/, '').split(/\n##\s/)[0];
  const faqQs = (faqSec.match(/[?？]/g) || []).length;
  add(faqAt >= 0 && faqQs >= 2, '「자주 묻는 질문」 묶음', `질문 ${faqQs}개. 「자주 묻는 질문」 소제목 아래에 학부모가 묻는 질문 2~3개를 짧은 답과 함께 씁니다. 답은 재료와 정체성에 있는 사실로만 씁니다.`);
  const kw = String(p.meta['태그'] || '').match(/#([^\s#]+)/);
  const kwCount = kw ? text.split(kw[1]).length - 1 : 0;
  add(!kw || kwCount <= 7, '핵심 검색어 남발 없음', kw ? `「${kw[1]}」 ${kwCount}번. 본문에 3~5번이면 충분합니다. 남발하면 네이버와 AI 검색 모두 감점합니다.` : '태그가 없어 재지 않았습니다.');
  const dup = text.split('\n').map((l) => l.trim()).filter((l) => l.length > 30);
  add(new Set(dup).size === dup.length, '같은 문장 반복 없음', `${dup.length - new Set(dup).size}줄 중복`);
  return res;
}
