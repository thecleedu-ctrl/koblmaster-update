// 글의 짜임새(설계도) 분석: 남의 글(네이버 편집기 HTML)과 우리 글(마크다운)을 같은 블록으로 나눠 같은 지표로 잰다.
const strip = (h) => String(h).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&#?[a-z0-9]+;/gi, ' ').replace(/​/g, '').replace(/\s+/g, ' ').trim();
const clen = (s) => String(s).replace(/\s/g, '').length;
const Q_RE = /(\?|까요|나요|인가요|일까|는지|할까|죠)\s*$/;
const LIST_RE = /^\s*(\d+[.)]|[①-⑩]|[-·•▪▶●■□✔✅☑]|[가-하][.)])/;

// ── 날짜: 「2026.11.22.」, 「3일 전」, 「어제」
export function parseDateText(text, now = new Date()) {
  const s = String(text || '');
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  let m = s.match(/(\d{4})\.\s?(\d{1,2})\.\s?(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  const back = (days) => ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));
  if ((m = s.match(/(\d+)\s?(분|시간)\s?전/)) || /방금/.test(s)) return m && m[2] === '시간' && now.getHours() < Number(m[1]) ? back(1) : back(0);
  if ((m = s.match(/(\d+)\s?일\s?전/))) return back(Number(m[1]));
  if ((m = s.match(/(\d+)\s?주\s?전/))) return back(Number(m[1]) * 7);
  if ((m = s.match(/(\d+)\s?개월\s?전/))) return back(Number(m[1]) * 30);
  if (/어제/.test(s)) return back(1);
  return null;
}

