// 자동으로 붙이기 (맥): 글을 사진 자리마다 잘라 「글 조각 → 사진 → 글 조각 …」 순서로 클립보드에 올리고 Command+V 를 대신 누른다.
// 네이버 화면을 열거나 읽지 않는다. 맨 앞 창이 네이버 글쓰기가 아니면 시작하지 않고, 도중에 앱이 바뀌면 멈춘다. 발행은 사람이 한다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import * as final from './final.mjs';
import * as store from './store.mjs';
import { blogId } from './naver.mjs';

export const WAIT = { text: 0.8, photo: 3.5 };
export const TITLE = '네이버|NAVER|블로그|blog';

const JXA = `ObjC.import('AppKit');ObjC.import('CoreGraphics');
function run(argv){
  const m=JSON.parse($.NSString.stringWithContentsOfFileEncodingError(argv[0],4,null).js);
  const se=Application('System Events');
  // 크롬은 이름 없는 보조 창(옆 패널 등)을 앞에 둘 때가 있다. 이름이 있는 첫 창을 본 창으로 본다.
  const win=(p)=>{try{const ws=p.windows();for(let i=0;i<ws.length;i++){try{if(ws[i].name())return ws[i]}catch(e){}}}catch(e){}return null};
  // 창이 사라졌거나 다른 데스크톱에 있으면(-1728) 빈 값을 내어 WRONG_WINDOW 로 끝낸다
  const front=()=>{try{const p=se.processes.whose({frontmost:true})[0];const w=win(p);return [p.name(),w?String(w.name()):'',w||p.windows()[0]]}catch(e){return ['','',null]}};
  const pb=$.NSPasteboard.generalPasteboard;
  const re=new RegExp(m.title,'i');
  // 어사이드 브라우저는 창 이름을 비워서 돌려준다. 이름이 비었으면 받아들이고, 이름이 있는데 네이버가 아니면 붙이지 않는다
  const ok=(f)=>re.test(f[1])||(f[1]===''&&/Aside|Chrome|Whale|Edge|Brave/.test(f[0]));
  let f0=front();
  if(!m.dry){ // 네이버 글쓰기 창(앞으로 가져온 창)의 본문 자리를 대신 한 번 누른다
    let pos,sz;try{pos=f0[2].position();sz=f0[2].size()}catch(e){}
    if(!ok(f0)||!pos) return JSON.stringify({ok:false,code:'WRONG_WINDOW',app:f0[0],title:f0[1]});
    // shortcut: 창 가운데 아래쪽(높이 60%)을 본문으로 본다. 새 글쓰기 창 기준이며, 편집기 배치가 바뀌면 자리를 다시 잰다
    const pt={x:pos[0]+sz[0]/2,y:pos[1]+sz[1]*0.6};
    for(const t of [$.kCGEventLeftMouseDown,$.kCGEventLeftMouseUp]){$.CGEventPost($.kCGHIDEventTap,$.CGEventCreateMouseEvent(null,t,pt,$.kCGMouseButtonLeft));delay(0.1)}
    delay(0.8);f0=front();
  }
  if(!ok(f0)) return JSON.stringify({ok:false,code:'WRONG_WINDOW',app:f0[0],title:f0[1]});
  for(let i=0;i<m.segments.length;i++){
    const s=m.segments[i];
    if(front()[0]!==f0[0]) return JSON.stringify({ok:false,code:'FOCUS_LOST',done:i});
    pb.clearContents;
    if(s.file){ if(!pb.writeObjects($([$.NSURL.fileURLWithPath($(s.file))]))) return JSON.stringify({ok:false,code:'CLIPBOARD',done:i}); }
    else if(s.title){ pb.setStringForType($(s.text),'public.utf8-plain-text'); if(!m.dry){se.keyCode(126);delay(0.5)} } // 본문 첫 줄에서 위 화살표를 누르면 제목 칸으로 올라간다
    else { pb.setStringForType($(s.html),'public.html'); pb.setStringForType($(s.text),'public.utf8-plain-text'); }
    delay(0.3);
    if(s.newline&&!m.dry){se.keyCode(36);delay(0.4)} // 태그는 앞 문단에 이어 붙지 않게 줄을 바꾼 뒤 붙인다
    if(!m.dry) se.keyCode(9,{using:'command down'}); // 글자 대신 자판 번호로 누른다 (한글 입력 상태에서는 글자 'v' 가 붙여 넣기로 듣지 않는다)
    delay(s.file?m.photo:m.text);
    if(s.title&&!m.dry){se.keyCode(36);delay(0.6)} // 제목 칸에서 엔터를 누르면 본문으로 내려온다
  }
  return JSON.stringify({ok:true,done:m.segments.length});
}`;

