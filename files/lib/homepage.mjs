// 완성된 블로그 글을 학원 홈페이지에 올릴 판으로 다시 쓴다.
// 네이버 글을 그대로 옮기면 두 글이 중복 문서로 묶여 노출이 떨어지므로, 같은 사실을 다른 문장·다른 순서로 쓴다.
// 구조화 데이터(BlogPosting·FAQPage·학원 정보)를 붙여 AI 검색이 학원과 글을 묶어 읽게 한다.
import fs from 'node:fs';
import path from 'node:path';
import * as draft from './draft.mjs';
import * as engine from './engine.mjs';
import * as slots from './slots.mjs';
import * as store from './store.mjs';

export const FILE = '홈페이지.html';
const out = (id) => path.join(draft.imagesDir(id), FILE);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const strip = (h) => String(h).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

export function prompt(post) {
  const s = store.settings();
  const body = slots.parse(post.md).body.split('\n').filter((l) => !/^>?\s*📷/u.test(l.trim())).join('\n');
  return `아래 네이버 블로그 글을 학원 홈페이지에 올릴 글로 다시 써 주세요.

규칙:
- 같은 사실을 쓰되 문장과 문단 순서를 새로 짭니다. 블로그 글의 문장을 그대로 옮기지 않습니다(두 글이 중복 문서로 묶이면 둘 다 노출이 떨어집니다). 홈페이지 글은 블로그보다 차분한 안내문 말투로 씁니다.
- 글에 없는 수치·날짜·학교 이름·실적·통계를 새로 넣지 않습니다. 「⚠️ 확인필요」 로 남은 부분은 쓰지 않습니다.
- 과장·보장 표현(무조건·100%·1등·최고·보장)을 쓰지 않습니다. 학생 이름은 쓰지 않습니다.
- 첫 문단에 「${s.academy || '학원'}」 이 누구에게 무엇을 하는지 한 문장으로 밝히고, 이 글이 무엇을 다루는지 2문장 안에 답합니다.
- 소제목(h2)은 학부모가 검색창에 치는 질문 꼴로 쓰고, 소제목 바로 아래 첫 문단에 답을 2~3문장으로 먼저 씁니다.
- 순서는 <ol>, 비교는 <table> 로 씁니다(글에 그런 내용이 있을 때만).
- 끝에 <section class="faq"><h2>자주 묻는 질문</h2> 를 두고 질문은 <h3>, 답은 바로 뒤 <p> 하나로 2~4개 씁니다. 답은 글에 있는 사실로만 씁니다.
- 출력은 <article> 로 시작해 </article> 로 끝나는 HTML 조각 하나뿐입니다. 쓸 수 있는 태그: article h1 h2 h3 p ul ol li table thead tbody tr th td strong em section. 스크립트·스타일·그림·링크·설명·코드 울타리를 붙이지 않습니다.

[블로그 글]
${body}`;
}

// 엔진이 돌려준 HTML 에서 허용한 태그만 남긴다.
const ALLOWED = new Set(['article', 'h1', 'h2', 'h3', 'p', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'strong', 'em', 'section']);
export function sanitize(html) {
  let t = String(html).replace(/^```[a-z]*\n?/i, '').replace(/\n?```\s*$/, '');
  const a = t.indexOf('<article');
  const b = t.lastIndexOf('</article>');
  if (a < 0 || b < a) return '';
  t = t.slice(a, b + 10);
  t = t.replace(/<(script|style|iframe|object)[\s\S]*?<\/\1>/gi, '');
  return t.replace(/<\/?([a-z0-9]+)([^>]*)>/gi, (m, tag, attrs) => {
    const k = tag.toLowerCase();
    if (!ALLOWED.has(k)) return '';
    if (m.startsWith('</')) return `</${k}>`;
    return k === 'section' && /class\s*=\s*"faq"/i.test(attrs) ? '<section class="faq">' : `<${k}>`;
  });
}

