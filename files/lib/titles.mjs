import fs from 'node:fs';
import path from 'node:path';
import { appDir } from './paths.mjs';
import * as store from './store.mjs';

const STATUS = '제목상태.json';
export const STATES = ['작성 예정', '작성 중', '발행 완료'];

export function templates() {
  return JSON.parse(fs.readFileSync(path.join(appDir, 'data', 'title-templates.json'), 'utf8'));
}

function hasBatchim(word) {
  const ch = [...String(word).replace(/[\s)"'」』]+$/g, '')].pop();
  if (!ch) return false;
  const c = ch.charCodeAt(0);
  if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28 !== 0;
  if (/[0-9]/.test(ch)) return /[013678]/.test(ch);
  return false;
}
function isRieul(word) {
  const ch = [...String(word).replace(/[\s)"'」』]+$/g, '')].pop();
  const c = ch ? ch.charCodeAt(0) : 0;
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 === 8;
}
// 「가나학원(을)를」 → 「가나학원을」
export function josa(text) {
  return text.replace(/(\S)\((으|을|이|은|과)\)(로|를|가|는|와)/g, (m, prev, a, b) => {
    if (a === '으') return prev + (hasBatchim(prev) && !isRieul(prev) ? '으로' : '로');
    return prev + (hasBatchim(prev) ? a : b);
  });
}

function listText(names) {
  if (names.length <= 5) return names.join('·');
  return names.slice(0, 4).join('·') + ' 등';
}

function fill(tpl, v) {
  return josa(tpl.replace(/\{([^}]+)\}/g, (m, k) => (k in v ? v[k] : m))).replace(/\s{2,}/g, ' ').trim();
}

export function expand(settings, year = new Date().getFullYear() + (new Date().getMonth() >= 10 ? 1 : 0)) {
  const high = (settings.schools?.high || []).filter(Boolean);
  const middle = (settings.schools?.middle || []).filter(Boolean);
  const r = settings.region || {};
  const base = {
    고교목록: listText(high),
    중학목록: listText(middle),
    고교수: String(high.length),
    중학수: String(middle.length),
    시: r.si || r.gu || '우리 지역',
    구: r.gu || r.si || '우리 지역',
    동: r.dong || r.gu || r.si || '우리 동네',
    학원명: settings.academy || '우리 학원',
    연도: String(year),
    작년: String(year - 1),
  };
  const out = [];
  for (const t of templates()) {
    const all = `${t.tpl} ${t.target} ${t.sub}`;
    if (/\{고교(목록|수)\}/.test(all) && !high.length) continue;
    if (/\{중학(목록|수)\}/.test(all) && !middle.length) continue;
    const rows = t.perSchool ? (t.level === 'middle' ? middle : high).map((s) => ({ id: `${t.no}-${s}`, 학교: s })) : [{ id: String(t.no), 학교: '' }];
    for (const row of rows) {
      const v = { ...base, 학교: row.학교 };
      out.push({
        id: row.id,
        no: t.no,
        cat: t.cat,
        sub: fill(t.sub, v),
        title: fill(t.tpl, v),
        target: fill(t.target, v),
        when: t.when,
        needsMaterial: t.needsMaterial,
      });
    }
  }
  return out;
}

export function status() {
  return store.readJson(STATUS, {});
}
export function setStatus(id, s) {
  if (!STATES.includes(s)) throw new Error('상태 값이 올바르지 않습니다.');
  const all = status();
  all[id] = s;
  store.writeJson(STATUS, all);
}
export function withStatus(list) {
  const st = status();
  return list.map((t) => ({ ...t, status: st[t.id] || STATES[0] }));
}
// 이번 달 발행 시기에 맞는 제목이 먼저, 그다음 상시.
export function forMonth(list, month) {
  const m = `${month}월`;
  return [...list.filter((t) => t.when === m), ...list.filter((t) => t.when === '상시')];
}