// 크롬에 열려 있는 네이버 글쓰기 탭을 찾아 앞으로 가져온다. 여러 개면 가장 앞 창의 것(방금 연 것)을 쓴다. 화면 내용은 읽지 않고, 크롬이 꺼져 있으면 켜지 않는다.
const BRING = `on run
  repeat with nm in {"Google Chrome", "Aside", "Whale", "Microsoft Edge", "Brave Browser"}
    set nm to nm as text
    tell application "System Events" to set isUp to exists process nm
    if isUp then
      try
        using terms from application "Google Chrome"
          tell application nm
            set best to missing value
            repeat with w in windows
              set i to 0
              repeat with t in tabs of w
                set i to i + 1
                set u to URL of t
                if best is missing value and u contains "blog.naver.com" and u contains "rite" then set best to {w, i}
              end repeat
            end repeat
            if best is not missing value then
              set active tab index of (item 1 of best) to (item 2 of best)
              set index of (item 1 of best) to 1
              activate
              return "ok"
            end if
          end tell
        end using terms from
      end try
    end if
  end repeat
  return "none"
end run`;
function bringNaver() {
  return new Promise((resolve) => {
    const c = spawn('osascript', ['-e', BRING], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 });
    let so = '';
    c.stdout.on('data', (d) => (so += d));
    c.on('error', () => resolve(false));
    c.on('close', () => resolve(so.trim() === 'ok'));
  });
}

// 글쓰기 창이 없으면 어사이드 브라우저로 내 블로그 글쓰기 화면을 연다(원장 지시 2026-12-08)
export const writeUrl = (s = store.settings()) => { const id = blogId(s.blogUrl); return id ? `https://blog.naver.com/${id}/postwrite` : null; };
// «open -b 주소» 는 어사이드에 창이 없을 때 빈 새 탭만 열어(2026-12-17 두 번 확인) 탭 주소를 직접 넣는다. 빈 탭이면 그 탭을 쓰고, 아니면 새 탭을 연다
const OPEN = `on run argv
  set u to item 1 of argv
  using terms from application "Google Chrome"
    tell application "Aside"
      activate
      if (count of windows) is 0 then make new window
      delay 1
      tell window 1
        if URL of active tab starts with "chrome://newtab" then
          set URL of active tab to u
        else
          make new tab with properties {URL:u}
        end if
      end tell
    end tell
  end using terms from
end run`;
function openWrite(url) {
  return new Promise((resolve) => { const c = spawn('osascript', ['-e', OPEN, url], { stdio: 'ignore', timeout: 20000 }); c.on('error', () => resolve(false)); c.on('close', (code) => resolve(code === 0)); });
}
// 붙인 뒤 임시저장: 어사이드 에이전트에게 「저장」 단추 한 번만 누르게 한다. 발행은 원장만 한다(2026-11-25 규칙). 네이버 저장 단축키는 확인하지 못해 쓰지 않는다
export const savePrompt = (title) => `Aside 브라우저에 이미 열려 있는 blog.naver.com 글쓰기 탭(제목 칸: «${title}»)으로 가서 오른쪽 위의 「저장」 단추를 한 번만 눌러 임시저장하세요.
- 「발행」 단추와 그 옆의 화살표·공개 설정은 절대 누르지 않습니다.
- 글 내용과 제목은 바꾸지 않습니다. 새 탭을 열지 않습니다.
- 그런 탭이 없거나 제목이 다르면 아무것도 누르지 말고 마지막 줄에 RESULT: NOT_FOUND 라고 씁니다.
- 저장되었다는 표시가 나오면 마지막 줄에 RESULT: SAVED 라고 씁니다.`;
function saveDraft(title) {
  const bin = process.env.KOBL_ASIDE || [path.join(os.homedir(), '.local', 'bin', 'aside'), '/usr/local/bin/aside', '/opt/homebrew/bin/aside'].find((f) => fs.existsSync(f)) || 'aside';
  return new Promise((resolve) => {
    const c = spawn(bin, ['exec', '--agent', 'claude-code', '--title', '블로그 임시저장', '--timeout', '3m', savePrompt(title)], { stdio: ['ignore', 'pipe', 'pipe'] });
    let so = ''; c.stdout.on('data', (d) => (so += d)); c.stderr.on('data', (d) => (so += d));
    c.on('error', () => resolve('NO_ASIDE'));
    c.on('close', () => resolve(((so.match(/RESULT:\s*([A-Z_]+)/g) || []).pop() || '').replace(/RESULT:\s*/, '') || 'UNKNOWN'));
  });
}

