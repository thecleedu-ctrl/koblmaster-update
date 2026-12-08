// 처음 쓰는 사람을 위한 준비: 클로드코드 설치와 로그인 창 열기.
import { spawn } from 'node:child_process';
import os from 'node:os';
import * as engine from './engine.mjs';
import * as store from './store.mjs';

const WIN = process.platform === 'win32';
export const INSTALL = WIN
  ? { cmd: 'powershell.exe', args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', 'irm https://claude.ai/install.ps1 | iex'] }
  : { cmd: '/bin/bash', args: ['-c', 'curl -fsSL https://claude.ai/install.sh | bash'] };

// 공식 설치 스크립트를 돌린다. 이미 있으면 다시 깔지 않는다.
export function installClaude(onStage = () => {}, { timeoutMs = 600000, runner = INSTALL } = {}) {
  return new Promise((resolve) => {
    if (engine.findClaude()) return resolve({ ok: true, already: true });
    onStage('클로드코드 내려받는 중');
    let out = '';
    let child;
    try {
      child = spawn(runner.cmd, runner.args, { windowsHide: true, cwd: os.homedir() });
    } catch (e) {
      return resolve({ ok: false, message: '설치를 시작하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 눌러 주세요.' });
    }
    const timer = setTimeout(() => child.kill(), timeoutMs);
    const take = (d) => {
      out = (out + d).slice(-4000);
      onStage('클로드코드 설치 중');
    };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    child.on('error', () => {
      clearTimeout(timer);
      resolve({ ok: false, message: '설치를 시작하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 눌러 주세요.' });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      store.log(`클로드코드 설치 종료 코드 ${code}`);
      if (engine.findClaude()) return resolve({ ok: true });
      resolve({ ok: false, message: '클로드코드를 설치하지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요. 계속 안 되면 설치 안내의 「직접 설치하기」 를 따라 주세요.', detail: out.slice(-600) });
    });
  });
}

export function loginCommand(bin, platform = process.platform) {
  if (platform === 'win32') return { cmd: 'cmd.exe', args: ['/c', 'start', '"KoblMaster Login"', 'cmd.exe', '/k', `""${bin}" ${LOGIN_ARGS}"`], verbatim: true };
  const script = `"${bin.replace(/(["\\])/g, '\\$1')}" ${LOGIN_ARGS}`;
  return { cmd: 'osascript', args: ['-e', `tell application "Terminal" to do script ${JSON.stringify(script)}`, '-e', 'tell application "Terminal" to activate'] };
}
export const LOGIN_ARGS = 'auth login';

// 로그인은 본인 계정 확인이 필요해서 창을 띄워 주기만 한다.
export function openLogin() {
  const bin = engine.findClaude();
  if (!bin) return { ok: false, message: '클로드코드가 아직 설치되어 있지 않습니다. 먼저 [클로드코드 설치하기] 를 눌러 주세요.' };
  const c = loginCommand(bin);
  try {
    spawn(c.cmd, c.args, { detached: true, stdio: 'ignore', windowsVerbatimArguments: Boolean(c.verbatim), cwd: os.homedir() }).unref();
  } catch {
    return { ok: false, message: '로그인 창을 열지 못했습니다.' };
  }
  return { ok: true };
}
