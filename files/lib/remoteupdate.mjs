// 원격 업데이트: 원장 맥에서 `git push` 하면 pre-push 훅(tools/publish_update.mjs)이 서명한 업데이트를 공개 저장소에 올린다.
// 설치본은 켤 때 그 목록(manifest.json)을 받아 서명·번호를 확인하고, 바뀐 파일만 받아 기존 업데이트(백업·검사·되돌리기)로 넣는다.
// 글·설정(문서/코블마스터)과 판 자료(editions·edition.json)는 건드리지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { appDir, home } from './paths.mjs';

export const BASE = process.env.KOBL_UPDATE_BASE || 'https://raw.githubusercontent.com/thecleedu-ctrl/koblmaster-update/main/';
const PUBLIC_KEY = process.env.KOBL_UPDATE_PUBKEY || '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAP7Lt11VGoSeK0tiiIVfNf9lxmccSvxAEtyhl/sQ8HKs=\n-----END PUBLIC KEY-----\n';
const ALLOWED = /^(server\.mjs|package\.json|(lib|public|data)\/[^\\:]+)$/;
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const url = (rel) => BASE + 'files/' + rel.split('/').map(encodeURIComponent).join('/');

export function currentSeq(dir = appDir) {
  try { return Number(JSON.parse(fs.readFileSync(path.join(dir, 'release.json'), 'utf8')).seq) || 0; } catch { return 0; }
}
// 서명이 맞고 파일 경로가 허용된 자리뿐인 목록만 돌려준다. 아니면 null
export function verify(text, sigB64) {
  try {
    if (!crypto.verify(null, Buffer.from(text, 'utf8'), PUBLIC_KEY, Buffer.from(String(sigB64).trim(), 'base64'))) return null;
    const m = JSON.parse(text);
    if (m.app !== 'koblmaster' || !Number.isInteger(m.seq) || !m.files || typeof m.files !== 'object') return null;
    for (const [rel, h] of Object.entries(m.files)) if (!ALLOWED.test(rel) || rel.split('/').includes('..') || !/^[a-f0-9]{64}$/.test(h)) return null;
    return m;
  } catch { return null; }
}
async function get(fetchFn, u, kind) {
  const r = await fetchFn(u, { signal: AbortSignal.timeout(30000), cache: 'no-store' });
  if (!r.ok) throw new Error(`업데이트 서버 응답 ${r.status}`);
  return kind === 'text' ? r.text() : Buffer.from(await r.arrayBuffer());
}
// install(src) 은 server.mjs 의 updateFromSource 다(백업·문법·모듈 검사·실패 시 되돌림)
export async function apply({ install, fetchFn = fetch }) {
  const t = Date.now();
  const [text, sig] = await Promise.all([get(fetchFn, BASE + 'manifest.json?t=' + t, 'text'), get(fetchFn, BASE + 'manifest.sig?t=' + t, 'text')]);
  const m = verify(text, sig);
  if (!m) return { ok: false, error: '업데이트 서명이 맞지 않아 받지 않았습니다.' };
  if (m.seq <= currentSeq()) return { ok: true, latest: true, seq: currentSeq() };
  const tmp = path.join(home(), 'update-download', String(m.seq));
  fs.rmSync(tmp, { recursive: true, force: true });
  try {
    for (const [rel, h] of Object.entries(m.files)) {
      const local = path.join(appDir, ...rel.split('/'));
      let buf = fs.existsSync(local) ? fs.readFileSync(local) : null;
      if (!buf || sha(buf) !== h) {
        buf = await get(fetchFn, url(rel), 'buf');
        if (sha(buf) !== h) return { ok: false, error: `받은 파일이 목록과 달라 업데이트를 멈췄습니다: ${rel}` };
      }
      const out = path.join(tmp, ...rel.split('/'));
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, buf);
    }
    const r = install(tmp);
    if (!r.ok) return r;
    fs.writeFileSync(path.join(appDir, 'release.json'), JSON.stringify({ seq: m.seq, version: m.version, commit: m.commit }));
    return { ok: true, seq: m.seq, version: m.version };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
