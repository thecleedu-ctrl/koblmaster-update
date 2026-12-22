import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const WIN = process.platform === 'win32';

export function findClaude() {
  if (process.env.KOBL_CLAUDE) return fs.existsSync(process.env.KOBL_CLAUDE) ? process.env.KOBL_CLAUDE : null;
  const names = WIN ? ['claude.exe', 'claude.cmd', 'claude.bat'] : ['claude'];
  const dirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const h = os.homedir();
  if (WIN) {
    dirs.push(path.join(h, '.local', 'bin'));
    if (process.env.APPDATA) dirs.push(path.join(process.env.APPDATA, 'npm'));
    if (process.env.LOCALAPPDATA) dirs.push(path.join(process.env.LOCALAPPDATA, 'Programs', 'claude'));
  } else {
    dirs.push(path.join(h, '.local', 'bin'), '/usr/local/bin', '/opt/homebrew/bin', path.join(h, '.claude', 'local'));
  }
  for (const d of dirs) {
    for (const n of names) {
      const p = path.join(d, n);
      try {
        if (fs.statSync(p).isFile()) return p;
      } catch {}
    }
  }
  return null;
}

const MESSAGES = {
  missing: '클로드코드가 이 컴퓨터에 설치되어 있지 않습니다. 코블마스터의 「준비 점검」 에서 [클로드코드 설치하기] 를 눌러 주세요.',
  login: '클로드에 로그인이 되어 있지 않습니다. 코블마스터의 「준비 점검」 에서 [로그인 창 열기] 를 눌러 로그인해 주세요.',
  limit: '클로드 사용 한도에 도달했습니다. 한도가 풀린 뒤에 다시 눌러 주세요. 글은 만들지 않았습니다.',
  timeout: '글 작성이 너무 오래 걸려 멈췄습니다. 잠시 뒤에 다시 눌러 주세요.',
  error: '글 작성 중에 오류가 났습니다. 기록 파일을 확인해 주세요.',
};

export function classify(text) {
  const t = String(text || '').toLowerCase();
  if (/usage limit|rate limit|limit reached|quota|overloaded|credit balance/.test(t)) return 'limit';
  if (/not logged in|\/login|invalid api key|authentication|unauthorized|oauth|please log in|401/.test(t)) return 'login';
  return 'error';
}

function fail(kind, detail = '') {
  return { ok: false, kind, message: MESSAGES[kind], detail: String(detail).slice(0, 500) };
}

function run(bin, args, input, timeoutMs, extraEnv = {}) {
  return new Promise((resolve) => {
    const env = { ...process.env, ...extraEnv };
    delete env.ANTHROPIC_API_KEY;
    delete env.ANTHROPIC_AUTH_TOKEN;
    const needShell = WIN && /\.(cmd|bat)$/i.test(bin);
    const isScript = /\.mjs$/i.test(bin);
    const cmd = isScript ? process.execPath : needShell ? `"${bin}"` : bin;
    const argv = isScript ? [bin, ...args] : args;
    let child;
    try {
      child = spawn(cmd, argv, { env, shell: needShell, windowsHide: true, cwd: os.tmpdir() });
    } catch (e) {
      return resolve({ code: -1, out: '', err: String(e), spawnError: true });
    }
    let out = '';
    let err = '';
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      // 윈도우의 .cmd 는 cmd.exe 아래에서 돌므로 자식까지 함께 끝낸다.
      if (WIN && child.pid) spawn('taskkill', ['/T', '/F', '/PID', String(child.pid)], { stdio: 'ignore', windowsHide: true });
      else child.kill();
      resolve({ code: -1, out, err, timedOut: true });
    }, timeoutMs);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code: -1, out, err: String(e), spawnError: true });
    });
    child.on('close', (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code, out, err });
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input || '');
  });
}

export async function ask(prompt, { timeoutMs = 600000, noPersist = false } = {}) {
  const bin = findClaude();
  if (!bin) return fail('missing');
  // 글만 받으면 되므로 도구는 모두 끈다 (.cmd 는 빈 인자를 넘기지 못해 뺀다).
  const args = ['-p', '--output-format', 'text'];
  if (!/\.(cmd|bat)$/i.test(bin)) args.push('--tools', '');
  // 남의 글(리뷰)을 다룰 때는 대화 기록을 디스크에 남기지 않는다. 옛 클로드코드가 이 옵션을 모르면 옵션 없이 다시 돈다.
  let r = await run(bin, noPersist ? [...args, '--no-session-persistence'] : args, prompt, timeoutMs);
  if (noPersist && r.code !== 0 && /unknown option|no-session-persistence/i.test(r.err + r.out)) r = await run(bin, args, prompt, timeoutMs);
  if (r.spawnError) return fail('missing', r.err);
  if (r.timedOut) return fail('timeout');
  const text = r.out.trim();
  if (r.code !== 0 || !text) return fail(classify(r.err + '\n' + r.out), r.err || r.out);
  // 로그인·한도 안내가 표준 출력으로 나오는 경우
  if (text.length < 300 && classify(text) !== 'error') return fail(classify(text), text);
  return { ok: true, text };
}