// ① 블로그 열기: 열린 글쓰기 창이 있으면 앞으로 가져오고, 없으면 어사이드 브라우저로 내 블로그 글쓰기를 연다. 붙이지는 않는다
export async function open() {
  if (process.platform !== 'darwin') return { ok: false, message: '지금 맥에서만 됩니다.' };
  if (await bringNaver()) return { ok: true, message: '열려 있던 네이버 글쓰기 창을 앞으로 가져왔습니다. 화면이 다 뜨면 [② 자동 붙이기] 를 누르세요.' };
  const url = writeUrl();
  if (!url) return { ok: false, message: '«준비 점검» 에 내 블로그 주소를 먼저 적어 주세요.' };
  if (!(await openWrite(url))) return { ok: false, message: '어사이드 브라우저를 열지 못했습니다. 네이버 블로그 글쓰기를 직접 열어 주세요.' };
  return { ok: true, message: '네이버 블로그 글쓰기를 열었습니다. 로그인되어 있는지, 글쓰기 화면이 다 떴는지 확인한 뒤 [② 자동 붙이기] 를 누르세요.' };
}

// 이 서버가 맥의 «손쉬운 사용» 권한을 가졌는지: 맨 앞 앱 이름을 물어보아 거절되면 권한이 없다
function canControl() {
  return new Promise((resolve) => {
    const c = spawn('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'], { stdio: 'ignore', timeout: 10000 });
    c.on('error', () => resolve(false));
    c.on('close', (code) => resolve(code === 0));
  });
}
// 권한이 없으면 같은 붙이기 스크립트를 터미널 앱에서 돌린다(터미널에 손쉬운 사용 권한이 있을 때). 결과는 파일로 받는다
function viaTerminal(mf) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kobl-relay-'));
  const js = path.join(dir, 'paste.js'); const res = path.join(dir, 'out.txt'); const cmd = path.join(dir, '코블마스터 붙이기.command');
  fs.writeFileSync(js, JXA);
  fs.writeFileSync(cmd, `#!/bin/bash\necho "코블마스터가 네이버 글쓰기에 붙이는 중입니다. 이 창은 닫지 말고 손을 떼고 기다려 주세요."\nosascript -l JavaScript "${js}" "${mf}" > "${res}.tmp" 2>&1\nmv "${res}.tmp" "${res}"\nexit\n`);
  fs.chmodSync(cmd, 0o755);
  spawn('open', ['-a', 'Terminal', cmd], { stdio: 'ignore' });
  return new Promise((resolve) => {
    const end = Date.now() + 600 * 1000; // 붙이기는 길어야 몇 분: 10분이 지나면 멈춘 것으로 본다
    const tick = () => {
      if (fs.existsSync(res)) { const t = fs.readFileSync(res, 'utf8'); fs.rmSync(dir, { recursive: true, force: true }); return resolve(/^\s*\{/.test(t) ? { so: t, se: '' } : { so: '', se: t }); }
      if (Date.now() > end) { fs.rmSync(dir, { recursive: true, force: true }); return resolve({ err: '터미널에서 붙이기가 끝나지 않았습니다' }); }
      setTimeout(tick, 1000);
    };
    tick();
  });
}

const MSG = {
  WRONG_WINDOW: (r) => `네이버 글쓰기 창이 맨 앞에 없어 붙이지 않았습니다 (맨 앞: ${r.title || r.app || '알 수 없음'}). [① 블로그 열기] 를 누른 뒤 [② 자동 붙이기] 를 다시 눌러 주세요.`,
  FOCUS_LOST: (r, total) => `붙이는 중에 다른 창으로 바뀌어 ${r.done} / ${total} 에서 멈췄습니다. 네이버 본문에서 붙은 데까지 확인하고, 본문을 비운 뒤 다시 해 주세요.`,
  CLIPBOARD: (r, total) => `사진을 클립보드에 올리지 못해 ${r.done} / ${total} 에서 멈췄습니다.`,
  PERMISSION: () => '맥의 「손쉬운 사용」 권한이 필요합니다. 시스템 설정 → 개인정보 보호 및 보안 → 손쉬운 사용에서 «터미널» 을 켠 뒤 다시 눌러 주세요(코블마스터는 권한이 없으면 터미널로 붙입니다).',
};

