// 사용 코드(배포용만). 단어출제마스터와 같은 코드·서버를 쓰고, 그 PC 에 단어출제마스터 등록증이 있으면 그대로 가져온다.
// 등록증은 설치 폴더·업데이트 폴더 밖(앱 자료 폴더 KoblMaster)에 둔다. 코드를 발행하는 기능은 여기에 없다.
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { edition } from './paths.mjs';

const require = createRequire(import.meta.url);
export function appData() {
  if (process.env.KOBL_APPDATA) return process.env.KOBL_APPDATA;
  if (process.platform === 'win32') return process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support');
  return path.join(os.homedir(), '.config');
}
let lic = null, licFor = '';
const L = () => {
  if (!lic || licFor !== appData()) { licFor = appData(); lic = require('./license.cjs').createLicense({ userData: path.join(licFor, 'KoblMaster'), appData: licFor }); }
  return lic;
};
export const needed = () => edition().edition === 'distribution';
export const ok = () => !needed() || L().ok();
export const register = (code) => L().register(code);