// 웹 검색만 켜고 묻는다. --safe-mode 로 이 컴퓨터의 지시문·기억을 빼야 «처음 묻는 학부모» 가 받을 답과 가까워진다.
// 옛 클로드코드라 이 옵션이 없으면 기억이 섞인 답이 나오므로, 옵션을 빼고 다시 묻지 않는다.
export async function askWeb(prompt, { timeoutMs = 240000 } = {}) {
  const bin = findClaude();
  if (!bin) return fail('missing');
  const r = await run(bin, ['-p', '--output-format', 'text', '--safe-mode', '--strict-mcp-config', '--no-session-persistence', '--tools', 'WebSearch', '--allowedTools', 'WebSearch'], prompt, timeoutMs, { ENABLE_CLAUDEAI_MCP_SERVERS: 'false' });
  if (r.spawnError) return fail('missing', r.err);
  if (r.timedOut) return fail('timeout');
  if (/unknown option/i.test(r.err)) return { ...fail('error', r.err), message: '클로드코드가 옛 판이라 AI 노출을 확인하지 못합니다. 터미널에서 claude update 로 새 판을 받은 뒤 다시 눌러 주세요.' };
  const text = r.out.trim();
  if (r.code !== 0 || !text) return fail(classify(r.err + '\n' + r.out), r.err || r.out);
  if (text.length < 300 && classify(text) !== 'error') return fail(classify(text), text);
  return { ok: true, text };
}

// 크롬의 Claude 확장 프로그램으로 브라우저를 다루게 한다 (그림 자동 생성에만 쓴다).
const HEAVY_MCP = ['mcp__rea', 'mcp__plugin_claude-mem_mcp-search'];
const CHROME_TOOLS = ['tabs_context_mcp', 'tabs_create_mcp', 'navigate', 'computer', 'javascript_tool', 'find', 'read_page', 'tabs_close_mcp'].map((t) => `mcp__claude-in-chrome__${t}`);
export async function askWithChrome(prompt, { timeoutMs = 480000 } = {}) {
  const bin = findClaude();
  if (!bin) return fail('missing');
  if (/\.(cmd|bat)$/i.test(bin)) return fail('error', 'cmd launcher');
  // 크롬 도구만 싣는다. 맥에 연결된 다른 도구(claude.ai 커넥터, rea 등)의 설명 수백 개가 함께 실리면
  // 챗지피티 화면 몇 번 읽고 맥락이 가득 차 멈춘다 (2026-12-04 「Autocompact is thrashing」).
  const r = await run(bin, ['-p', '--chrome', '--tools', '', '--disallowedTools', ...HEAVY_MCP, '--allowedTools', ...CHROME_TOOLS, '--permission-mode', 'dontAsk', '--output-format', 'text'], prompt, timeoutMs, { ENABLE_CLAUDEAI_MCP_SERVERS: 'false' });
  if (r.spawnError) return fail('missing', r.err);
  if (r.timedOut) return fail('timeout');
  const text = r.out.trim();
  if (r.code !== 0 || !text) return fail(classify(r.err + '\n' + r.out), r.err || r.out);
  return { ok: true, text };
}

export async function check() {
  const bin = findClaude();
  if (!bin) return { installed: false, loggedIn: false, path: null, message: MESSAGES.missing };
  // 로그인 여부는 글을 써 보지 않고 상태 명령으로 바로 확인한다 (로그인이면 종료 코드 0).
  const st = await run(bin, ['auth', 'status'], '', 30000);
  if (!st.spawnError && !st.timedOut) {
    let info = null;
    try {
      info = JSON.parse(st.out.slice(st.out.indexOf('{')));
    } catch {}
    const logged = info ? info.loggedIn === true : st.code === 0 && !/not logged in/i.test(st.out + st.err);
    if (info || st.code === 0 || st.code === 1) {
      if (logged) return { installed: true, loggedIn: true, path: bin, message: '준비가 끝났습니다.' };
      return { installed: true, loggedIn: false, path: bin, message: MESSAGES.login, kind: 'login' };
    }
  }
  // 상태 명령이 없는 옛 판이면 짧게 물어 본다.
  const r = await ask('준비 점검입니다. 다른 말 없이 OK 라고만 답하세요.', { timeoutMs: 90000 });
  if (r.ok) return { installed: true, loggedIn: true, path: bin, message: '준비가 끝났습니다.' };
  return { installed: true, loggedIn: r.kind !== 'login', path: bin, message: r.message, kind: r.kind };
}