export async function run(id, onStage = () => {}, { dry = false, title = TITLE } = {}) {
  if (process.platform !== 'darwin') return { ok: false, message: '자동으로 붙이기는 지금 맥에서만 됩니다.' };
  const segments = final.segments(id);
  const { title: postTitle, tags } = final.titleAndTags(id);
  // 태그는 본문 맨 끝에 한 줄로 붙인다 (본문에 이미 있으면 다시 붙이지 않는다). 제목은 맨 먼저 제목 칸에 붙인다.
  if (segments.length && tags && !segments.some((s) => s.text && s.text.includes(tags))) {
    const esc = tags.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    segments.push({ html: `<meta charset="utf-8"><p>${esc}</p>`, text: tags, newline: true });
  }
  if (segments.length && postTitle) segments.unshift({ title: true, text: postTitle });
  if (!segments.length) return { ok: false, message: '붙일 내용이 없습니다.' };
  const photos = segments.filter((s) => s.file).length;
  onStage(`네이버 글쓰기 창을 앞으로 가져와 본문을 누르고 붙입니다 (약 ${Math.round(photos * (WAIT.photo + 0.3) + (segments.length - photos) * (WAIT.text + 0.3))}초, 그동안 손을 떼고 기다려 주세요)`);
  if (!dry) { if (!(await bringNaver())) return { ok: false, message: '열려 있는 네이버 글쓰기 창을 찾지 못했습니다. [① 블로그 열기] 를 먼저 눌러 주세요.' }; await new Promise((r) => setTimeout(r, 1000)); }
  const mf = path.join(os.tmpdir(), `kobl-paste-${process.pid}.json`);
  fs.writeFileSync(mf, JSON.stringify({ segments, dry, title, text: WAIT.text, photo: WAIT.photo }));
  const relay = !dry && !(await canControl());
  if (relay) store.log('자동 붙이기: 코블마스터에 손쉬운 사용 권한이 없어 터미널로 붙입니다');
  if (relay) onStage('터미널 창이 잠깐 열립니다. 그 창은 그대로 두고 손을 떼고 기다려 주세요');
  const out = relay ? await viaTerminal(mf) : await new Promise((resolve) => {
    const child = spawn('osascript', ['-l', 'JavaScript', '-e', JXA, mf], { stdio: ['ignore', 'pipe', 'pipe'] });
    let so = ''; let se = '';
    child.stdout.on('data', (d) => (so += d)); child.stderr.on('data', (d) => (se += d));
    child.on('error', (e) => resolve({ err: String(e.message) }));
    child.on('close', () => resolve({ so, se }));
  });
  fs.rmSync(mf, { force: true });
  let r;
  try { r = JSON.parse(out.so); } catch { r = null; }
  if (!dry) store.log(`자동 붙이기 조각=${segments.length} 사진=${photos} 결과=${r ? `${r.code || 'ok'} done=${r.done ?? '-'} 앞창=${r.app || '-'}/${r.title || '-'}` : `오류 ${(out.se || out.err || '').trim().slice(0, 200)}`}`);
  if (!r) {
    const perm = /assistive|not allowed|-1719|-25211|\(1002\)/i.test(out.se || out.err || '');
    return { ok: false, message: perm ? MSG.PERMISSION() : `붙이지 못했습니다. ${(out.se || out.err || '').trim().slice(0, 160)}` };
  }
  let saved = '';
  if (r.ok && !dry) { onStage('어사이드가 임시저장을 누르는 중'); saved = await saveDraft(postTitle); store.log(`자동 붙이기 임시저장 ${saved}`); }
  const savedNote = !saved ? '' : saved === 'SAVED' ? ' 임시저장까지 했습니다. 확인한 뒤 발행은 직접 해 주세요.' : ' 임시저장은 하지 못했습니다. 네이버 글쓰기 오른쪽 위 「저장」을 눌러 주세요.';
  const message = r.ok ? `글과 사진 ${photos}장을 차례로 붙였습니다.${savedNote} 네이버에서 사진 순서와 빠진 것이 없는지 확인해 주세요.` : MSG[r.code](r, segments.length);
  if (!dry) spawn('osascript', ['-e', `display notification ${JSON.stringify(message.slice(0, 120))} with title "코블마스터"`], { stdio: 'ignore' });
  return { ...r, photos, total: segments.length, message };
}
