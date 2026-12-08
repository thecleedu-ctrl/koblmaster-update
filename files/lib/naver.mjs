// 네이버 블로그 공개 글을 읽기만 한다 (RSS + PostView). 로그인·쓰기는 하지 않는다.
const H = { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'ko-KR' };

export function strip(h) {
  return String(h)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#?[a-z0-9]+;/gi, ' ')
    .replace(/​/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
function tag(block, name) {
  const m = block.match(new RegExp('<' + name + '>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/' + name + '>'));
  return m ? m[1].trim() : '';
}
export function blogId(input) {
  const s = String(input || '').trim();
  const m = s.match(/[?&]blogId=([A-Za-z0-9_-]+)/) || s.match(/blog\.naver\.com\/(?!PostView|PostList)([A-Za-z0-9_-]+)/) || s.match(/^([A-Za-z0-9_-]{3,})$/);
  return m ? m[1] : null;
}
export function parseRss(xml, limit = 10) {
  return [...String(xml).matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, limit).map((m) => ({
    title: strip(tag(m[1], 'title')),
    link: tag(m[1], 'link'),
    desc: strip(tag(m[1], 'description')).slice(0, 200),
    date: tag(m[1], 'pubDate'),
  }));
}
export function logNo(link) {
  return (String(link).match(/\/(\d{6,})(?=[/?]|$)/) || String(link).match(/logNo=(\d+)/) || [])[1] || null;
}
export function parseBody(html, max = 1500) {
  const idx = html.indexOf('se-main-container');
  const from = idx > 0 ? html.indexOf('>', idx) + 1 : 0;
  return strip(html.slice(from, from + 30000)).slice(0, max);
}
import * as S from './structure.mjs';

// PostView 의 본문을 문단이 살아 있는 글자로 바꾼다. 사진·표 개수도 센다.
export function htmlToPost(html, max = 14000, keyword = '') {
  const idx = html.indexOf('se-main-container');
  const from = idx > 0 ? html.indexOf('>', idx) + 1 : 0;
  const part = html.slice(from, from + 90000);
  // strip() 은 줄바꿈을 공백으로 합치므로, 문단 끝에 표시를 달아 두었다가 다시 나눈다.
  const text = strip(
    part
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '')
      .replace(/<\/(p|div|li|h[1-6]|tr)>|<br\s*\/?>/gi, '\u0001'),
  )
    .split('\u0001')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
  const rest = String(html);
  return {
    title: strip((rest.match(/<meta property="og:title" content="([^"]*)"/) || [])[1] || (rest.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '').replace(/\s*:\s*네이버 블로그$/, ''),
    text: text.slice(0, max),
    chars: text.replace(/\s/g, '').length,
    images: (part.match(/class="[^"]*se-image-resource[^"]*"/g) || []).length || (part.match(/<img /g) || []).length,
    tables: (part.match(/se-table|<table/g) || []).length ? 1 : 0,
    questions: text.split('\n').filter((l) => /\?\s*$/.test(l) && l.length < 60).length,
    st: (() => { try { return S.analyze(S.blocksFromHtml(html), keyword); } catch { return null; } })(),
    date: S.parseDateText((String(html).match(/se_publishDate[^>]*>([^<]+)</) || [])[1]),
  };
}
export async function fetchList(id, n = 20) {
  const res = await fetch(`https://rss.blog.naver.com/${id}.xml`, { headers: H, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('블로그를 읽지 못했습니다. 블로그 주소가 맞는지, 공개 블로그인지 확인해 주세요.');
  return parseRss(await res.text(), n);
}
export async function fetchPost(link, keyword = '') {
  const id = blogId(link);
  const no = logNo(link);
  if (!id || !no) throw new Error('블로그 글 주소를 알아보지 못했습니다.');
  const res = await fetch(`https://blog.naver.com/PostView.naver?blogId=${id}&logNo=${no}`, { headers: H, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('블로그 글을 읽지 못했습니다.');
  return { id, no, ...htmlToPost(await res.text(), 14000, keyword) };
}
export async function fetchPosts(id, n = 10, bodies = 5) {
  const res = await fetch(`https://rss.blog.naver.com/${id}.xml`, { headers: H, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('블로그를 읽지 못했습니다. 블로그 주소가 맞는지, 공개 블로그인지 확인해 주세요.');
  const posts = parseRss(await res.text(), n);
  for (const p of posts.slice(0, bodies)) {
    const no = logNo(p.link);
    if (!no) continue;
    try {
      const html = await (await fetch(`https://blog.naver.com/PostView.naver?blogId=${id}&logNo=${no}`, { headers: H, signal: AbortSignal.timeout(15000) })).text();
      p.text = parseBody(html);
    } catch {}
  }
  return posts;
}
