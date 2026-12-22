import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import * as draft from './draft.mjs';
import * as slots from './slots.mjs';
import * as store from './store.mjs';

const OK_NAME = /^(?:\d{2}\.png|web\/\d{2}\.jpg|text\/(?:thumb|summary|banner\d{2})\.jpg|cards\/(?:card|bg)-\d{2}\.png)$/;

export function saveImage(id, name, buf) {
  draft.read(id); // 글이 있는지, 이름이 올바른지 확인
  if (!OK_NAME.test(name)) throw new Error('그림 이름이 올바르지 않습니다.');
  if (!buf || !buf.length) throw new Error('빈 그림입니다.');
  if (buf.length > 30 * 1024 * 1024) throw new Error('그림이 너무 큽니다(30MB 초과).');
  const p = path.join(draft.imagesDir(id), name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, buf);
  return p;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
// 네이버에 붙여 넣으면 스타일시트는 사라지므로 칸마다 색을 직접 적는다(줄임꼴 background 는 걸러지기 쉬워 background-color): 진초록 머리줄 · 민트/흰 줄무늬.
const TH = 'background-color:#1f4d43;color:#ffffff;font-weight:700;border:1px solid #7fa79c;padding:8px 12px;text-align:left';
const TD = (i) => `background-color:${i % 2 ? '#eaf4f0' : '#ffffff'};color:#222222;border:1px solid #7fa79c;padding:8px 12px;text-align:left`;
const tableHtml = (rows) => `<div class="tw"><table border="1" cellpadding="6" style="border-collapse:collapse">${rows.map((r, i) => `<tr>${r.map((c) => (i ? `<td style="${TD(i)}">${inline(c)}</td>` : `<th style="${TH}">${inline(c)}</th>`)).join('')}</tr>`).join('')}</table></div>`;

// 원고를 순서 있는 덩어리로: 제목, 소제목, 문단, 인용, 사진, 확인필요, 안내문.
function blocksOf(post) {
  const parsed = slots.parse(post.md);
  const timg = Object.fromEntries(post.textImages.filter((t) => t.kind !== 'banner').map((t) => [t.kind, t]));
  const banners = post.textImages.filter((t) => t.kind === 'banner');
  let bannerIdx = 0;
  const out = [];
  let n = 0;
  const photo = (file, caption, kind) => {
    n += 1;
    out.push({ type: 'photo', n, file, caption, kind });
  };
  let codeOpen = false;
  let para = [];
  const flush = () => {
    if (para.length) out.push({ type: 'p', text: para.join('\n') });
    para = [];
  };
  let slotIdx = 0;
  for (const raw of parsed.body.split('\n')) {
    const ln = raw.trim();
    if (ln.startsWith('```')) {
      flush();
      codeOpen = !codeOpen;
      continue;
    }
    if (codeOpen) {
      para.push(ln);
      continue;
    }
    if (!ln) {
      flush();
      continue;
    }
    if (/^#\s/.test(ln)) {
      flush();
      out.push({ type: 'h1', text: ln.replace(/^#\s*/, '') });
      if (timg.thumb?.has) photo(timg.thumb.file, '대표 이미지', 'text');
    } else if (/^##+\s/.test(ln)) {
      flush();
      const h = ln.replace(/^#+\s*/, '');
      out.push({ type: 'h2', text: h });
      const b = banners[bannerIdx++];
      if (b?.has) photo(b.file, h, 'text');
    } else if (/^>?\s*📷/u.test(ln)) {
      flush();
      const s = post.slots[slotIdx++];
      if (s) {
        if (s.has) photo(fs.existsSync(path.join(draft.imagesDir(post.id), s.web)) ? s.web : s.file, s.caption, 'photo');
        else out.push({ type: 'missing', caption: s.caption });
      }
    } else if (/^>?\s*⚠/.test(ln)) {
      flush();
      out.push({ type: 'check', text: ln.replace(/^>\s*/, '') });
    } else if (ln.startsWith('>')) {
      flush();
      out.push({ type: 'quote', text: ln.replace(/^>\s*/, '') });
    } else if (/^\|.*\|$/.test(ln)) {
      flush();
      if (/^\|[\s:|-]+\|$/.test(ln)) continue; // 표의 구분 줄
      const cells = ln.slice(1, -1).split('|').map((c) => c.trim());
      const last = out[out.length - 1];
      if (last && last.type === 'table') last.rows.push(cells);
      else out.push({ type: 'table', rows: [cells] });
    } else if (ln === '---') flush();
    else if (/^#\S/.test(ln)) {
      flush();
      out.push({ type: 'tags', text: ln });
    } else para.push(ln);
  }
  flush();
  if (timg.summary?.has) {
    const at = out.map((b) => b.type).lastIndexOf('h2');
    n += 1;
    out.splice(at > 0 ? at : out.length, 0, { type: 'photo', n, file: timg.summary.file, caption: '한눈에 보는 요약', kind: 'text' });
    // 요약 카드를 끼워 넣었으니 번호를 위에서부터 다시 매긴다.
    let k = 0;
    for (const b of out) if (b.type === 'photo') b.n = k += 1;
  }
  return { blocks: out, meta: parsed.meta, title: parsed.title };
}

export function copyText(blocks, withMarks) {
  const lines = [];
  for (const b of blocks) {
    if (b.type === 'h1') continue; // 제목은 네이버 제목 칸에 따로 넣는다
    if (b.type === 'h2') lines.push('', b.text, '');
    else if (b.type === 'p') lines.push(b.text.replace(/\*\*/g, ''), '');
    else if (b.type === 'quote') lines.push(`"${b.text.replace(/\*\*/g, '')}"`, '');
    else if (b.type === 'table') lines.push(...b.rows.map((r) => r.join(' / ').replace(/\*\*/g, '')), '');
    else if (b.type === 'photo' && withMarks) lines.push(`[사진 ${b.n}] ${b.caption}`, '');
    else if (b.type === 'tags') lines.push(b.text, '');
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
function copyHtml(blocks, withMarks) {
  const h = [];
  for (const b of blocks) {
    if (b.type === 'h2') h.push(`<h3>${esc(b.text)}</h3>`);
    else if (b.type === 'p') h.push(`<p>${inline(b.text).replace(/\n/g, '<br>')}</p>`);
    else if (b.type === 'quote') h.push(`<blockquote>${inline(b.text)}</blockquote>`);
    else if (b.type === 'table') h.push(tableHtml(b.rows));
    else if (b.type === 'photo' && withMarks) h.push(`<p>[사진 ${b.n}] ${esc(b.caption)}</p>`);
    else if (b.type === 'tags') h.push(`<p>${esc(b.text)}</p>`);
  }
  return h.join('\n');
}

const cardNames = (dir) => (fs.existsSync(path.join(dir, 'cards')) ? fs.readdirSync(path.join(dir, 'cards')).filter((f) => /^card-\d{2}\.png$/.test(f)).sort() : []);
// 글에 나오는 순서대로 사진을 「순서」 폴더에 사진01, 사진02 로 모은다.
export function orderedPhotos(id) {
  const post = draft.read(id);
  const dir = draft.imagesDir(id);
  const out = path.join(dir, '순서');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const files = blocksOf(post).blocks.filter((b) => b.type === 'photo').map((b) => {
    const to = path.join(out, `사진${String(b.n).padStart(2, '0')}${path.extname(b.file)}`);
    fs.copyFileSync(path.join(dir, b.file), to);
    return to;
  });
  // 카드뉴스가 있으면 사진 뒤에 차례로 붙인다 (글 끝에 넣는다).
  cardNames(dir).forEach((f, k) => {
    const to = path.join(out, `카드${String(k + 1).padStart(2, '0')}.png`);
    fs.copyFileSync(path.join(dir, 'cards', f), to);
    files.push(to);
  });
  return files;
}

// 자동으로 붙이기에 쓰는 조각: 사진 자리마다 글을 잘라 [글, 사진, 글, 사진 …] 순서로 낸다. 이미지 카드(카드뉴스)는 맨 끝에 붙인다(원장 지시 2026-12-08).
export function segments(id) {
  const post = draft.read(id);
  const dir = draft.imagesDir(id);
  const out = [];
  let run = [];
  const flush = () => {
    if (!run.length) return;
    const html = copyHtml(run, false);
    const text = copyText(run, false);
    if (html.trim()) out.push({ html: `<meta charset="utf-8">${html}`, text });
    run = [];
  };
  for (const b of blocksOf(post).blocks) {
    // 그림은 자리마다 모두 붙인다: 대표·소제목 띠·요약 그림·실사 (원장 지시 2026-12-17, 12-04 «띠·요약 빼기»를 바꿈).
    if (b.type === 'photo') { flush(); out.push({ file: path.join(dir, b.file) }); } else run.push(b);
  }
  flush();
  cardNames(dir).forEach((f) => out.push({ file: path.join(dir, 'cards', f) }));
  return out;
}

// 자동으로 붙이기가 제목 칸과 본문 끝에 넣을 제목·태그.
export function titleAndTags(id) {
  const { meta, title } = blocksOf(draft.read(id));
  return { title: meta['제목'] || title || '', tags: meta['태그'] || '' };
}

// 파일 여러 개를 클립보드에 올리는 명령 (파인더·탐색기에서 파일을 복사한 것과 같다).
export function clipboardCommand(files, platform = process.platform) {
  if (platform === 'win32') {
    return { cmd: 'powershell', args: ['-NoProfile', '-Sta', '-Command', "Set-Clipboard -LiteralPath ($env:KOBL_FILES -split '\\|')"], env: { KOBL_FILES: files.join('|') } };
  }
  const js = "ObjC.import('AppKit');function run(a){const p=$.NSPasteboard.generalPasteboard;p.clearContents;if(!p.writeObjects($(a.map(f=>$.NSURL.fileURLWithPath($(f))))))throw new Error('clipboard');delay(1+a.length*.05)}";
  return { cmd: 'osascript', args: ['-l', 'JavaScript', '-e', js, ...files], env: {} };
}
export function copyPhotos(id) {
  const files = orderedPhotos(id);
  if (!files.length) return Promise.resolve({ ok: false, count: 0 });
  const c = clipboardCommand(files);
  return new Promise((resolve) => {
    const child = spawn(c.cmd, c.args, { env: { ...process.env, ...c.env }, windowsHide: true, stdio: 'ignore', timeout: 10000 });
    child.on('error', () => resolve({ ok: false, count: 0 }));
    child.on('close', (code) => resolve({ ok: code === 0, count: files.length }));
  });
}

export function build(id) {
  const post = draft.read(id);
  const dir = draft.imagesDir(id);
  const { blocks, meta, title } = blocksOf(post);
  const data = (file) => {
    const b = fs.readFileSync(path.join(dir, file));
    return `data:image/${file.endsWith('.png') ? 'png' : 'jpeg'};base64,${b.toString('base64')}`;
  };
  const body = blocks
    .map((b) => {
      if (b.type === 'h1') return `<h1>${esc(b.text)}</h1>`;
      if (b.type === 'h2') return `<h2>${esc(b.text)}</h2>`;
      if (b.type === 'p') return `<p>${inline(b.text).replace(/\n/g, '<br>')}</p>`;
      if (b.type === 'quote') return `<blockquote>${inline(b.text)}</blockquote>`;
      if (b.type === 'table') return tableHtml(b.rows);
      if (b.type === 'check') return `<div class="check">${esc(b.text)}</div>`;
      if (b.type === 'tags') return `<p class="tags">${esc(b.text)}</p>`;
      if (b.type === 'missing') return `<div class="missing">아직 없음: ${esc(b.caption)}</div>`;
      return `<figure><img src="${data(b.file)}" alt="${esc(b.caption)}"><figcaption>[사진 ${b.n}] ${esc(b.caption)} <span>${esc(b.file)}</span></figcaption></figure>`;
    })
    .join('\n');
  // 홈페이지에 올릴 때 쓰는 구조화 데이터 재료: 글에 실제로 있는 질문과 답만 쓴다.
  const st = store.settings();
  const plainOf = (x) => String(x).replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
  const faq = [];
  blocks.forEach((b, k) => {
    if (b.type !== 'h2' || !/\?\s*$/.test(b.text)) return;
    const next = blocks.slice(k + 1).find((x) => x.type === 'p');
    if (next && faq.length < 8) faq.push({ q: plainOf(b.text), a: plainOf(next.text).slice(0, 300) });
  });
  const firstP = blocks.find((b) => b.type === 'p');
  const ld = {
    title: meta['제목'] || title,
    description: plainOf(firstP ? firstP.text : '').slice(0, 110),
    datePublished: post.date,
    faq,
    org: { name: st.academy, url: st.homepage, telephone: (st.phones || [])[0] || '', region: st.region?.si, locality: st.region?.gu, street: st.address || st.region?.dong, blog: st.blogUrl },
  };
  const photos = blocks.filter((b) => b.type === 'photo').map((b) => ({ n: b.n, caption: b.caption, src: b.file, kind: b.kind }));
  const checks = blocks.filter((b) => b.type === 'check').length;
  const cardFiles = cardNames(dir);
  const cardNote = cardFiles.length ? `<p>카드뉴스 ${cardFiles.length}장은 <b>[② 사진 한꺼번에 복사]</b> 에 사진 뒤로 함께 담깁니다. 글 끝이나 요점을 정리하는 자리에 두세요. 그림 파일은 <b>cards</b> 폴더에 있습니다.</p>` : '';
  const items = [
    '제목에 핵심 키워드가 한 번 들어 있고, 지역·과목·대상이 보인다',
    `글이 1,500자 이상이고, 소제목으로 끊었고, 사진이 3장 이상이다`,
    '키워드를 억지로 되풀이하거나, 복사·붙여넣기한 문장이나 과장 표현이 없다',
    '학원 소개는 글 뒷부분에 자연스럽게 나온다 (광고처럼 보이지 않는다)',
    '대표 사진을 정했고, 태그를 5~10개 넣었다',
    checks ? `⚠️ 확인필요 ${checks}곳을 채웠거나 지웠다` : '',
    /함께 읽으면 좋은 글/.test(post.md) ? '「함께 읽으면 좋은 글」 에 적힌 지난 글의 주소를 링크로 걸었다' : '',
    '실사풍 AI 이미지를 썼다면 [AI 활용] 표시를 켰다',
  ].filter(Boolean);
  const checklist = items.map((x) => `<li><label><input type="checkbox"> ${esc(x)}</label></li>`).join('\n');
  const payload = {
    id,
    title: meta['제목'] || title,
    tags: meta['태그'] || '',
    marksText: copyText(blocks, true),
    marksHtml: copyHtml(blocks, true),
    plainText: copyText(blocks, false),
    plainHtml: copyHtml(blocks, false),
    ld,
    alts: blocks.filter((b) => b.type === 'photo').map((b) => ({ n: b.n, caption: b.caption })),
  };
  const html = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(payload.title)} · 완성본</title>
<style>
:root{--bg:#f6f5f1;--card:#fff;--ink:#22201c;--sub:#6b665d;--line:#e2ded4;--acc:#1f6f5c;--warn:#fff3c4}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.75 -apple-system,"Malgun Gothic","Apple SD Gothic Neo",sans-serif}
.wrap{max-width:760px;margin:0 auto;padding:20px 16px 80px}
.guide{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px 18px;margin-bottom:14px}
.guide ol{margin:6px 0 0;padding-left:20px}.guide b{color:var(--acc)}
.bar{position:sticky;top:0;background:var(--bg);padding:10px 0;display:flex;gap:8px;flex-wrap:wrap;z-index:2}
button{font:inherit;font-weight:600;border:0;border-radius:10px;padding:12px 16px;min-height:48px;cursor:pointer;background:var(--acc);color:#fff}
#now{flex-basis:100%;display:flex;gap:12px;align-items:center;font-size:15px}#now:empty{display:none}#now img{height:64px;width:auto}
button:active{transform:scale(.96);filter:brightness(.85)}button.done,button.sub.done{background:#f4cf57;color:#22201c}
button.sub{background:#fff;color:var(--acc);border:1px solid var(--acc)}
.field{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 14px;margin:8px 0;display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.field small{color:var(--sub);display:block}.field button{min-height:40px;padding:8px 12px}
article{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:22px 20px;margin-top:14px}
h1{font-size:24px;line-height:1.4;margin:0 0 16px}h2{font-size:19px;margin:28px 0 10px}
blockquote{margin:14px 0;padding:8px 14px;border-left:4px solid var(--acc);background:#f1f6f4}
table{margin:14px 0;font-size:15px;border-collapse:collapse}.tw{overflow-x:auto;-webkit-overflow-scrolling:touch;margin:14px 0}.tw table{margin:0;min-width:100%}th,td{word-break:keep-all}@media (max-width:600px){body{font-size:16px;line-height:1.7}.wrap{padding:12px 10px 60px}article{padding:16px 14px;border-radius:10px}h1{font-size:21px}h2{font-size:18px;margin:22px 0 8px}table,.tw table{font-size:14px}th,td{padding:6px 7px}.guide{padding:12px 13px}}th,td{border:1px solid #7fa79c;padding:7px 10px;text-align:left}th{background:#1f4d43;color:#fff;font-weight:700}tr:nth-child(even) td{background:#eef6f3}figure{margin:18px 0}img{max-width:100%;border-radius:8px;display:block}
figcaption{font-size:13px;color:var(--sub);margin-top:6px}figcaption span{opacity:.7;margin-left:6px}
button.cp{min-height:32px;padding:2px 10px;font-size:13px;margin-right:6px}details.guide summary{cursor:pointer}.sm{color:var(--sub);font-size:13px}.chk{list-style:none;margin:8px 0 0;padding:0}.chk li{padding:6px 0}.chk label{display:flex;gap:10px;align-items:flex-start}.chk input{width:20px;height:20px;margin-top:3px}.tipline{color:var(--sub);font-size:14px;margin-bottom:0}
.check{background:var(--warn);border-radius:8px;padding:8px 12px;margin:12px 0}
.missing{border:2px dashed var(--line);border-radius:8px;padding:18px;color:var(--sub);text-align:center;margin:14px 0}
.tags{color:var(--sub)}#toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#22201c;color:#fff;padding:10px 16px;border-radius:999px;opacity:0;transition:opacity .2s}
#toast.on{opacity:1}
</style></head><body><div class="wrap">
<div class="guide"><b>네이버에 올리는 순서</b>
<ol>
<li>아래 <b>[① 글 복사]</b> 를 누르고 네이버 글쓰기 창의 본문에 붙여 넣습니다. 제목과 태그는 따로 복사해 각 칸에 넣습니다.</li>
${photos.length ? `<li><b>[② 사진 한꺼번에 복사]</b> 를 누르고 네이버 본문에 한 번 붙여 넣으면 사진이 순서대로 들어갑니다. 각 [사진 N] 자리로 끌어 옮기고 표시 문구를 지웁니다.</li>
<li>한 장씩 제자리에 넣으려면 <b>[② 사진 1 / ${photos.length} 복사]</b> 를 누르고, 네이버 본문에서 안내하는 <b>[사진 N]</b> 줄을 세 번 눌러 고른 뒤 붙여 넣습니다. 이것을 사진 수만큼 되풀이합니다. 누를 때마다 다음 사진으로 넘어갑니다.</li>
${process.platform === 'darwin' ? '<li><b>가장 쉬운 방법:</b> <b>[① 블로그 열기]</b> 로 내 블로그 글쓰기를 엽니다(이미 열린 창이 있으면 그 창을 가져옵니다). 화면이 다 뜨면 <b>[② 자동 붙이기]</b> 를 누르세요. 코블마스터가 네이버 본문을 대신 누릅니다. 제목·글·사진·이미지 카드·태그를 차례로 붙인 뒤 임시저장합니다. 끝날 때까지 손을 떼고 기다리세요. 발행은 직접 하세요.</li>' : ''}
<li>한꺼번에 올리고 싶으면 에디터의 [사진] 단추로 <b>${esc(path.basename(dir))}</b> 폴더의 그림을 올려 자리로 옮겨도 됩니다(실사는 <b>web</b> 폴더, 글자 이미지는 <b>text</b> 폴더).</li>
` : ''}<li>실사풍 AI 이미지를 썼다면 발행 전에 <b>[AI 활용]</b> 표시를 켭니다.</li>
</ol>${cardNote}<p class="tipline">붙여 넣은 글의 서식이 깨지면, 메모장에 먼저 붙였다가 다시 복사해서 넣어 보세요. 소제목은 에디터의 제목 스타일로 바꾸고, 문단은 2~3줄로 짧게 둡니다.</p>${checks ? `<p class="check">⚠️ 확인필요가 ${checks}곳 남아 있습니다. 복사한 글에는 들어가지 않으니, 그 자리를 채울지 지울지 먼저 정해 주세요.</p>` : ''}</div>
<details class="guide"><summary><b>사진 설명</b> <span class="sm">네이버에서 사진을 올린 뒤 각 사진의 「사진 설명」 칸에 붙여 넣으세요</span></summary><ul class="chk">
${payload.alts.map((a) => `<li><button class="cp" type="button" data-t="${esc(a.caption)}">복사</button><button class="cp im" type="button" data-n="${a.n}">사진 복사</button> [사진 ${a.n}] ${esc(a.caption)}</li>`).join('\n')}</ul></details>
<details class="guide"><summary><b>홈페이지에 올릴 때</b> <span class="sm">AI 검색이 읽는 구조화 데이터</span></summary><p class="tipline">학원 홈페이지에 같은 글을 올린다면 글 주소를 넣고 복사해서 페이지의 &lt;head&gt; 안에 붙여 넣으세요. 이 글에 실제로 있는 질문과 답만 들어갑니다. 네이버 블로그만 쓰신다면 필요 없습니다.</p><div class="field"><input type="text" id="ldUrl" placeholder="글 주소 (https://...)" style="flex:1;min-width:200px;font:inherit;padding:8px;border:1px solid #b9c4bd;border-radius:8px"><button class="sub" id="ldCopy" type="button">구조화 데이터 복사</button></div></details>
<details class="guide"><summary><b>발행 전 확인</b> <span class="sm">눌러서 체크하며 확인하세요</span></summary><ul class="chk">
${checklist}</ul></details>
<div class="bar"><button id="b1">① 글 복사 (사진 자리 표시 포함)</button>${photos.length ? `<button id="b7">② 사진 ${photos.length}장${cardFiles.length ? `+카드 ${cardFiles.length}장` : ''} 한꺼번에 복사</button><button id="b5" class="sub">② 사진 1 / ${photos.length} 복사</button><button id="b6" class="sub" type="button">사진 처음부터</button>` : ''}<button id="b2" class="sub">글만 복사 (표시 없이)</button>${photos.length && process.platform === 'darwin' ? '<button id="b8" type="button">① 블로그 열기</button><button id="b9" type="button">② 자동 붙이기</button>' : ''}${photos.length ? '<div id="now"></div>' : ''}</div>
<div class="field"><div><small>제목</small>${esc(payload.title)}</div><button class="sub" id="b3">제목 복사</button></div>
${payload.tags ? `<div class="field"><div><small>태그</small>${esc(payload.tags)}</div><button class="sub" id="b4">태그 복사</button></div>` : ''}
<article>
${body}
</article></div><div id="toast"></div>
<script>
const D=${JSON.stringify(payload).replace(/</g, '\\u003c')};
let pressed=null;
document.addEventListener('click',e=>{pressed=e.target.closest('button')},true);
// 누른 단추의 글자를 잠깐 바꿔 결과를 알린다.
function mark(b,t){if(!b)return;if(!b.dataset.t0)b.dataset.t0=b.textContent;b.textContent=t;b.classList.add('done');clearTimeout(b.tm);b.tm=setTimeout(()=>{b.textContent=b.dataset.t0;b.classList.remove('done')},2500)}
function toast(t){mark(pressed,/못했습니다/.test(t)?'✕ 복사 실패':'✓ 복사했습니다');show(t)}
function show(t){const e=document.getElementById('toast');e.textContent=t;e.classList.add('on');setTimeout(()=>e.classList.remove('on'),1800)}
async function copy(text,html){
  try{
    if(html&&window.ClipboardItem){await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob([text],{type:'text/plain'})})])}
    else{await navigator.clipboard.writeText(text)}
    toast('복사했습니다');
  }catch(e){
    const a=document.createElement('textarea');a.value=text;document.body.appendChild(a);a.select();
    try{document.execCommand('copy');toast('복사했습니다')}catch(_){toast('복사하지 못했습니다. 글을 직접 선택해 복사해 주세요.')}
    a.remove();
  }
}
document.getElementById('b1').onclick=()=>copy(D.marksText,D.marksHtml);
document.getElementById('b2').onclick=()=>copy(D.plainText,D.plainHtml);
document.getElementById('b3').onclick=()=>copy(D.title);
document.querySelectorAll('.cp[data-t]').forEach(b=>b.onclick=()=>copy(b.dataset.t));
const figs=document.querySelectorAll('article figure img');
// step:start
// 사진을 차례로 복사한다. 복사에 성공해야 다음 사진으로 넘어간다.
function stepper(total,copyOne,wait=4000){
  let n=1,busy=false;
  return{
    next:()=>n<=total?n:0,
    reset(){n=1},
    async press(){
      if(busy||n>total)return 0;
      busy=true;
      try{const k=n;await Promise.race([copyOne(k),new Promise((_,no)=>setTimeout(()=>no(new Error('timeout')),wait))]);n=k+1;return k}catch(e){return 0}finally{busy=false}
    },
  };
}
// step:end
async function copyPhoto(n){
  const im=figs[n-1],c=document.createElement('canvas');
  c.width=im.naturalWidth;c.height=im.naturalHeight;c.getContext('2d').drawImage(im,0,0);
  await navigator.clipboard.write([new ClipboardItem({'image/png':new Promise(r=>c.toBlob(r,'image/png'))})]);
}
// 자동으로 붙이기: 코블마스터가 글 조각과 사진을 차례로 붙여 넣기를 대신 누른다.
const b8=document.getElementById('b8');
if(b8){
  if(!/^http/.test(location.protocol))b8.remove();
  else b8.onclick=async()=>{
    b8.disabled=true;const now=document.getElementById('now');
    try{const j=await (await fetch('/api/post/'+encodeURIComponent(D.id)+'/openwrite',{method:'POST',body:'{}'})).json();now.textContent=j.message}
    catch(e){now.textContent='블로그를 열지 못했습니다. 코블마스터를 켠 뒤 다시 눌러 주세요.'}
    b8.disabled=false;
  };
}
const b9=document.getElementById('b9');
if(b9){
  if(!/^http/.test(location.protocol))b9.remove();
  else b9.onclick=async()=>{
    b9.disabled=true;const now=document.getElementById('now');
    try{
      const j=await (await fetch('/api/post/'+encodeURIComponent(D.id)+'/autopaste',{method:'POST',body:'{}'})).json();
      for(;;){
        const s=await (await fetch('/api/job/'+j.job)).json();
        now.textContent=s.done?(s.result&&s.result.message)||'끝났습니다':s.stage;
        if(s.done)break;
        await new Promise(r=>setTimeout(r,500));
      }
    }catch(e){now.textContent='자동으로 붙이지 못했습니다. 코블마스터를 켠 뒤 다시 눌러 주세요.'}
    b9.disabled=false;
  };
}
const b7=document.getElementById('b7');
if(b7)b7.onclick=async()=>{
  try{
    const r=await fetch('/api/post/'+encodeURIComponent(D.id)+'/photos-clipboard',{method:'POST',body:'{}'});
    const j=await r.json();
    if(!j.ok)throw new Error('fail');
    pressed=b7;toast('사진 '+j.count+'장을 복사했습니다. 네이버에서 붙여 넣으세요');
  }catch(e){pressed=b7;toast('사진을 복사하지 못했습니다. 코블마스터를 켠 뒤 다시 눌러 주세요.')}
};
const b5=document.getElementById('b5');
if(b5){
  const st=stepper(figs.length,copyPhoto),now=document.getElementById('now');
  const label=()=>{const k=st.next();b5.textContent=k?'② 사진 '+k+' / '+figs.length+' 복사':'✓ 사진을 모두 복사했습니다'};
  b5.onclick=async()=>{
    if(!st.next()){show('사진을 모두 복사했습니다. 다시 하려면 [사진 처음부터] 를 누르세요.');return}
    const k=await st.press();
    if(!k){show('사진을 복사하지 못했습니다. 다시 눌러 주세요.');return}
    label();
    now.textContent='';
    const pic=figs[k-1].cloneNode(),t=document.createElement('div');
    t.textContent='사진 '+k+' 을 복사했습니다. 네이버에서 「[사진 '+k+'] '+D.alts[k-1].caption+'」 줄을 세 번 눌러 고르고 붙여 넣으세요.';
    now.append(pic,t);
    b5.classList.add('done');setTimeout(()=>b5.classList.remove('done'),1200);
    show('사진 '+k+' 을 복사했습니다');
  };
  document.getElementById('b6').onclick=()=>{st.reset();label();now.textContent='';show('사진 1 부터 다시 복사합니다')};
}
document.querySelectorAll('.im').forEach(b=>b.onclick=async()=>{
  try{await copyPhoto(Number(b.dataset.n));toast('사진 '+b.dataset.n+' 을 복사했습니다')}
  catch(e){toast('사진을 복사하지 못했습니다. 폴더의 사진을 직접 올려 주세요.')}
});
document.getElementById('ldCopy').onclick=()=>{
  const o=D.ld.org, url=document.getElementById('ldUrl').value.trim();
  const org={'@type':'EducationalOrganization',name:o.name};
  if(o.url)org.url=o.url; if(o.telephone)org.telephone=o.telephone;
  if(o.region||o.locality||o.street)org.address={'@type':'PostalAddress',addressCountry:'KR',addressRegion:o.region||undefined,addressLocality:o.locality||undefined,streetAddress:o.street||undefined};
  if(o.blog)org.sameAs=[o.blog];
  const g=[org,{'@type':'Article',headline:D.ld.title,description:D.ld.description,...(url?{url}:{}),datePublished:D.ld.datePublished,dateModified:D.ld.datePublished,author:{'@type':'Organization',name:o.name},publisher:{'@type':'Organization',name:o.name}}];
  if(D.ld.faq.length)g.push({'@type':'FAQPage',mainEntity:D.ld.faq.map(q=>({'@type':'Question',name:q.q,acceptedAnswer:{'@type':'Answer',text:q.a}}))});
  copy('<script type="application/ld+json">\\n'+JSON.stringify({'@context':'https://schema.org','@graph':g},null,2)+'\\n<\\/script>');
};
const b4=document.getElementById('b4');if(b4)b4.onclick=()=>copy(D.tags);
</script></body></html>`;
  const file = path.join(dir, '완성본.html');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, html);
  // 사진 자리 목록(slots.json)에 글자 이미지 목록을 더해 둔다.
  const parsed = slots.parse(post.md);
  fs.writeFileSync(
    path.join(dir, 'slots.json'),
    JSON.stringify({ title: parsed.title, meta: parsed.meta, slots: post.slots.map((s) => ({ no: s.n, label: s.label, caption: s.caption, heading: s.heading, before: s.before, after: s.after, prompt: s.prompt, file: s.file })), checks: parsed.checks, text_images: post.textImages.map(({ kind, text, file }) => ({ kind, text, file })), source: path.join(path.dirname(dir), id + '.md') }, null, 2),
  );
  draft.markFinal(id);
  return { file, photos, checks, payload };
}
