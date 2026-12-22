import { pathToFileURL } from 'node:url';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { appDir, edition, home, file } from './lib/paths.mjs';
import * as store from './lib/store.mjs';
import * as engine from './lib/engine.mjs';
import * as identity from './lib/identity.mjs';
import * as naver from './lib/naver.mjs';
import * as titles from './lib/titles.mjs';
import * as draft from './lib/draft.mjs';
import * as final from './lib/final.mjs';
import * as schedule from './lib/schedule.mjs';
import * as rank from './lib/rank.mjs';
import * as setup from './lib/setup.mjs';
import * as autoimage from './lib/autoimage.mjs';
import * as oaimg from './lib/openaiimage.mjs';
import * as autopaste from './lib/autopaste.mjs';
import * as cards from './lib/cards.mjs';
import * as share from './lib/share.mjs';
import * as voc from './lib/voc.mjs';
import * as refresh from './lib/refresh.mjs';
import * as naverLib from './lib/naver.mjs';
import * as top1 from './lib/top1.mjs';
import * as learn from './lib/learn.mjs';
import * as learnrun from './lib/learnrun.mjs';
import * as material from './lib/material.mjs';
import * as reportfigs from './lib/reportfigs.mjs';
import * as homepage from './lib/homepage.mjs';
import * as seo from './lib/seo.mjs';
import * as gate from './lib/gate.mjs';
import * as schoolpage from './lib/schoolpage.mjs';
import * as place from './lib/place.mjs';
import * as placerank from './lib/placerank.mjs';
import * as aiseo from './lib/aiseo.mjs';
import * as remote from './lib/remoteupdate.mjs';
import os from 'node:os';

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.json': 'application/json; charset=utf-8', '.ico': 'image/x-icon' };
// 설치본 판 표지: 서버·화면·핵심 모듈 파일의 수정 시각. 파일이 새 판으로 바뀌면 값이 달라진다
const BUILD_FILES = ['server.mjs', 'public/app.js', 'public/canvas.js', 'public/app.css', 'lib/draft.mjs', 'lib/geo.mjs', 'lib/faq.mjs', 'lib/final.mjs'];
const buildId = () => BUILD_FILES.map((f) => { try { return String(fs.statSync(path.join(appDir, f)).mtimeMs); } catch { return '0'; } }).join('-');
const BUILD = buildId();
// 새 판이 깔리면 옛 서버는 스스로 내려간다. 상담 앱(학원운영매니저)은 다음에 창을 열 때 새 서버를 켠다
// 옛 서버가 내려간 뒤 새 서버를 스스로 켠다(타스가 열려 있으면 다시 연결된다)
function relaunch() {
  const server = path.join(appDir, 'server.mjs');
  if (process.platform === 'win32') spawn(process.execPath, ['-e', `setTimeout(() => { process.argv.push(${JSON.stringify(server)}, '--no-open'); import(${JSON.stringify(pathToFileURL(server).href)}); }, 3000)`], { cwd: appDir, detached: true, stdio: 'ignore', windowsHide: true }).unref();
  else spawn('/bin/sh', ['-c', `sleep 3; exec "${process.execPath}" "${server}" --no-open`], { cwd: appDir, detached: true, stdio: 'ignore' }).unref();
  setTimeout(() => process.exit(0), 300);
}
const busy = () => [...jobs.values()].some((j) => !j.done);
setInterval(() => {
  if (buildId() === BUILD || busy()) return; // 글쓰기 중이면 끝난 뒤 다음 확인 때 재시작
  console.log('새 판이 깔려 새 서버를 켜고 옛 서버를 끕니다');
  relaunch();
}, 30000).unref();
// 업데이트: 원본 소스(기본 ~/blog-maker-app, 또는 Documents/코블마스터/update-source.txt)의 코드를 이 설치본에 복사한다.
// 복사 전에 백업하고, 문법 검사가 실패하면 백업으로 되돌린다. 사용자 데이터(글·설정)는 건드리지 않는다.
const UPDATE_DIRS = ['lib', 'public', 'data'];
const UPDATE_FILES = ['server.mjs', 'package.json'];
const verOf = (d) => { try { return JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8')).version; } catch { return '?'; } };
// 원본과 설치본에서 내용이 다른 파일 목록. 채택 전에 보여 준다
export function updateCheck() {
  const src = updateSource(), out = { current: verOf(appDir), available: null, changed: [] };
  if (!src || path.resolve(src) === path.resolve(appDir) || !fs.existsSync(path.join(src, 'server.mjs'))) return out;
  const rels = [...UPDATE_FILES, ...UPDATE_DIRS.flatMap((d) => fs.existsSync(path.join(src, d)) ? fs.readdirSync(path.join(src, d), { recursive: true }).map((f) => path.join(d, f)) : [])];
  for (const r of rels) {
    const a = path.join(src, r), b = path.join(appDir, r);
    if (fs.statSync(a).isDirectory()) continue;
    if (!fs.existsSync(b) || !fs.readFileSync(a).equals(fs.readFileSync(b))) out.changed.push(r.split(path.sep).join('/'));
  }
  out.available = verOf(src);
  return out;
}
function updateSource() {
  const cfg = file('update-source.txt');
  return fs.existsSync(cfg) ? fs.readFileSync(cfg, 'utf8').trim() : path.join(os.homedir(), 'blog-maker-app');
}
function checkDir(dir) {
  const files = [path.join(dir, 'server.mjs'), ...fs.readdirSync(path.join(dir, 'lib')).filter((f) => f.endsWith('.mjs')).map((f) => path.join(dir, 'lib', f))];
  for (const f of files) { const r = spawnSync(process.execPath, ['--check', f]); if (r.status !== 0) return f; }
  return null;
}
// 문법 검사로는 빠진 파일·export 를 못 잡는다. lib 모듈을 실제로 불러 보고 실패한 오류를 돌려준다
export function checkImports(dir) {
  const urls = fs.readdirSync(path.join(dir, 'lib')).filter((f) => f.endsWith('.mjs')).map((f) => pathToFileURL(path.join(dir, 'lib', f)).href);
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `for (const u of ${JSON.stringify(urls)}) await import(u);`], { cwd: dir, timeout: 30000, encoding: 'utf8', env: { ...process.env, KOBL_NO_OPEN: '1' } });
  return r.status === 0 ? null : (String(r.stderr).split('\n').find((l) => /Error/.test(l)) || 'lib 모듈을 불러오지 못했습니다');
}
// 윈도우 동봉 node 22 의 fs.cpSync 는 경로에 한글이 있으면 0xC0000005 로 죽는다(2026-12-09 윈도우 실기 보고). 그래서 한 파일씩 직접 복사한다
export function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const a = path.join(src, e.name), b = path.join(dst, e.name);
    if (e.isDirectory()) copyTree(a, b);
    else if (e.isFile()) fs.copyFileSync(a, b);
  }
}
export function updateFromSource(from) {
  const src = from || updateSource();
  if (src && path.resolve(src) === path.resolve(appDir)) return { ok: false, error: '원본과 설치본이 같은 폴더라 업데이트할 것이 없습니다.' };
  if (!src || !fs.existsSync(path.join(src, 'server.mjs')) || !fs.existsSync(path.join(src, 'lib'))) return { ok: false, error: `원본 소스를 찾지 못했습니다: ${src}` };
  const bad = checkDir(src);
  if (bad) return { ok: false, error: `원본 코드 문법 검사 실패: ${path.basename(bad)}` };
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backup = path.join(home(), 'update-backup', stamp);
  fs.mkdirSync(backup, { recursive: true });
  for (const d of UPDATE_DIRS) if (fs.existsSync(path.join(appDir, d))) copyTree(path.join(appDir, d), path.join(backup, d));
  for (const f of UPDATE_FILES) if (fs.existsSync(path.join(appDir, f))) fs.copyFileSync(path.join(appDir, f), path.join(backup, f));
  try {
    for (const d of UPDATE_DIRS) copyTree(path.join(src, d), path.join(appDir, d));
    for (const f of UPDATE_FILES) fs.copyFileSync(path.join(src, f), path.join(appDir, f));
    const after = checkDir(appDir);
    if (after) throw new Error(`설치본 문법 검사 실패: ${path.basename(after)}`);
    const imp = checkImports(appDir);
    if (imp) throw new Error(`설치본 모듈 불러오기 실패: ${imp}`);
  } catch (e) {
    for (const d of UPDATE_DIRS) if (fs.existsSync(path.join(backup, d))) copyTree(path.join(backup, d), path.join(appDir, d));
    for (const f of UPDATE_FILES) if (fs.existsSync(path.join(backup, f))) fs.copyFileSync(path.join(backup, f), path.join(appDir, f));
    return { ok: false, error: `업데이트를 취소하고 이전 판으로 되돌렸습니다. ${e.message}`, backup };
  }
  return { ok: true, backup, from: src };
}
const jobs = new Map();
// 화면이 닫히면 서버도 끈다(원장 지시 2026-12-06): 화면은 30초마다 /api/ping 을 보낸다. 요청이 IDLE_MIN 분 동안 없고 도는 작업도 없으면 스스로 꺼진다.
let lastSeen = Date.now();
const IDLE_MIN = Number(process.env.KOBL_IDLE_MIN) || 3;
let engineState = null;

