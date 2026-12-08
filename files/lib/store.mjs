import fs from 'node:fs';
import path from 'node:path';
import { file } from './paths.mjs';

function ensureDir(p) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
}
function atomicWrite(p, data) {
  ensureDir(p);
  const tmp = p + '.tmp' + process.pid;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, p);
}
export function readText(name, fallback = '') {
  try {
    return fs.readFileSync(file(name), 'utf8');
  } catch {
    return fallback;
  }
}
export function writeText(name, text) {
  atomicWrite(file(name), text);
}
export function readJson(name, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file(name), 'utf8'));
  } catch {
    return fallback;
  }
}
export function writeJson(name, obj) {
  atomicWrite(file(name), JSON.stringify(obj, null, 2));
}
export function exists(name) {
  return fs.existsSync(file(name));
}
export function log(line) {
  const p = file('기록.log');
  ensureDir(p);
  fs.appendFileSync(p, `${new Date().toISOString()} ${line}\n`);
}

export const SETTINGS = '설정.json';
export function defaultSettings() {
  return {
    academy: '',
    subject: '',
    region: { si: '', gu: '', dong: '' },
    schools: { high: [], middle: [], elementary: [] },
    contact: '',
    homepage: '',
    address: '',
    blogUrl: '',
    schedule: { days: [], time: '11:00', on: false },
  };
}
export function settings() {
  const d = defaultSettings();
  const s = readJson(SETTINGS, {});
  return {
    ...d,
    ...s,
    region: { ...d.region, ...(s.region || {}) },
    schools: { ...d.schools, ...(s.schools || {}) },
    schedule: { ...d.schedule, ...(s.schedule || {}) },
  };
}
export function saveSettings(obj) {
  writeJson(SETTINGS, { ...settings(), ...obj });
}

// 파일 이름에 못 쓰는 글자를 지우고 공백을 - 로 바꾼다.
// 맥은 한글을 풀어 쓴 꼴(자모 분리)로 길이를 재므로, 풀어 쓴 바이트 수로 잘라 255바이트 한계를 넘지 않게 한다.
const nfdBytes = (s) => Buffer.byteLength(s.normalize('NFD'));
export function slug(title, maxBytes = 120) {
  let s = String(title || '')
    .normalize('NFC')
    .replace(/[\/\\:*?"<>|\r\n\t'`#\[\]{},;!]/g, '')
    .trim()
    .replace(/\.{2,}/g, '.')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 40);
  while (s && nfdBytes(s) > maxBytes) s = [...s].slice(0, -1).join('');
  s = s.replace(/^[-.]+|[-.]+$/g, '');
  return s || '글';
}
