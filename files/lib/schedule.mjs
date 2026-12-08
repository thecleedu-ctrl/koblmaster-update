import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, spawn } from 'node:child_process';
import { appDir } from './paths.mjs';
import * as store from './store.mjs';
import * as draft from './draft.mjs';
import * as titles from './titles.mjs';
import * as rank from './rank.mjs';
import * as learnrun from './learnrun.mjs';

const QUEUE = '주제목록.json';
export const LABEL = 'com.kobl.daily';
export const TASK = 'KoblDaily';
const WIN_DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export const queue = () => store.readJson(QUEUE, []);
const saveQueue = (q) => store.writeJson(QUEUE, q);
export function add(req) {
  const q = queue();
  q.push({ title: '', topic: '', target: '', content: '', extras: [], memo: '', needsMaterial: false, ...req });
  saveQueue(q);
  return q;
}
export function remove(i) {
  const q = queue();
  if (!Number.isInteger(i) || i < 0 || i >= q.length) return q;
  q.splice(i, 1);
  saveQueue(q);
  return q;
}
export function move(i, dir) {
  const q = queue();
  const j = i + dir;
  if (i < 0 || j < 0 || i >= q.length || j >= q.length) return q;
  [q[i], q[j]] = [q[j], q[i]];
  saveQueue(q);
  return q;
}
export function update(i, patch) {
  const q = queue();
  if (!q[i]) return q;
  q[i] = { ...q[i], ...patch };
  saveQueue(q);
  return q;
}

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// 운영체제 예약에 올릴 파일과 명령을 만든다. 실제 등록은 enable() 이 한다.
export function registration({ days, time, nodePath, appDir: dir, home, userHome, platform, koblHome, hiddenRunner }) {
  days = [...new Set(days || [])].sort();
  const [hh, mm] = String(time).split(':').map(Number);
  if (!Array.isArray(days) || !days.length || !(hh >= 0 && hh < 24) || !(mm >= 0 && mm < 60)) throw new Error('요일과 시각을 정해 주세요.');
  const script = path[platform === 'win32' ? 'win32' : 'posix'].join(dir, 'server.mjs');
  if (platform === 'win32') {
    const q = (s) => `\\"${s}\\"`;
    const tr = hiddenRunner ? `wscript.exe ${q(hiddenRunner)}` : `${q(nodePath)} ${q(script)} --run-scheduled`;
    return {
      files: [],
      commands: [['schtasks', '/Create', '/TN', TASK, '/SC', 'WEEKLY', '/D', days.map((d) => WIN_DAYS[d]).join(','), '/ST', `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`, '/TR', `"${tr}"`, '/F']],
      remove: [['schtasks', '/Delete', '/TN', TASK, '/F']],
    };
  }
  const plist = path.posix.join(userHome, 'Library', 'LaunchAgents', `${LABEL}.plist`);
  const env = { PATH: `${path.posix.join(userHome, '.local', 'bin')}:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin`, HOME: userHome };
  if (koblHome) env.KOBL_HOME = koblHome;
  const content = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>${LABEL}</string>
<key>ProgramArguments</key><array><string>${xml(nodePath)}</string><string>${xml(script)}</string><string>--run-scheduled</string></array>
<key>EnvironmentVariables</key><dict>${Object.entries(env).map(([k, v]) => `<key>${k}</key><string>${xml(v)}</string>`).join('')}</dict>
<key>StartCalendarInterval</key><array>
${days.map((d) => `<dict><key>Weekday</key><integer>${d}</integer><key>Hour</key><integer>${hh}</integer><key>Minute</key><integer>${mm}</integer></dict>`).join('\n')}
</array>
<key>StandardOutPath</key><string>${xml(path.posix.join(home, '예약출력.log'))}</string>
<key>StandardErrorPath</key><string>${xml(path.posix.join(home, '예약출력.log'))}</string>
</dict></plist>
`;
  const uid = typeof process.getuid === 'function' ? process.getuid() : 501;
  return {
    files: [{ path: plist, content }],
    commands: [['launchctl', 'bootout', `gui/${uid}/${LABEL}`], ['launchctl', 'bootstrap', `gui/${uid}`, plist]],
    remove: [['launchctl', 'bootout', `gui/${uid}/${LABEL}`]],
    plist,
  };
}

function current() {
  const s = store.settings().schedule;
  const vbs = path.join(appDir, 'run-scheduled.vbs');
  return registration({
    days: s.days,
    time: s.time,
    nodePath: process.execPath,
    appDir,
    home: path.dirname(pathOf('기록.log')),
    userHome: os.homedir(),
    platform: process.platform,
    koblHome: process.env.KOBL_HOME || '',
    hiddenRunner: process.platform === 'win32' && fs.existsSync(vbs) ? vbs : null,
  });
}
function pathOf(name) {
  return path.join(process.env.KOBL_HOME || path.join(os.homedir(), 'Documents', '코블마스터'), name);
}
function runAll(cmds, tolerateFirst) {
  let last = { status: 0, stderr: '' };
  cmds.forEach((c, i) => {
    const r = spawnSync(c[0], c.slice(1), { encoding: 'utf8', windowsVerbatimArguments: process.platform === 'win32', shell: false });
    if (!(tolerateFirst && i === 0 && cmds.length > 1)) last = r;
  });
  return last;
}
export function enable() {
  const reg = current();
  for (const f of reg.files) {
    fs.mkdirSync(path.dirname(f.path), { recursive: true });
    fs.writeFileSync(f.path, f.content);
  }
  const r = runAll(reg.commands, true);
  const ok = r.status === 0;
  const s = store.settings();
  store.saveSettings({ schedule: { ...s.schedule, on: ok } });
  store.log(`예약 ${ok ? '켬' : '등록 실패 (종료 코드 ' + r.status + ')'}`);
  return { ok, message: ok ? '예약을 켰습니다. 컴퓨터가 켜져 있으면 정한 시각에 글을 미리 써 둡니다.' : '예약을 등록하지 못했습니다. 기록 파일을 확인해 주세요.' };
}
export function disable() {
  // 끄는 길은 요일·시각 검증을 거치지 않는다 (요일을 다 풀고 끄는 경우).
  if (process.platform === 'win32') runAll([['schtasks', '/Delete', '/TN', TASK, '/F']], false);
  else {
    const uid = typeof process.getuid === 'function' ? process.getuid() : 501;
    runAll([['launchctl', 'bootout', `gui/${uid}/${LABEL}`]], false);
    const plist = path.join(os.homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`);
    if (fs.existsSync(plist)) fs.unlinkSync(plist);
  }
  const s = store.settings();
  store.saveSettings({ schedule: { ...s.schedule, on: false } });
  store.log('예약 끔');
  return { ok: true, message: '예약을 껐습니다.' };
}