const send = (res, code, obj) => {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(body);
};
function readBody(req, max) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let n = 0;
    req.on('data', (c) => {
      n += c.length;
      if (n > max) {
        reject(Object.assign(new Error('보낸 자료가 너무 큽니다.'), { code: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
const json = async (req) => {
  const b = await readBody(req, 5 * 1024 * 1024);
  return b.length ? JSON.parse(b.toString('utf8')) : {};
};
function serveFile(res, file) {
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, { error: '파일이 없습니다.' });
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(buf);
  });
}
const inside = (root, p) => {
  const r = path.resolve(root, p);
  return r === root || r.startsWith(root + path.sep) ? r : null;
};

function state() {
  const s = store.settings();
  return { app: 'koblmaster', build: BUILD, platform: process.platform, edition: edition().edition, settings: s, identityReady: identity.ready(), logo: fs.existsSync(file('로고.png')), engine: engineState, home: home(), release: remote.currentSeq(), owner: hasOwner(), openaiImage: oaimg.available(), version: JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8')).version };
}
function titleList(q) {
  let list = titles.withStatus(titles.expand(store.settings()));
  if (q.get('cat')) list = list.filter((t) => t.cat === q.get('cat'));
  if (q.get('month')) list = titles.forMonth(list, Number(q.get('month')));
  if (q.get('status')) list = list.filter((t) => t.status === q.get('status'));
  return list;
}
function startJob(fn) {
  const id = Math.random().toString(36).slice(2, 10);
  const job = { id, stage: '준비', done: false, result: null };
  jobs.set(id, job);
  fn((stage) => (job.stage = stage))
    .then((r) => (job.result = r))
    .catch((e) => (job.result = { ok: false, engineError: { kind: 'error', message: '작업 중에 오류가 났습니다. ' + (e.message || '') } }))
    .finally(() => (job.done = true));
  return id;
}

async function api(req, res, url) {
  const p = url.pathname;
  const m = req.method;
  const post = p.match(/^\/api\/post\/([^/]+)(?:\/(image|final|prompts|auto|rewrite|cards|cards-plan|cards-photos|shares|photos-clipboard|autopaste|openwrite|homepage))?$/);
  if (p === '/api/state' && m === 'GET') return send(res, 200, state());
  if (p === '/api/ping' && m === 'POST') return send(res, 200, { ok: true });
  if (p === '/api/guide-progress' && m === 'GET') {
    const posts = draft.list();
    let photos = false;
    for (const x of posts.slice(0, 15)) {
      try { if (draft.read(x.id).slots.some((s) => s.has)) { photos = true; break; } } catch {}
    }
    const e = engineState;
    return send(res, 200, {
      engine: Boolean(e && e.installed && e.loggedIn),
      identity: identity.ready(),
      post: posts.length > 0,
      photos,
      final: posts.some((x) => x.status === '완성'),
      publish: Object.values(titles.status()).includes('발행 완료') || Boolean(store.settings().guidePublished),
      ranks: rank.history().length > 0,
      schedule: Boolean(store.settings().schedule.on),
    });
  }
  if (p === '/api/check' && m === 'POST') {
    engineState = await engine.check();
    return send(res, 200, engineState);
  }
  if (p === '/api/setup/install' && m === 'POST') {
    const jid = startJob(async (stage) => {
      const r = await setup.installClaude(stage);
      if (r.ok) engineState = await engine.check();
      return r.ok ? { ok: true, engine: engineState } : { ok: false, engineError: { message: r.message } };
    });
    return send(res, 200, { job: jid });
  }
  if (p === '/api/setup/login' && m === 'POST') return send(res, 200, setup.openLogin());
  if (p === '/api/settings' && m === 'POST') {
    const b = await json(req);
    const clean = (a) => [...new Set((a || []).map((x) => String(x).trim()).filter(Boolean))];
    if (b.schools) b.schools = { high: clean(b.schools.high), middle: clean(b.schools.middle), elementary: clean(b.schools.elementary) };
    if (b.banned) b.banned = clean(b.banned);
    if (b.phones) b.phones = clean(b.phones);
    if (b.rankKeywords) b.rankKeywords = clean(b.rankKeywords);
    if (b.placeKeywords) b.placeKeywords = clean(b.placeKeywords).slice(0, 7);
    if (typeof b.homepage === 'string') { const h = b.homepage.trim(); b.homepage = h && !/^https?:\/\//i.test(h) ? `https://${h}` : h; }
    store.saveSettings(b);
    return send(res, 200, state());
  }
  const placeState = () => ({ info: place.info(), checklist: place.checklist(), last: place.last(), jsonLd: place.jsonLd() });
  if (p === '/api/place' && m === 'GET') return send(res, 200, placeState());
  if (p === '/api/place/info' && m === 'POST') { place.saveInfo(await json(req)); return send(res, 200, placeState()); }
  if (p === '/api/place' && m === 'POST') return send(res, 200, { job: startJob(() => place.make()) });
  if (p === '/api/place/reply' && m === 'POST') { const b = await json(req); return send(res, 200, { job: startJob(() => place.reply(b.platform, b.review)) }); }
  if (p === '/api/school-pages' && m === 'GET') return send(res, 200, { schools: schoolpage.list() });
  if (p === '/api/school-pages/note' && m === 'POST') { const b = await json(req); schoolpage.saveNote(String(b.school || ''), b.text); return send(res, 200, { schools: schoolpage.list() }); }
  if (p === '/api/school-pages' && m === 'POST') {
    const b = await json(req), name = String(b.school || '');
    if (!schoolpage.schools().includes(name)) return send(res, 400, { error: '관내 학교에 없는 이름입니다.' });
    return send(res, 200, { job: startJob(() => schoolpage.make(name)) });
  }
  if (p === '/api/logo' && m === 'POST') {
    if (url.searchParams.get('remove')) { fs.rmSync(file('로고.png'), { force: true }); return send(res, 200, { ok: true, logo: false }); }
    const buf = await readBody(req, 5 * 1024 * 1024);
    if (buf.length < 100 || buf.readUInt32BE(0) !== 0x89504e47) return send(res, 400, { error: '로고 그림 파일을 읽지 못했습니다. PNG, JPG 그림 파일을 넣어 주세요.' });
    fs.mkdirSync(home(), { recursive: true });
    fs.writeFileSync(file('로고.png'), buf);
    return send(res, 200, { ok: true, logo: true });
  }
  if (p === '/api/material' && m === 'POST') {
    const name = String(url.searchParams.get('name') || '');
    if (!material.kindOf(name)) return send(res, 400, { error: 'PDF, 영상(mp4·mov), 글(txt·md) 파일만 넣을 수 있습니다.' });
    const tmp = path.join(os.tmpdir(), `kobl-material-${process.pid}-${Date.now()}${path.extname(name).toLowerCase()}`);
    try {
      await new Promise((resolve, reject) => {
        let n = 0;
        const w = fs.createWriteStream(tmp);
        req.on('data', (c) => {
          n += c.length;
          if (n > 2 * 1024 * 1024 * 1024) { req.destroy(); reject(Object.assign(new Error('파일이 너무 큽니다 (2GB 까지).'), { code: 413 })); }
        });
        req.pipe(w);
        w.on('finish', resolve);
        w.on('error', reject);
        req.on('error', reject);
      });
      let block = material.measure(tmp, name);
      const figs = material.kindOf(name) === 'pdf' ? reportfigs.extract(tmp) : { figs: [] };
      if (figs.figs.length) block += '\n\n' + reportfigs.memoBlock(figs);
      return send(res, 200, { block, figs: figs.figs.length });
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }
  if (p === '/api/identity' && m === 'GET') return send(res, 200, { text: identity.text(), seo: identity.seo() });
  if (p === '/api/identity' && m === 'POST') {
    const b = await json(req);
    if (b.rebuild) {
      // 처음에만 문서를 새로 짓는다. 그 뒤에는 학원 기본 정보 부분만 갈아 끼워 말투·손본 내용을 지킨다.
      const fresh = identity.fromForm(store.settings(), b.form || {});
      const old = identity.text();
      if (!identity.ready() || !/## 학원 기본/.test(old)) identity.save(fresh);
      else {
        store.writeText('정체성_이전.md', old);
        const part = (md, h) => (md.match(new RegExp(`## ${h}\\n[\\s\\S]*?(?=\\n## |$)`)) || [''])[0];
        let next = old.replace(part(old, '학원 기본'), part(fresh, '학원 기본').replace(/- 강점 \(사실로 확인된 것만\): .*$/m, (line) => (b.form?.strengths ? line : (part(old, '학원 기본').match(/- 강점.*$/m) || [line])[0])));
        if (part(old, '금지') && part(fresh, '금지')) next = next.replace(part(old, '금지'), part(fresh, '금지'));
        if (part(old, '하단 고정 안내문') && part(fresh, '하단 고정 안내문')) next = next.replace(part(old, '하단 고정 안내문'), part(fresh, '하단 고정 안내문'));
        identity.save(next.replace(/^# .*블로그 정체성.*$/m, fresh.split('\n')[0]));
      }
    } else {
      // 문서를 직접 고쳐 저장하면 관내 학교 줄을 설정에도 옮긴다(다음 「저장」 때 되돌아가지 않도록)
      const text = String(b.text || '');
      identity.save(text);
      const found = identity.schoolsFromText(text);
      if (Object.keys(found).length) store.saveSettings({ schools: { ...store.settings().schools, ...found } });
    }
    return send(res, 200, { text: identity.text(), ...state() });
  }
  if (p === '/api/identity/from-blog' && m === 'POST') {
    // 벤치마킹: 참고 블로그의 글에서 좋은 점만 뽑아 별도 파일에 적는다. 정체성 문서·내 블로그 주소는 바꾸지 않는다
    const b = await json(req);
    const refId = naver.blogId(b.refUrl);
    if (!refId) return send(res, 400, { error: '참고할 블로그 주소를 알아보지 못했습니다. blog.naver.com/아이디 꼴로 적어 주세요.' });
    const jid = startJob(async (stage) => {
      stage('참고 블로그 읽기');
      const posts = await naver.fetchPosts(refId);
      if (!posts.length) return { ok: false, engineError: { kind: 'error', message: '참고 블로그에서 공개된 글을 찾지 못했습니다.' } };
      stage('좋은 점 뽑기');
      const r = await identity.benchmarkFrom(posts, store.settings(), refId);
      if (!r.ok) return { ok: false, engineError: r };
      const name = `벤치마킹_${refId}.md`;
      store.writeText(name, `# 벤치마킹: ${refId}\n\n> 정체성 문서는 바꾸지 않았습니다. 아래 항목 가운데 우리 학원에 맞는 것만 골라 씁니다.\n\n${r.text}\n`);
      return { ok: true, text: r.text, count: posts.length, file: name };
    });
    return send(res, 200, { job: jid });
  }
  if (p === '/api/titles' && m === 'GET') {
    const all = titles.expand(store.settings());
    return send(res, 200, { list: titleList(url.searchParams), cats: [...new Set(all.map((t) => t.cat))], total: all.length });
  }
  if (p === '/api/titles/status' && m === 'POST') {
    const b = await json(req);
    titles.setStatus(String(b.id), b.status);
    return send(res, 200, { ok: true });
  }
  if (p === '/api/write' && m === 'POST') {
    const b = await json(req);
    const jid = startJob(async (stage) => {
      const r = await draft.write(b, stage);
      if (r.ok && b.titleId) titles.setStatus(b.titleId, '작성 중');
      return r;
    });
    return send(res, 200, { job: jid });
  }
  if (p.startsWith('/api/job/') && m === 'GET') {
    const j = jobs.get(p.slice(9));
    return j ? send(res, 200, j) : send(res, 404, { error: '작업을 찾지 못했습니다.' });
  }
  if (p === '/api/posts' && m === 'GET') return send(res, 200, { list: draft.list() });
  if (p === '/api/library' && m === 'GET') return send(res, 200, { list: draft.library() });
  if (post) {
    const id = decodeURIComponent(post[1]);
    if (!post[2] && m === 'GET') {
      const r = draft.read(id);
      return send(res, 200, { ...r, seo: seo.check(r.md, { id, others: seo.scan() }) });
    }
    if (!post[2] && m === 'POST') return send(res, 200, draft.save(id, String((await json(req)).md || '')));
    if (post[2] === 'image' && m === 'POST') {
      final.saveImage(id, String(url.searchParams.get('name')), await readBody(req, 31 * 1024 * 1024));
      return send(res, 200, { ok: true });
    }
    if (post[2] === 'prompts' && m === 'POST') {
      const jid = startJob(async () => {
        const r = await draft.imagePrompts(id);
        return r.ok ? r : { ok: false, engineError: r };
      });
      return send(res, 200, { job: jid });
    }
    if (post[2] === 'shares' && m === 'GET') return send(res, 200, { shares: share.read(id) });
    if (post[2] === 'shares' && m === 'POST') {
      draft.read(id);
      const jid = startJob(async () => {
        const r = await share.make(id);
        return r.ok ? r : { ok: false, engineError: r.engineError };
      });
      return send(res, 200, { job: jid });
    }
    if (post[2] === 'cards' && m === 'GET') return send(res, 200, { ...cards.read(id), files: cards.files(id), bgs: cards.bgFiles(id) });
    if (post[2] === 'cards-photos' && m === 'POST') {
      draft.read(id);
      const redo = Boolean((await json(req)).redo);
      const jid = startJob(async (stage) => {
        const r = await cards.makePhotos(id, stage, { redo });
        return r.ok ? r : { ok: false, made: r.made, engineError: { message: r.message } };
      });
      return send(res, 200, { job: jid });
    }
    if (post[2] === 'cards' && m === 'POST') {
      draft.read(id);
      const ratio = String((await json(req)).ratio || '4:5');
      const jid = startJob(async () => {
        const r = await cards.make(id, ratio);
        return r.ok ? r : { ok: false, engineError: r.engineError };
      });
      return send(res, 200, { job: jid });
    }
    if (post[2] === 'cards-plan' && m === 'POST') {
      const b = await json(req);
      const plan = b.plan ? cards.parsePlan(JSON.stringify(b.plan)) : null;
      if (b.plan && !plan) return send(res, 400, { error: '카드 내용이 올바르지 않습니다. 표지와 요점 3장 이상이 필요합니다.' });
      return send(res, 200, cards.savePlan(id, plan, b.ratio));
    }
    if (post[2] === 'homepage' && m === 'GET') return send(res, 200, { url: homepage.read(id) });
    if (post[2] === 'homepage' && m === 'POST') {
      draft.read(id);
      const jid = startJob(async () => {
        const r = await homepage.make(id);
        return r.ok ? r : { ok: false, engineError: r.engineError };
      });
      return send(res, 200, { job: jid });
    }
    if (post[2] === 'rewrite' && m === 'POST') {
      draft.read(id);
      const b = await json(req);
      return send(res, 200, { job: startJob((stage) => draft.rewrite(id, b.changes, stage)) });
    }
    if (post[2] === 'auto' && m === 'POST') {
      draft.read(id);
      const jid = startJob(async (stage) => {
        const r = await autoimage.generateAll(id, stage);
        return r.ok ? r : { ok: false, made: r.made, engineError: { message: r.message } };
      });
      return send(res, 200, { job: jid });
    }
    if (post[2] === 'openwrite' && m === 'POST') return send(res, 200, await autopaste.open());
    if (post[2] === 'autopaste' && m === 'POST') {
      draft.read(id);
      return send(res, 200, { job: startJob((stage) => autopaste.run(id, stage)) });
    }
    if (post[2] === 'photos-clipboard' && m === 'POST') return send(res, 200, await final.copyPhotos(id));
    if (post[2] === 'final' && m === 'POST') {
      const r = final.build(id);
      return send(res, 200, { ok: true, url: `/files/${encodeURIComponent(id)}/${encodeURIComponent('완성본.html')}`, file: r.file, photos: r.photos, checks: r.checks });
    }
  }
  if (p === '/api/queue' && m === 'GET') return send(res, 200, { queue: schedule.queue(), schedule: store.settings().schedule });
  if (p === '/api/queue' && m === 'POST') {
    const b = await json(req);
    let q;
    if (b.op === 'add') q = schedule.add(b.item || {});
    else if (b.op === 'remove') q = schedule.remove(Number(b.index));
    else if (b.op === 'move') q = schedule.move(Number(b.index), Number(b.dir));
    else if (b.op === 'update') q = schedule.update(Number(b.index), b.patch || {});
    else return send(res, 400, { error: '알 수 없는 요청입니다.' });
    return send(res, 200, { queue: q });
  }
  if (p === '/api/schedule' && m === 'POST') {
    const b = await json(req);
    const s = store.settings();
    store.saveSettings({ schedule: { ...s.schedule, days: (b.days || []).map(Number).filter((d) => d >= 0 && d <= 6), time: String(b.time || '11:00') } });
    let r;
    try {
      r = b.on ? schedule.enable() : schedule.disable();
    } catch (e) {
      r = { ok: false, message: e.message };
    }
    return send(res, 200, { ...r, schedule: store.settings().schedule });
  }
  if (p === '/api/schedule/run' && m === 'POST') {
    const jid = startJob(async (stage) => {
      stage('예약 글 쓰기');
      const r = await schedule.runOnce(new Date());
      return { ok: true, ...r };
    });
    return send(res, 200, { job: jid });
  }
  if (p === '/api/strategy' && m === 'GET') {
    return send(res, 200, { ranks: rank.withTrend(), checks: rank.history().length, text: rank.strategy(), suggestions: rank.suggestions(), rules: rank.writingRules(), keywords: rank.keywords(store.settings()), blogUrl: store.settings().blogUrl, voc: voc.read() });
  }
  if (p === '/api/strategy' && m === 'POST') {
    rank.saveStrategy((await json(req)).text || '');
    return send(res, 200, { ok: true });
  }
  if (p === '/api/voc' && m === 'POST') return send(res, 200, { text: voc.save((await json(req)).text) });
  if (p === '/api/strategy/check' && m === 'POST') {
    const jid = startJob(async (stage) => {
      const r = await rank.check(stage);
      if (r.ok) { try { await learnrun.collect({ onStage: stage, max: 4, per: 5 }); } catch {} } // 확인한 김에 위쪽 글 구조를 쌓는다
      return r.ok ? r : { ok: false, engineError: { message: r.message } };
    });
    return send(res, 200, { job: jid });
  }
  if (p === '/api/strategy/place' && m === 'GET') return send(res, 200, placerank.view());
  if (p === '/api/strategy/place' && m === 'POST') {
    const jid = startJob(async (stage) => {
      const r = await placerank.check(stage);
      return r.ok ? r : { ok: false, engineError: { message: r.message } };
    });
    return send(res, 200, { job: jid });
  }
  if (p === '/api/strategy/ai' && m === 'GET') return send(res, 200, aiseo.view());
  if (p === '/api/strategy/ai' && m === 'POST') return send(res, 200, { job: startJob((stage) => aiseo.check(stage)) });
  if (p === '/api/strategy/ai/record' && m === 'POST') { const b = await json(req); return send(res, 200, aiseo.record(b.engine, b.q, b.answer)); }
  if (p === '/api/strategy/analyze' && m === 'POST') {
    const jid = startJob(async (stage) => {
      const r = await rank.analyze(stage);
      return r.ok ? r : { ok: false, engineError: r.engineError || { message: r.message } };
    });
    return send(res, 200, { job: jid });
  }
  if (p === '/api/refresh/sources' && m === 'GET') {
    const s = store.settings();
    const drafts = draft.list().map((x) => {
      let a = null;
      try { const q = draft.read(x.id); a = refresh.audit({ text: q.md, md: true, date: q.date }); } catch {}
      return { id: x.id, title: x.title, date: x.date, chars: a?.chars ?? 0, issues: a?.issues.length ?? 0 };
    });
    return send(res, 200, { drafts, blog: Boolean(naverLib.blogId(s.blogUrl)) });
  }
  if (p === '/api/refresh/blog-list' && m === 'GET') {
    const id = naverLib.blogId(store.settings().blogUrl);
    if (!id) return send(res, 400, { error: '내 블로그 주소가 없습니다. 「정체성」 에서 블로그 주소를 먼저 적어 주세요.' });
    const list = await naverLib.fetchList(id, 20);
    return send(res, 200, { list: list.map((x) => ({ title: x.title, link: x.link, date: x.date })) });
  }
  if (p === '/api/refresh/guess' && m === 'GET') return send(res, 200, { keyword: refresh.guessKeyword(url.searchParams.get('title') || '') });
  if (p === '/api/refresh/start' && m === 'POST') {
    const b = await json(req);
    const jid = startJob(async (stage) => {
      const r = await refresh.start(b, stage);
      return r.ok ? r : { ok: false, engineError: r.engineError || { message: r.message } };
    });
    return send(res, 200, { job: jid });
  }
  const rf = p.match(/^\/api\/refresh\/([a-z0-9]+)(?:\/(write))?$/);
  if (rf && !rf[2] && m === 'GET') return send(res, 200, refresh.load(rf[1]));
  if (rf && rf[2] === 'write' && m === 'POST') {
    const b = await json(req);
    const request = refresh.requestFor(rf[1], b);
    const jid = startJob(async (stage) => draft.write(request, stage));
    return send(res, 200, { job: jid });
  }
  if (p === '/api/top1/start' && m === 'POST') {
    const b = await json(req);
    const jid = startJob(async (stage) => {
      const r = await top1.start(String(b.keyword || ''), stage);
      return r.ok ? r : { ok: false, engineError: r.engineError || { message: r.message } };
    });
    return send(res, 200, { job: jid });
  }
  if (p === '/api/top1/auto' && m === 'POST') {
    // 단추 한 번: 위쪽 글 읽기 → 계획 → 글 쓰기까지 이어서 한다. 계획은 글 화면에서 다시 볼 수 있다.
    const b = await json(req);
    const jid = startJob(async (stage) => {
      const r = await top1.start(String(b.keyword || ''), stage);
      if (!r.ok) return { ok: false, engineError: r.engineError || { message: r.message } };
      const w = await draft.write(top1.requestFor(r.sid, {}), stage);
      return w.ok ? { ...w, sid: r.sid } : w;
    });
    return send(res, 200, { job: jid });
  }
  const t1 = p.match(/^\/api\/top1\/([a-z0-9]+)(?:\/(write))?$/);
  if (t1 && t1[1] !== 'start' && !t1[2] && m === 'GET') return send(res, 200, top1.load(t1[1]));
  if (t1 && t1[2] === 'write' && m === 'POST') {
    const request = top1.requestFor(t1[1], await json(req));
    const jid = startJob(async (stage) => draft.write(request, stage));
    return send(res, 200, { job: jid });
  }
  if (p === '/api/learn' && m === 'GET') {
    const b = learn.benchmarks();
    const act = learn.activeRules();
    const nx = store.readJson('학습/다음가설.json', { next: [] });
    const risers = learn.samples().filter((s) => s.riser).sort((x, y) => String(y.date).localeCompare(String(x.date))).slice(0, 10).map((s) => ({ keyword: s.keyword, rank: s.rank, title: s.title, kind: s.riser, delta: s.delta, age: s.age, chars: s.st?.chars, sections: s.st?.sections, introType: s.st?.introType, outroType: s.st?.outroType, seq: s.st?.seq }));
    return send(res, 200, { counts: learn.counts(), bench: b, blueprint: learn.blueprintLines(learn.blueprint()), risers, rules: learn.rulesDoc().rules.map((r) => ({ ...r, status: act.find((x) => x.id === r.id)?.status || '폐기' })), history: learn.rulesDoc().history.slice(-6).reverse(), experiments: learn.experiments().slice(-12).reverse(), next: nx.next, tfLabels: learn.TF_LABELS });
  }
  if (p === '/api/learn/run' && m === 'POST') {
    const b = await json(req);
    const jid = startJob(async (stage) => {
      const r = await learnrun.cycle({ onStage: stage, force: true, max: Number(b.max) || 17, per: 5 });
      return r.ok ? r : { ok: false, engineError: r.engineError || { message: r.message } };
    });
    return send(res, 200, { job: jid });
  }
  if (p === '/api/learn/published' && m === 'POST') {
    const b = await json(req);
    return send(res, 200, { ok: learn.setPublished(String(b.id), Boolean(b.on)) });
  }
  if (p === '/api/update/check' && m === 'GET') return send(res, 200, updateCheck());
  if (p === '/api/update' && m === 'POST') {
    if (busy()) return send(res, 409, { ok: false, error: '글쓰기·학습 작업이 도는 중입니다. 끝난 뒤 다시 눌러 주세요.' });
    const r = updateFromSource();
    send(res, r.ok ? 200 : 500, r);
    if (r.ok) setTimeout(() => relaunch(), 300);
    return;
  }
  if (p === '/api/quit' && m === 'POST') {
    send(res, 200, { ok: true });
    try { fs.unlinkSync(path.join(home(), 'port.txt')); } catch {}
    setTimeout(() => process.exit(0), 300);
    return;
  }
  if (p === '/api/open-folder' && m === 'POST') {
    const b = await json(req);
    const dir = b.id ? path.join(draft.imagesDir(String(b.id)), b.sub === 'cards' ? 'cards' : '') : home(); // 인스타에 올리기는 카드 폴더를 연다
    if (b.id) draft.read(String(b.id));
    fs.mkdirSync(dir, { recursive: true });
    if (!process.env.KOBL_NO_OPEN) spawn(process.platform === 'win32' ? 'explorer' : 'open', [dir], { stdio: 'ignore', detached: true }).unref();
    return send(res, 200, { ok: true, dir });
  }
  return send(res, 404, { error: '없는 주소입니다.' });
}

// 원장 맥 전용 확장(사용 코드 관리): 원본 소스의 owner/ 폴더가 있고 배포용이 아닐 때만 붙는다. 꾸러미·원격 업데이트에는 owner/ 가 들어가지 않는다
const ownerFile = () => path.join(updateSource() || '', 'owner', 'index.mjs');
const hasOwner = () => edition().edition !== 'distribution' && fs.existsSync(ownerFile());
let ownerMod;
async function owner() {
  if (!hasOwner()) return null;
  if (ownerMod === undefined) ownerMod = await import(pathToFileURL(ownerFile()).href).catch((e) => { console.log('관리 화면을 불러오지 못했습니다:', e.message); return null; });
  return ownerMod;
}
export function createServer() {
  return http.createServer(async (req, res) => {
    lastSeen = Date.now();
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const host = String(req.headers.host || '').replace(/:\d+$/, '');
      if (!['127.0.0.1', 'localhost'].includes(host)) return send(res, 403, { error: '이 컴퓨터에서만 열 수 있습니다.' });
      const origin = req.headers.origin;
      const port = req.socket.localPort;
      if (origin && origin !== `http://127.0.0.1:${port}` && origin !== `http://localhost:${port}`) return send(res, 403, { error: '다른 사이트에서는 쓸 수 없습니다.' });
      if (!gate.ok()) { // 배포용: 사용 코드를 등록하기 전에는 등록 화면과 서버 관리 요청만 연다
        if (url.pathname === '/api/license' && req.method === 'GET') { const k = gate.lockReason(); return send(res, 200, { ok: false, reason: gate.REASON[k] || '' }); }
        if (url.pathname === '/api/license' && req.method === 'POST') { let code = ''; try { code = String(JSON.parse(String(await readBody(req, 4096))).code || ''); } catch {} return send(res, 200, await gate.register(code)); }
        if (url.pathname.startsWith('/api/') && !['/api/state', '/api/ping', '/api/quit'].includes(url.pathname)) return send(res, 403, { error: '사용 코드를 먼저 등록해 주세요.', license: true });
        if (url.pathname === '/' || url.pathname === '/index.html') return serveFile(res, path.join(appDir, 'public', 'activate.html'));
      }
      if (url.pathname.startsWith('/owner')) { const o = await owner(); return o ? o.handle(req, res, url, { send, readBody }) : send(res, 404, { error: '없는 화면입니다.' }); }
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      if (url.pathname === '/logo.png') return fs.existsSync(file('로고.png')) ? serveFile(res, file('로고.png')) : send(res, 404, { error: '로고가 없습니다.' });
      if (url.pathname.startsWith('/school-pages/')) { const f = inside(schoolpage.dir(), decodeURIComponent(url.pathname.slice(14))); return f ? serveFile(res, f) : send(res, 403, { error: '열 수 없는 경로입니다.' }); }
      if (url.pathname.startsWith('/files/')) {
        const parts = url.pathname.slice(7).split('/').map(decodeURIComponent);
        const id = parts.shift();
        draft.read(id);
        const f = inside(draft.imagesDir(id), parts.join('/'));
        return f ? serveFile(res, f) : send(res, 403, { error: '열 수 없는 경로입니다.' });
      }
      const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
      const f = inside(path.join(appDir, 'public'), rel);
      return f ? serveFile(res, f) : send(res, 403, { error: '열 수 없는 경로입니다.' });
    } catch (e) {
      send(res, e.code === 413 ? 413 : e.code === 'ENOENT' ? 404 : 400, { error: e.code === 'ENOENT' ? '글을 찾지 못했습니다.' : e.message || '요청을 처리하지 못했습니다.' });
    }
  });
}

export function listen(port = Number(process.env.KOBL_PORT) || 4150, tries = 10) {
  return new Promise((resolve, reject) => {
    const attempt = (p, left) => {
      const server = createServer();
      server.once('error', (e) => (e.code === 'EADDRINUSE' && left > 1 ? attempt(p + 1, left - 1) : reject(e)));
      server.listen(p, '127.0.0.1', () => resolve({ server, port: p }));
    };
    attempt(port, tries);
  });
}

const real = (p) => {
  try {
    p = fs.realpathSync(p);
  } catch {}
  return process.platform === 'win32' ? p.toLowerCase() : p;
};
const isMain = Boolean(process.argv[1]) && real(path.resolve(process.argv[1])) === real(path.join(appDir, 'server.mjs'));
if (isMain) {
  identity.ensure();
  if (process.argv.includes('--run-scheduled')) await gate.refresh();
  if (process.argv.includes('--run-scheduled') && !gate.ok()) {
    console.log(JSON.stringify({ ok: false, error: '사용 코드를 먼저 등록해 주세요.' }));
  } else if (process.argv.includes('--run-scheduled')) {
    const r = await schedule.runOnce(new Date());
    console.log(JSON.stringify(r));
    setTimeout(() => process.exit(0), 1500);
  } else {
    const openBrowser = (link) => {
      if (process.argv.includes('--no-open')) return;
      if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', link], { stdio: 'ignore', detached: true }).unref();
      else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [link], { stdio: 'ignore', detached: true }).unref();
    };
    // 이미 켜져 있으면 새로 띄우지 않고 그 화면만 연다.
    const portFile = path.join(home(), 'port.txt');
    const old = Number(fs.existsSync(portFile) ? fs.readFileSync(portFile, 'utf8') : 0);
    const oldState = old ? await fetch(`http://127.0.0.1:${old}/api/state`, { signal: AbortSignal.timeout(1500) }).then((r) => r.json()).catch(() => null) : null;
    if (oldState && oldState.app === 'koblmaster') {
      if (oldState.build === BUILD) {
        openBrowser(`http://127.0.0.1:${old}/`);
        process.exit(0);
      }
      // 이미 켜져 있는 것이 옛 버전이면 끄고 새 버전으로 다시 켠다 (설치로 파일만 바뀌고 옛 프로그램이 남는 일을 막는다).
      await fetch(`http://127.0.0.1:${old}/api/quit`, { method: 'POST', body: '{}', signal: AbortSignal.timeout(3000) }).catch(() => {});
      for (let i = 0; i < 20; i += 1) {
        const up = await fetch(`http://127.0.0.1:${old}/api/state`, { signal: AbortSignal.timeout(500) }).then(() => true).catch(() => false);
        if (!up) break;
        await new Promise((r) => setTimeout(r, 250));
      }
    }
    const { port } = await listen();
    fs.mkdirSync(home(), { recursive: true });
    fs.writeFileSync(portFile, String(port));
    const link = `http://127.0.0.1:${port}/`;
    console.log(`코블마스터가 켜졌습니다: ${link}`);
    setInterval(() => {
      if (Date.now() - lastSeen < IDLE_MIN * 60000 || [...jobs.values()].some((j) => !j.done)) return;
      try { if (fs.readFileSync(portFile, 'utf8').trim() === String(port)) fs.unlinkSync(portFile); } catch {}
      console.log('화면이 닫혀 코블마스터를 끕니다.');
      process.exit(0);
    }, 30000).unref();
    engine.check().then((s) => (engineState = s));
    // 원격 업데이트: 켠 뒤 20초, 그 뒤 6시간마다. 글쓰기 중이면 미룬다. 파일이 바뀌면 위의 판 감시가 새 서버로 다시 켠다
    // 원본 소스 폴더(.git 있음)에서 켠 서버는 원격 판으로 스스로 덮어쓰지 않는다(고치던 코드가 사라진다)
    const pull = () => { if (process.env.KOBL_NO_UPDATE || fs.existsSync(path.join(appDir, '.git')) || busy()) return; remote.apply({ install: updateFromSource }).then((r) => { if (!r.latest) console.log('원격 업데이트:', JSON.stringify(r)); }).catch((e) => console.log('원격 업데이트 확인 실패:', e.message)); };
    setTimeout(pull, 20000).unref();
    gate.refresh(); // 사용 상태(중지·기간)를 켤 때와 한 시간마다 확인
    setInterval(() => gate.refresh(), 3600000).unref();
    setInterval(pull, 6 * 3600000).unref();
    openBrowser(link);
  }
}
