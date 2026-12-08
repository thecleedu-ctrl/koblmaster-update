// 원고(md)에서 📷 실사 자리와 확인필요 줄을 찾는다.
// 「> 📷 [이미지 N] 설명」 과 「> 📷 **이미지 N** — 설명」 두 표기를 읽는다.
const SLOT_RE = /^>?\s*📷\s*(?:\[([^\]]+)\]|\*\*([^*]+)\*\*)\s*[—–-]?\s*(.*)$/u;
const NUM_RE = /이미지\s*(\d+)/;

export function splitMeta(md) {
  const lines = String(md).replace(/\r\n/g, '\n').split('\n');
  const meta = {};
  if (lines[0]?.trim() === '---') {
    // 닫는 줄이 빠진 글도 있다. 그때는 첫 빈 줄까지를 메타로 본다 (뒤쪽 구분선 --- 을 닫는 줄로 잘못 보지 않는다).
    const close = lines.indexOf('---', 1);
    const blank = lines.findIndex((ln, i) => i > 0 && !ln.trim());
    const end = close > 0 && (blank < 0 || close < blank) ? close : blank;
    if (end > 0) {
      let key = null;
      for (const ln of lines.slice(1, end)) {
        const m = ln.match(/^([^\s:#>][^:]{0,20}):\s?(.*)$/);
        if (m) {
          key = m[1].trim();
          meta[key] = m[2].trim();
        } else if (key && ln.trim()) meta[key] += '\n' + ln.trim();
      }
      return { meta, body: lines.slice(end + 1).join('\n').replace(/^\n+/, '') };
    }
  }
  return { meta, body: lines.join('\n') };
}
export function joinMeta(meta, body) {
  const keys = Object.keys(meta);
  if (!keys.length) return body;
  return `---\n${keys.map((k) => `${k}: ${meta[k]}`).join('\n')}\n---\n\n${body.replace(/^\n+/, '')}`;
}

function blocks(body) {
  const out = [];
  let cur = [];
  for (const ln of body.split('\n')) {
    if (ln.trim()) cur.push(ln.trim());
    else if (cur.length) {
      out.push(cur.join('\n'));
      cur = [];
    }
  }
  if (cur.length) out.push(cur.join('\n'));
  return out;
}
function kind(text) {
  if (SLOT_RE.test(text.split('\n')[0])) return 'slot';
  if (text.startsWith('#')) return /^#+\s/.test(text) ? 'heading' : 'tags';
  if (/^>?\s*⚠/.test(text)) return 'check';
  if (text.trim() === '---') return 'rule';
  if (text.startsWith('```')) return 'code';
  return 'para';
}

export function parse(md) {
  const { meta, body } = splitMeta(md);
  const bs = blocks(body);
  const kinds = bs.map(kind);
  let title = '';
  let heading = '';
  let last = 0;
  const slots = [];
  const checks = [];
  const headings = [];
  bs.forEach((text, idx) => {
    const k = kinds[idx];
    if (k === 'heading') {
      const h = text.split('\n')[0].replace(/^#+\s*/, '');
      if (/^#\s/.test(text)) {
        title = title || h;
        heading = '도입';
      } else {
        heading = h;
        headings.push(h);
      }
    } else if (k === 'check') checks.push(text);
    else if (k === 'slot') {
      const m = text.split('\n')[0].match(SLOT_RE);
      const label = (m[1] || m[2]).trim();
      const n = label.match(NUM_RE);
      const no = n ? Number(n[1]) : last + 1;
      last = Math.max(last, no);
      const find = (from, step) => {
        for (let j = from; j >= 0 && j < bs.length; j += step) if (kinds[j] === 'para') return bs[j];
        return '';
      };
      slots.push({ n: no, label, caption: m[3].trim(), heading, before: find(idx - 1, -1), after: find(idx + 1, 1), file: String(no).padStart(2, '0') + '.png' });
    }
  });
  // 본문 안에 섞인 확인필요 표시도 센다.
  const inline = (body.match(/⚠/g) || []).length;
  return { title: title || meta['제목'] || '', meta, slots, checks, checkCount: Math.max(checks.length, inline), headings, body };
}

// 📷 자리를 위에서부터 1, 2, 3 … 으로 다시 매긴다.
export function renumber(md) {
  let n = 0;
  return String(md)
    .split('\n')
    .map((ln) => {
      const m = ln.trim().match(SLOT_RE);
      if (!m) return ln;
      n += 1;
      return `> 📷 [이미지 ${n}] ${m[3].trim()}`;
    })
    .join('\n');
}

// 글자 이미지 목록: 썸네일 1, 소제목마다 띠, 요약 카드 1. 원고에는 표시하지 않는다.
export function textImages(parsed) {
  const out = [];
  if (parsed.title) out.push({ kind: 'thumb', text: parsed.title, file: 'text/thumb.jpg' });
  parsed.headings.forEach((h, i) => out.push({ kind: 'banner', text: h, file: `text/banner${String(i + 1).padStart(2, '0')}.jpg` }));
  if (parsed.headings.length >= 2) out.push({ kind: 'summary', text: parsed.headings.join('\n'), file: 'text/summary.jpg' });
  return out;
}

export function plainLength(md) {
  const { body } = splitMeta(md);
  return body
    .split('\n')
    .filter((ln) => !SLOT_RE.test(ln.trim()) && !/^>?\s*⚠/.test(ln.trim()) && !ln.startsWith('```'))
    .join('')
    .replace(/[#>*`\s]/g, '').length;
}
