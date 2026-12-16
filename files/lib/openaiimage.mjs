// 리딩툰앱(lib/openai.mjs)에서 가져온 OpenAI 그림 생성. 크롬·챗지피티 화면을 거치지 않고 API 로 바로 만든다(원장 지시 2026-12-16).
// 키는 저장소 밖 설정 파일에만 둔다(업데이트로 남에게 나가지 않게). 파일이 없으면 이 길은 없는 것으로 친다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HOST = () => process.env.OA_HOST || 'https://api.openai.com/v1';
export const configPath = () => process.env.KOBL_OPENAI_CONFIG || path.join(os.homedir(), '.config', 'koblmaster', 'openai.json');

export function config() {
  try {
    const c = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
    return c.key && /^[\x20-\x7E]+$/.test(c.key) ? c : null;
  } catch {
    return null;
  }
}
export const available = () => !!config();

// 우리 비율 → OpenAI 가 받는 크기
const SIZE = { '1:1': '1024x1024', '3:4': '1024x1536', '4:5': '1024x1536', '9:16': '1024x1536', '3:2': '1536x1024', '16:9': '1536x1024' };
export const sizeFor = (aspect) => SIZE[aspect] || '1536x1024';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 그림 한 장 → PNG Buffer. 실패하면 code 가 붙은 오류를 던진다(LIMIT·REFUSED·API). */
export async function image(prompt, { aspect = '3:2', retries = 3 } = {}) {
  const c = config();
  if (!c) throw Object.assign(new Error('OpenAI 키 설정 파일이 없습니다.'), { code: 'ENGINE' });
  const body = { model: c.model || 'gpt-image-2', prompt, size: sizeFor(aspect), n: 1, ...(c.quality ? { quality: c.quality } : {}) };
  let wait = 2000;
  let last = {};
  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch(HOST() + '/images/generations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${c.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(300000),
    });
    const json = await res.json().catch(() => null);
    const d = json?.data?.[0] || {};
    if (res.ok && d.b64_json) return Buffer.from(d.b64_json, 'base64');
    if (res.ok && d.url) return Buffer.from(await (await fetch(d.url)).arrayBuffer());
    last = { status: res.status, msg: json?.error?.message || '' };
    if (res.status === 429 && /quota|billing|insufficient/i.test(last.msg)) break;
    if (res.status === 429 || res.status >= 500) { await sleep(wait); wait = Math.min(wait * 2, 40000); continue; }
    break;
  }
  const code = last.status === 401 ? 'ENGINE' : last.status === 429 || /quota|billing|insufficient/i.test(last.msg) ? 'LIMIT' : /safety|policy|moderation|rejected/i.test(last.msg) ? 'REFUSED' : 'API';
  throw Object.assign(new Error(`OpenAI 그림 생성 실패 (HTTP ${last.status}) ${last.msg.slice(0, 200)}`), { code });
}