export function faqPairs(article) {
  const sec = article.match(/<section class="faq">([\s\S]*?)<\/section>/);
  if (!sec) return [];
  return [...sec[1].matchAll(/<h3>([\s\S]*?)<\/h3>\s*<p>([\s\S]*?)<\/p>/g)].map((m) => ({ q: strip(m[1]), a: strip(m[2]) })).filter((x) => x.q && x.a);
}

// 검색 결과에 보일 설명: 첫 문단에서 문장 단위로 120자까지(한글은 영어보다 폭이 넓어 짧게 잡는다).
export function description(article) {
  const first = strip((article.match(/<p>([\s\S]*?)<\/p>/) || [])[1] || '');
  let out = '';
  for (const sen of first.split(/(?<=[.!?다요])\s+/)) {
    if ((out + ' ' + sen).trim().length > 120) break;
    out = (out + ' ' + sen).trim();
  }
  return out || first.slice(0, 120);
}

export function page(article, { title, date }) {
  const s = store.settings();
  const place = [s.region?.si, s.region?.gu, s.region?.dong].filter(Boolean).join(' ');
  const org = { '@type': 'EducationalOrganization', name: s.academy || undefined, address: s.address || place || undefined, telephone: (s.phones || [])[0] || s.contact || undefined, url: s.homepage || undefined };
  const graph = [{ '@type': 'BlogPosting', headline: title, datePublished: date, dateModified: date, inLanguage: 'ko', author: org, publisher: org }];
  const faq = faqPairs(article);
  if (faq.length) graph.push({ '@type': 'FAQPage', mainEntity: faq.map((x) => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a } })) });
  const desc = description(article);
  const ld = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }, null, 1).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}${s.academy ? ' | ' + esc(s.academy) : ''}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="article"><meta property="og:locale" content="ko_KR">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">${s.academy ? `<meta property="og:site_name" content="${esc(s.academy)}">` : ''}
<script type="application/ld+json">${ld}</script>
<style>body{margin:0;background:#f6f7fb;color:#1d2433;font:17px/1.75 -apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif}article{max-width:760px;margin:0 auto;padding:40px 22px 60px;background:#fff}h1{font-size:28px;line-height:1.35;color:#1f2f57}h2{margin-top:2em;font-size:21px;color:#1f2f57;border-left:4px solid #1f2f57;padding-left:10px}h3{font-size:18px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #7fa79c;padding:8px 12px;text-align:left}th{background:#1f4d43;color:#fff;font-weight:700}tbody tr:nth-child(odd) td{background:#eaf4f0}.faq{margin-top:2.5em;padding:6px 18px 12px;background:#f3f5fa;border-radius:10px}.date{color:#667085;font-size:14px}</style>
</head><body>
${article.replace('</article>', `<p class="date">작성: ${esc(date)} 기준</p></article>`)}
</body></html>
`;
}

export function read(id) {
  return fs.existsSync(out(id)) ? `/files/${encodeURIComponent(id)}/${encodeURIComponent(FILE)}` : '';
}

export async function make(id, now = new Date()) {
  const post = draft.read(id);
  const r = await engine.ask(prompt(post), { timeoutMs: 300000 });
  if (!r.ok) return { ok: false, engineError: r };
  const article = sanitize(r.text);
  if (!article || !/<h1>/.test(article)) return { ok: false, engineError: { message: '홈페이지 글을 짜지 못했습니다. 다시 눌러 주세요.' } };
  const title = strip((article.match(/<h1>([\s\S]*?)<\/h1>/) || [])[1]) || slots.parse(post.md).title;
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  fs.mkdirSync(draft.imagesDir(id), { recursive: true });
  fs.writeFileSync(out(id), page(article, { title, date }));
  store.log(`홈페이지판 만듦 ${id}`);
  return { ok: true, url: read(id), faq: faqPairs(article).length };
}
