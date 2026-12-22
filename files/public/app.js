/* 코블 화면. 프레임워크 없이 한 파일. */
const $ = (s, el = document) => el.querySelector(s);
const main = $('#main');
let S = null; // /api/state
let view = 'write';
let autoNote = '';
let writing = null; // { stage } 글을 쓰는 동안. 다른 메뉴로 가도 유지된다.
let draftForm = { title: '', titleId: '', topic: '', target: '', content: '', extras: [], memo: '', angle: '', needsMaterial: false };

const localDay = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function toast(t) {
  const e = $('#toast');
  e.textContent = t;
  e.classList.add('on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => e.classList.remove('on'), 2400);
}
async function api(path, body, raw) {
  const opt = body === undefined ? {} : { method: 'POST', body: raw ? body : JSON.stringify(body) };
  const r = await fetch(path, opt);
  const j = await r.json().catch(() => ({ error: '응답을 읽지 못했습니다.' }));
  if (!r.ok) throw new Error(j.error || '요청을 처리하지 못했습니다.');
  return j;
}
async function waitJob(id, onStage) {
  for (;;) {
    const j = await api('/api/job/' + id);
    onStage?.(j.stage);
    if (j.done) return j.result;
    await new Promise((r) => setTimeout(r, 900));
  }
}
const lines = (t) => String(t || '').split(/[\n,]/).map((x) => x.trim()).filter(Boolean);

const TABS = [
  ['write', '지금 쓰기'],
  ['titles', '제목 200선'],
  ['strategy', '전략'],
  ['schools', '학교별 페이지'],
  ['place', '플레이스'],
  ['refresh', '글 살리기'],
  ['schedule', '예약'],
  ['archive', '보관함'],
  ['library', '그림 모음'],
  ['identity', '정체성'],
  ['setup', '준비 점검'],
  ['guide', '사용법'],
];
async function quit() {
  if (writing) return toast('글을 쓰는 중에는 끌 수 없습니다');
  await api('/api/quit', {}).catch(() => {});
  document.body.innerHTML = '<div style="display:grid;place-items:center;min-height:100vh;font:18px/1.6 sans-serif;text-align:center;padding:24px">코블마스터를 껐습니다.<br>이 창은 닫으셔도 됩니다. 다시 쓰시려면 바탕화면의 아이콘을 눌러 주세요.</div>';
}
function renderNav() {
  const need = { identity: !S.identityReady, setup: S.engine && !(S.engine.installed && S.engine.loggedIn) };
  $('#tabs').innerHTML = TABS.map(([k, n]) => `<button data-v="${k}" ${view === k || (view === 'post' && k === 'archive') || (view === 'refreshPlan' && k === 'refresh') || (view === 'top1' && k === 'strategy') ? 'aria-current="page"' : ''}>${n}${need[k] ? '<span class="dot" title="할 일이 있습니다"></span>' : ''}</button>`).join('');
  $('#brandSub').textContent = S.settings.academy ? `${S.settings.academy} 블로그` : '학원 블로그 글 쓰는 도구';
  $('#ownerBtn').hidden = !S.owner; // 원장 맥에만 보인다
  $('#brandVer').textContent = `v${S.version}${S.release ? ` · 판 ${S.release}` : ''}`;
  const e = S.engine;
  drawEngine();
}
$('#tabs').addEventListener('click', (ev) => {
  const b = ev.target.closest('button[data-v]');
  if (b) go(b.dataset.v);
});
async function go(v, arg) {
  view = v;
  S = await api('/api/state');
  renderNav();
  main.classList.remove('wide');
  main.innerHTML = '';
  main.onclick = null;
  main.onchange = null;
  try {
    await VIEWS[v](arg);
  } catch (e) {
    const old = /없는 주소/.test(e.message);
    main.innerHTML = `<h1>화면을 열지 못했습니다</h1><div class="note bad"><b>${old ? '코블마스터가 새 버전으로 바뀌었는데 옛 프로그램이 아직 켜져 있습니다.' : esc(e.message)}</b><br>${old ? '아래 [코블마스터 다시 시작] 을 누른 뒤, 바탕화면의 코블마스터 아이콘을 다시 눌러 주세요. 글과 설정은 그대로 남아 있습니다.' : '잠시 뒤에 다시 시도해 보세요. 계속되면 [코블마스터 다시 시작] 을 눌러 보세요.'}</div><div class="btns"><button class="b big" id="restart">코블마스터 다시 시작</button></div>`;
    $('#restart').onclick = async () => { await api('/api/quit', {}).catch(() => {}); document.body.innerHTML = '<div style="display:grid;place-items:center;min-height:100vh;font:18px/1.6 sans-serif;text-align:center;padding:24px">코블마스터를 껐습니다.<br>바탕화면의 코블마스터 아이콘을 눌러 다시 켜 주세요.</div>'; };
    return;
  }
  if (writing && writing.live && writing.home === v) writing.live.attach(writing.sel);
  const helpId = { write: 'write', titles: 'titles', strategy: 'strategy', refresh: 'refresh', refreshPlan: 'refresh', top1: 'strategy', schedule: 'schedule', archive: 'archive', identity: 'identity', setup: 'setup', post: 'post' }[v];
  const h1 = main.querySelector('h1');
  if (helpId && h1) { const a2 = document.createElement('button'); a2.className = 'helplink'; a2.type = 'button'; a2.textContent = '이 화면 사용법'; a2.onclick = () => go('guide', helpId); h1.after(a2); }
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
function chips(name, options, value, multi) {
  const on = (o) => (multi ? value.includes(o) : value === o);
  return `<div class="chips" data-chips="${name}" ${multi ? 'data-multi="1"' : ''}>${options.map((o) => `<button type="button" aria-pressed="${on(o)}" data-val="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
}
// 30초가 넘는 작업의 진행 패널. 1초마다 경과 시간을 올려서 멈춘 것이 아님을 보여 준다.
function live(sel, flow, opts = {}) {
  const st = { startedAt: Date.now(), idx: 0, idxAt: Date.now(), stage: opts.first || '준비 중', pct: 3 };
  const o = { sel };
  const draw = () => {
    const out = KoblProgress.calc(flow, st.stage, st);
    st.pct = out.pct;
    const el = o.sel && $(o.sel);
    if (el) el.innerHTML = KoblProgress.html(flow, out, st.stage, opts);
    if (opts.nav) drawEngine();
  };
  const timer = setInterval(() => { if (Date.now() - st.startedAt > 40 * 60000) clearInterval(timer); else draw(); }, 1000); // 혹시 멈추지 못한 타이머는 40분 뒤 스스로 끈다
  draw();
  return { st, update(s) { if (s) st.stage = s; draw(); }, attach(s2) { o.sel = s2; draw(); }, stop() { clearInterval(timer); } };
}
function drawEngine() {
  const box = $('#engineBox');
  if (!box) return;
  const e = S.engine;
  if (writing && writing.live) {
    const l = writing.live.st;
    box.innerHTML = `<b>${esc(writing.label || '작업 중')} · ${l.pct}%</b><div class="mini-bar"><i style="width:${l.pct}%"></i></div>${esc(String(l.stage).slice(0, 34))}`;
    return;
  }
  box.innerHTML = !e ? '<b>클로드 연결 확인 중</b>잠시만 기다려 주세요.' : e.installed && e.loggedIn ? '<b>클로드 연결됨</b>글을 쓸 준비가 됐습니다.' : `<b>클로드 연결 안 됨</b>「준비 점검」 에서 해결할 수 있습니다.`;
}
function progress(text) {
  return `<div class="progress" role="status"><span class="spin"></span><span>${esc(text)}</span></div>`;
}
function engineError(e) {
  return `<div class="note bad"><b>글을 만들지 못했습니다.</b><br>${esc(e?.message || '알 수 없는 오류입니다.')}</div>`;
}

const VIEWS = {};

/* ───── 준비 점검 ───── */
VIEWS.setup = async () => {
  const e = S.engine;
  const installed = Boolean(e && e.installed);
  const ok = installed && e.loggedIn;
  const limit = e && e.kind && e.kind !== 'login' && e.kind !== 'missing';
  main.innerHTML = `<h1>${ok ? '준비 점검' : '클로드 연결하기'}</h1>
  <p class="lead">코블마스터는 클로드로 글을 씁니다. 클로드 유료 구독 계정으로 한 번만 연결해 두면 되고, 글을 쓸 때마다 따로 드는 비용은 없습니다.</p>
  <ol class="flow">
    <li class="${installed ? 'ok' : 'now'}"><a href="#c1"><b>클로드코드 설치</b><span>${!e ? '확인 중' : installed ? '설치됨' : '단추 한 번이면 됩니다'}</span></a></li>
    <li class="${ok ? 'ok' : installed ? 'now' : ''}"><a href="#c2"><b>클로드 로그인</b><span>${ok ? '로그인됨' : '내 계정을 고르면 끝납니다'}</span></a></li>
    <li class="${S.identityReady ? 'ok' : ok ? 'now' : ''}"><a href="#c3"><b>학원 정보 적기</b><span>${S.identityReady ? '적었습니다' : '이름과 관내 학교'}</span></a></li>
  </ol>
  ${!e ? `<div class="card">${progress('클로드 연결 상태를 확인하고 있습니다')}</div>` : ''}
  ${e && !installed ? `<div class="card" id="c1"><h2>1. 클로드코드 설치</h2>
    <p>아래 단추를 누르면 클로드코드를 내려받아 설치합니다. 1~3분 걸리고, 다른 창은 뜨지 않습니다.</p>
    <div class="btns"><button class="b big" id="inst">클로드코드 설치하기</button>${KoblProgress.tag("install")}</div><div id="ist"></div></div>` : ''}
  ${installed && !ok && !limit ? `<div class="card" id="c2"><h2>2. 클로드 로그인</h2>
    <ol class="steps">
      <li>아래 <b>로그인 창 열기</b>를 누릅니다. 작은 창이 하나 뜨고, 이어서 인터넷 브라우저에 클로드 로그인 화면이 열립니다.</li>
      <li>브라우저에서 클로드 계정으로 로그인하고 <b>승인(Authorize)</b>을 누릅니다.</li>
      <li>브라우저에 완료 화면이 나오면 작은 창을 닫고, 아래 <b>로그인했어요</b>를 누릅니다. 브라우저에 코드가 나오면 그 코드를 복사해 작은 창에 붙여 넣고 엔터를 누릅니다.</li>
    </ol>
    <div class="btns"><button class="b big" id="login">로그인 창 열기</button><button class="b sub" id="re">로그인했어요</button></div><div id="lst"></div></div>` : ''}
  ${limit ? `<div class="card"><div class="note bad"><b>클로드에 연결하지 못했습니다.</b><br>${esc(e.message)}</div><div class="btns"><button class="b sub" id="re">다시 확인</button></div><div id="lst"></div></div>` : ''}
  ${ok ? `<div class="card" id="c3"><div class="note good"><b>클로드에 연결됐습니다.</b> 글을 쓸 수 있습니다.</div>
    <div class="btns">${S.identityReady ? '<button class="b" id="next" data-go="write">글 쓰러 가기</button>' : '<button class="b big" id="next" data-go="identity">다음: 학원 정보 적기</button>'}<button class="b quiet" id="re">다시 확인</button></div><div id="lst"></div></div>` : ''}
  <details class="more card"><summary>자료가 저장되는 곳</summary><p>${esc(S.home)}</p><p class="hint">글, 그림, 정체성 문서가 모두 이 폴더에 있습니다. 앱을 다시 설치해도 지워지지 않습니다.</p>
  <div class="btns"><button class="b quiet" id="open">폴더 열기</button></div></details>`;
  const recheck = async (box) => {
    const lp = box ? live('#' + box.id, 'check') : null;
    await api('/api/check', {});
    if (lp) lp.stop();
    go('setup');
  };
  if ($('#inst')) $('#inst').onclick = async () => {
    $('#inst').disabled = true;
    const { job } = await api('/api/setup/install', {});
    const lp = live('#ist', 'install'); const r = await waitJob(job, lp.update); lp.stop();
    if (!r.ok) { $('#ist').innerHTML = `<div class="note bad">${esc(r.engineError.message)}</div>`; $('#inst').disabled = false; return; }
    toast('클로드코드를 설치했습니다');
    go('setup');
  };
  if ($('#login')) $('#login').onclick = async () => {
    const r = await api('/api/setup/login', {});
    $('#lst').innerHTML = r.ok ? '<div class="note">로그인 창을 열었습니다. 로그인을 마친 뒤 <b>로그인했어요</b>를 눌러 주세요.</div>' : `<div class="note bad">${esc(r.message)}</div>`;
  };
  if ($('#re')) $('#re').onclick = () => recheck($('#lst'));
  if ($('#next')) $('#next').onclick = () => go($('#next').dataset.go);
  $('#open').onclick = () => api('/api/open-folder', {});
  if (!e) setTimeout(() => view === 'setup' && go('setup'), 3000);
};

/* ───── 정체성 ───── */
VIEWS.identity = async () => {
  const s = S.settings;
  const id = await api('/api/identity');
  main.innerHTML = `<h1>${S.identityReady ? '정체성' : '처음 한 번만 적어 주세요'}</h1>
  <p class="lead">학원 이름과 관내 학교를 적어 두면, 모든 글과 제목이 이 내용으로만 쓰입니다. 여기에 없는 학교 이름은 글에 넣지 않습니다.</p>
  <form class="card" id="f">
    <h2>학원</h2>
    <div class="row">
      <div><label for="academy">학원 이름</label><input type="text" id="academy" value="${esc(s.academy)}" placeholder="예) 가나영어학원" required></div>
      <div><label for="subject">과목·대상</label><input type="text" id="subject" value="${esc(s.subject)}" placeholder="예) 중·고등 영어 내신"></div>
    </div>
    <div class="row">
      <div><label for="si">시·도</label><input type="text" id="si" value="${esc(s.region.si)}" placeholder="예) 부산"></div>
      <div><label for="gu">구·군</label><input type="text" id="gu" value="${esc(s.region.gu)}" placeholder="예) 해운대구"></div>
      <div><label for="dong">동</label><input type="text" id="dong" value="${esc(s.region.dong)}" placeholder="예) 좌동"></div>
    </div>
    <h2 style="margin-top:22px">관내 학교</h2>
    <p class="hint">쉼표나 줄바꿈으로 나눠 적습니다. 글에 쓰는 이름 그대로 적어 주세요 (예: 하늘고, 바다고).</p>
    <div class="row">
      <div><label for="high">고등학교</label><textarea id="high" rows="4">${esc(s.schools.high.join('\n'))}</textarea></div>
      <div><label for="middle">중학교</label><textarea id="middle" rows="4">${esc(s.schools.middle.join('\n'))}</textarea></div>
      <div><label for="elementary">초등학교</label><textarea id="elementary" rows="4">${esc(s.schools.elementary.join('\n'))}</textarea></div>
    </div>
    <details class="more" ${S.identityReady ? 'open' : ''}><summary>더 자세히 설정 (연락처·금지어·강점)</summary>
    <label for="contact">연락처·홈페이지 <small>글 끝 안내문에 들어갑니다</small></label><input type="text" id="contact" value="${esc(s.contact)}">
    <div class="row"><div><label for="homepage">학원 홈페이지 주소 <small>있을 때만. 홈페이지용 구조화 데이터에 쓰입니다</small></label><input type="text" id="homepage" value="${esc(s.homepage)}" placeholder="https://"></div>
    <div><label for="address">도로명 주소 <small>구·군 아래 번지까지</small></label><input type="text" id="address" value="${esc(s.address)}" placeholder="예) 해운대로 100 3층"></div></div>
    <div class="row">
      <div><label for="phones">글에 나와도 되는 전화번호 <small>이 번호 말고는 점검에서 막습니다</small></label><textarea id="phones" rows="2">${esc((s.phones || []).join('\n'))}</textarea></div>
      <div><label for="banned">금지어 <small>글에 나오면 점검에서 막습니다</small></label><textarea id="banned" rows="2">${esc((s.banned || []).join(', '))}</textarea></div>
    </div>
    <label for="strengths">학원의 강점 <small>사실로 확인된 것만. 비워 두면 글에서 강점을 지어내지 않습니다</small></label><textarea id="strengths" rows="3" placeholder="예) 원장 직접 수업, 정원 6명, 관내 학교 기출 분석"></textarea>
    </details>
    <div class="btns"><button class="b" type="submit">${S.identityReady ? '저장' : '저장하고 시작하기'}</button>${S.identityReady ? '<span class="hint">아래 정체성 문서의 학원 기본 정보·금지어·안내문만 바꿉니다. 말투와 직접 고친 내용은 그대로 둡니다.</span>' : ''}</div>
  </form>
  ${S.identityReady ? '' : '<p class="hint">저장하면 바로 글을 쓸 수 있습니다. 말투 뽑기와 문서 고치기는 나중에 이 화면에서 할 수 있습니다.</p>'}
  <div class="card" id="logoCard" ${S.identityReady ? '' : 'hidden'}>
    <h2>학원 로고</h2>
    <p class="hint" style="margin:0 0 10px">로고 파일을 넣으면 글의 <b>대표 이미지</b> 왼쪽 위에 들어갑니다. 넣지 않으면 지금처럼 글자만 있는 대표 이미지를 만듭니다. 배경이 투명한 PNG 가 가장 깔끔합니다.</p>
    <div class="logo-row">${S.logo ? '<img id="logoPrev" src="/logo.png?t=' + Date.now() + '" alt="학원 로고" style="max-height:80px;max-width:240px;background:#fff;border:1px solid #d9dfda;border-radius:10px;padding:8px">' : '<span class="hint">아직 넣은 로고가 없습니다.</span>'}</div>
    <div class="btns"><input type="file" id="logoFile" accept="image/png,image/jpeg,image/webp" hidden><button class="b sub" id="logoPick">${S.logo ? '로고 바꾸기' : '로고 파일 넣기'}</button>${S.logo ? '<button class="b quiet" id="logoDel">로고 빼기</button>' : ''}</div>
    <p class="hint" id="logoMsg" style="margin-top:6px">${S.logo ? '이미 만든 글의 대표 이미지는 글 화면의 [글자만 쓰기] 로 다시 만들면 로고가 들어갑니다.' : ''}</p>
  </div>
  <div class="card" ${S.identityReady ? '' : 'hidden'}>
    <h2>내 블로그에서 말투 뽑기</h2>
    <p class="hint">네이버 블로그 주소를 넣으면 공개된 최근 글을 읽어 말투·글 구조·첫 3줄 방식을 정체성 문서에 채웁니다. 읽기만 하고 로그인하지 않습니다.</p>
    <div class="row">
      <div><label for="blogUrl">내 블로그 주소</label><input type="text" id="blogUrl" value="${esc(s.blogUrl)}" placeholder="blog.naver.com/아이디"></div>
      <div><label for="refUrl">참고할 블로그 주소 <small>말투와 구조만 배웁니다</small></label><input type="text" id="refUrl" placeholder="선택"></div>
    </div>
    <div class="btns"><button class="b sub" id="crawl">참고 블로그에서 좋은 점 가져오기</button>${KoblProgress.tag("crawl")}</div><div id="crawlSt"></div>
  </div>
  <div class="card" ${S.identityReady ? '' : 'hidden'}>
    <h2>정체성 문서</h2>
    <p class="hint">글을 쓸 때마다 이 문서를 먼저 읽습니다. 직접 고쳐도 됩니다.</p>
    <textarea id="doc" rows="18">${esc(id.text)}</textarea>
    <div class="btns"><button class="b sub" id="saveDoc">문서 저장</button></div>
  </div>`;
  const collect = () => ({
    academy: $('#academy').value.trim(), subject: $('#subject').value.trim(),
    region: { si: $('#si').value.trim(), gu: $('#gu').value.trim(), dong: $('#dong').value.trim() },
    schools: { high: lines($('#high').value), middle: lines($('#middle').value), elementary: lines($('#elementary').value) },
    contact: $('#contact').value.trim(), homepage: $('#homepage').value.trim(), address: $('#address').value.trim(), phones: lines($('#phones').value), banned: lines($('#banned').value),
  });
  $('#f').onsubmit = async (ev) => {
    ev.preventDefault();
    try {
      await api('/api/settings', collect());
      const first = !S.identityReady;
      if (!collect().academy) return toast('학원 이름을 적어 주세요');
      await api('/api/identity', { rebuild: true, form: { strengths: $('#strengths').value.trim() } });
      toast(first ? '준비가 끝났습니다. 첫 글을 써 보세요. 왼쪽 「사용법」 에 따라 하기가 있습니다' : '저장했습니다');
      go(first ? 'write' : 'identity');
    } catch (e) { toast(e.message); }
  };
  $('#saveDoc').onclick = async () => { await api('/api/identity', { text: $('#doc').value }); toast('문서를 저장했습니다'); };
  $('#logoPick').onclick = () => $('#logoFile').click();
  $('#logoFile').onchange = async (ev) => {
    const f = ev.target.files[0];
    if (!f) return;
    try {
      await api('/api/logo', await KoblCanvas.logoToPng(f), true);
      toast('로고를 넣었습니다. 앞으로 만드는 대표 이미지에 들어갑니다');
      go('identity');
    } catch (e) { $('#logoMsg').textContent = e.message; }
  };
  if ($('#logoDel')) $('#logoDel').onclick = async () => { await api('/api/logo?remove=1', {}); toast('로고를 뺐습니다'); go('identity'); };
  $('#crawl').onclick = async () => {
    if (!$('#academy').value.trim()) return toast('학원 이름을 먼저 적어 주세요');
    try {
      await api('/api/settings', collect());
      const { job } = await api('/api/identity/from-blog', { refUrl: $('#refUrl').value });
      const lp = live('#crawlSt', 'crawl'); const r = await waitJob(job, lp.update); lp.stop();
      if (!r.ok) return ($('#crawlSt').innerHTML = engineError(r.engineError));
      toast(`참고 블로그 글 ${r.count}편을 벤치마킹했습니다`);
      $('#crawlSt').innerHTML = `<div class="note good">좋은 점을 <b>${esc(r.file)}</b> 에 저장했습니다. 정체성 문서와 내 블로그 주소는 바꾸지 않았습니다.</div>`;
    } catch (e) { $('#crawlSt').innerHTML = `<div class="note bad">${esc(e.message)}</div>`; }
  };
};

/* ───── 지금 쓰기 ───── */
VIEWS.write = async () => {
  const s = S.settings;
  const f = draftForm;
  const todo = (await api('/api/posts')).list.filter((p) => p.status !== '완성').slice(0, 3);
  const targets = [...(s.schools.high.length ? ['고등 전체'] : []), ...(s.schools.middle.length ? ['중등 전체'] : []), ...s.schools.high, ...s.schools.middle, ...(s.schools.elementary.length ? ['초등'] : []), '학부모'];
  main.innerHTML = `<h1>지금 쓰기</h1>
  <p class="lead">네 가지를 고르고 [글 쓰기] 를 누르면 초안, 근거 확인, 문체 다듬기, 점검까지 한 번에 끝납니다. 보통 3~5분 걸립니다.</p>
  ${S.identityReady ? '' : '<div class="note">아직 정체성이 비어 있습니다. <b>「정체성」</b> 에서 학원 이름과 관내 학교를 먼저 적어 주세요.</div>'}
  ${todo.length ? `<div class="card todo"><h2>이어서 할 일</h2><ul class="queue">${todo.map((p, i) => `<li><div class="qt"><span>${esc(p.title || p.id)} <span class="tag ${p.status === '초안' ? 'need' : ''}">${p.status === '초안' ? '글 확인 필요' : '사진 넣을 차례'}</span></span><button class="b small sub" data-todo="${i}">이어서 하기</button></div></li>`).join('')}</ul></div>` : ''}
  <form class="card" id="w">
    <label for="title">제목 <small>비워 두면 주제에 맞게 짓습니다</small></label>
    <div class="with-btn"><input type="text" id="title" value="${esc(f.title)}" placeholder="직접 적거나, 오른쪽 단추로 준비된 제목에서 고릅니다"><button class="b sub" type="button" id="pickTitle">제목 200선에서 고르기</button></div>
    <label>주제</label>${chips('topic', ['학교별 시험 분석', '학습법', '학부모 질문', '시즌 안내', '학원 소개'], f.topic)}
    <label>대상</label>${chips('target', targets, f.target)}
    <label>꼭 넣을 내용</label>${chips('content', ['시험 데이터 중심', '집에서 해 보는 방법', '학원 방식 소개', '일정·공지'], f.content)}
    <label>특이점 <small>여러 개 고를 수 있습니다</small></label>${chips('extras', ['분량 길게 (2,500자 이상)', '가볍고 짧게 (1,200자)', '이번 시험 특이사항 강조'], f.extras, true)}
    <label for="angle">이 글만의 차별점 <small>선택. 같은 검색어로 이미 나와 있는 글에 없는 내용을 한 문장으로 적으면 그 점을 중심으로 씁니다</small></label>
    <input type="text" id="angle" value="${esc(f.angle || '')}" placeholder="예) 채점 기준표를 시험 전에 읽어 두는 방법">
    <label for="memo">메모·근거 자료 <small>시험 메모(문항 수·배점·어려웠던 유형), 실제 지도 방식, 일정 등을 붙여 넣습니다</small></label>
    <textarea id="memo" rows="6" placeholder="여기에 적은 사실만 글에 씁니다. 비워 두면 특정 학교의 수치나 일정을 쓰지 않고 일반적인 안내 글로 씁니다.">${esc(f.memo)}</textarea>
    <div class="btns" style="margin-top:6px"><input type="file" id="matFile" accept=".pdf,.mp4,.mov,.m4v,.txt,.md" multiple hidden><button class="b quiet" type="button" id="matPick">수업 자료 파일 넣기 (분석지·시험지 PDF, 영상)</button><span class="hint">쪽수·영상 길이·본문을 실제로 재어 위 칸에 붙입니다. 글의 숫자는 이 값으로만 씁니다.</span></div><div id="matSt"></div>
    ${f.needsMaterial ? '<div class="note" id="need">이 제목은 <b>실제 자료가 있어야</b> 쓸 수 있는 주제입니다. 시험지 메모, 일정, 실제 사례 가운데 글에 쓸 내용을 위 칸에 붙여 넣어 주세요. 비워 두면 지어내지 않고 「확인필요」 로 남깁니다.</div>' : ''}
    <div class="btns"><button class="b" type="submit" ${S.identityReady ? '' : 'disabled'}>글 쓰기</button>${KoblProgress.tag('write')}<button class="b quiet" type="button" id="toQueue">주제 목록에 담기 (예약)</button><button class="b quiet" type="button" id="reset">비우기</button></div>
    <div id="wst"></div>
  </form>`;
  const read = () => {
    f.title = $('#title').value.trim();
    f.memo = $('#memo').value.trim();
    f.angle = $('#angle').value.trim();
    return f;
  };
  main.onclick = (ev) => {
    const b = ev.target.closest('.chips button');
    if (!b) return;
    const box = b.parentElement;
    const k = box.dataset.chips;
    if (box.dataset.multi) {
      const on = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', on);
      f[k] = [...box.querySelectorAll('[aria-pressed=true]')].map((x) => x.dataset.val);
    } else {
      const was = b.getAttribute('aria-pressed') === 'true';
      box.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', 'false'));
      b.setAttribute('aria-pressed', !was);
      f[k] = was ? '' : b.dataset.val;
    }
  };
  $('#matPick').onclick = () => $('#matFile').click();
  $('#matFile').onchange = async (ev) => {
    const files = [...ev.target.files];
    ev.target.value = '';
    let figs = 0;
    for (const fl of files) {
      $('#matSt').innerHTML = `<p class="hint">「${esc(fl.name)}」 을 재고 있습니다…</p>`;
      try {
        const r = await api(`/api/material?name=${encodeURIComponent(fl.name)}`, fl, true);
        figs += r.figs || 0;
        const m = $('#memo');
        m.value = (m.value.trim() ? m.value.trim() + '\n\n' : '') + r.block;
      } catch (e) { toast(e.message); }
    }
    $('#matSt').innerHTML = files.length ? `<p class="hint">${files.length}개 파일을 재어 붙였습니다. 「확인」 이 붙은 값은 글에 쓰기 전에 확인해 주세요.${figs ? ` 분석리포트 도표 ${figs}장을 PDF 에서 그대로 잘라 두었습니다. 글이 써지면 사진 자리에 들어갑니다.` : ''}</p>` : '';
    read();
  };
  $('#pickTitle').onclick = () => { read(); go('titles'); };
  main.querySelectorAll('[data-todo]').forEach((b) => (b.onclick = () => go('post', todo[b.dataset.todo].id)));
  $('#reset').onclick = () => { draftForm = { title: '', titleId: '', topic: '', target: '', content: '', extras: [], memo: '', angle: '', needsMaterial: false }; go('write'); };
  $('#toQueue').onclick = async () => {
    read();
    if (!f.title && !f.topic) return toast('제목이나 주제를 정해 주세요');
    await api('/api/queue', { op: 'add', item: f });
    toast('주제 목록에 담았습니다');
  };
  $('#w').onsubmit = async (ev) => {
    ev.preventDefault();
    read();
    if (!f.title && !f.topic) return toast('제목이나 주제를 정해 주세요');
    if (writing) return toast('지금 다른 글을 쓰고 있습니다. 끝난 뒤에 눌러 주세요');
    const show = (html) => { const el = $('#wst'); if (el && view === 'write') el.innerHTML = html; };
    writing = { stage: '준비', title: f.title || f.topic, label: '글 쓰는 중', home: 'write', sel: '#wst', live: live('#wst', 'write', { nav: true, first: '초안' }) };
    ev.submitter.disabled = true;
    renderNav();
    let r;
    try {
      const { job } = await api('/api/write', f);
      r = await waitJob(job, (st) => writing.live.update(st));
    } catch (e) { r = { ok: false, engineError: { message: e.message } }; }
    if (writing && writing.live) writing.live.stop();
    writing = null;
    renderNav();
    if (!r.ok) {
      if (view === 'write') { show(engineError(r.engineError)); const b = $('#w button[type=submit]'); if (b) b.disabled = false; }
      else toast('글을 만들지 못했습니다. 「지금 쓰기」 에서 다시 눌러 주세요');
      return;
    }
    draftForm = { title: '', titleId: '', topic: '', target: '', content: '', extras: [], memo: '', angle: '', needsMaterial: false };
    if (view === 'write') go('post', r.id);
    else toast('글이 완성됐습니다. 「보관함」 에서 열 수 있습니다');
  };
  if (writing) $('#w button[type=submit]').disabled = true;
};

/* ───── 글 한 편 ───── */
// 원고를 블로그에 올라간 모습에 가깝게 그린다 (왼쪽 글을 고칠 때마다 다시 그린다).
function renderPreview(md, p, src) {
  const body = md.replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '');
  const inl = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  const banners = p.textImages.filter((x) => x.kind === 'banner');
  const thumb = p.textImages.find((x) => x.kind === 'thumb');
  const out = [];
  let para = [];
  let table = [];
  let slot = 0;
  let bi = 0;
  const flush = () => {
    if (para.length) out.push(`<p>${para.map(inl).join('<br>')}</p>`);
    para = [];
    if (table.length) out.push(`<table>${table.map((r, i) => `<tr>${r.map((c) => (i ? `<td>${inl(c)}</td>` : `<th>${inl(c)}</th>`)).join('')}</tr>`).join('')}</table>`);
    table = [];
  };
  for (const raw of body.split('\n')) {
    const ln = raw.trim();
    if (!ln || ln === '---' || ln.startsWith('```')) { flush(); continue; }
    if (/^#\s/.test(ln)) { flush(); out.push(`<h1>${esc(ln.replace(/^#\s*/, ''))}</h1>`); if (thumb && thumb.has) out.push(`<img src="${src(thumb.file)}" alt="">`); }
    else if (/^##+\s/.test(ln)) { flush(); const b = banners[bi++]; out.push(b && b.has ? `<img class="bn" src="${src(b.file)}" alt="${esc(ln.replace(/^#+\s*/, ''))}">` : `<h2>${esc(ln.replace(/^#+\s*/, ''))}</h2>`); }
    else if (/^>?\s*📷/u.test(ln)) {
      flush();
      const s = p.slots[slot++];
      const cap = ln.replace(/^>?\s*📷\s*(?:\[[^\]]*\]|\*\*[^*]*\*\*)\s*[—–-]?\s*/u, '');
      out.push(s && s.has ? `<figure><img src="${src(s.file)}" alt=""><figcaption>${esc(cap)}</figcaption></figure>` : `<div class="ph">사진 자리<br><span>${esc(cap)}</span></div>`);
    }
    else if (/^>?\s*⚠/.test(ln)) { flush(); out.push(`<div class="ck">${esc(ln.replace(/^>\s*/, ''))}</div>`); }
    else if (/^\|.*\|$/.test(ln)) { if (para.length) flush(); if (!/^\|[\s:|-]+\|$/.test(ln)) table.push(ln.slice(1, -1).split('|').map((c) => c.trim())); }
    else if (ln.startsWith('>')) { flush(); out.push(`<blockquote>${inl(ln.replace(/^>\s*/, ''))}</blockquote>`); }
    else if (/^#\S/.test(ln)) { flush(); out.push(`<p class="tg">${esc(ln)}</p>`); }
    else { if (table.length) flush(); para.push(ln); }
  }
  flush();
  return out.join('');
}

async function upload(id, name, blob) {
  await api(`/api/post/${encodeURIComponent(id)}/image?name=${encodeURIComponent(name)}`, blob, true);
}
const getLogo = () => (S.logo ? KoblCanvas.loadUrl('/logo.png?t=' + Date.now()) : Promise.resolve(null));
// 글자 이미지는 자동으로 그리되, 「카드 화풍」 칸에서 고르면 그 화풍을 쓴다(원장 지시 2026-12-06, 12-08 고르는 칸 추가). 색 갈래는 글 내용으로, 바탕(짙은 색·한지)과 배치는
// 저장할 때마다 무작위로 새로 뽑는다. 한 글의 8장은 같은 모양을 쓰도록 뽑은 열쇠를 글마다 기억해 둔다.
const lookKey = (id, fresh) => {
  const k = 'kobl.look.' + id;
  let v = !fresh && localStorage.getItem(k);
  if (!v) { v = KoblCanvas.randomLook(id, Math.random, localStorage.getItem('kobl.pick.' + id) || ''); localStorage.setItem(k, v); }
  return v;
};
const lookOf = (id, t) => ({ seed: id, variant: 0, style: lookKey(id, false), index: t.kind === 'banner' ? Number(t.file.match(/\d+/)[0]) - 1 : 0 });
async function makeTextImages(p, force) {
  let n = 0;
  const logo = await getLogo();
  if (force) lookKey(p.id, true);
  // 예전 방식(캐릭터 등)으로 그려 둔 그림이나 지금 고른 모양과 다른 그림이 남아 있으면 모두 새로 그린다. 그래야 완성본에도 화면과 같은 그림이 들어간다.
  const stampKey = 'kobl.drawn.' + p.id, stamp = KoblCanvas.DRAW_VERSION + '|' + lookKey(p.id, false);
  const stale = localStorage.getItem(stampKey) !== stamp;
  for (const t of p.textImages) {
    if (t.has && !force && !stale) continue;
    await upload(p.id, t.file, await KoblCanvas.drawTextImage(t.kind, t.text, S.settings.academy, null, logo, lookOf(p.id, t)));
    n += 1;
  }
  localStorage.setItem(stampKey, stamp);
  return n;
}
VIEWS.post = async (id) => {
  let p = await api('/api/post/' + encodeURIComponent(id));
  let touched = await makeTextImages(p, false);
  for (const s of p.slots.filter((x) => x.has && !x.webHas)) {
    try {
      const blob = await (await fetch(`/files/${encodeURIComponent(p.id)}/${s.file}?t=${Date.now()}`)).blob();
      await upload(p.id, s.web, await KoblCanvas.resizeToJpeg(blob, 1200, 0.84));
      touched += 1;
    } catch (e) { /* 다음에 열 때 다시 시도한다 */ }
  }
  if (touched) p = await api('/api/post/' + encodeURIComponent(id));
  const enc = encodeURIComponent(p.id);
  const src = (f) => `/files/${enc}/${f.split('/').map(encodeURIComponent).join('/')}?t=${Date.now()}`;
  const fails = p.lint.filter((l) => l.level === 'fail').length;
  const missing = p.slots.filter((s) => !s.has).length;
  let top1 = null;
  if (p.req?.top1?.sid) { try { const s1 = await api('/api/top1/' + p.req.top1.sid); top1 = { keyword: s1.keyword, rank: s1.rank, brief: s1.brief, sid: s1.sid }; } catch (e) { top1 = null; } }
  const checks = p.lint.some((l) => l.code === 'check');
  const alts = String(p.meta['제목후보'] || '').split(/\s\/\s/).map((x) => x.trim()).filter(Boolean).slice(0, 4);
  const todoText = fails > 0 || checks;
  main.innerHTML = `<h1>${esc(p.title || '제목 없는 글')}</h1>
  <p class="lead">${esc(p.date)} 작성. 아래 세 단계를 차례로 하면 네이버에 붙여 넣을 완성본이 나옵니다. 붙여 넣기와 발행은 직접 하시면 됩니다.</p>
  ${top1 ? `<div class="note good"><b>검색어 「${esc(top1.keyword)}」 의 1위를 노리고 쓴 글입니다.</b> 현재 ${top1.rank ? top1.rank + '위' : '30위 밖'}에서 시작합니다. 한 편으로 바로 1위가 되지는 않지만, 위쪽 글보다 모자라지 않게 쓴 글을 쌓아 가는 방식입니다. 발행하고 1~2주 뒤 「전략」 에서 순위를 확인해 보세요.<br><b>목표</b> ${top1.brief.targetChars}자 · 사진 ${top1.brief.photos}장 · 표 1개 이상 · 차별점: ${esc(top1.brief.angle)}${top1.brief.need.length ? `<br><b>이 자료가 있으면 더 강해집니다</b>: ${top1.brief.need.map(esc).join(' / ')} <button class="b small sub" id="t1Again">자료 넣고 다시 쓰기</button>` : ''}</div>` : ''}
  ${p.refresh ? `<div class="note good"><b>「${esc(p.refresh.from)}」 를 살려 다시 쓴 글입니다.</b><br>글자 수 ${p.refresh.oldChars}자 → ${p.refresh.newChars}자${p.refresh.added.length ? ` · 새로 들어간 소제목: ${p.refresh.added.map(esc).join(' / ')}` : ''}${p.refresh.shrunk ? '<br><b>원문보다 많이 짧아졌습니다.</b> 원문에서 빠진 내용이 없는지 견주어 보시고, 살릴 문단은 왼쪽 글에 붙여 넣어 주세요.' : ''}<br>발행할 때는 네이버에서 <b>기존 글을 수정</b>(제목·본문 교체)하면 글 주소와 댓글이 유지됩니다. 새 글로 올리면 같은 내용이 둘이 되니 기존 글은 비공개로 돌리세요. 순위가 오른다는 보장은 없으니 1~2주 뒤 「전략」 에서 순위를 다시 확인해 보세요.</div>` : ''}
  ${alts.length ? `<div class="alts"><span class="hint">제목 후보 (눌러서 바꾸기)</span><div class="chips">${alts.map((a, i) => `<button type="button" data-alt="${i}">${esc(a)}</button>`).join('')}</div></div>` : ''}
  <details class="more" id="rwBox"><summary>정보가 바뀌었나요? 수정 정보를 넣어 다시 쓰기</summary>
    <p class="hint" style="margin:8px 0">주제와 글의 짜임새는 그대로 두고, 바뀐 내용만 반영해 <b>새 글</b>로 다시 씁니다. 지금 글은 보관함에 그대로 남습니다.</p>
    <label for="rwText">바뀐 정보·고칠 점 <small>줄마다 하나씩. 예) 설명회 날짜가 12월 14일(토) 오후 3시로 바뀜 / 정원 20명 → 15명 / 수강료 문구는 빼기</small></label>
    <textarea id="rwText" rows="5" placeholder="바뀐 날짜, 시간, 정원, 장소, 일정, 빼거나 더할 내용을 적어 주세요"></textarea>
    <div class="btns"><button class="b" id="rwGo">수정해서 다시 쓰기</button>${KoblProgress.tag('write')}</div><div id="rwSt"></div></details>
  <ol class="flow">
    <li class="${todoText ? 'now' : 'ok'}"><a href="#s1"><b>글 확인</b><span>${fails ? `고칠 곳 ${fails}건` : checks ? '확인필요가 남아 있습니다' : p.lint.length ? `참고 ${p.lint.length}건` : '통과'}</span></a></li>
    <li class="${!todoText && missing ? 'now' : missing ? '' : 'ok'}"><a href="#s2"><b>사진 넣기</b><span>${p.slots.length ? `${p.slots.length - missing} / ${p.slots.length}장` : '자리 없음'}</span></a></li>
    <li class="${p.final ? 'ok' : !todoText && !missing ? 'now' : ''}"><a href="#s3"><b>완성본 만들기</b><span>${p.final ? '만들었습니다' : '아직'}</span></a></li>
  </ol>
  <div class="card" id="s1"><h2>점검 ${p.lint.length ? `<span class="tag ${fails ? 'need' : ''}">${p.lint.length}건</span>` : '<span class="tag done">통과</span>'}</h2>
      ${p.lint.length ? `<ul class="lint">${p.lint.map((l) => `<li class="${l.level}">${esc(l.message)}</li>`).join('')}</ul>` : '<p class="hint">금지어, 과장 표현, 분량, 사진 자리, 학교 이름, 전화번호를 확인했습니다.</p>'}
      ${p.seo ? `<details class="more" ${p.seo.some((g) => !g.ok) ? 'open' : ''}><summary>네이버 검색에 잘 걸리는 글인가요? <span class="tag ${p.seo.some((g) => !g.ok) ? 'need' : 'done'}">${p.seo.filter((g) => g.ok).length} / ${p.seo.length}</span></summary>
        <ul class="geo">${p.seo.map((g) => `<li class="${g.ok ? 'ok' : 'no'}"><b>${g.ok ? '✔' : '✘'} ${esc(g.name)}</b>${g.ok ? '' : `<br><span class="hint">${esc(g.detail)}</span>`}</li>`).join('')}</ul></details>` : ''}
      <details class="more" ${p.geo.some((g) => !g.ok) ? 'open' : ''}><summary>AI 검색(ChatGPT·네이버 AI 브리핑)에 잘 나오는 글인가요? <span class="tag ${p.geo.some((g) => !g.ok) ? 'need' : 'done'}">${p.geo.filter((g) => g.ok).length} / ${p.geo.length}</span></summary>
        <ul class="geo">${p.geo.map((g) => `<li class="${g.ok ? 'ok' : 'no'}"><b>${g.ok ? '✔' : '✘'} ${esc(g.name)}</b>${g.ok ? '' : `<br><span class="hint">${esc(g.detail)}</span>`}</li>`).join('')}</ul></details>
      ${p.structure.length ? `<details class="more" ${p.structure.some((g) => !g.ok) ? 'open' : ''}><summary>1위 글의 짜임새와 비교 <span class="tag ${p.structure.some((g) => !g.ok) ? 'need' : 'done'}">${p.structure.filter((g) => g.ok).length} / ${p.structure.length}</span></summary>
        <p class="hint">탑 3와 급상승 글에서 잰 범위와 견줍니다. 정답이 아니라 1위권 글의 범위이니 글의 내용에 맞게 참고하세요.</p>
        <ul class="geo">${p.structure.map((g) => `<li class="${g.ok ? 'ok' : 'no'}"><b>${g.ok ? '✔' : '✘'} ${esc(g.name)}</b><br><span class="hint">${esc(g.detail)}</span></li>`).join('')}</ul></details>` : '<p class="hint">1위 글의 설계도가 아직 없습니다. 「전략」 의 「1위 학습」 에서 [학습 업데이트] 를 누르면 생깁니다.</p>'}</div>
  <div class="split edit">
    <div class="card"><h2>글 고치기</h2>
      <textarea class="md" id="md" spellcheck="false" aria-label="글 본문">${esc(p.md)}</textarea>
      <div class="btns"><button class="b sub" id="save">저장하고 다시 점검</button><span class="hint">「> 📷 [이미지 N] 설명」 줄이 사진 자리입니다.</span></div></div>
    <div class="card pv"><h2>미리보기 <span class="hint">왼쪽에서 고치면 바로 바뀝니다</span></h2>
      <div class="preview" id="pv" aria-live="off"></div></div>
  </div>
  <div class="card" id="s2"><h2>실사 사진 ${p.slots.length}곳</h2>
    <p class="hint">[프롬프트 만들기] 를 누르면 자리마다 그림 주문 문장이 생깁니다. [챗지피티로 만들기] 를 누르면 챗지피티가 새 창으로 열리고 그림 주문이 들어갑니다(챗지피티에 로그인되어 있어야 합니다). 받은 그림은 해당 칸에 끌어다 놓거나 칸을 눌러 고릅니다. 직접 찍은 사진을 넣어도 됩니다.</p>
    <div class="auto"><label for="imgEngine">그림 만들기</label> <select id="imgEngine"><option value="chatgpt">챗지피티</option><option value="gemini"${S.settings.imageEngine === 'gemini' ? ' selected' : ''}>제미나이</option>${S.openaiImage ? `<option value="openai"${S.settings.imageEngine === 'openai' ? ' selected' : ''}>OpenAI API(빠름·유료)</option>` : ''}</select> <button class="b big" id="auto" ${missing ? '' : 'disabled'}>모두 자동으로 만들기</button>${missing ? KoblProgress.tag('photos', missing) : ''}
      <p class="hint">남은 ${missing}장을 차례로 만들어 제자리에 넣습니다(장당 1~2분). 크롬이 켜져 있고, 크롬에 Claude 확장 프로그램이 설치되어 있으며, 고른 사이트(챗지피티 또는 제미나이)에 로그인되어 있어야 합니다. 만드는 동안 크롬에 그 사이트 탭이 열렸다 닫힙니다. 카드 사진도 여기서 고른 사이트로 만듭니다.</p><div id="aut"></div></div>
    <div class="btns" style="margin:0 0 12px"><button class="b sub" id="mk">${p.slots.some((s) => s.prompt) ? '프롬프트 다시 만들기' : '프롬프트 만들기'}</button><span id="pst"></span></div><div id="gst"></div>
    ${p.slots.length ? `<div class="imgs">${p.slots.map((s) => `<div class="img" data-n="${s.n}">
      <div class="pic ${s.has ? 'has' : ''}" tabindex="0" role="button" aria-label="사진 ${s.n} 넣기" ${s.has ? `style="background-image:url('${src(s.file)}')"` : ''}>${s.has ? '' : '여기에 그림을 끌어다 놓거나<br>눌러서 고르기'}</div>
      <div class="cap">${s.n}. ${esc(s.caption)}</div>
      <div class="mk"><button class="b small quiet" data-lib="${s.n}">그림 모음에서</button></div>
      ${s.prompt ? `<div class="prompt">${esc(s.prompt)}</div><div class="mk"><button class="b small" data-gpt="${esc(s.prompt)}">챗지피티로 만들기</button><button class="b small sub" data-gem="${esc(s.prompt)}">제미나이</button><button class="b small quiet" data-copy="${esc(s.prompt)}">복사만</button></div>` : ''}
    </div>`).join('')}</div>` : '<p class="empty">이 글에는 사진 자리가 없습니다. 글에 「> 📷 [이미지 1] 설명」 줄을 넣고 저장하면 생깁니다.</p>'}
    <input type="file" id="pick" accept="image/*" hidden>
  </div>
  <div class="card"><h2>글자 이미지 ${p.textImages.length}장</h2>
    <p class="hint">제목과 소제목으로 자동으로 만든 대표 이미지, 소제목 띠, 요약 카드입니다. 글을 저장하면 다시 그립니다. 바꾼 뒤에는 완성본을 다시 만들어 주세요.</p>
    ${p.slots[0] && p.slots[0].has ? '<div class="btns" style="margin:0 0 10px"><button class="b small sub" id="thumbPhoto">대표 이미지에 첫 번째 사진 쓰기</button><button class="b small quiet" id="thumbPlain">글자만 쓰기</button></div>' : ''}
    <div class="btns" style="margin:0 0 10px"><label for="lookPick">카드 화풍</label> <select id="lookPick"><option value="">자동(추천)</option>${KoblCanvas.STYLES.map((n) => `<option${localStorage.getItem('kobl.pick.' + p.id) === n ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
    <div class="imgs">${p.textImages.map((t) => `<div class="img"><div class="pic has" style="background-image:url('${src(t.file)}');aspect-ratio:${t.kind === 'banner' ? '4/1' : '4/3'};cursor:default"></div><div class="cap">${t.kind === 'thumb' ? '대표 이미지' : t.kind === 'summary' ? '요약 카드' : esc(t.text)}</div></div>`).join('')}</div>
  </div>
  <div class="card" id="s4"><h2>카드뉴스 <span class="hint">인스타그램·블로그용 요점 카드</span></h2><div id="cn"></div></div>
  <div class="card" id="s5"><h2>다른 곳에도 올리기 <span class="hint">한 번 쓴 글을 잘라서 쓰기</span></h2><div id="sh"></div></div>
  <div class="card" id="s6"><h2>홈페이지에도 올리기 <span class="hint">같은 사실을 다른 문장으로</span></h2><div id="hp"></div></div>
  <div class="card" id="s3"><h2>완성본</h2>
    <p class="hint">네이버에 붙여 넣을 글과 사진 순서를 한 장에 모읍니다. 사진을 바꾸거나 글을 고친 뒤에는 다시 만들어 주세요.</p>
    <div class="btns"><button class="b" id="fin">${p.final ? '완성본 열기' : '완성본 만들기'}</button><button class="b quiet" id="folder">그림 폴더 열기</button></div>
  </div>`;
  $('#rwGo').onclick = async () => {
    const changes = $('#rwText').value.trim();
    if (!changes) return toast('바뀐 정보를 적어 주세요');
    if (writing) return toast('지금 다른 글을 쓰고 있습니다. 끝난 뒤에 눌러 주세요');
    $('#rwGo').disabled = true;
    const lp = live('#rwSt', 'write');
    let r;
    try { const { job } = await api('/api/post/' + enc + '/rewrite', { changes }); r = await waitJob(job, lp.update); } catch (e) { r = { ok: false, engineError: { message: e.message } }; }
    lp.stop();
    if (!r.ok) { $('#rwSt').innerHTML = engineError(r.engineError); $('#rwGo').disabled = false; return; }
    toast('수정한 새 글이 완성됐습니다');
    go('post', r.id);
  };
  if ($('#t1Again')) $('#t1Again').onclick = () => go('top1', top1.sid);
  main.querySelectorAll('[data-alt]').forEach((b) => (b.onclick = async () => {
    const nt = alts[b.dataset.alt];
    const bare = nt.replace(/\s*[ㅣ|].*$/, '');
    let md = $('#md').value.replace(/^제목:.*$/m, `제목: ${nt}`).replace(/^# .*$/m, `# ${bare}`);
    try { await api('/api/post/' + enc, { md }); toast('제목을 바꿨습니다'); go('post', p.id); } catch (e) { toast(e.message); }
  }));
  const draw = () => { $('#pv').innerHTML = renderPreview($('#md').value, p, src); };
  draw();
  let drawTimer;
  $('#md').oninput = () => { clearTimeout(drawTimer); drawTimer = setTimeout(draw, 250); };
  main.classList.add('wide');
  $('#imgEngine').onchange = async (e) => { await api('/api/settings', { imageEngine: e.target.value }); S.settings.imageEngine = e.target.value; toast(`그림은 ${{ gemini: '제미나이', openai: 'OpenAI API' }[e.target.value] || '챗지피티'}로 만듭니다`); };
  $('#lookPick').onchange = async (e) => {
    const k = 'kobl.pick.' + p.id;
    if (e.target.value) localStorage.setItem(k, e.target.value); else localStorage.removeItem(k);
    await makeTextImages(p, true);
    toast(e.target.value ? `「${e.target.value}」 화풍으로 다시 그렸습니다` : '자동으로 골라 다시 그렸습니다');
    go('post', p.id);
  };
  if ($('#thumbPhoto')) {
    const redo = async (withPhoto) => {
      const t = p.textImages.find((x) => x.kind === 'thumb');
      const bg = withPhoto ? await KoblCanvas.loadUrl(`/files/${enc}/${p.slots[0].file}?t=${Date.now()}`) : null;
      await upload(p.id, t.file, await KoblCanvas.drawTextImage('thumb', t.text, S.settings.academy, bg, await getLogo(), lookOf(p.id, t)));
      toast('대표 이미지를 바꿨습니다');
      go('post', p.id);
    };
    $('#thumbPhoto').onclick = () => redo(true);
    $('#thumbPlain').onclick = () => redo(false);
  }
  $('#save').onclick = async () => {
    try {
      const np = await api('/api/post/' + enc, { md: $('#md').value });
      await makeTextImages(np, true);
      toast('저장했습니다');
      go('post', p.id);
    } catch (e) { toast(e.message); }
  };
  $('#mk').onclick = async () => {
    $('#mk').disabled = true;
    const { job } = await api(`/api/post/${enc}/prompts`, {});
    const lp = live('#pst', 'prompts'); const r = await waitJob(job, lp.update); lp.stop();
    if (!r.ok) { $('#pst').innerHTML = engineError(r.engineError); $('#mk').disabled = false; return; }
    go('post', p.id);
  };
  $('#auto').onclick = async () => {
    $('#auto').disabled = true;
    const { job } = await api(`/api/post/${enc}/auto`, {});
    const lp = live('#aut', 'photos', { count: missing }); const r = await waitJob(job, lp.update); lp.stop();
    if (!r.ok) { $('#aut').innerHTML = `<div class="note bad">${esc(r.engineError.message)}</div>`; $('#auto').disabled = false; if (!r.made) return; }
    toast(r.ok ? r.message : `${r.made}장을 만들었습니다`);
    autoNote = r.ok ? r.message : r.engineError.message;
    go('post', p.id);
  };
  if (autoNote) { $('#aut').innerHTML = `<div class="note">${esc(autoNote)}</div>`; autoNote = ''; }
  let target = null;
  const put = async (n, file) => {
    if (!file || !file.type.startsWith('image/')) return toast('그림 파일만 넣을 수 있습니다');
    const nn = String(n).padStart(2, '0');
    try {
      toast('그림을 넣고 있습니다');
      await upload(p.id, `${nn}.png`, file);
      await upload(p.id, `web/${nn}.jpg`, await KoblCanvas.resizeToJpeg(file, 1200, 0.84));
      go('post', p.id);
    } catch (e) { toast(e.message); }
  };
  main.querySelectorAll('.img[data-n]').forEach((card) => {
    const pic = $('.pic', card);
    const n = card.dataset.n;
    const choose = () => { target = n; $('#pick').click(); };
    pic.onclick = choose;
    pic.onkeydown = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); choose(); } };
    pic.ondragover = (ev) => { ev.preventDefault(); pic.classList.add('over'); };
    pic.ondragleave = () => pic.classList.remove('over');
    pic.ondrop = (ev) => { ev.preventDefault(); pic.classList.remove('over'); put(n, ev.dataTransfer.files[0]); };
  });
  $('#pick').onchange = (ev) => { put(target, ev.target.files[0]); ev.target.value = ''; };
  main.querySelectorAll('[data-lib]').forEach((b) => (b.onclick = async () => {
    const n = b.dataset.lib;
    const list = (await api('/api/library')).list.filter((x) => x.id !== p.id);
    const box = document.createElement('div');
    box.className = 'libpick';
    box.innerHTML = `<div class="card"><h2>${n}번 자리에 넣을 그림 <button class="b small quiet" data-close style="float:right">닫기</button></h2><input type="text" id="lpQ" value="${esc(p.slots.find((x) => String(x.n) === n)?.caption || '')}" style="width:100%"><p class="hint">자리 설명과 겹치는 낱말이 많은 그림부터 보입니다. 낱말을 지우면 모두 보입니다.</p><div id="lpG"></div></div>`;
    document.body.append(box);
    let shown = list;
    const draw = () => { shown = libFind(list, $('#lpQ', box).value); $('#lpG', box).innerHTML = libGrid(shown, true); };
    $('#lpQ', box).oninput = draw; draw();
    box.onclick = async (ev) => {
      if (ev.target === box || ev.target.closest('[data-close]')) return box.remove();
      const c = ev.target.closest('[data-copyp]'); if (c) return libCopy(shown[c.dataset.copyp]);
      const k = ev.target.closest('[data-pickimg]'); if (!k) return;
      const x = shown[k.dataset.pickimg];
      const blob = await fetch(libUrl(x, x.file)).then((r) => r.blob());
      box.remove();
      put(n, blob);
    };
  }));
  main.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); toast('프롬프트를 복사했습니다'); } catch { toast('복사하지 못했습니다. 글자를 직접 선택해 복사해 주세요'); }
  }));
  // 프롬프트를 복사해 두고 그림 만드는 곳을 새 창으로 연다. 받은 그림은 해당 칸에 끌어다 놓는다.
  const copyQuiet = async (text) => { try { await navigator.clipboard.writeText(text); return true; } catch { return false; } };
  main.querySelectorAll('[data-gem]').forEach((b) => (b.onclick = async () => {
    const ok = await copyQuiet(b.dataset.gem);
    window.open('https://gemini.google.com/app', '_blank', 'noopener');
    $('#gst').innerHTML = `<div class="note">${ok ? '프롬프트를 복사했고 제미나이를 새 창으로 열었습니다. 입력 칸을 누르고 <b>붙여넣기(Ctrl+V, 맥은 Command+V)</b> 한 뒤 엔터를 누르세요.' : '제미나이를 새 창으로 열었습니다. 프롬프트가 복사되지 않았으니 [복사만] 을 눌러 복사한 뒤 붙여 넣어 주세요.'} 그림이 나오면 내려받아 이 화면의 해당 칸에 끌어다 놓습니다.</div>`;
    $('#gst').scrollIntoView({ block: 'nearest' });
  }));
  main.querySelectorAll('[data-gpt]').forEach((b) => (b.onclick = async () => {
    await copyQuiet(b.dataset.gpt);
    window.open('https://chatgpt.com/?q=' + encodeURIComponent(b.dataset.gpt), '_blank', 'noopener');
    $('#gst').innerHTML = '<div class="note">챗지피티를 새 창으로 열고 그림 주문을 넣었습니다. 그림이 바로 만들어지기 시작합니다. 시작되지 않고 입력 칸에 글만 들어가 있으면 엔터를 누르고, 입력 칸이 비어 있으면 붙여넣기(Ctrl+V, 맥은 Command+V) 뒤에 엔터를 눌러 주세요. 그림이 나오면 내려받아 이 화면의 해당 칸에 끌어다 놓습니다.</div>';
    $('#gst').scrollIntoView({ block: 'nearest' });
  }));

  // ── 카드뉴스: 내용은 클로드가 짜고, 카드 그림은 이 화면이 그려서 저장한다.
  const slidesOf = (plan) => [
    { type: 'cover', ...plan.cover },
    ...plan.points.map((q, k) => ({ type: 'content', n: k + 1, heading: q.heading, body: q.body })),
    { type: 'closing', ...plan.closing },
  ];
  const handleOf = () => [S.settings.region.dong || S.settings.region.gu, S.settings.subject].filter(Boolean).join(' ');
  async function showCards() {
    const cd = await api(`/api/post/${enc}/cards`);
    const box = $('#cn');
    if (!cd.plan) {
      box.innerHTML = `<p class="hint">완성한 글의 요점으로 표지 1장, 요점 3~5장, 마무리 1장의 카드를 만듭니다. 글에 없는 내용은 넣지 않습니다.</p>
        <div class="btns" style="margin-top:0"><button class="b sub" id="cnMake">카드뉴스 내용 만들기</button></div><div id="cnSt"></div>`;
      $('#cnMake').onclick = async () => {
        $('#cnMake').disabled = true;
        const { job } = await api(`/api/post/${enc}/cards`, { ratio: cd.ratio });
        const lp = live('#cnSt', 'cards'); const r = await waitJob(job, lp.update); lp.stop();
        if (!r.ok) { $('#cnSt').innerHTML = engineError(r.engineError); $('#cnMake').disabled = false; return; }
        showCards();

      };
      return;
    }
    const sl = slidesOf(cd.plan);
    const postPhotos = p.slots.some((q) => q.has);
    const bgSet = new Set(cd.bgs || []);
    const bgOf = (k) => `cards/bg-${String(k + 1).padStart(2, '0')}.png`;
    const missing = sl.filter((q, k) => !bgSet.has(bgOf(k))).length;
    box.innerHTML = `<div class="row" style="align-items:end"><div><label>카드 크기</label><div class="chips" id="cnRatio">${['4:5', '1:1', '9:16'].map((r) => `<button type="button" aria-pressed="${cd.ratio === r}" data-r="${r}">${r === '4:5' ? '세로 4:5 (인스타 기본)' : r === '1:1' ? '정사각 1:1' : '스토리 9:16'}</button>`).join('')}</div></div></div>
      <div style="margin:10px 0"><label for="cnStyle">카드 사진</label><select id="cnStyle"><option value="ai">카드마다 글에 맞는 실사 사진 새로 만들기 (추천)</option>${postPhotos ? '<option value="photo">글에 넣은 사진을 차례로 쓰기</option>' : ''}</select></div>
      <p class="hint">카드마다 그 내용에 맞는 실사 사진을 챗지피티로 새로 만들고, 그 위에 글자를 얹습니다. 고정 디자인 틀은 쓰지 않습니다.${missing ? ` 아직 사진이 없는 카드 ${missing}장은 [카드 그리기] 때 만듭니다(장당 1~2분, 크롬 Claude 확장·챗지피티 로그인 필요).` : ' 카드 사진이 모두 준비되어 있습니다.'} 내용을 고친 뒤 [카드 그리기] 를 누르면 그림이 새로 만들어집니다.</p>
      ${cd.warnings && cd.warnings.length ? `<div class="note">${cd.warnings.map(esc).join('<br>')}</div>` : ''}
      <div class="cnlist">${sl.map((q, k) => `<div class="cnrow"><b>${q.type === 'cover' ? '표지' : q.type === 'closing' ? '마무리' : 'POINT ' + q.n}</b>
        ${q.type === 'cover' ? `<input type="text" data-f="tag" data-k="${k}" value="${esc(q.tag)}" placeholder="말머리" aria-label="말머리">` : ''}
        <textarea rows="2" data-f="heading" data-k="${k}" aria-label="제목">${esc(q.heading)}</textarea>
        <textarea rows="2" data-f="${q.type === 'content' ? 'body' : 'sub'}" data-k="${k}" aria-label="설명">${esc(q.type === 'content' ? q.body : q.sub)}</textarea>
        ${q.type === 'closing' ? `<input type="text" data-f="cta" data-k="${k}" value="${esc(q.cta)}" aria-label="안내 문구">` : ''}</div>`).join('')}</div>
      <div class="btns"><button class="b" id="cnDraw">카드 그리기</button>${missing ? KoblProgress.tag('cardphotos', missing) : ''}${bgSet.size ? '<button class="b quiet" id="cnRedo">사진 모두 새로 만들기</button>' : ''}<button class="b quiet" id="cnRe">내용 새로 짜기</button>${cd.files.length ? '<button class="b quiet" id="cnOpen">카드 폴더 열기</button>' : ''}</div><div id="cnSt"></div>
      ${cd.files.length ? `<div class="imgs cnimgs">${cd.files.map((f, k) => `<div class="img"><div class="pic has" style="background-image:url('/files/${enc}/${f}?t=${Date.now()}');aspect-ratio:${cd.ratio === '1:1' ? '1/1' : cd.ratio === '9:16' ? '9/16' : '4/5'};cursor:default"></div><a class="b small sub" style="text-decoration:none;display:inline-flex;justify-content:center" href="/files/${enc}/${f}" download="카드${k + 1}.png">내려받기</a></div>`).join('')}</div>` : ''}`;
    let ratio = cd.ratio;
    const styleSel = box.querySelector('#cnStyle');
    const savedStyle = localStorage.getItem('kobl.cardStyle2'); // 예전 「벨벳·초록」 선택(kobl.cardStyle)은 읽지 않는다
    styleSel.value = savedStyle === 'photo' && postPhotos ? 'photo' : 'ai';
    const cardStyle = () => styleSel.value;
    styleSel.onchange = () => localStorage.setItem('kobl.cardStyle2', styleSel.value);
    box.querySelectorAll('#cnRatio button').forEach((b) => (b.onclick = () => { ratio = b.dataset.r; box.querySelectorAll('#cnRatio button').forEach((x) => x.setAttribute('aria-pressed', x === b)); }));
    const collect = () => {
      const pl = JSON.parse(JSON.stringify(cd.plan));
      box.querySelectorAll('[data-f]').forEach((el) => {
        const k = Number(el.dataset.k);
        const f = el.dataset.f;
        if (k === 0) pl.cover[f] = el.value;
        else if (k <= pl.points.length) pl.points[k - 1][f] = el.value;
        else pl.closing[f] = el.value;
      });
      return pl;
    };
    const draw = async (redo) => {
      $('#cnDraw').disabled = true;
      if ($('#cnRedo')) $('#cnRedo').disabled = true;
      let note = '';
      try {
        const pl = collect();
        const saved = await api(`/api/post/${enc}/cards-plan`, { plan: pl, ratio });
        const all = slidesOf(saved.plan);
        const shots = postPhotos ? (await Promise.all(p.slots.filter((z) => z.has).map((z) => KoblCanvas.loadUrl(`/files/${enc}/${z.file}?t=1`)))).filter(Boolean) : [];
        let bgs = [];
        if (cardStyle() === 'ai') {
          const now = await api(`/api/post/${enc}/cards`);
          if (redo || (now.bgs || []).length < all.length) {
            const { job } = await api(`/api/post/${enc}/cards-photos`, { redo: Boolean(redo) });
            const lp = live('#cnSt', 'cardphotos'); const r = await waitJob(job, lp.update); lp.stop();
            note = r.ok ? (r.message && /못했/.test(r.message) ? r.message : '') : (r.engineError && r.engineError.message) || '사진을 만들지 못했습니다.';
          }
          const have = new Set((await api(`/api/post/${enc}/cards`)).bgs || []);
          bgs = await Promise.all(all.map((q, k) => (have.has(bgOf(k)) ? KoblCanvas.loadUrl(`/files/${enc}/${bgOf(k)}?t=${Date.now()}`) : null)));
          const lack = bgs.map((b, k) => (b ? 0 : k + 1)).filter(Boolean);
          if (lack.length) note += `${note ? ' ' : ''}사진이 없는 ${lack.join('·')}번 카드는 ${shots.length ? '글에 넣은 사진으로' : '무늬 없는 짙은 바탕으로'} 그렸습니다. [카드 그리기] 를 다시 누르면 빠진 장만 다시 만듭니다.`;
        }
        for (const [k, q] of all.entries()) {
          $('#cnSt').innerHTML = progress(`카드 ${k + 1} / ${all.length} 그리는 중`);
          const bg = bgs[k] || (shots.length ? shots[k % shots.length] : null);
          await upload(p.id, `cards/card-${String(k + 1).padStart(2, '0')}.png`, await KoblCanvas.drawCard(q, k, all.length, { ratio: saved.ratio, brand: S.settings.academy, handle: handleOf(), bgImage: bg }));
        }
        toast('카드를 그렸습니다');
        await showCards();
        if (note) $('#cnSt').innerHTML = `<div class="note">${esc(note)}</div>`;
      } catch (e) { $('#cnSt').innerHTML = `<div class="note bad">${esc(e.message)}</div>`; $('#cnDraw').disabled = false; if ($('#cnRedo')) $('#cnRedo').disabled = false; }
    };
    $('#cnDraw').onclick = () => draw(false);
    if ($('#cnRedo')) $('#cnRedo').onclick = () => draw(true);
    $('#cnRe').onclick = async () => {
      $('#cnRe').disabled = true;
      const { job } = await api(`/api/post/${enc}/cards`, { ratio });
      const lp = live('#cnSt', 'cards'); const r = await waitJob(job, lp.update); lp.stop();
      if (!r.ok) { $('#cnSt').innerHTML = engineError(r.engineError); $('#cnRe').disabled = false; return; }
      showCards();
    };
    if ($('#cnOpen')) $('#cnOpen').onclick = () => api('/api/open-folder', { id: p.id });
  }
  showCards();

  // ── 공유 문구: 소제목 게시물, 인스타그램 캡션, 학부모 카카오톡 안내
  async function showShares() {
    const box = $('#sh');
    const sd = await api(`/api/post/${enc}/shares`);
    const copyBtn = (id) => `<button class="b small quiet" data-cpy="${id}">복사</button>`;
    if (!sd.shares) {
      box.innerHTML = `<p class="hint">인스타그램에 올리려면 먼저 이 단추로 설명글을 만듭니다. 다 만들어지면 [인스타에 올리기] 단추가 나옵니다. 이 글을 인스타그램 설명글, 학부모 카카오톡 안내, 한 줄 게시물로 줄여 줍니다. 모두 블로그 글로 돌아오게 안내하고, 글에 없는 내용은 넣지 않습니다.</p>
        <div class="btns" style="margin-top:0"><button class="b sub" id="shMake">공유 문구 만들기</button></div><div id="shSt"></div>`;
      $('#shMake').onclick = async () => {
        $('#shMake').disabled = true;
        const { job } = await api(`/api/post/${enc}/shares`, {});
        const lp = live('#shSt', 'shares'); const r = await waitJob(job, lp.update); lp.stop();
        if (!r.ok) { $('#shSt').innerHTML = engineError(r.engineError); $('#shMake').disabled = false; return; }
        showShares();
      };
      return;
    }
    const s = sd.shares;
    box.innerHTML = `<h3 class="sh3">학부모 카카오톡 안내</h3><textarea id="shK" rows="4">${esc(s.kakao)}</textarea><div class="btns" style="margin-top:6px">${copyBtn('shK')}</div>
      <h3 class="sh3">인스타그램 설명글</h3><textarea id="shI" rows="5">${esc(s.instagram.caption + '\n\n' + s.instagram.hashtags.join(' '))}</textarea><div class="btns" style="margin-top:6px"><button class="b" id="shIg">인스타에 올리기</button>${copyBtn('shI')}</div><div id="shIgSt"></div>
      <h3 class="sh3">한 줄 게시물 (소제목별)</h3>${s.subheads.map((x) => `<div class="field"><div>${esc(x)}</div><button class="b small quiet" data-cpt="${esc(x)}">복사</button></div>`).join('')}
      <div class="btns"><button class="b quiet" id="shRe">새로 만들기</button></div><div id="shSt"></div>`;
    const copyText = async (t) => { try { await navigator.clipboard.writeText(t); toast('복사했습니다'); } catch { toast('복사하지 못했습니다. 글자를 직접 선택해 복사해 주세요'); } };
    box.querySelectorAll('[data-cpy]').forEach((b) => (b.onclick = () => copyText($('#' + b.dataset.cpy).value)));
    box.querySelectorAll('[data-cpt]').forEach((b) => (b.onclick = () => copyText(b.dataset.cpt)));
    // 인스타에 올리기: 설명글을 복사하고, 카드 폴더와 인스타그램 새 게시물 화면을 연다. [공유] 는 원장이 직접 누른다.
    $('#shIg').onclick = async () => {
      let copied = true; // 복사는 새 창을 열기 전에 한다(창이 넘어가면 복사가 막힌다)
      try { await navigator.clipboard.writeText($('#shI').value); } catch { copied = false; }
      window.open('https://www.instagram.com/create/select/', '_blank', 'noopener');
      const cd = await api(`/api/post/${enc}/cards`).catch(() => ({ files: [] }));
      const n = (cd.files || []).length;
      await api('/api/open-folder', { id: p.id, sub: n ? 'cards' : '' });
      $('#shIgSt').innerHTML = `<div class="note"><b>인스타그램에 올리는 순서</b><ol style="margin:6px 0 0 18px;padding:0">
        <li>새 창에서 인스타그램에 로그인합니다. 새 게시물 창이 안 뜨면 왼쪽 <b>＋ 만들기</b>를 누릅니다.</li>
        <li>${n ? `방금 열린 <b>카드 폴더</b>의 카드 ${n}장을 한꺼번에 끌어다 놓습니다(여러 장은 옆으로 넘기는 게시물이 됩니다).` : '카드뉴스가 아직 없습니다. 위 <b>카드뉴스</b>에서 [카드 그리기]를 먼저 하시거나, 방금 열린 그림 폴더에서 올릴 그림을 골라 끌어다 놓습니다.'}</li>
        <li>[다음]을 두 번 누른 뒤 설명 칸에 <b>붙여넣기(맥은 Command+V)</b> 합니다.${copied ? ' 설명글과 해시태그는 이미 복사해 두었습니다.' : ' 복사가 되지 않았으니 [복사]를 먼저 눌러 주세요.'}</li>
        <li>내용을 확인하고 <b>[공유하기]</b>는 직접 누릅니다. 코블마스터는 게시까지 누르지 않습니다.</li></ol></div>`;
    };
    $('#shRe').onclick = async () => {
      $('#shRe').disabled = true;
      const { job } = await api(`/api/post/${enc}/shares`, {});
      const lp = live('#shSt', 'shares'); const r = await waitJob(job, lp.update); lp.stop();
      if (!r.ok) { $('#shSt').innerHTML = engineError(r.engineError); $('#shRe').disabled = false; return; }
      showShares();
    };
  }
  showShares();

  // ── 홈페이지판: 네이버 글과 겹치지 않게 다시 쓰고, AI 검색용 구조화 데이터를 붙인다.
  async function showHomepage() {
    const box = $('#hp');
    const { url } = await api(`/api/post/${enc}/homepage`);
    box.innerHTML = `<p class="hint">학원 홈페이지에 올릴 글을 만듭니다. 네이버 글을 그대로 옮기면 두 글이 중복 문서로 묶여 노출이 떨어지므로, 같은 사실을 다른 문장과 순서로 다시 씁니다. 「자주 묻는 질문」 과 AI 검색이 읽는 구조화 데이터(글·FAQ·학원 정보)가 함께 들어갑니다. 글에 없는 내용은 넣지 않습니다.</p>
      <div class="btns" style="margin-top:0">${url ? '<button class="b sub" id="hpOpen">홈페이지판 열기</button><button class="b quiet" id="hpMake">새로 만들기</button>' : '<button class="b sub" id="hpMake">홈페이지판 만들기</button>'}${KoblProgress.tag('homepage')}</div><div id="hpSt"></div>`;
    if ($('#hpOpen')) $('#hpOpen').onclick = () => window.open(url + '?t=' + Date.now(), '_blank', 'noopener');
    $('#hpMake').onclick = async () => {
      if ($('#md').value !== p.md) return toast('글을 고치셨습니다. 먼저 [저장하고 다시 점검] 을 눌러 주세요');
      $('#hpMake').disabled = true;
      const { job } = await api(`/api/post/${enc}/homepage`, {});
      const lp = live('#hpSt', 'homepage'); const r = await waitJob(job, lp.update); lp.stop();
      if (!r.ok) { $('#hpSt').innerHTML = engineError(r.engineError); $('#hpMake').disabled = false; return; }
      showHomepage();
      window.open(r.url + '?t=' + Date.now(), '_blank', 'noopener');
    };
  }
  showHomepage();
  $('#fin').onclick = async () => {
    if ($('#md').value !== p.md) return toast('글을 고치셨습니다. 먼저 [저장하고 다시 점검] 을 눌러 주세요');
    try {
      const r = await api(`/api/post/${enc}/final`, {});
      window.open(r.url, '_blank', 'noopener');
      go('post', p.id);
    } catch (e) { toast(e.message); }
  };
  $('#folder').onclick = () => api('/api/open-folder', { id: p.id });
};

