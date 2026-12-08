// 사용 코드(배포용만). 단어출제마스터와 같은 코드·서버를 쓰고, 그 PC 에 단어출제마스터 등록증이 있으면 그대로 가져온다.
// 등록증은 설치 폴더·업데이트 폴더 밖(앱 자료 폴더 KoblMaster)에 둔다. 코드를 발행하는 기능은 여기에 없다.
// 원격 해제: 켤 때와 한 시간마다 서버에 상태를 묻는다. 중지·기간 만료·기기 해제면 잠그고, 30일 넘게 확인을 못 해도 잠근다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { edition } from './paths.mjs';

const require = createRequire(import.meta.url);
const SERVER = process.env.KOBL_LICENSE_SERVER || 'https://wordtest.wordtestmaster.workers.dev';
const STALE_MS = 30 * 864e5;
export const REASON = {
  stopped: '사용이 중지되었습니다. 코드를 주신 분께 문의해 주세요.',
  expired: '사용 기간이 끝났습니다. 코드를 주신 분께 문의해 주세요.',
  bad_license: '이 PC 의 등록이 해제되었습니다. 사용 코드를 다시 넣어 주세요.',
  stale: '30일 넘게 사용 확인을 하지 못했습니다. 인터넷에 연결한 뒤 코블마스터를 다시 켜 주세요.',
};
export function appData() {
  if (process.env.KOBL_APPDATA) return process.env.KOBL_APPDATA;
  if (process.platform === 'win32') return process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support');
  return path.join(os.homedir(), '.config');
}
const dir = () => path.join(appData(), 'KoblMaster');
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
let lic = null, licFor = '';
const L = () => {
  if (!lic || licFor !== appData()) { licFor = appData(); lic = require('./license.cjs').createLicense({ userData: dir(), appData: licFor }); }
  return lic;
};
const envelope = () => readJson(path.join(dir(), 'license.json'));
const payload = () => require('./license.cjs').open(envelope());
const writeStatus = (o) => { fs.mkdirSync(dir(), { recursive: true }); fs.writeFileSync(path.join(dir(), 'status.json'), JSON.stringify({ checked: Date.now(), ...o })); };

export const needed = () => edition().edition === 'distribution';
// 잠긴 까닭(REASON 의 열쇠) 또는 null
export function lockReason() {
  if (!needed()) return null;
  if (!L().ok()) return 'none';
  const p = payload();
  if (!p) return 'none';
  return decide(p, readJson(path.join(dir(), 'status.json')) || {}, Date.now());
}
// 등록증 내용·마지막 확인 기록으로 잠글지 정한다(시험용으로 따로 둔다)
export function decide(p, st, now) {
  if (st.revoked) return st.revoked;
  const exp = st.expires !== undefined ? st.expires : p.expires;
  if (exp && now > Date.parse(exp)) return 'expired';
  const last = st.checked || Date.parse(p.issued || '') || now; // 확인 기록이 지워져도 등록한 날부터 센다
  if (now - last > STALE_MS) return 'stale';
  return null;
}
export const ok = () => lockReason() === null;
export async function register(code) {
  const r = await L().register(code);
  if (r.ok) writeStatus({ expires: (payload() || {}).expires || null });
  return r;
}
// 서버에 상태를 묻는다. 인터넷이 안 되면 아무것도 바꾸지 않는다
export async function refresh(fetchFn = fetch) {
  if (!needed() || !envelope()) return null;
  let r, j;
  try { r = await fetchFn(SERVER + '/status', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ license: envelope() }), signal: AbortSignal.timeout(15000) }); j = await r.json(); } catch { return null; }
  if (r.ok && j.ok) { writeStatus({ expires: j.expires || null }); return 'ok'; }
  if (r.status === 403 && REASON[j.error]) { writeStatus({ revoked: j.error }); return j.error; }
  return null;
}
