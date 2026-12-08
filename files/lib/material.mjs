// 수업 자료 파일(PDF·영상·글)에서 쪽수·영상 길이·본문을 실제로 재어 「자료 실측」 블록을 만든다.
// 글에 쓰는 숫자는 파일 이름이나 추측이 아니라 이 값에서만 온다.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const KINDS = { '.pdf': 'pdf', '.mp4': 'video', '.mov': 'video', '.m4v': 'video', '.txt': 'text', '.md': 'text' };
export const kindOf = (name) => KINDS[path.extname(String(name)).toLowerCase()] || '';

function tool(bin, args) {
  try {
    return execFileSync(bin, args, { encoding: 'utf8', timeout: 60000, maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
}

// pdfinfo 가 없을 때 쓰는 대략값: 쪽 객체 수를 센다.
export function countPagesRaw(buf) {
  const m = buf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g);
  return m ? m.length : 0;
}

// 줄 머리의 「1.」「12)」 번호 가운데 1부터 끊기지 않고 이어지는 마지막 번호.
export function lastItemNo(text) {
  const nums = new Set([...String(text).matchAll(/^\s*(\d{1,2})\s*[.)]\s/gm)].map((m) => Number(m[1])));
  let n = 0;
  while (nums.has(n + 1)) n += 1;
  return n;
}

const clip = (t, n) => {
  const s = String(t).replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  return s.length > n ? s.slice(0, n) + '\n…(뒤는 줄였습니다)' : s;
};

export function measure(file, name, { excerpt = 3000 } = {}) {
  const kind = kindOf(name);
  const lines = [`[자료 실측: ${path.basename(String(name))}]`];
  if (kind === 'pdf') {
    const info = tool('pdfinfo', [file]);
    const exact = info && info.match(/^Pages:\s+(\d+)/m) ? Number(info.match(/^Pages:\s+(\d+)/m)[1]) : 0;
    const rough = exact ? 0 : countPagesRaw(fs.readFileSync(file));
    lines.push(`- 종류: PDF`, `- 쪽수: ${exact || (rough ? `약 ${rough}쪽 (이 컴퓨터에 PDF 도구가 없어 대략 센 값입니다. 글에 쓰기 전에 확인합니다)` : '재지 못함')}`);
    const text = tool('pdftotext', ['-layout', file, '-']);
    if (text && text.trim()) {
      const no = lastItemNo(text);
      if (no >= 3) lines.push(`- 문항 번호로 보이는 줄: 1~${no}번 (번호 줄을 센 값이라 실제 문항 수와 다를 수 있습니다. 글에 쓰기 전에 확인합니다)`);
      lines.push('- 본문 발췌:', clip(text, excerpt));
    } else lines.push('- 본문: 이 컴퓨터에서 PDF 글자를 꺼내지 못했습니다. 글에 쓸 내용(지문 줄거리·문항 예시)은 직접 붙여 넣어 주세요.');
  } else if (kind === 'video') {
    const out = tool('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file]);
    const sec = out ? Math.round(Number(out.trim())) : NaN;
    lines.push('- 종류: 영상', `- 길이: ${Number.isFinite(sec) && sec > 0 ? `${Math.floor(sec / 60)}분 ${sec % 60}초` : '재지 못함 (이 컴퓨터에 영상 길이를 재는 도구가 없습니다)'}`);
  } else if (kind === 'text') {
    const text = fs.readFileSync(file, 'utf8');
    lines.push('- 종류: 글', `- 글자 수: ${text.replace(/\s/g, '').length}자`, '- 본문 발췌:', clip(text, excerpt));
  } else {
    throw new Error('PDF, 영상(mp4·mov), 글(txt·md) 파일만 잴 수 있습니다.');
  }
  return lines.join('\n');
}
