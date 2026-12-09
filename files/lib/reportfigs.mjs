// 학교 시험 분석리포트 PDF 에서 도표 섹션(시험 개요·유형별 분포·범위별 비중·난이도)을 PNG 로 잘라 낸다.
// 그림을 새로 그리지 않고 PDF 를 그대로 쓴다 (원장 지시 2026-12-09). 글이 써지면 📷 자리에 넣는다.
// 필요한 도구: pdftotext·pdftoppm (poppler). 없으면 아무것도 만들지 않는다.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { file as homeFile } from './paths.mjs';

const FIGURE = /개요|분포|비중|난이도/; // 표·해설처럼 긴 섹션은 블로그 사진으로 읽히지 않아 뺀다
const DPI = 200;
const MARGIN = 8; // pt

const run = (bin, args, enc = 'utf8') => execFileSync(bin, args, { encoding: enc, timeout: 120000, maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });

// pdftotext -bbox-layout 의 XHTML 을 쪽마다 {h, lines:[{x, y, yMax, text}]} 로 읽는다.
export function parseBbox(xml) {
  const pages = [];
  let cur = null, line = null;
  for (const ln of xml.split('\n')) {
    let m;
    if ((m = ln.match(/<page width="([\d.]+)" height="([\d.]+)"/))) pages.push((cur = { w: Number(m[1]), h: Number(m[2]), lines: [] }));
    else if ((m = ln.match(/<line xMin="([\d.]+)" yMin="([\d.]+)" xMax="[\d.]+" yMax="([\d.]+)"/))) line = { x: Number(m[1]), y: Number(m[2]), yMax: Number(m[3]), words: [] };
    else if (line && (m = ln.match(/<word[^>]*>(.*)<\/word>/))) line.words.push(m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
    else if (line && cur && ln.includes('</line>')) { cur.lines.push({ x: line.x, y: line.y, yMax: line.yMax, text: line.words.join(' ') }); line = null; }
  }
  return pages;
}

// 「1. 시험 개요」 「2. 문항별 분석표」… 처럼 1부터 차례로 이어지는 짧은 번호 제목 줄만 섹션으로 본다.
export function findSections(pages) {
  const heads = [];
  pages.forEach((p, pi) => p.lines.forEach((l) => {
    const m = l.text.match(/^(\d{1,2})\.\s+(\S.{0,24})$/);
    if (m && Number(m[1]) === heads.length + 1) heads.push({ no: Number(m[1]), title: m[2].trim(), page: pi, y: l.y });
  }));
  // 쪽 아래 「2 / 7 페이지」 줄과 그 아래는 자르지 않는다.
  const bottom = (p) => Math.min(p.h - 20, ...p.lines.filter((l) => /^\d+\s*\/\s*\d+\s*페이지$/.test(l.text)).map((l) => l.y - MARGIN));
  const top = (p) => Math.min(...p.lines.map((l) => l.y)) - MARGIN;
  return heads.map((h, i) => {
    const next = heads[i + 1];
    const parts = [];
    for (let pi = h.page; pi < pages.length; pi += 1) {
      const p = pages[pi];
      const y0 = pi === h.page ? h.y - MARGIN : top(p);
      const y1 = next && next.page === pi ? next.y - MARGIN : bottom(p);
      if (y1 - y0 > 20) parts.push({ page: pi + 1, y0, y1, w: p.w });
      if (!next || next.page <= pi) break;
    }
    return { no: h.no, title: h.title, parts };
  });
}

// pdftoppm 이 내는 P6 PPM 을 읽는다.
function readPpm(buf) {
  let pos = 0;
  const tok = () => {
    while (/\s/.test(String.fromCharCode(buf[pos]))) pos += 1;
    const s = pos;
    while (!/\s/.test(String.fromCharCode(buf[pos]))) pos += 1;
    return buf.toString('latin1', s, pos);
  };
  if (tok() !== 'P6') throw new Error('PPM 이 아닙니다');
  const w = Number(tok()), h = Number(tok());
  tok();
  return { w, h, data: buf.subarray(pos + 1, pos + 1 + w * h * 3) };
}

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
// 아래쪽 흰 여백을 걷는다 (다음 섹션이 다음 쪽에서 시작하면 쪽 끝까지 잘리기 때문). 끝에 여백 24px 은 남긴다.
export function trimBottom(im) {
  const row = im.w * 3;
  let h = im.h;
  while (h > 1 && im.data.subarray((h - 1) * row, h * row).every((v) => v > 245)) h -= 1;
  h = Math.min(im.h, h + 24);
  return { w: im.w, h, data: im.data.subarray(0, h * row) };
}

// RGB 그림 여러 장을 위아래로 이어 PNG 한 장으로 만든다 (폭은 같아야 한다).
export function stackPng(imgs) {
  const w = imgs[0].w, h = imgs.reduce((s, i) => s + i.h, 0);
  const raw = Buffer.alloc((w * 3 + 1) * h);
  let row = 0;
  for (const im of imgs) for (let y = 0; y < im.h; y += 1, row += 1) im.data.copy(raw, row * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const k = DPI / 72;
function render(pdf, part) {
  const W = Math.round(part.w * k);
  return readPpm(run('pdftoppm', ['-r', String(DPI), '-f', String(part.page), '-l', String(part.page), '-x', '0', '-y', String(Math.round(part.y0 * k)), '-W', String(W), '-H', String(Math.round((part.y1 - part.y0) * k)), pdf], 'buffer'));
}

// shortcut: 잘라 둔 그림은 지우지 않고 쌓인다(파일 하나당 수 MB), 많아지면 오래된 폴더를 지우는 정리를 넣는다.
export const dirOf = (hash) => homeFile('리포트도표', hash);

// PDF 에서 도표를 잘라 「문서/코블마스터/리포트도표/<해시>/NN.png」 에 두고 [{n, title, file}] 를 돌려준다. 리포트가 아니거나 도구가 없으면 [].
export function extract(pdf) {
  let pages;
  try { pages = parseBbox(run('pdftotext', ['-bbox-layout', pdf, '-'])); } catch { return { hash: '', figs: [] }; }
  const secs = findSections(pages).filter((s) => FIGURE.test(s.title) && s.parts.length);
  if (!secs.length) return { hash: '', figs: [] };
  const hash = crypto.createHash('sha1').update(fs.readFileSync(pdf)).digest('hex').slice(0, 12);
  const dir = dirOf(hash);
  fs.mkdirSync(dir, { recursive: true });
  const figs = secs.map((s, i) => {
    const f = `${String(i + 1).padStart(2, '0')}.png`;
    fs.writeFileSync(path.join(dir, f), stackPng(s.parts.map((p) => trimBottom(render(pdf, p)))));
    return { n: i + 1, title: s.title, file: f };
  });
  fs.writeFileSync(path.join(dir, 'figs.json'), JSON.stringify(figs, null, 2));
  return { hash, figs };
}

// 메모에 붙일 안내. 글을 쓰는 클로드가 📷 자리를 이 도표로만 잡게 한다.
export function memoBlock({ hash, figs }) {
  return [
    `[리포트 도표 사진 kobl-figs:${hash}]`,
    ...figs.map((f) => `- 사진 ${f.n}: ${f.title}`),
    `글의 📷 자리는 위 도표 ${figs.length}장만 씁니다. 「> 📷 [이미지 1] ${figs[0].title} 도표」처럼 번호와 이름을 그대로 적고, 그 도표를 설명하는 문단 바로 옆에 둡니다. 다른 사진 자리는 만들지 않습니다.`,
  ].join('\n');
}

const norm = (s) => String(s).replace(/\s+/g, '');
// 글의 📷 자리에 도표를 넣는다. 설명에 도표 이름이 있으면 그 도표, 없으면 같은 번호, 그것도 썼으면 남은 첫 도표. 이미 그림이 있는 자리는 그대로 둔다.
export function fill(imagesDir, slots, memo) {
  const m = String(memo || '').match(/kobl-figs:([0-9a-f]{12})/);
  if (!m) return 0;
  let figs;
  try { figs = JSON.parse(fs.readFileSync(path.join(dirOf(m[1]), 'figs.json'), 'utf8')); } catch { return 0; }
  const used = new Set();
  let n = 0;
  fs.mkdirSync(imagesDir, { recursive: true });
  for (const s of slots) {
    const dest = path.join(imagesDir, s.file);
    if (fs.existsSync(dest)) continue;
    const f = figs.find((x) => !used.has(x.n) && norm(s.caption + s.label).includes(norm(x.title))) || figs.find((x) => !used.has(x.n) && x.n === s.n) || figs.find((x) => !used.has(x.n));
    if (!f) continue;
    used.add(f.n);
    fs.copyFileSync(path.join(dirOf(m[1]), f.file), dest);
    n += 1;
  }
  return n;
}