// ── 네이버 편집기 HTML → 블록
export function blocksFromHtml(html) {
  const idx = html.indexOf('se-main-container');
  const from = idx > 0 ? html.indexOf('>', idx) + 1 : 0;
  let part = html.slice(from, from + 240000);
  const foot = part.search(/se-viewer-footer|post_footer|wrap_postcomment|class="comment|postFooter|post-btn/);
  if (foot > 0) part = part.slice(0, foot);
  const starts = [...part.matchAll(/<div class="se-component ([^"]*)"/g)];
  const chunks = starts.length ? starts.map((m, i) => ({ type: m[1].split(/\s+/)[0], html: part.slice(m.index, starts[i + 1]?.index ?? part.length) })) : [{ type: 'se-text', html: part }];
  const blocks = [];
  for (const c of chunks) {
    if (/se-text$|se-text\b/.test(c.type) && !/se-table|se-image/.test(c.type)) {
      for (const pm of c.html.matchAll(/<p class="se-text-paragraph[^"]*"[^>]*>([\s\S]*?)<\/p>/g)) {
        const text = strip(pm[1]);
        if (!text) continue;
        const sizes = [...pm[1].matchAll(/se-fs-fs(\d+)/g)].map((x) => Number(x[1]));
        const boldTexts = [...pm[1].matchAll(/<(b|strong)[ >][\s\S]*?<\/\1>|<span[^>]*font-weight:\s*(?:bold|[6-9]00)[^>]*>[\s\S]*?<\/span>/g)].map((x) => strip(x[0]));
        const boldLen = boldTexts.reduce((a, t) => a + clen(t), 0);
        blocks.push({ t: 'p', text, len: clen(text), size: sizes.length ? Math.max(...sizes) : 0, bold: boldLen >= clen(text) * 0.6, boldSpans: boldTexts.filter(Boolean).length });
      }
    } else if (/se-image|imageGroup|imageStrip/.test(c.type)) blocks.push({ t: 'img', n: Math.max(1, (c.html.match(/se-image-resource/g) || c.html.match(/<img /g) || []).length) });
    else if (/se-table/.test(c.type)) blocks.push({ t: 'table' });
    else if (/se-quotation/.test(c.type)) { const text = strip(c.html); blocks.push({ t: 'quote', text, len: clen(text), size: 0, bold: false, boldSpans: 0 }); }
    else if (/se-horizontalLine/.test(c.type)) blocks.push({ t: 'line' });
    else blocks.push({ t: 'other', name: c.type.replace(/^se-/, '') });
  }
  return markHeadings(blocks);
}
// 소제목 인식: ① 본문 글자 크기(가장 많은 크기)보다 3단계 이상 큰 짧은 문단, ② 굵은 짧은 줄은 굵은 줄이 드문 글에서만,
// ③ 짧은 인용구. 소제목이 문단의 35%를 넘으면 오인식으로 보고 더 엄격하게(6단계 이상) 다시 본다.
function markHeadings(blocks) {
  const w = new Map();
  for (const b of blocks) if (b.t === 'p' && b.size) w.set(b.size, (w.get(b.size) || 0) + b.len);
  const body = [...w.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 0;
  const ps = blocks.filter((b) => b.t === 'p');
  const bySize = (gap) => (b) => body && b.size >= body + gap && b.len <= 60;
  let gap = 3;
  if (ps.length && ps.filter(bySize(3)).length / ps.length > 0.35) gap = 6;
  if (ps.length && ps.filter(bySize(gap)).length / ps.length > 0.35) gap = 99;
  const anySize = ps.some(bySize(gap));
  const boldShort = ps.filter((b) => b.bold && b.len <= 45).length;
  const useBold = !anySize && ps.length > 0 && boldShort / ps.length <= 0.25;
  return blocks.map((b, i) => {
    if (b.t === 'quote' && b.len > 0 && b.len <= 50 && blocks[i + 1]?.t === 'p') return { ...b, t: 'h', fromQuote: true };
    if (b.t !== 'p') return b;
    const next = blocks[i + 1];
    const big = bySize(gap)(b);
    const bold = useBold && b.bold && b.len <= 45 && next && next.t !== 'other' && !LIST_RE.test(b.text);
    return big || bold ? { ...b, t: 'h' } : b;
  });
}

// ── 마크다운(우리 글) → 블록
export function blocksFromMd(md) {
  const text = String(md).replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '');
  const blocks = [];
  let para = [];
  let table = false;
  const flush = () => {
    if (para.length) {
      const t = para.join(' ').trim();
      const spans = (t.match(/\*\*[^*]+\*\*/g) || []).length;
      const plain = t.replace(/\*\*/g, '');
      blocks.push({ t: 'p', text: plain, len: clen(plain), size: 0, bold: false, boldSpans: spans });
    }
    para = [];
  };
  for (const raw of text.split('\n')) {
    const ln = raw.trim();
    if (/^▶/.test(ln)) break; // 하단 안내문부터는 글이 아니다
    if (!ln) { flush(); table = false; continue; }
    if (/^##+\s/.test(ln)) { flush(); const h = ln.replace(/^#+\s*/, ''); blocks.push({ t: 'h', text: h, len: clen(h) }); continue; }
    if (/^#\s/.test(ln) || /^#[^#\s]/.test(ln) || ln.startsWith('```') || /^<!--/.test(ln) || /^>?\s*⚠/.test(ln)) { flush(); continue; }
    if (/^>?\s*📷/u.test(ln)) { flush(); blocks.push({ t: 'img', n: 1 }); continue; }
    if (/^\|.*\|$/.test(ln)) { flush(); if (!table) blocks.push({ t: 'table' }); table = true; continue; }
    if (ln === '---') { flush(); blocks.push({ t: 'line' }); continue; }
    if (ln.startsWith('>')) { flush(); const q = ln.replace(/^>\s*/, ''); blocks.push({ t: 'quote', text: q, len: clen(q) }); continue; }
    if (LIST_RE.test(ln)) { flush(); const plain = ln.replace(/\*\*/g, ''); blocks.push({ t: 'p', text: plain, len: clen(plain), size: 0, bold: false, boldSpans: (ln.match(/\*\*[^*]+\*\*/g) || []).length }); continue; }
    para.push(ln);
  }
  flush();
  return blocks;
}

// ── 블록 → 짜임새 지표
const med = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
export function analyze(blocks, keyword = '') {
  const textBlocks = blocks.filter((b) => b.t === 'p' || b.t === 'h' || b.t === 'quote');
  const chars = textBlocks.reduce((a, b) => a + (b.len || 0), 0);
  const heads = blocks.filter((b) => b.t === 'h');
  const paras = blocks.filter((b) => b.t === 'p' && b.len >= 15);
  const images = blocks.filter((b) => b.t === 'img').reduce((a, b) => a + b.n, 0);
  const tables = blocks.filter((b) => b.t === 'table').length;
  // 도입: 첫 소제목(없으면 첫 표) 앞의 글자 수
  let introChars = 0;
  let cut = blocks.findIndex((b) => b.t === 'h' || b.t === 'table');
  if (cut < 0) { cut = blocks.length; let seen = 0; blocks.forEach((b, i) => { if (b.t === 'p' && ++seen === 3 && cut === blocks.length) cut = i + 1; }); }
  for (const b of blocks.slice(0, cut)) if (b.t === 'p' || b.t === 'quote') introChars += b.len || 0;
  // 첫 사진까지의 글자 수, 사진 사이 평균 글자 수
  const firstImg = blocks.findIndex((b) => b.t === 'img');
  const firstImagePos = firstImg < 0 ? null : blocks.slice(0, firstImg).reduce((a, b) => a + (b.t === 'p' || b.t === 'h' || b.t === 'quote' ? b.len || 0 : 0), 0);
  const imageGap = images >= 2 ? Math.round(chars / images) : null;
  // 소제목마다의 글자 수
  const sectionLens = [];
  let cur = null;
  for (const b of blocks) {
    if (b.t === 'h') { if (cur !== null) sectionLens.push(cur); cur = 0; } else if (cur !== null && (b.t === 'p' || b.t === 'quote')) cur += b.len || 0;
  }
  if (cur !== null) sectionLens.push(cur);
  const alltext = textBlocks.map((b) => b.text || '').join(' ');
  const compact = alltext.replace(/\s/g, '').toLowerCase();
  const tokens = String(keyword).split(/\s+/).filter(Boolean).map((t) => t.toLowerCase());
  const head300 = textBlocks.map((b) => b.text || '').join('').replace(/\s/g, '').toLowerCase().slice(0, 300);
  const count = (s, t) => (t ? s.split(t).length - 1 : 0);
  const kwDensity = tokens.length && chars ? Math.round((tokens.reduce((a, t) => a + count(compact, t), 0) / tokens.length / chars) * 10000) / 10 : null;
  const first = paras[0]?.text || '';
  const introType = !first ? null : /^["“「『'‘]/.test(first) ? '말투·인용' : /[?]|까요|나요|인가요/.test(first.slice(0, 70)) ? '질문' : /\d/.test(first.slice(0, 40)) ? '숫자' : '서술';
  const tail = blocks.filter((b) => b.t === 'p' && b.len >= 6).slice(-2).map((p) => p.text).join(' ');
  const outroType = !tail ? null : /(다음 글|다음에는|다음 편|다음 시간)/.test(tail) ? '다음 글 예고' : /(문의|상담|방문|신청|예약|연락)/.test(tail) ? '문의·상담' : /(정리|요약|한 줄로|기억하|마무리)/.test(tail) ? '요약·정리' : '기타';
  const seq = blocks.map((b) => ({ p: 'P', h: 'H', img: 'I', table: 'T', quote: 'Q', line: '-', other: 'O' }[b.t] || '?')).join('').replace(/P{2,}/g, 'P+').slice(0, 60);
  return {
    chars, sections: heads.length, qHeads: heads.filter((h) => Q_RE.test(h.text)).length,
    avgPara: paras.length ? Math.round(paras.reduce((a, p) => a + p.len, 0) / paras.length) : null,
    longParaRate: paras.length ? Math.round((paras.filter((p) => p.len > 150).length / paras.length) * 100) / 100 : null,
    introChars, firstImagePos, imageGap, images, tables,
    listRate: (() => { const ps = blocks.filter((b) => b.t === 'p' && b.len >= 4); return ps.length ? Math.round((ps.filter((p) => LIST_RE.test(p.text)).length / ps.length) * 100) / 100 : 0; })(),
    boldPer1k: chars ? Math.round((blocks.reduce((a, b) => a + (b.boldSpans || 0), 0) / chars) * 10000) / 10 : 0,
    numPer1k: chars ? Math.round(((alltext.match(/\d+(?:[.,]\d+)?/g) || []).length / chars) * 10000) / 10 : 0,
    kwDensity, kwIntro: tokens.length ? tokens.every((t) => head300.includes(t)) : null,
    kwHeading: tokens.length && heads.length ? Math.round((heads.filter((h) => tokens.some((t) => String(h.text).toLowerCase().includes(t))).length / heads.length) * 100) / 100 : null,
    sectionMed: med(sectionLens), introType, outroType, seq,
  };
}
export const analyzeMd = (md, keyword = '') => analyze(blocksFromMd(md), keyword);
export const analyzeHtml = (html, keyword = '') => analyze(blocksFromHtml(html), keyword);