export function notify(text) {
  if (process.env.KOBL_NO_NOTIFY) return;
  try {
    // 한글·영문·숫자·기본 문장부호만 남긴다 (따옴표류는 셸 명령을 깰 수 있다).
    const t = String(text).replace(/[^\p{L}\p{N} .,:·()\-~!?]/gu, ' ').replace(/\s+/g, ' ').slice(0, 180);
    if (process.platform === 'darwin') spawn('osascript', ['-e', `display notification "${t}" with title "코블마스터"`], { stdio: 'ignore', detached: true }).unref();
    else if (process.platform === 'win32') {
      const ps = `Add-Type -AssemblyName System.Windows.Forms;$n=New-Object System.Windows.Forms.NotifyIcon;$n.Icon=[System.Drawing.SystemIcons]::Information;$n.Visible=$true;$n.ShowBalloonTip(15000,'코블마스터','${t}',[System.Windows.Forms.ToolTipIcon]::Info);Start-Sleep -Seconds 16;$n.Dispose()`;
      spawn('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', ps], { stdio: 'ignore', detached: true, windowsHide: true }).unref();
    }
  } catch {}
}

// 예약 시각에 한 번 돈다. 글을 지었으면 done:true.
export async function runOnce(now = new Date()) {
  const r = await writeOnce(now);
  // 글을 다 쓴 뒤에, 한 주에 한 번은 순위를 다시 봐 둔다 (전략 화면에서 오르내림을 볼 수 있게).
  if (!process.env.KOBL_NO_RANK && store.settings().blogUrl) {
    const last = rank.latest();
    if (!last || now - new Date(last.date) > 7 * 86400000) {
      await rank.check().catch(() => {});
      await learnrun.cycle().catch(() => {}); // 순위를 본 김에 1위 글 구조를 읽고 규칙을 갱신한다
    }
  }
  return r;
}
async function writeOnce(now) {
  const end = (r, msg) => {
    store.log(`예약 실행: ${msg}`);
    notify(msg);
    return r;
  };
  if (draft.hasToday(now)) return end({ done: false, reason: 'exists' }, '오늘 글이 이미 있어서 새로 쓰지 않았습니다.');
  const q = queue();
  if (!q.length) return end({ done: false, reason: 'empty' }, '주제 목록이 비어 있어 글을 쓰지 못했습니다. 주제를 담아 주세요.');
  const idx = q.findIndex((it) => !(it.needsMaterial && !String(it.memo || '').trim()));
  if (idx < 0) return end({ done: false, reason: 'needsMaterial' }, '주제 목록의 글이 모두 근거 자료가 필요한 주제입니다. 메모 칸에 자료를 넣어 주세요.');
  const item = q[idx];
  const r = await draft.write(item, () => {}, now);
  if (!r.ok) return end({ done: false, reason: r.engineError.kind }, `글을 쓰지 못했습니다. ${r.engineError.message}`);
  remove(idx);
  if (item.titleId) titles.setStatus(item.titleId, '작성 중');
  const checks = r.lint.filter((l) => l.code === 'check').length;
  return end({ done: true, id: r.id, skipped: idx }, `오늘 글을 검토해 주세요: ${item.title || item.topic}${checks ? ' (확인필요 있음)' : ''}`);
}