/* ───── 제목 200선 ───── */
let tf = { cat: '', month: '', status: '' };
VIEWS.titles = async () => {
  const q = new URLSearchParams(Object.entries(tf).filter(([, v]) => v));
  const d = await api('/api/titles?' + q);
  const month = new Date().getMonth() + 1;
  const noSchool = !S.settings.schools.high.length && !S.settings.schools.middle.length;
  main.innerHTML = `<h1>제목 200선</h1>
  <p class="lead">미리 준비된 제목에 관내 학교와 지역 이름을 넣었습니다. 지금 ${d.total}개를 쓸 수 있습니다. 영어 학원 기준으로 만든 제목입니다.</p>
  ${noSchool ? '<div class="note">관내 학교가 비어 있어 학교 이름이 들어가는 제목은 빠져 있습니다. 「정체성」 에서 학교를 적어 주세요.</div>' : ''}
  <div class="card">
    <div class="filters">
      <select id="fc" aria-label="갈래"><option value="">모든 갈래</option>${d.cats.map((c) => `<option ${tf.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <select id="fm" aria-label="발행 시기"><option value="">모든 시기</option><option value="${month}" ${tf.month == month ? 'selected' : ''}>이번 달(${month}월)과 상시</option>${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter((m) => m !== month).map((m) => `<option value="${m}" ${tf.month == m ? 'selected' : ''}>${m}월과 상시</option>`).join('')}</select>
      <select id="fs" aria-label="상태"><option value="">모든 상태</option>${['작성 예정', '작성 중', '발행 완료'].map((x) => `<option ${tf.status === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
    </div>
    ${d.list.length ? `<table><thead><tr><th>제목</th><th>대상</th><th>시기</th><th>상태</th><th></th></tr></thead><tbody>
    ${d.list.map((t, i) => `<tr><td>${esc(t.title)} ${t.needsMaterial ? '<span class="tag need">자료 필요</span>' : ''}<br><span class="hint">${esc(t.cat)} · ${esc(t.sub)}</span></td><td>${esc(t.target)}</td><td>${esc(t.when)}</td>
      <td><select data-st="${i}" aria-label="상태 바꾸기">${['작성 예정', '작성 중', '발행 완료'].map((x) => `<option ${t.status === x ? 'selected' : ''}>${x}</option>`).join('')}</select></td>
      <td class="act"><button class="b small" data-now="${i}">지금 쓰기</button> <button class="b small quiet" data-q="${i}">예약에 담기</button></td></tr>`).join('')}
    </tbody></table>` : '<p class="empty">조건에 맞는 제목이 없습니다. 걸러 보기 조건을 바꿔 보세요.</p>'}
  </div>`;
  const item = (t) => ({ title: t.title, titleId: t.id, topic: t.cat.replace(/^\d+\.\s*/, ''), target: t.target, content: '', extras: [], memo: '', needsMaterial: t.needsMaterial });
  $('#fc').onchange = (e) => { tf.cat = e.target.value; go('titles'); };
  $('#fm').onchange = (e) => { tf.month = e.target.value; go('titles'); };
  $('#fs').onchange = (e) => { tf.status = e.target.value; go('titles'); };
  main.onclick = async (ev) => {
    const now = ev.target.closest('[data-now]');
    const q2 = ev.target.closest('[data-q]');
    if (now) { draftForm = item(d.list[now.dataset.now]); go('write'); }
    if (q2) { await api('/api/queue', { op: 'add', item: item(d.list[q2.dataset.q]) }); toast('예약 주제 목록에 담았습니다'); }
  };
  main.onchange = async (ev) => {
    const st = ev.target.closest('[data-st]');
    if (st) { await api('/api/titles/status', { id: d.list[st.dataset.st].id, status: st.value }); toast('상태를 바꿨습니다'); }
  };
};

/* ───── 전략 ───── */
function mdLite(md) {
  // **굵게** 와 `코드` 를 표시로 바꾼다 (글자는 이미 안전하게 바꾼 뒤라서 표시만 더한다)
  const inl = (s) => s.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/`([^`\n]+)`/g, '<code>$1</code>');
  return esc(md).replace(/^&lt;!--.*--&gt;\n?/, '').split('\n').map((l) => (/^#{2,3} /.test(l) ? `<h3>${inl(l.replace(/^#+ /, ''))}</h3>` : /^\s+[-*] /.test(l) ? `<li class="sub">${inl(l.replace(/^\s+[-*] /, ''))}</li>` : /^[-*] /.test(l) ? `<li>${inl(l.slice(2))}</li>` : l.trim() ? `<p>${inl(l)}</p>` : '')).join('').replace(/(<li(?: class="sub")?>.*?<\/li>)+/g, (m) => `<ul>${m}</ul>`);
}
/* ───── 학교별 페이지 ───── */
VIEWS.schools = async () => {
  const { schools } = await api('/api/school-pages');
  main.innerHTML = `<h1>학교별 페이지</h1>
  <p class="lead">관내 학교마다 「○○ 영어 내신 대비」 홈페이지 글을 만듭니다. 학부모가 검색하거나 AI 검색에 물었을 때 답이 되는 페이지입니다. <b>메모 칸에 적힌 사실로만</b> 쓰고, 메모가 없는 학교는 만들지 않습니다.</p>
  ${schools.length ? '' : '<div class="note">정체성에서 관내 학교를 먼저 적어 주세요.</div>'}
  ${schools.map((x, i) => `<div class="card" data-i="${i}">
    <h2>${esc(x.school)}</h2>
    <label for="sn${i}">이 학교에 대해 아는 사실 <small>교과서·부교재, 시험 문항 수·서술형 비중, 자주 나오는 유형, 출제 경향. 몇 년 몇 학기 시험인지 함께 적어 주세요</small></label>
    <textarea id="sn${i}" rows="5" placeholder="예) 교과서: 고1 YBM(박준언)&#10;2025년 2학기 기말 고1: 26문항, 서술형 2문항 20점, 빈칸추론·대의파악 비중이 큼">${esc(x.note)}</textarea>
    <div class="btns"><button class="b quiet" data-op="save">메모 저장</button><button class="b sub" data-op="make">${x.url ? '다시 만들기' : '페이지 만들기'}</button>${x.url ? '<button class="b quiet" data-op="open">페이지 열기</button>' : ''}${KoblProgress.tag('homepage')}</div><div id="sst${i}"></div></div>`).join('')}`;
  main.onclick = async (ev) => {
    const op = ev.target.dataset.op; if (!op) return;
    const card = ev.target.closest('.card'), x = schools[Number(card.dataset.i)], text = card.querySelector('textarea').value;
    try {
      if (op === 'open') return window.open(x.url, '_blank');
      await api('/api/school-pages/note', { school: x.school, text });
      if (op === 'save') return toast('메모를 저장했습니다');
      if (!text.trim()) return toast('메모 칸에 아는 사실을 먼저 적어 주세요');
      const { job } = await api('/api/school-pages', { school: x.school });
      const lp = live(`#sst${card.dataset.i}`, 'homepage'); const r = await waitJob(job, lp.update); lp.stop();
      if (!r.ok) { $(`#sst${card.dataset.i}`).innerHTML = engineError(r.engineError); return; }
      toast(`${x.school} 페이지를 만들었습니다`); window.open(r.url + '?t=' + Date.now(), '_blank', 'noopener');
      go('schools');
    } catch (e) { toast(e.message); }
  };
};
VIEWS.place = async () => {
  const d = await api('/api/place');
  const I = d.info, L = d.last, n = d.checklist.filter((c) => c.ok).length;
  const box = (id, label, text, limit) => `<div class="pl"><div class="pl-h"><b>${esc(label)}</b> <span class="hint">${text.length}자${limit ? ` / ${limit}` : ''}</span> <button class="b small quiet" data-cp="${id}">복사</button></div><textarea id="${id}" rows="${Math.min(12, Math.max(3, Math.ceil(text.length / 60)))}" readonly>${esc(text)}</textarea></div>`;
  main.innerHTML = `<h1>플레이스</h1>
  <p class="lead">네이버 플레이스와 구글 비즈니스 프로필에 올릴 글을 짓습니다. 네이버는 플레이스 순위 요소로 <b>검색어와의 적합도·인기도·거리·정보의 충실성</b>을 밝히고 있습니다(가중치는 공개하지 않음). 이 화면은 적합도와 정보 충실성을 돕고, 올리기와 리뷰 관리는 원장님이 직접 합니다.</p>
  <div class="card"><h2>점검 <span class="tag ${n === d.checklist.length ? 'done' : 'need'}">${n} / ${d.checklist.length}</span></h2>
    <ul class="steps" style="list-style:none;padding-left:0">${d.checklist.map((c) => `<li>${c.ok ? '✅' : '⬜'} <b>${esc(c.label)}</b> <span class="hint">${esc(c.why)}</span></li>`).join('')}</ul></div>
  <div class="card"><h2>플레이스 정보</h2>
    <label for="pNm">플레이스에 등록된 이름 <small>네이버·구글에 등록한 이름 그대로. 비우면 정체성의 학원 이름(${esc(S.settings.academy || '')})을 씁니다</small></label><input type="text" id="pNm" value="${esc(I.name)}" placeholder="${esc(S.settings.academy || '')}">
    <label for="pF">학원에 대해 확인된 사실 <small>수업 대상·과목·반 구성·수업 방식·상담 방법. 여기 적힌 것만 글에 들어갑니다</small></label>
    <textarea id="pF" rows="6" placeholder="예) 중1~고2 영어 내신·수능 대비&#10;학교별 기출 분석으로 시험 대비, 소수 정원 반&#10;상담은 전화 예약 뒤 방문">${esc(I.facts)}</textarea>
    <label for="pH">수업·상담 시간</label><input type="text" id="pH" value="${esc(I.hours)}" placeholder="예) 평일 14:00~22:00, 토 10:00~18:00">
    <label for="pN">네이버 플레이스 주소 <small>스마트플레이스 «공유» 로 받은 주소</small></label><input type="text" id="pN" value="${esc(I.naverUrl)}" placeholder="https://naver.me/...">
    <label for="pG">구글 비즈니스 프로필 주소 <small>구글 지도 «공유» 로 받은 주소</small></label><input type="text" id="pG" value="${esc(I.googleUrl)}" placeholder="https://maps.app.goo.gl/...">
    <div class="btns"><button class="b quiet" id="pSave">저장</button><button class="b sub" id="pMake">${L ? '다시 짓기' : '플레이스 글 짓기'}</button>${KoblProgress.tag('place')}</div><div id="pSt"></div></div>
  ${L ? `<div class="card"><h2>네이버 플레이스 <span class="hint">${esc(L.date)}</span></h2>
    ${L.warn.length ? `<div class="note bad">${L.warn.map(esc).join('<br>')}</div>` : ''}
    ${box('nK', '대표 키워드 (5개까지)', L.naver.keywords.join(', '), 0)}
    ${box('nI', '상세설명', L.naver.intro, 0)}
    ${box('nD', '찾아오는 길', L.naver.directions, 0)}
    ${L.naver.news.map((x, i) => box('nN' + i, `소식 ${i + 1}: ${x.title}`, x.title + '\n\n' + x.body, 0)).join('')}</div>
  <div class="card"><h2>구글 비즈니스 프로필</h2>
    ${box('gD', '설명', L.google.description, 750)}
    ${L.google.posts.map((x, i) => box('gP' + i, `게시물 ${i + 1}`, x, 1500)).join('')}</div>` : ''}
  <div class="card"><h2>리뷰 답글 초안</h2><p class="hint">받은 리뷰를 붙여 넣으면 답글 두 가지를 씁니다. 리뷰는 저장하지 않습니다. 리뷰를 부탁하거나 보상을 거는 일은 두 곳 모두 규정 위반이라 돕지 않습니다.</p>
    <div class="btns"><label><input type="radio" name="pPf" value="naver" checked> 네이버</label><label><input type="radio" name="pPf" value="google"> 구글</label></div>
    <textarea id="pR" rows="4" placeholder="리뷰 내용을 붙여 넣어 주세요"></textarea>
    <div class="btns"><button class="b sub" id="pReply">답글 쓰기</button></div><div id="pRo"></div></div>
  <div class="card"><h2>홈페이지에 붙일 구조화 데이터</h2><p class="hint">홈페이지 &lt;head&gt; 에 붙이면 구글·AI 검색이 홈페이지와 플레이스를 같은 학원으로 묶습니다. 위 점검에서 비어 있는 값은 넣지 않았습니다. <b>홈페이지에 이미 학원 정보(application/ld+json)가 있으면 새로 붙이지 말고 sameAs 줄만 그쪽에 옮깁니다</b>(학원이 둘로 보이지 않게).</p>
    ${box('pJ', 'JSON-LD', d.jsonLd, 0)}</div>`;
  const form = () => ({ name: $('#pNm').value.trim(), facts: $('#pF').value, hours: $('#pH').value, naverUrl: $('#pN').value.trim(), googleUrl: $('#pG').value.trim() });
  main.onclick = async (ev) => {
    const t = ev.target;
    try {
      if (t.dataset.cp) { try { await navigator.clipboard.writeText($('#' + t.dataset.cp).value); toast('복사했습니다'); } catch { toast('복사하지 못했습니다. 글자를 직접 선택해 복사해 주세요'); } return; }
      if (t.id === 'pSave') { await api('/api/place/info', form()); toast('저장했습니다'); return go('place'); }
      if (t.id === 'pMake') {
        await api('/api/place/info', form());
        if (!form().facts.trim()) return toast('플레이스 정보 칸에 사실을 먼저 적어 주세요');
        t.disabled = true;
        const { job } = await api('/api/place', {});
        const lp = live('#pSt', 'place'); const r = await waitJob(job, lp.update); lp.stop();
        if (!r.ok) { t.disabled = false; $('#pSt').innerHTML = engineError(r.engineError); return; }
        toast('플레이스 글을 지었습니다'); return go('place');
      }
      if (t.id === 'pReply') {
        const review = $('#pR').value.trim();
        if (!review) return toast('리뷰 내용을 붙여 넣어 주세요');
        t.disabled = true;
        const { job } = await api('/api/place/reply', { platform: main.querySelector('input[name=pPf]:checked').value, review });
        const lp = live('#pRo', 'reply'); const r = await waitJob(job, lp.update); lp.stop(); t.disabled = false;
        if (!r.ok) { $('#pRo').innerHTML = engineError(r.engineError); return; }
        $('#pRo').innerHTML = (r.warn.length ? `<div class="note bad">${r.warn.map(esc).join('<br>')}</div>` : '') + r.replies.map((x, i) => box('pRr' + i, `답글 ${i + 1}`, x, 0)).join('');
      }
    } catch (e) { t.disabled = false; toast(e.message); }
  };
};
VIEWS.strategy = async () => {
  const d = await api('/api/strategy');
  const L = await api('/api/learn');
  const P = await api('/api/strategy/place');
  const A = await api('/api/strategy/ai');
  const r = d.ranks, pr = P.ranks;
  const badge = (x, depth = r?.depth) => {
    if (x.failed) return '<span class="tag">읽지 못함</span>';
    if (!x.rank) return `<span class="tag need">${depth}위 밖</span>${x.trend === 'out' ? ` <span class="down">밀려남 (지난번 ${x.before}위)</span>` : ''}`;
    const t = x.trend === 'up' ? `<span class="up">▲ ${x.delta}</span>` : x.trend === 'down' ? `<span class="down">▼ ${-x.delta}</span>` : x.trend === 'in' ? '<span class="up">새로 진입</span>' : '';
    return `<b class="rank">${x.rank}위</b> ${t}`;
  };
  const inTop = r ? r.rows.filter((x) => x.rank).length : 0;
  main.innerHTML = `<h1>전략</h1>
  <p class="lead">관내 학교 이름으로 네이버 블로그를 검색했을 때 우리 블로그가 몇 번째에 나오는지 보고, 순위를 올릴 방법을 세웁니다. 여기서 세운 규칙은 앞으로 쓰는 모든 글에 자동으로 반영됩니다.</p>
  <ol class="flow">
    <li class="${r ? 'ok' : 'now'}"><a href="#r1"><b>순위 확인</b><span>${r ? `${localDay(r.date)} 확인` : '아직'}</span></a></li>
    <li class="${d.text ? 'ok' : r ? 'now' : ''}"><a href="#r2"><b>상승 전략 세우기</b><span>${d.text ? '세웠습니다' : '아직'}</span></a></li>
    <li class="${d.rules ? 'ok' : ''}"><a href="#r3"><b>글에 반영</b><span>${d.rules ? '자동으로 반영 중' : '전략을 세우면 시작'}</span></a></li>
  </ol>
  <div class="card" id="r1"><h2>관내 학교별 블로그 순위</h2>
    <label for="blogUrl">내 블로그 주소</label>
    <div class="with-btn"><input type="text" id="blogUrl" value="${esc(d.blogUrl)}" placeholder="blog.naver.com/아이디"><button class="b" id="chk">${r ? '순위 다시 확인' : '순위 확인'}</button></div><p class="hint" style="margin:0">${KoblProgress.tag('rank')}</p>
    <p class="hint">검색어 ${d.keywords.length}개를 차례로 확인합니다. ${Math.ceil(d.keywords.length * 1.5)}초쯤 걸립니다. 로그인하지 않은 검색 결과의 위에서 30번째까지를 봅니다. 순위는 날마다, 사람마다 조금씩 다르게 보일 수 있습니다.</p>
    <div id="cst"></div>
    ${r ? `<p><b>${r.rows.length}개 검색어 가운데 ${inTop}개</b>에서 30위 안에 보입니다.${r.prevDate ? ` 화살표는 ${localDay(r.prevDate)} 과 견준 것입니다.` : ' 다음에 다시 확인하면 오르내림이 표시됩니다.'}</p>
    <table class="rk"><thead><tr><th>학교</th><th>검색어</th><th>우리 블로그</th><th>지금 1위 글</th><th></th></tr></thead><tbody>
    ${r.rows.map((x) => `<tr><td>${esc(x.school)}</td><td>${esc(x.keyword)}</td><td>${badge(x)}${x.myTitle ? `<br><span class="hint">${esc(x.myTitle)}</span>` : ''}</td><td class="hint">${esc(x.top[0]?.title || '')}</td><td class="act">${x.rank === 1 ? '<span class="tag done">1위</span>' : x.failed ? '' : `<button class="b small" data-top1="${esc(x.keyword)}">1위 만들기</button>${KoblProgress.tag('top1')}`}</td></tr>`).join('')}
    </tbody></table>` : '<p class="empty">아직 확인한 순위가 없습니다. 블로그 주소를 적고 [순위 확인] 을 눌러 주세요.</p>'}
    <details class="more"><summary>검색어 더 넣기</summary><label for="kw">직접 넣는 검색어 <small>쉼표나 줄바꿈으로 나눕니다. 예) 좌동 고등 영어</small></label><textarea id="kw" rows="2">${esc((S.settings.rankKeywords || []).join(', '))}</textarea><div class="btns"><button class="b small sub" id="kwSave">검색어 저장</button></div></details>
  </div>
  <div class="card" id="r0p"><h2>네이버 플레이스 1등하기</h2>
    <p class="hint">동네 검색어로 네이버 플레이스를 찾았을 때 우리 학원이 몇 번째인지 보고, 상위 3곳과 견줘 먼저 채울 것을 알려 드립니다. 광고 자리는 빼고 위에서 50번째까지 봅니다. 보는 사람의 위치에 따라 순위가 다를 수 있고, 1위를 보장하지는 않습니다.</p>
    ${P.hasUrl ? `<div class="btns" style="margin-top:0"><button class="b" id="plChk">${pr ? '플레이스 순위 다시 확인' : '플레이스 순위 확인'}</button><span class="hint">검색어 ${P.keywords.length}개: ${P.keywords.map(esc).join(', ')}</span></div>` : '<div class="note">네이버 플레이스 주소를 먼저 적어 주세요.</div><div class="btns"><button class="b" data-plgo>플레이스 메뉴로 가기</button></div>'}
    <div id="plSt"></div>
    ${pr ? `<p class="hint">${localDay(pr.date)} 확인${pr.prevDate ? ` · 화살표는 ${localDay(pr.prevDate)} 과 견준 것입니다` : ''}</p>
    <table class="rk"><thead><tr><th>검색어</th><th>우리 학원</th><th>지금 상위 3곳</th></tr></thead><tbody>${pr.rows.map((x) => `<tr><td>${esc(x.keyword)}</td><td>${!x.failed && !x.count ? '<span class="tag">검색 결과 없음</span>' : badge(x, pr.depth)}</td><td class="hint">${x.top.map((t) => `${t.rank}. ${esc(t.name)}`).join('<br>')}</td></tr>`).join('')}</tbody></table>
    ${P.todo.length ? `<h3>먼저 할 일 <span class="tag ${P.todo.every((x) => x.ok) ? 'done' : 'need'}">${P.todo.filter((x) => x.ok).length} / ${P.todo.length}</span></h3>
    <ul class="steps" style="list-style:none;padding-left:0">${P.todo.map((x) => `<li>${x.ok ? '✅' : '⬜'} <b>${esc(x.label)}</b> <span class="hint">${esc(x.why)}</span></li>`).join('')}</ul>
    <div class="btns"><button class="b sub" data-plgo>플레이스 글 짓기로 가기</button><button class="b quiet" data-url="https://new.smartplace.naver.com/">스마트플레이스 열기</button></div>` : '<p class="hint">우리 학원의 플레이스 정보를 읽지 못해 할 일을 뽑지 못했습니다. 잠시 뒤에 다시 확인해 주세요.</p>'}` : ''}
    <details class="more"><summary>플레이스 검색어 더 넣기</summary><label for="plKw">직접 넣는 검색어 <small>쉼표나 줄바꿈으로 나눕니다. 7개까지. 예) 좌동 고등 영어학원</small></label><textarea id="plKw" rows="2">${esc((S.settings.placeKeywords || []).join(', '))}</textarea><div class="btns"><button class="b small sub" id="plKwSave">검색어 저장</button></div></details>
  </div>
  <div class="card" id="r0a"><h2>AI 에서 1등하기 <span class="hint">챗지피티 · 제미나이 · 클로드</span></h2>
    <p class="hint">학부모가 AI 에게 동네 학원을 물었을 때 우리 학원이 나오는지 보고, 나오게 하려면 무엇을 채울지 알려 드립니다. AI 의 답은 물을 때마다 달라지므로 한 번의 결과보다 «최근 5번 가운데 몇 번» 을 봅니다. 1등을 보장하지는 않습니다.</p>
    <label for="aiHome">학원 홈페이지 주소</label>
    <div class="with-btn"><input type="text" id="aiHome" value="${esc(A.homepage)}" placeholder="https://"><button class="b" id="aiChk">${A.site ? 'AI 노출 다시 확인' : 'AI 노출 확인'}</button></div>
    <p class="hint">홈페이지를 점검하고 클로드에게 질문 ${A.questions.length}개를 직접 물어봅니다. 1~2분 걸리고 클로드 사용량을 조금 씁니다. 챗지피티와 제미나이는 아래에서 답을 붙여 넣어 기록합니다.</p>
    <div id="aiSt"></div>
    ${A.rows.some((x) => Object.values(x.cells).some(Boolean)) ? `<table><thead><tr><th>질문</th>${Object.values(A.engines).map((n) => `<th>${esc(n)}</th>`).join('')}</tr></thead><tbody>${A.rows.map((x) => `<tr><td>${esc(x.q)}</td>${Object.keys(A.engines).map((e) => { const c = x.cells[e]; return `<td>${c ? `<span class="tag ${c.mentioned ? 'done' : 'need'}">${c.mentioned ? (c.order ? `${c.order}번째로 나옴` : '나옴') : '안 나옴'}</span><br><span class="hint">최근 ${c.n}번 중 ${c.hits}번${c.cited ? ' · 우리 글이 근거' : ''}</span>` : '<span class="hint">아직</span>'}</td>`; }).join('')}</tr>`).join('')}</tbody></table>` : ''}
    ${A.sources.length ? `<h3>AI 가 근거로 삼은 곳</h3><p class="hint">AI 가 우리 동네 학원을 답할 때 읽은 사이트입니다. 우리 학원이 등록되어 있는지, 이름·주소·과목이 맞는지 확인합니다.</p><p>${A.sources.map(([d, n]) => `<span class="tag">${esc(d)} ${n}번</span>`).join(' ')}</p>` : ''}
    ${A.site ? `<h3>홈페이지 점검 <span class="tag ${A.site.items.every((x) => x.ok) ? 'done' : 'need'}">${A.site.items.filter((x) => x.ok).length} / ${A.site.items.length}</span> <span class="hint">${localDay(A.site.date)}</span></h3><ul class="steps" style="list-style:none;padding-left:0">${A.site.items.map((x) => `<li>${x.ok ? '✅' : '⬜'} <b>${esc(x.label)}</b> <span class="hint">${esc(x.why)}</span></li>`).join('')}</ul>
    ${A.site.blogBlocked?.length ? `<div class="note"><b>네이버 블로그 글은 AI 검색에 잘 나오지 않습니다.</b><br>네이버가 blog.naver.com 의 robots.txt 에서 ${A.site.blogBlocked.map(esc).join('·')} 의 수집을 막고 있습니다. 블로그는 네이버 검색용으로 두고, AI 검색용 글은 홈페이지에 올려 주세요.</div>` : ''}` : ''}
    <details class="more" ${A.site ? 'open' : ''}><summary>AI 에서 1등하기 전략</summary><ol class="steps">
      <li><b>홈페이지에 답이 되는 글을 올립니다.</b> 「학교별 페이지」 와 글 보기의 「홈페이지판 만들기」 로 지은 글을 홈페이지에 올립니다. 질문 바로 아래에 답을 먼저 쓰고, 대상 학년·과목·수업 방식을 분명히 적습니다.</li>
      <li><b>어디서나 같은 이름·주소·전화를 씁니다.</b> 홈페이지, 네이버 플레이스, 구글 비즈니스 프로필, 학원 정보 사이트가 서로 다르면 AI 가 다른 학원으로 볼 수 있습니다.</li>
      <li><b>챗지피티:</b> 홈페이지가 OAI-SearchBot 을 막지 않아야 검색 답에 나올 수 있습니다. 학습용 GPTBot 과는 다른 로봇입니다.</li>
      <li><b>제미나이:</b> 구글 검색에 홈페이지가 올라 있어야 하고, Google-Extended 를 막지 않아야 합니다. 구글 서치 콘솔에 사이트맵을 내고, 「플레이스」 메뉴에서 지은 글로 구글 비즈니스 프로필을 채웁니다.</li>
      <li><b>클로드:</b> Claude-SearchBot 과 Claude-User 를 막지 않아야 합니다.</li>
      <li><b>한 달에 한 번 다시 확인합니다.</b> 가짜 후기나 AI 만을 위한 글을 대량으로 올리는 방법은 쓰지 않습니다.</li></ol>
      <div class="btns"><button class="b small sub" data-aigo="schools">학교별 페이지로 가기</button><button class="b small sub" data-aigo="place">플레이스 메뉴로 가기</button></div></details>
    ${A.questions.length ? `<details class="more"><summary>챗지피티·제미나이 답 기록하기</summary>
      <p class="hint">① 질문을 복사합니다 ② AI 를 열어 새 대화(되도록 임시 채팅)에 붙여 넣습니다 ③ 나온 답을 통째로 복사해 아래에 붙이고 기록합니다. 답의 글은 저장하지 않고 우리 학원이 나왔는지와 근거 사이트만 남깁니다.</p>
      <label for="aiQ">질문</label><select id="aiQ">${A.questions.map((q) => `<option>${esc(q)}</option>`).join('')}</select>
      <div class="btns"><button class="b small sub" id="aiCopy">질문 복사</button><button class="b small quiet" data-url="https://chatgpt.com/">챗지피티 열기</button><button class="b small quiet" data-url="https://gemini.google.com/">제미나이 열기</button></div>
      <label for="aiAns">AI 의 답</label><textarea id="aiAns" rows="5" placeholder="답을 통째로 붙여 넣어 주세요"></textarea>
      <div class="btns"><button class="b small" data-airec="chatgpt">챗지피티 답으로 기록</button><button class="b small" data-airec="gemini">제미나이 답으로 기록</button></div></details>` : ''}
  </div>
  <div class="card" id="r1c"><h2>1위 학습 <span class="tag ${L.counts.structured >= 8 ? 'done' : 'need'}">짜임새 ${L.counts.structured}편</span></h2>
    <p class="hint">검색 위쪽 글을 읽을 때마다 탑 3와 급상승 글의 짜임새(도입, 소제목, 문단, 사진 배치, 표, 마무리)를 기록하고, 우리 글과 견줘 규칙을 갱신합니다. 설계도와 규칙은 이후 모든 글과 1위 계획에 자동으로 반영됩니다. 학습은 근거가 쌓일수록 정확해지고, 표본이 적을 때는 「가설」 로만 둡니다.</p>
    <p>읽은 글 <b>${L.counts.samples}편</b> · 짜임새를 잰 글 <b>${L.counts.structured}편</b> · 급상승 글 <b>${L.counts.risers}편</b> · 검색어 ${L.counts.keywords}개 · 실험 ${L.counts.experiments}건(결과 ${L.counts.outcomes}건) · 규칙 ${L.counts.confirmed}개 확인 / ${L.counts.rules}개${L.counts.lastLearnAt ? ` · 마지막 학습 ${localDay(L.counts.lastLearnAt)}` : ''}</p>
    <div class="btns" style="margin-top:0"><button class="b" id="lrn">학습 업데이트</button><span class="hint">검색어 8개의 탑 5와 급상승 글을 읽고 규칙을 갱신합니다.</span>${KoblProgress.tag("learn")}</div><div id="lst"></div>
    <details class="more" open><summary>1위권 글의 설계도 ${L.blueprint.length ? '' : '(표본 부족)'}</summary>${L.blueprint.length ? `<ul class="steps">${L.blueprint.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><p class="hint">탑 3와 급상승 글 ${L.bench.top.n + L.bench.riser.n}편에서 잰 범위입니다. 새 글을 쓸 때마다 이 설계도가 지시문에 들어가고, 글 화면에서 우리 글과 견줍니다.</p>` : '<p class="hint">탑 3와 급상승 글의 짜임새가 4편 이상 쌓이면 설계도가 만들어집니다. [학습 업데이트] 를 눌러 주세요.</p>'}</details>
    <details class="more"><summary>짜임새 비교표 (1~3위 · 급상승 · 4위 이하)</summary><table><thead><tr><th>항목</th><th>1~3위 (${L.bench.top.n})</th><th>급상승 (${L.bench.riser.n})</th><th>4위 이하 (${L.bench.rest.n})</th></tr></thead><tbody>${L.bench.rows.map((r) => `<tr><td>${esc(r.label)}</td>${['top', 'riser', 'rest'].map((g) => `<td>${r[g] == null ? '-' : r.unit === '%' ? Math.round(r[g] * 100) + '%' : r[g] + r.unit}</td>`).join('')}</tr>`).join('')}</tbody></table>${L.bench.insights.length ? `<b>1위권 글이 아래쪽 글과 뚜렷이 다른 점</b><ul class="steps">${L.bench.insights.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="hint">아직 뚜렷한 차이가 없거나 표본이 적습니다.</p>'}</details>
    <details class="more"><summary>급상승 글 ${L.risers.length}편 <span class="hint">최근 30일 안에 올라와 10위 안에 든 글, 지난 확인보다 5계단 이상 오른 글</span></summary>${L.risers.length ? `<table><thead><tr><th>검색어</th><th>순위</th><th>제목</th><th>종류</th><th>짜임새</th></tr></thead><tbody>${L.risers.map((x) => `<tr><td>${esc(x.keyword)}</td><td>${x.rank}위</td><td>${esc(x.title)}</td><td>${x.kind === 'new' ? `신규(${x.age ?? '?'}일 전)` : `상승 +${x.delta}`}</td><td class="hint">${x.chars ?? '-'}자 · 소제목 ${x.sections ?? '-'} · 도입 ${esc(x.introType || '-')} · 마무리 ${esc(x.outroType || '-')}<br>${esc(x.seq || '')}</td></tr>`).join('')}</tbody></table>` : '<p class="hint">아직 없습니다. 순위를 두 번 이상 확인하면 오른 글도 찾아냅니다.</p>'}</details>
    <details class="more"><summary>학습한 규칙 ${L.rules.filter((r) => r.status !== '폐기').length}개</summary>${L.rules.length ? `<table><tbody>${L.rules.map((r) => `<tr><td style="white-space:nowrap"><span class="tag ${r.status === '확인' ? 'done' : r.status === '폐기' ? '' : 'need'}">${r.status}</span></td><td ${r.status === '폐기' ? 'style="text-decoration:line-through;color:var(--sub)"' : ''}>${esc(r.text)}<br><span class="hint">근거 ${r.support}건${r.against ? ` · 어긋남 ${r.against}건` : ''}${r.why ? ` · ${esc(r.why)}` : ''}</span></td></tr>`).join('')}</tbody></table>` : '<p class="hint">아직 규칙이 없습니다. [학습 업데이트] 를 누르면 생깁니다.</p>'}${L.history.length && L.history[0].note ? `<p class="hint">최근 학습: ${esc(L.history[0].note)}</p>` : ''}${L.next.length ? `<b>다음에 시험해 볼 가설</b><ul class="steps">${L.next.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</details>
    <details class="more"><summary>실험 결과 ${L.experiments.length}건 <span class="hint">1위 만들기·글 살리기로 쓴 글이 순위를 올렸는지</span></summary>${L.experiments.length ? `<table><thead><tr><th>글</th><th>검색어</th><th>순위</th><th>상태</th><th></th></tr></thead><tbody>${L.experiments.map((e, i) => `<tr><td>${esc(e.title.slice(0, 40))}</td><td>${esc(e.keyword)}</td><td>${e.startRank > 30 ? '30위 밖' : e.startRank + '위'}${e.outcome ? ` → ${e.outcome.now > 30 ? '30위 밖' : e.outcome.now + '위'}` : e.checks.length ? ` → ${e.checks.at(-1).rank > 30 ? '30위 밖' : e.checks.at(-1).rank + '위'}` : ''}</td><td>${e.outcome ? `<span class="tag ${e.outcome.verdict === '올랐다' ? 'done' : 'need'}">${e.outcome.verdict}</span>` : e.publishedAt ? '지켜보는 중' : '발행 전'}</td><td class="act"><button class="b small quiet" data-pub="${i}">${e.publishedAt ? '발행 취소' : '발행했어요'}</button></td></tr>`).join('')}</tbody></table><p class="hint">발행한 뒤 7일이 지나 순위를 다시 확인하면 결과가 기록되고 학습에 쓰입니다. 순위표에 새 글 제목이 보이면 자동으로 발행한 것으로 봅니다.</p>` : '<p class="hint">아직 없습니다. 「1위 만들기」 로 쓴 글이 여기에 쌓입니다.</p>'}</details></div>
  <div class="card" id="r1b"><h2>학부모가 자주 묻는 말</h2>
    <p class="hint">상담에서 자주 나오는 질문을 한 줄에 하나씩 적어 두세요. 상승 전략과 모든 글의 후킹·질문형 소제목에 이 표현이 살아납니다. 학생 이름·연락처·성적은 적지 마세요(전화번호와 메일 주소는 저장할 때 자동으로 지웁니다).</p>
    <textarea id="voc" rows="5" placeholder="예) 학원 다니는데도 서술형이 왜 이렇게 느릴까요?&#10;단어는 외우는데 시험장에서 기억이 안 난대요">${esc(d.voc)}</textarea>
    <div class="btns"><button class="b sub" id="vocSave">저장</button></div></div>
  <div class="card" id="r2"><h2>상승 전략</h2>
    <p class="hint">순위표, 검색어마다 위에 나온 글의 제목, 우리 블로그의 최근 글 제목을 견줘서 학교별 진단과 다음에 쓸 글을 뽑습니다. 2~3분 걸립니다.</p>
    <div class="btns" style="margin-top:0"><button class="b ${d.text ? 'sub' : ''}" id="ana" ${r ? '' : 'disabled'}>${d.text ? '전략 다시 세우기' : '상승 전략 세우기'}</button>${KoblProgress.tag('strategy')}</div><div id="ast"></div>
    ${d.text ? `<div class="doc">${mdLite(d.text.replace(/## 다음에 쓸 글[\s\S]*?(?=\n## |$)/, '').replace(/## 글 쓸 때 지킬 것[\s\S]*$/, ''))}</div>` : ''}
  </div>
  ${d.suggestions.length ? `<div class="card"><h2>다음에 쓸 글 ${d.suggestions.length}개</h2>
    <p class="hint">전략에서 뽑은 글감입니다. 바로 쓰거나 예약 목록에 담을 수 있습니다.</p>
    ${(() => { const c = { '검색형': 0, '공유형': 0, '실험': 0 }; d.suggestions.forEach((x) => { if (c[x.kind] !== undefined) c[x.kind] += 1; }); return c['검색형'] + c['공유형'] + c['실험'] ? `<p class="hint">글 종류 배분: 검색형 ${c['검색형']} · 공유형 ${c['공유형']} · 실험 ${c['실험']} (권장은 6 : 3 : 1). 점수가 높은 순서이며, 점수는 영향 40% · 적합 30% · 검색 20% · 자원 10% 로 계산했습니다.</p>` : ''; })()}
    <table><thead><tr><th>제목</th><th>대상</th><th>노리는 검색어</th><th></th></tr></thead><tbody>
    ${d.suggestions.map((x, i) => `<tr><td>${esc(x.title)} ${x.needsMaterial ? '<span class="tag need">자료 필요</span>' : ''}${x.kind ? ` <span class="tag">${esc(x.kind)}</span>` : ''}${x.stage ? ` <span class="tag">${esc(x.stage)}</span>` : ''}${x.total ? ` <span class="tag done">${x.total}점</span>` : ''}${x.angle ? `<br><span class="hint">차별점: ${esc(x.angle)}</span>` : ''}</td><td>${esc(x.target)}</td><td>${esc(x.keyword)}</td><td class="act"><button class="b small" data-snow="${i}">지금 쓰기</button> <button class="b small quiet" data-sq="${i}">예약에 담기</button></td></tr>`).join('')}
    </tbody></table></div>` : ''}
  <div class="card" id="r3"><h2>글 쓸 때 지킬 것</h2>
    <p class="hint">아래 규칙은 「지금 쓰기」 와 예약으로 쓰는 모든 글에 자동으로 들어갑니다. 직접 고치거나 덧붙여도 됩니다. 순위를 다시 확인하고 전략을 다시 세우면 새 규칙으로 바뀝니다.</p>
    ${d.text ? `<textarea id="rules" rows="8">${esc(d.rules)}</textarea><div class="btns"><button class="b sub" id="rulesSave">규칙 저장</button></div>` : '<p class="empty">전략을 세우면 여기에 규칙이 생깁니다.</p>'}
  </div>`;
  const item = (x) => ({ title: x.title, titleId: '', topic: x.kind ? `검색 노출 전략 (${x.kind})` : '검색 노출 전략', target: x.target, content: '', extras: [], memo: '', angle: x.angle || '', needsMaterial: x.needsMaterial });
  $('#chk').onclick = async () => {
    try {
      await api('/api/settings', { blogUrl: $('#blogUrl').value.trim() });
      $('#chk').disabled = true;
      const { job } = await api('/api/strategy/check', {});
      const lp = live('#cst', 'rank'); const res = await waitJob(job, lp.update); lp.stop();
      if (!res.ok) { $('#cst').innerHTML = `<div class="note bad">${esc(res.engineError.message)}</div>`; $('#chk').disabled = false; return; }
      toast('순위를 확인했습니다');
      go('strategy');
    } catch (e) { toast(e.message); }
  };
  const goPlaceCard = async () => { await go('strategy'); $('#r0p')?.scrollIntoView(); };
  if ($('#plChk')) $('#plChk').onclick = async () => {
    $('#plChk').disabled = true;
    try {
      const { job } = await api('/api/strategy/place', {});
      const lp = live('#plSt', 'placerank'); const res = await waitJob(job, lp.update); lp.stop();
      if (!res.ok) { $('#plSt').innerHTML = `<div class="note bad">${esc(res.engineError.message)}</div>`; $('#plChk').disabled = false; return; }
      toast('플레이스 순위를 확인했습니다');
      if (view === 'strategy') goPlaceCard();
    } catch (e) { toast(e.message); if ($('#plChk')) $('#plChk').disabled = false; }
  };
  $('#plKwSave').onclick = async () => { await api('/api/settings', { placeKeywords: lines($('#plKw').value) }); toast('검색어를 저장했습니다'); goPlaceCard(); };
  main.querySelectorAll('[data-url]').forEach((b) => (b.onclick = () => window.open(b.dataset.url, '_blank', 'noopener')));
  main.querySelectorAll('[data-plgo]').forEach((b) => (b.onclick = () => go('place')));
  const goAiCard = async () => { await go('strategy'); $('#r0a')?.scrollIntoView(); };
  $('#aiChk').onclick = async () => {
    $('#aiChk').disabled = true;
    try {
      const home = $('#aiHome').value.trim();
      await api('/api/settings', { homepage: home && !/^https?:\/\//i.test(home) ? `https://${home}` : home });
      const { job } = await api('/api/strategy/ai', {});
      const lp = live('#aiSt', 'aiseo'); const res = await waitJob(job, lp.update); lp.stop();
      if (!res.ok) { if (view === 'strategy') { $('#aiSt').innerHTML = engineError(res.engineError); $('#aiChk').disabled = false; } return; }
      toast(`클로드에게 ${res.asked}개를 물어 ${res.good}개의 답을 읽었습니다`);
      if (view === 'strategy') goAiCard();
    } catch (e) { toast(e.message); if ($('#aiChk')) $('#aiChk').disabled = false; }
  };
  main.querySelectorAll('[data-aigo]').forEach((b) => (b.onclick = () => go(b.dataset.aigo)));
  if ($('#aiCopy')) $('#aiCopy').onclick = async () => { try { await navigator.clipboard.writeText($('#aiQ').value); toast('질문을 복사했습니다'); } catch { toast('복사하지 못했습니다. 질문을 직접 적어 주세요'); } };
  main.querySelectorAll('[data-airec]').forEach((b) => (b.onclick = async () => {
    try {
      const res = await api('/api/strategy/ai/record', { engine: b.dataset.airec, q: $('#aiQ').value, answer: $('#aiAns').value });
      if (!res.ok) return toast(res.message);
      toast(res.mentioned ? '기록했습니다. 우리 학원이 나왔습니다' : '기록했습니다. 우리 학원은 나오지 않았습니다');
      goAiCard();
    } catch (e) { toast(e.message); }
  }));
  $('#vocSave').onclick = async () => { const r = await api('/api/voc', { text: $('#voc').value }); $('#voc').value = r.text; toast('저장했습니다. 다음 글부터 반영됩니다'); };
  $('#lrn').onclick = async () => {
    $('#lrn').disabled = true;
    try {
      const { job } = await api('/api/learn/run', { max: 8 });
      const lp = live('#lst', 'learn'); const res = await waitJob(job, lp.update); lp.stop();
      if (!res.ok) { $('#lst').innerHTML = engineError(res.engineError); $('#lrn').disabled = false; return; }
      toast(res.learned ? `학습했습니다 (글 ${res.added}편 읽음, 규칙 ${res.changed}건 반영)` : '글을 읽어 기록했습니다');
      go('strategy');
    } catch (e) { $('#lst').innerHTML = `<div class="note bad">${esc(e.message)}</div>`; $('#lrn').disabled = false; }
  };
  main.querySelectorAll('[data-pub]').forEach((b) => (b.onclick = async () => { const e = L.experiments[b.dataset.pub]; await api('/api/learn/published', { id: e.id, on: !e.publishedAt }); go('strategy'); }));
  main.querySelectorAll('[data-top1]').forEach((b) => (b.onclick = async () => {
    if (writing) return toast('지금 다른 글을 쓰고 있습니다. 끝난 뒤에 눌러 주세요');
    const kw = b.dataset.top1;
    main.querySelectorAll('[data-top1]').forEach((x) => (x.disabled = true));
    $('#cst').scrollIntoView({ block: 'center' });
    writing = { stage: '준비', title: `1위 만들기 「${kw}」`, label: '1위 만들기', home: 'strategy', sel: '#cst', live: live('#cst', 'top1', { nav: true, title: `「${kw}」 1위 만들기`, first: '위쪽 글 살펴보기' }) };
    renderNav();
    let res;
    try {
      const { job } = await api('/api/top1/auto', { keyword: kw });
      res = await waitJob(job, (st) => writing.live.update(st));
    } catch (e) { res = { ok: false, engineError: { message: e.message } }; }
    if (writing && writing.live) writing.live.stop();
    writing = null;
    renderNav();
    if (!res.ok) { if (view === 'strategy') { $('#cst').innerHTML = engineError(res.engineError); main.querySelectorAll('[data-top1]').forEach((x) => (x.disabled = false)); } else toast('글을 만들지 못했습니다. 「전략」 에서 다시 눌러 주세요'); return; }
    if (view === 'strategy') go('post', res.id); else toast('1위를 노리는 글이 완성됐습니다. 「보관함」 에서 열 수 있습니다');
  }));
  $('#kwSave').onclick = async () => { await api('/api/settings', { rankKeywords: lines($('#kw').value) }); toast('검색어를 저장했습니다'); go('strategy'); };
  $('#ana').onclick = async () => {
    $('#ana').disabled = true;
    const { job } = await api('/api/strategy/analyze', {});
    const lp = live('#ast', 'strategy'); const res = await waitJob(job, lp.update); lp.stop();
    if (!res.ok) { $('#ast').innerHTML = engineError(res.engineError); $('#ana').disabled = false; return; }
    toast('전략을 세웠습니다');
    go('strategy');
  };
  if ($('#rulesSave')) $('#rulesSave').onclick = async () => {
    const body = d.text.replace(/(## 글 쓸 때 지킬 것[^\n]*\n)[\s\S]*$/, (m, h) => h + $('#rules').value.trim() + '\n');
    await api('/api/strategy', { text: body });
    toast('규칙을 저장했습니다. 다음 글부터 반영됩니다');
  };
  main.onclick = async (ev) => {
    const now = ev.target.closest('[data-snow]');
    const q = ev.target.closest('[data-sq]');
    if (now) { draftForm = item(d.suggestions[now.dataset.snow]); go('write'); }
    if (q) { await api('/api/queue', { op: 'add', item: item(d.suggestions[q.dataset.sq]) }); toast('예약 주제 목록에 담았습니다'); }
  };
};

/* ───── 글 살리기 ───── */
VIEWS.refresh = async () => {
  const d = await api('/api/refresh/sources');
  main.innerHTML = `<h1>글 살리기</h1>
  <p class="lead">이미 쓴 글을 진단하고, 검색에서 위쪽에 나오는 글과 견줘서, 무엇을 보태고 고칠지 계획을 먼저 보여 드립니다. <b>계획을 승인하시면</b> 그때 새로 씁니다. 원래 말투와 잘된 부분은 지킵니다.</p>
  <ol class="flow">
    <li class="now"><a href="#f1"><b>글 고르기</b><span>보관함·내 블로그·붙여넣기</span></a></li>
    <li><a href="#f1"><b>진단과 계획 확인</b><span>빈틈 표·새 소제목</span></a></li>
    <li><a href="#f1"><b>승인하고 다시 쓰기</b><span>제목·추가 주제 고르기</span></a></li>
  </ol>
  <div class="card" id="f0" hidden><h2>선택한 글</h2><p id="fSel"></p>
    <label for="fKey">노리는 검색어 <small>학부모가 네이버에 치는 말. 이 검색어의 위쪽 글을 살펴봅니다</small></label><input type="text" id="fKey">
    <div class="btns"><button class="b big" id="fGo">진단 시작</button>${KoblProgress.tag("refreshStart")}<button class="b quiet" id="fCancel">취소</button></div><div id="fSt"></div></div>
  <div class="card" id="f1"><h2>보관함의 글</h2>
    ${d.drafts.length ? `<table><thead><tr><th>날짜</th><th>제목</th><th>글자 수</th><th>고칠 곳</th><th></th></tr></thead><tbody>${d.drafts.map((x, i) => `<tr><td style="white-space:nowrap">${esc(x.date)}</td><td>${esc(x.title)}</td><td>${x.chars}자</td><td>${x.issues ? `<span class="tag need">${x.issues}건</span>` : '<span class="tag done">없음</span>'}</td><td class="act"><button class="b small" data-fd="${i}">살리기</button></td></tr>`).join('')}</tbody></table>` : '<p class="empty">보관함에 글이 없습니다.</p>'}</div>
  <div class="card"><h2>내 블로그의 글</h2>
    <p class="hint">${d.blog ? '블로그의 최근 글 20편을 불러와서 고를 수 있습니다. 공개된 글만 읽습니다.' : '「정체성」 의 블로그 주소를 적으면 최근 글을 불러올 수 있습니다.'}</p>
    <div class="btns" style="margin-top:0"><button class="b sub" id="fLoad" ${d.blog ? '' : 'disabled'}>최근 글 불러오기</button></div><div id="fBlog"></div></div>
  <div class="card"><h2>글 붙여넣기</h2>
    <p class="hint">블로그 글을 직접 복사해 붙여 넣어도 됩니다 (불러오기가 안 될 때).</p>
    <label for="fTitle">제목</label><input type="text" id="fTitle"><label for="fText">본문</label><textarea id="fText" rows="6"></textarea>
    <div class="btns"><button class="b sub" id="fPaste">이 글 살리기</button></div></div>`;
  let pending = null;
  const choose = async (src, label) => {
    pending = src;
    $('#fSel').textContent = label;
    const g = await api('/api/refresh/guess?title=' + encodeURIComponent(label));
    $('#fKey').value = g.keyword;
    $('#f0').hidden = false;
    $('#f0').scrollIntoView({ block: 'center' });
  };
  main.querySelectorAll('[data-fd]').forEach((b) => (b.onclick = () => { const x = d.drafts[b.dataset.fd]; choose({ kind: 'draft', id: x.id }, x.title); }));
  $('#fCancel').onclick = () => { pending = null; $('#f0').hidden = true; };
  $('#fLoad').onclick = async () => {
    try {
      $('#fBlog').innerHTML = progress('블로그 글 목록을 읽고 있습니다');
      const l = await api('/api/refresh/blog-list');
      $('#fBlog').innerHTML = `<table><tbody>${l.list.map((x, i) => `<tr><td>${esc(x.title)}<br><span class="hint">${esc(x.date.slice(0, 16))}</span></td><td class="act"><button class="b small" data-fb="${i}">살리기</button></td></tr>`).join('')}</tbody></table>`;
      $('#fBlog').querySelectorAll('[data-fb]').forEach((b) => (b.onclick = () => { const x = l.list[b.dataset.fb]; choose({ kind: 'blog', link: x.link, title: x.title, date: x.date }, x.title); }));
    } catch (e) { $('#fBlog').innerHTML = `<div class="note bad">${esc(e.message)}</div>`; }
  };
  $('#fPaste').onclick = () => {
    const text = $('#fText').value.trim();
    if (text.length < 200) return toast('글 전체를 붙여 넣어 주세요');
    choose({ kind: 'paste', text, title: $('#fTitle').value.trim() }, $('#fTitle').value.trim() || text.split('\n')[0].slice(0, 40));
  };
  $('#fGo').onclick = async () => {
    $('#fGo').disabled = true;
    try {
      const { job } = await api('/api/refresh/start', { ...pending, keyword: $('#fKey').value.trim() });
      const lp = live('#fSt', 'refreshStart'); const r = await waitJob(job, lp.update); lp.stop();
      if (!r.ok) { $('#fSt').innerHTML = engineError(r.engineError); $('#fGo').disabled = false; return; }
      go('refreshPlan', r.sid);
    } catch (e) { $('#fSt').innerHTML = `<div class="note bad">${esc(e.message)}</div>`; $('#fGo').disabled = false; }
  };
};

VIEWS.refreshPlan = async (sid) => {
  const s = await api('/api/refresh/' + sid);
  const a = s.audit;
  const pl = s.plan;
  const comps = s.comp.results;
  const avg = (k) => { const v = comps.filter((c) => c.fetched).map((c) => c[k]); return v.length ? Math.round(v.reduce((x, y) => x + y, 0) / v.length) : null; };
  main.innerHTML = `<h1>글 살리기: ${esc(s.old.title)}</h1>
  <p class="lead">${esc(s.old.source)}에서 가져온 글입니다. 노리는 검색어는 「${esc(s.keyword)}」 입니다. 아래 계획을 확인하고 맨 아래에서 승인하면 새로 씁니다. <a href="#" id="fBack">다른 글 고르기</a></p>
  <ol class="flow">
    <li class="ok"><a href="#p1"><b>글 고르기</b><span>끝났습니다</span></a></li>
    <li class="now"><a href="#p1"><b>진단과 계획 확인</b><span>지금 단계</span></a></li>
    <li><a href="#p5"><b>승인하고 다시 쓰기</b><span>맨 아래</span></a></li>
  </ol>
  <div class="card" id="p1"><h2>현재 글 진단</h2>
    <table><tbody><tr><th>글자 수</th><td>${a.chars}자</td><th>소제목</th><td>${a.headings ?? '알 수 없음'}개</td><th>질문형</th><td>${a.qHeads}개</td></tr>
    <tr><th>사진</th><td>${a.photos}장</td><th>표</th><td>${a.tables ? '있음' : '없음'}</td><th>날짜 표기</th><td>${a.dated ? '있음' : '없음'}</td></tr></tbody></table>
    ${a.issues.length ? `<ul class="lint">${a.issues.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="hint">큰 문제는 보이지 않습니다.</p>'}</div>
  <div class="card"><h2>검색 위쪽 글과 비교</h2>
    ${comps.length ? `<table class="rk"><thead><tr><th>순위</th><th>제목</th><th>글자 수</th><th>사진</th><th>표</th><th>질문 줄</th></tr></thead><tbody>
      <tr><td><b>우리 글</b></td><td>${esc(s.old.title)}</td><td>${a.chars}자</td><td>${a.photos}장</td><td>${a.tables ? '있음' : '없음'}</td><td>${a.qHeads}개</td></tr>
      ${comps.map((c) => `<tr><td>${c.rank}위</td><td>${esc(c.title)}</td>${c.fetched ? `<td>${c.chars}자</td><td>${c.images}장</td><td>${c.tables ? '있음' : '없음'}</td><td>${c.questions}개</td>` : '<td colspan="4" class="hint">본문을 읽지 못해 제목만 참고했습니다</td>'}</tr>`).join('')}</tbody></table>
      ${avg('chars') ? `<p class="hint">위쪽 글의 평균은 ${avg('chars')}자, 사진 ${avg('images')}장입니다. 위쪽 글은 구조만 참고하고 문장은 가져오지 않습니다.</p>` : ''}` : '<p class="empty">검색 결과를 읽지 못해 비교하지 못했습니다. 잠시 뒤에 다시 시도해 보세요.</p>'}</div>
  <div class="card" id="p3"><h2>빈틈 표 <span class="hint">위쪽 글이 다루는데 우리 글에 없거나 부족한 주제</span></h2>
    ${pl.gaps.length ? `<table><thead><tr><th>넣기</th><th>주제</th><th>우리 글</th><th>위쪽 글</th><th>우선순위</th></tr></thead><tbody>
      ${pl.gaps.map((g, i) => `<tr><td><input type="checkbox" data-gap="${i}" ${g.ours !== '있음' && g.priority !== '낮음' ? 'checked' : ''} aria-label="${esc(g.topic)} 넣기" style="width:20px;height:20px"></td><td>${esc(g.topic)}</td><td><span class="tag ${g.ours === '있음' ? 'done' : 'need'}">${g.ours}</span></td><td>${g.comp}편</td><td><span class="tag ${g.priority === '높음' ? 'need' : ''}">${g.priority}</span></td></tr>`).join('')}</tbody></table>` : '<p class="empty">뚜렷한 빈틈이 없습니다.</p>'}</div>
  <div class="card"><h2>개선 계획</h2>
    <div class="row"><div><b>잘된 점 (지킵니다)</b><ul class="steps">${pl.strengths.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div><div><b>약한 점</b><ul class="steps">${pl.weaknesses.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div></div>
    <b>바로 고칠 것</b><ul class="steps">${pl.quick.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    <b>새 소제목 구성 (목표 ${pl.targetChars}자)</b>
    <table><tbody>${pl.outline.map((o) => `<tr><td style="white-space:nowrap"><span class="tag ${o.mark === '새로' ? 'need' : o.mark === '유지' ? 'done' : ''}">${o.mark}</span></td><td>${esc(o.heading)}${o.note ? `<br><span class="hint">${esc(o.note)}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>
  <div class="card" id="p5"><h2>승인하고 다시 쓰기</h2>
    <label>제목 <small>하나를 고르거나 직접 적습니다</small></label>
    <div class="chips" id="pTitles">${pl.titles.map((x, i) => `<button type="button" aria-pressed="${i === 0}" data-t="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    <input type="text" id="pTitle" value="${esc(pl.titles[0])}" style="margin-top:8px">
    <label for="pAngle">이 글만의 차별점</label><input type="text" id="pAngle" value="${esc(pl.angle)}">
    <label for="pMemo">새로 알게 된 사실·최신 자료 <small>시험 범위, 일정, 수치 등. 여기 적은 것만 새 사실로 씁니다</small></label>
    <textarea id="pMemo" rows="4" placeholder="비워 두면 원문에 있던 사실과 일반적인 안내만 씁니다. 지난 수치는 「확인필요」 로 표시됩니다."></textarea>
    <div class="note">새로 쓴 글은 <b>보관함에 새 글로 저장</b>됩니다. 네이버에서는 기존 글을 열어 제목과 본문을 바꾸면 글 주소와 댓글이 그대로 이어집니다.</div>
    <div class="btns"><button class="b big" id="pGo">승인하고 새로 쓰기</button>${KoblProgress.tag("write")}</div><div id="pSt"></div></div>`;
  $('#fBack').onclick = (e) => { e.preventDefault(); go('refresh'); };
  main.querySelectorAll('#pTitles button').forEach((b) => (b.onclick = () => { main.querySelectorAll('#pTitles button').forEach((x) => x.setAttribute('aria-pressed', x === b)); $('#pTitle').value = b.dataset.t; }));
  $('#pGo').onclick = async () => {
    if (writing) return toast('지금 다른 글을 쓰고 있습니다. 끝난 뒤에 눌러 주세요');
    $('#pGo').disabled = true;
    const topics = [...main.querySelectorAll('[data-gap]:checked')].map((c) => pl.gaps[c.dataset.gap].topic);
    writing = { stage: '준비', title: $('#pTitle').value, label: '글 살리기 쓰는 중', home: 'refreshPlan', sel: '#pSt', live: live('#pSt', 'write', { nav: true, first: '초안' }) };
    renderNav();
    let r;
    try {
      const { job } = await api(`/api/refresh/${sid}/write`, { title: $('#pTitle').value.trim(), angle: $('#pAngle').value.trim(), memo: $('#pMemo').value.trim(), topics });
      r = await waitJob(job, (st) => writing.live.update(st));
    } catch (e) { r = { ok: false, engineError: { message: e.message } }; }
    if (writing && writing.live) writing.live.stop();
    writing = null;
    renderNav();
    if (!r.ok) { if (view === 'refreshPlan') { $('#pSt').innerHTML = engineError(r.engineError); $('#pGo').disabled = false; } return; }
    if (view === 'refreshPlan') go('post', r.id); else toast('글이 완성됐습니다. 「보관함」 에서 열 수 있습니다');
  };
};

/* ───── 버전 기록 ───── */
$('#histBtn').addEventListener('click', () => go('history'));
VIEWS.history = async () => {
  const H = await fetch('history.json').then((r) => r.json());
  main.innerHTML = `<h1>버전 기록</h1><p class="hint">지금 쓰는 판은 <b>v${esc(S.version)}</b> 입니다. 판마다 바뀐 점을 새것부터 적었습니다.</p>
    ${H.map((h) => `<div class="card"><h2>v${esc(h.ver)} <span class="hint">${esc(h.date)}</span>${h.ver === S.version ? ' <span class="tag done">지금 판</span>' : ''}</h2><ul>${h.items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>`).join('')}`;
};

/* ───── 사용법 (튜토리얼) ───── */
let guideTab = 'start';
VIEWS.guide = async (openId) => {
  const [M, prog] = await Promise.all([fetch('manual.json').then((r) => r.json()), api('/api/guide-progress')]);
  if (openId) guideTab = 'features';
  const done = M.quick.filter((q) => prog[q.key]).length;
  const next = M.quick.find((q) => !prog[q.key]);
  const tabs = [['start', '처음 따라 하기'], ['routine', '한 주 사용법'], ['features', '기능별 설명'], ['faq', '자주 묻는 질문'], ['words', '용어']];
  const goBtn = (g, label) => (g ? `<button class="b small sub" data-go="${g}">${esc(label || '이 화면으로 가기')}</button>` : '');
  const body = {
    start: () => `<div class="card"><h2>처음 따라 하기 <span class="tag ${done === M.quick.length ? 'done' : 'need'}">${done} / ${M.quick.length}</span></h2>
      <div class="bar2"><i style="width:${Math.round((done / M.quick.length) * 100)}%"></i></div>
      <p class="hint">위에서부터 차례로 하면 첫 글을 발행하고 예약까지 켤 수 있습니다. 한 일은 자동으로 체크됩니다${next ? `. 지금 할 일은 <b>「${esc(next.title)}」</b> 입니다` : '. 모두 마쳤습니다'}.</p>
      <ol class="gsteps">${M.quick.map((q, i) => `<li class="${prog[q.key] ? 'ok' : q === next ? 'now' : ''}"><div class="gnum">${prog[q.key] ? '✓' : i + 1}</div><div><b>${esc(q.title)}</b> <span class="hint">${esc(q.time)}</span><p>${esc(q.body)}</p>${q.key === 'publish' && !prog.publish ? '<button class="b small quiet" id="gPub">발행했어요</button>' : goBtn(q.go, q.goLabel)}</div></li>`).join('')}</ol></div>
      <div class="card"><h2>꼭 알아 둘 세 가지</h2><div class="row">${M.principles.map((x) => `<div><b>${esc(x.head)}</b><p class="hint" style="font-size:15px">${esc(x.body)}</p></div>`).join('')}</div></div>`,
    routine: () => `<div class="card"><h2>한 주 사용법</h2><p>${esc(M.routine.intro)}</p>
      <div class="gdays">${M.routine.days.map((d) => `<div class="gday"><span class="tag">${esc(d.day)}</span><b>${esc(d.title)}</b><ol class="steps">${d.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></div>`).join('')}</div></div>
      <div class="card"><h2>효율을 높이는 요령</h2><ul class="steps">${M.routine.tips.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`,
    features: () => `<div class="card"><label for="gq">기능 찾기</label><input type="text" id="gq" placeholder="예) 사진, 예약, 순위, 카드뉴스">
      <div class="chips" style="margin-top:10px">${M.features.map((f) => `<button type="button" data-jump="${f.id}">${esc(f.title.replace(/\s*\(.*\)$/, ''))}</button>`).join('')}</div></div>
      ${M.features.map((f) => `<details class="card gfeat" id="g-${f.id}" data-text="${esc((f.title + ' ' + f.summary + ' ' + f.steps.join(' ') + ' ' + f.tips.join(' ')).toLowerCase())}" ${openId === f.id ? 'open' : ''}>
        <summary><h2 style="display:inline">${esc(f.title)}</h2><p class="hint" style="font-size:15px;margin:6px 0 0">${esc(f.summary)}</p></summary>
        <p><span class="tag">언제 쓰나요</span> ${esc(f.when)}</p>
        <b>사용 방법</b><ol class="steps">${f.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
        ${f.tips.length ? `<b>요령</b><ul class="steps">${f.tips.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        ${f.cautions.length ? `<div class="note"><b>주의</b><ul class="steps" style="margin-bottom:0">${f.cautions.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
        <div class="btns">${goBtn(f.go, `「${f.menu}」 열기`)}</div></details>`).join('')}`,
    faq: () => `<div class="card"><h2>자주 묻는 질문</h2>${M.faq.map((x) => `<details class="more"><summary>${esc(x.q)}</summary><p>${esc(x.a)}</p></details>`).join('')}</div>`,
    words: () => `<div class="card"><h2>용어</h2><table><tbody>${M.glossary.map((x) => `<tr><th style="white-space:nowrap;font-size:15px;color:var(--ink)">${esc(x.term)}</th><td>${esc(x.def)}</td></tr>`).join('')}</tbody></table></div>`,
  };
  main.innerHTML = `<h1>사용법</h1><p class="lead">${esc(M.tagline)} 처음이라면 「처음 따라 하기」 를 위에서부터 차례로 해 보세요.</p>
    <div class="chips gtabs" role="tablist">${tabs.map(([k, n]) => `<button type="button" role="tab" aria-pressed="${guideTab === k}" data-tab="${k}">${n}</button>`).join('')}</div>
    <div id="gbody" style="margin-top:16px">${body[guideTab]()}</div>`;
  main.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { guideTab = b.dataset.tab; go('guide'); }));
  main.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => go(b.dataset.go)));
  main.querySelectorAll('[data-jump]').forEach((b) => (b.onclick = () => { const el = $('#g-' + b.dataset.jump); el.open = true; el.scrollIntoView({ block: 'start' }); }));
  if ($('#gPub')) $('#gPub').onclick = async () => { await api('/api/settings', { guidePublished: true }); go('guide'); };
  if ($('#gq')) $('#gq').oninput = (e) => { const q = e.target.value.trim().toLowerCase(); main.querySelectorAll('.gfeat').forEach((el) => { el.hidden = Boolean(q) && !el.dataset.text.includes(q); }); };
  if (openId && $('#g-' + openId)) $('#g-' + openId).scrollIntoView({ block: 'start' });
};

/* ───── 1위 만들기 ───── */
VIEWS.top1 = async (sid) => {
  const s = await api('/api/top1/' + sid);
  const b = s.brief;
  const comps = s.comp.results;
  main.innerHTML = `<h1>1위 만들기: 「${esc(s.keyword)}」</h1>
  <p class="lead">지금 우리 블로그는 ${s.rank ? `<b>${s.rank}위</b>` : '<b>30위 밖</b>'}입니다. 위쪽 글을 살펴보고 이 검색어를 겨냥한 글 계획을 세웠습니다. 순위는 약속할 수 없지만, 위쪽 글보다 모자라지 않게 쓰도록 맞췄습니다. <a href="#" id="tBack">순위표로 돌아가기</a></p>
  ${s.myUrl ? `<div class="note">이 검색어에는 이미 우리 글 「${esc(s.myTitle)}」 이 걸려 있습니다. 새 글을 쓰는 것보다 <b>그 글을 살리는 편이 더 빠를 수 있습니다.</b> <button class="b small sub" id="tRefresh">걸려 있는 글 살리기</button></div>` : ''}
  <div class="card"><h2>지금 위쪽에 있는 글</h2>
    ${comps.length ? `<table class="rk"><thead><tr><th>순위</th><th>제목</th><th>글자 수</th><th>사진</th><th>표</th></tr></thead><tbody>${comps.map((c) => `<tr><td>${c.rank}위</td><td>${esc(c.title)}</td>${c.fetched ? `<td>${c.chars}자</td><td>${c.images}장</td><td>${c.tables ? '있음' : '없음'}</td>` : '<td colspan="3" class="hint">본문을 읽지 못했습니다</td>'}</tr>`).join('')}</tbody></table>` : '<p class="empty">검색 결과를 읽지 못했습니다.</p>'}
    ${b.why.length ? `<b>위쪽 글이 위에 있는 이유</b><ul class="steps">${b.why.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>
  <div class="card"><h2>이렇게 씁니다</h2>
    <p>목표 분량 <b>${b.targetChars}자</b>, 사진 <b>${b.photos}장</b>, 표 1개 이상. 제목 앞쪽과 첫 문단에 검색어를 둡니다.</p>
    <table><tbody>${b.outline.map((o, i) => `<tr><td style="white-space:nowrap">${i + 1}</td><td>${esc(o.heading)}${o.note ? `<br><span class="hint">${esc(o.note)}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>
  <div class="card" id="t5"><h2>확인하고 글 쓰기</h2>
    <label>제목</label><div class="chips" id="tTitles">${b.titles.map((x, i) => `<button type="button" aria-pressed="${i === 0}" data-t="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    <input type="text" id="tTitle" value="${esc(b.titles[0])}" style="margin-top:8px">
    <label for="tAngle">이 글만의 차별점</label><input type="text" id="tAngle" value="${esc(b.angle)}">
    ${b.need.length ? `<div class="note"><b>이 자료가 있으면 글이 훨씬 강해집니다.</b> 있는 것만 아래 칸에 붙여 넣으세요.<ul class="steps" style="margin-bottom:0">${b.need.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
    <label for="tMemo">메모·근거 자료 <small>시험 메모, 일정, 실제 지도 방식 등. 여기 적은 사실만 글에 씁니다</small></label>
    <textarea id="tMemo" rows="5" placeholder="비워 두면 지어내지 않고 일반적인 안내로 쓰며, 필요한 자리는 「확인필요」 로 남깁니다."></textarea>
    <div class="btns"><button class="b big" id="tGo">1위를 노리는 글 쓰기</button>${KoblProgress.tag("write")}</div><div id="tSt"></div></div>`;
  $('#tBack').onclick = (e) => { e.preventDefault(); go('strategy'); };
  if ($('#tRefresh')) $('#tRefresh').onclick = async () => {
    $('#tRefresh').disabled = true;
    const { job } = await api('/api/refresh/start', { kind: 'blog', link: s.myUrl, title: s.myTitle, keyword: s.keyword });
    const lp = live('#tSt', 'refreshStart'); const r = await waitJob(job, lp.update); lp.stop();
    if (!r.ok) { $('#tSt').innerHTML = engineError(r.engineError); $('#tRefresh').disabled = false; $('#tSt').scrollIntoView(); return; }
    go('refreshPlan', r.sid);
  };
  main.querySelectorAll('#tTitles button').forEach((x) => (x.onclick = () => { main.querySelectorAll('#tTitles button').forEach((y) => y.setAttribute('aria-pressed', y === x)); $('#tTitle').value = x.dataset.t; }));
  $('#tGo').onclick = async () => {
    if (writing) return toast('지금 다른 글을 쓰고 있습니다. 끝난 뒤에 눌러 주세요');
    $('#tGo').disabled = true;
    writing = { stage: '준비', title: $('#tTitle').value, label: '1위 글 쓰는 중', home: 'top1', sel: '#tSt', live: live('#tSt', 'write', { nav: true, first: '초안' }) };
    renderNav();
    let r;
    try {
      const { job } = await api(`/api/top1/${sid}/write`, { title: $('#tTitle').value.trim(), angle: $('#tAngle').value.trim(), memo: $('#tMemo').value.trim() });
      r = await waitJob(job, (st) => writing.live.update(st));
    } catch (e) { r = { ok: false, engineError: { message: e.message } }; }
    if (writing && writing.live) writing.live.stop();
    writing = null;
    renderNav();
    if (!r.ok) { if (view === 'top1') { $('#tSt').innerHTML = engineError(r.engineError); $('#tGo').disabled = false; } return; }
    if (view === 'top1') go('post', r.id); else toast('글이 완성됐습니다. 「보관함」 에서 열 수 있습니다');
  };
};

/* ───── 예약 ───── */
VIEWS.schedule = async () => {
  const d = await api('/api/queue');
  const sc = d.schedule;
  const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  main.innerHTML = `<h1>예약</h1>
  <p class="lead">정한 요일과 시각에 주제 목록 맨 위의 글을 미리 써 두고 알려 드립니다. 이 컴퓨터가 켜져 있어야 하고, 코블마스터 창은 닫아 두어도 됩니다. 사진과 완성본은 글을 확인한 뒤 직접 마무리합니다.</p>
  <div class="card"><h2>언제 쓸까요 ${sc.on ? '<span class="tag done">켜짐</span>' : '<span class="tag">꺼짐</span>'}</h2>
    <label>요일</label><div class="chips days" data-chips="days" data-multi="1">${DAYS.map((n, i) => `<button type="button" aria-pressed="${sc.days.includes(i)}" data-val="${i}">${n}</button>`).join('')}</div>
    <label for="time">시각</label><input type="time" id="time" value="${esc(sc.time)}" style="max-width:160px">
    <div class="btns"><button class="b" id="on">${sc.on ? '이 시간으로 다시 예약' : '예약 켜기'}</button>${sc.on ? '<button class="b quiet" id="off">예약 끄기</button>' : ''}<button class="b sub" id="run">지금 한 번 돌려 보기</button>${KoblProgress.tag('schedule')}</div><div id="sst"></div>
  </div>
  <div class="card"><h2>주제 목록 ${d.queue.length}개</h2>
    <p class="hint">위에서부터 차례로 씁니다. 「자료 필요」 주제는 메모에 자료를 넣어야 쓰고, 비어 있으면 건너뜁니다. 「제목 200선」 이나 「지금 쓰기」 에서 담을 수 있습니다.</p>
    ${d.queue.length ? `<ul class="queue">${d.queue.map((q, i) => `<li><div class="qt"><span>${i + 1}. ${esc(q.title || q.topic)} ${q.needsMaterial ? `<span class="tag need">자료 필요${String(q.memo || '').trim() ? ' · 자료 있음' : ''}</span>` : ''}</span>
      <span style="white-space:nowrap"><button class="b small quiet" data-mv="${i}" data-dir="-1" aria-label="위로" ${i ? '' : 'disabled'}>위로</button> <button class="b small quiet" data-mv="${i}" data-dir="1" aria-label="아래로" ${i < d.queue.length - 1 ? '' : 'disabled'}>아래로</button> <button class="b small quiet" data-rm="${i}">빼기</button></span></div>
      <label for="m${i}" class="hint" style="margin:8px 0 4px">메모·근거 자료</label><textarea id="m${i}" rows="2" data-memo="${i}">${esc(q.memo || '')}</textarea></li>`).join('')}</ul>` : '<p class="empty">주제 목록이 비어 있습니다. 「제목 200선」 에서 [예약에 담기] 를 눌러 보세요.</p>'}
  </div>`;
  const days = () => [...main.querySelectorAll('.days [aria-pressed=true]')].map((b) => Number(b.dataset.val));
  main.querySelectorAll('.days button').forEach((b) => (b.onclick = () => b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true')));
  const set = async (on) => {
    if (on && !days().length) return toast('요일을 하나 이상 골라 주세요');
    const r = await api('/api/schedule', { days: days(), time: $('#time').value, on });
    toast(r.message);
    go('schedule');
  };
  $('#on').onclick = () => set(true);
  if ($('#off')) $('#off').onclick = () => set(false);
  $('#run').onclick = async () => {
    const { job } = await api('/api/schedule/run', {});
    const lp = live('#sst', 'schedule'); const r = await waitJob(job, lp.update); lp.stop();
    if (r.done) return go('post', r.id);
    const why = { exists: '오늘 글이 이미 있어서 새로 쓰지 않았습니다.', empty: '주제 목록이 비어 있습니다.', needsMaterial: '목록의 주제가 모두 「자료 필요」 인데 메모가 비어 있습니다.', login: '클로드 로그인이 필요합니다. 「준비 점검」 을 확인해 주세요.', missing: '클로드코드가 설치되어 있지 않습니다. 「준비 점검」 을 확인해 주세요.', limit: '클로드 사용 한도에 도달했습니다.' };
    $('#sst').innerHTML = `<div class="note">${why[r.reason] || '글을 쓰지 못했습니다. 기록 파일을 확인해 주세요.'}</div>`;
  };
  main.onclick = async (ev) => {
    const mv = ev.target.closest('[data-mv]');
    const rm = ev.target.closest('[data-rm]');
    if (mv) { await api('/api/queue', { op: 'move', index: Number(mv.dataset.mv), dir: Number(mv.dataset.dir) }); go('schedule'); }
    if (rm) { await api('/api/queue', { op: 'remove', index: Number(rm.dataset.rm) }); go('schedule'); }
  };
  main.querySelectorAll('[data-memo]').forEach((t) => (t.onchange = async () => { await api('/api/queue', { op: 'update', index: Number(t.dataset.memo), patch: { memo: t.value } }); toast('메모를 저장했습니다'); }));
};

/* ───── 보관함 ───── */
/* ───── 그림 모음: 모든 글의 사진을 한곳에서 찾아 다시 쓴다 ───── */
const libUrl = (x, f) => `/files/${encodeURIComponent(x.id)}/${f}`;
const libFind = (list, q) => {
  const words = q.toLowerCase().split(/[\s,]+/).filter(Boolean);
  if (!words.length) return list;
  return list
    .map((x) => { const hay = `${x.title} ${x.caption} ${x.heading} ${x.prompt}`.toLowerCase(); return [x, words.filter((w) => hay.includes(w)).length]; })
    .filter(([, n]) => n)
    .sort((a, b) => b[1] - a[1])
    .map(([x]) => x);
};
const libGrid = (list, pick) => list.length ? `<div class="imgs">${list.map((x, i) => `<div class="img">
  <img class="pic has" loading="lazy" alt="${esc(x.caption)}" src="${libUrl(x, x.thumb)}" style="object-fit:cover;width:100%">
  <div class="cap">${esc(x.caption)}</div><div class="hint">${esc(x.date)} · ${esc(x.title)}</div>
  ${x.prompt ? `<div class="prompt">${esc(x.prompt)}</div>` : ''}
  <div class="mk">${pick ? `<button class="b small" data-pickimg="${i}">이 그림 넣기</button>` : `<button class="b small sub" data-openpost="${i}">글 열기</button>`}${x.prompt ? `<button class="b small quiet" data-copyp="${i}">프롬프트 복사</button>` : ''}</div>
</div>`).join('')}</div>` : '<p class="empty">찾는 그림이 없습니다. 다른 낱말로 찾아보세요.</p>';
const libCopy = async (x) => { try { await navigator.clipboard.writeText(x.prompt); toast('프롬프트를 복사했습니다. 비슷한 그림을 새로 만들 때 붙여 넣으세요'); } catch { toast('복사하지 못했습니다'); } };
VIEWS.library = async () => {
  const { list } = await api('/api/library');
  main.innerHTML = `<h1>그림 모음</h1><p class="lead">지금까지 글에 넣은 사진 ${list.length}장을 한곳에 모았습니다. 낱말로 찾아서 프롬프트를 복사해 비슷한 그림을 새로 만들거나, 글 화면의 [그림 모음에서] 로 다른 글에 다시 넣습니다. 사진은 원래 글 폴더에 그대로 있습니다.</p>
  <div class="card"><input type="text" id="libQ" placeholder="찾을 낱말 (예: 교실, 교재, desk)" style="width:100%"><div id="libG" style="margin-top:12px"></div></div>`;
  let shown = list;
  const draw = () => { shown = libFind(list, $('#libQ').value); $('#libG').innerHTML = libGrid(shown); };
  $('#libQ').oninput = draw; draw();
  main.onclick = (ev) => {
    const o = ev.target.closest('[data-openpost]'); if (o) return go('post', shown[o.dataset.openpost].id);
    const c = ev.target.closest('[data-copyp]'); if (c) libCopy(shown[c.dataset.copyp]);
  };
};

VIEWS.archive = async () => {
  const d = await api('/api/posts');
  main.innerHTML = `<h1>보관함</h1><p class="lead">지금까지 쓴 글입니다. 눌러서 고치고 완성본을 다시 만들 수 있습니다.</p>
  <div class="card">${d.list.length ? `<table><thead><tr><th>날짜</th><th>제목</th><th>상태</th><th></th></tr></thead><tbody>${d.list.map((p, i) => `<tr><td style="white-space:nowrap">${esc(p.date)}</td><td>${esc(p.title || p.id)}</td><td><span class="tag ${p.status === '완성' ? 'done' : p.status === '초안' ? 'need' : ''}">${p.status}</span>${p.checks ? ' <span class="tag need">확인필요</span>' : ''}</td><td class="act"><button class="b small sub" data-open="${i}">열기</button></td></tr>`).join('')}</tbody></table>` : '<p class="empty">아직 쓴 글이 없습니다. 「지금 쓰기」 에서 첫 글을 써 보세요.</p>'}</div>`;
  main.onclick = (ev) => { const b = ev.target.closest('[data-open]'); if (b) go('post', d.list[b.dataset.open].id); };
};

(async () => {
  S = await api('/api/state');
  // 클로드 연결 상태를 알 때까지 잠깐 기다린 뒤, 해야 할 첫 화면으로 간다.
  for (let i = 0; i < 40 && !S.engine; i += 1) {
    if (!i) { main.innerHTML = '<h1>코블마스터를 준비하고 있습니다</h1><div id="boot"></div>'; var bootLp = live('#boot', 'check'); }
    await new Promise((r) => setTimeout(r, 1500));
    S = await api('/api/state');
  }
  if (typeof bootLp !== 'undefined') bootLp.stop();
  const ready = S.engine && S.engine.installed && S.engine.loggedIn;
  go(!ready ? 'setup' : S.identityReady ? 'write' : 'identity');
  const poll = setInterval(async () => {
    if (S.engine) return clearInterval(poll);
    S = await api('/api/state');
    renderNav();
  }, 3000);
})();

$('#quitBtn').onclick = quit;
let upd = null;
fetch('/api/update/check').then((r) => r.json()).then((u) => {
  upd = u;
  const b = $('#updateBtn');
  b.textContent = u.changed.length ? `새 판 v${u.available} 있음` : `최신 v${u.current}`;
  b.classList.toggle('new', u.changed.length > 0);
}).catch(() => {});
$('#updateBtn').onclick = async () => {
  if (upd && !upd.changed.length) return toast(`최신 판(v${upd.current})입니다`);
  const list = upd ? `\n\n현재 v${upd.current} → 새 판 v${upd.available}\n바뀐 파일 ${upd.changed.length}개:\n${upd.changed.slice(0, 12).join('\n')}${upd.changed.length > 12 ? '\n…' : ''}` : '';
  if (!confirm(`새 판을 채택할까요? 글과 설정은 그대로 둡니다.${list}`)) return;
  try {
    const r = await fetch('/api/update', { method: 'POST', body: '{}' }); const j = await r.json();
    if (!r.ok || !j.ok) { toast(j.error || '업데이트하지 못했습니다'); return; }
    toast('업데이트했습니다. 잠시 뒤 새 화면으로 바뀝니다');
    setTimeout(() => location.reload(), 6000);
  } catch (e) { toast('업데이트 중 연결이 끊겼습니다. 잠시 뒤 새로고침해 주세요'); }
};
// 화면이 열려 있는 동안 서버에 알린다. 화면을 닫으면 신호가 끊겨 서버가 몇 분 안에 스스로 꺼진다.
setInterval(() => { fetch('/api/ping', { method: 'POST', body: '{}' }).catch(() => {}); }, 30000);
