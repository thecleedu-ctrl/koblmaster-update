/* 진행 표시: 단계 다이어그램 + 진행 막대 + 경과 시간. 30초가 넘는 작업에 모두 쓴다.
   클로드가 글을 쓰는 동안은 안쪽 진행률을 알 수 없으므로, 단계마다 걸리는 보통 시간을 기준으로
   막대가 조금씩 차오르게 하고, 경과 시간이 1초마다 올라가서 멈춘 것이 아님을 보여 준다. */
var KoblProgress = (function () {
  var S = function (label, test, sec) { return { label: label, test: test, sec: sec }; };
  var nOf = function (stage) { var m = String(stage || '').match(/(\d+)\s*\/\s*(\d+)(?!.*\d+\s*\/\s*\d+)/); return m ? Number(m[2]) : 0; };
  var iOf = function (stage) { var m = String(stage || '').match(/(\d+)\s*\/\s*(\d+)(?!.*\d+\s*\/\s*\d+)/); return m ? Number(m[1]) : 0; };
  var WRITE = [S('초안 쓰기', /초안/, 130), S('근거 확인', /근거/, 60), S('문체 다듬기', /문체/, 55), S('점검', /점검/, 5)];
  var one = function (title, label, sec) { return { title: title, steps: [S(label, /./, sec)] }; };
  var FLOWS = {
    write: { title: '글을 쓰고 있습니다', steps: WRITE },
    top1: { title: '1위 만들기', steps: [S('위쪽 글 읽기', /위쪽 글|살펴보기/, 25), S('1위 계획', /계획/, 100), S('초안 쓰기', /초안/, 160), S('근거 확인', /근거/, 80), S('문체 다듬기', /문체/, 80), S('점검', /점검/, 5)] },
    refreshStart: { title: '글 진단과 개선 계획', steps: [S('글 읽기', /글 읽기|블로그 글/, 8), S('현재 글 진단', /진단/, 4), S('위쪽 글 읽기', /위쪽 글/, 28), S('계획 세우기', /계획/, 140)] },
    strategy: { title: '상승 전략을 세우고 있습니다', steps: [S('내 글 읽기', /읽기/, 8), S('전략 세우기', /전략/, 142)] },
    rank: { title: '순위를 확인하고 있습니다', steps: [S('순위 읽기', /^\s*\d+\s*\/\s*\d+/, 55), S('위쪽 글 구조 읽기', /짜임새|구조/, 95)] },
    placerank: { title: '플레이스 순위를 확인하고 있습니다', steps: [S('순위 읽기', /^\s*\d+\s*\/\s*\d+/, 10), S('상위 3곳과 견주기', /견주기/, 10)] },
    aiseo: { title: 'AI 검색 노출을 확인하고 있습니다', steps: [S('홈페이지 살펴보기', /홈페이지/, 5), S('클로드에게 물어보기', /물어보기/, 75)] },
    learn: { title: '1위 학습', steps: [S('위쪽 글 읽기', /짜임새|구조|읽기/, 240), S('규칙 학습', /학습/, 60)] },
    photos: { title: '사진을 만들고 있습니다', steps: [S('주문 문장', /주문 문장/, 40), { label: '사진 만들기', test: /사진/, sec: function (st) { return 90 * (nOf(st) || 4); } }] },
    crawl: { title: '말투를 뽑고 있습니다', steps: [S('블로그 읽기', /블로그 읽기/, 20), S('말투 뽑기', /말투/, 70)] },
    install: { title: '클로드코드를 설치하고 있습니다', steps: [S('내려받기', /내려받/, 60), S('설치', /설치/, 60)] },
    check: one('클로드 연결을 확인하고 있습니다', '연결 확인', 40),
    prompts: one('사진 주문 문장을 만들고 있습니다', '문장 만들기', 60),
    cards: one('카드 내용을 짜고 있습니다', '내용 짜기', 60),
    cardphotos: { title: '카드 사진을 만들고 있습니다', steps: [{ label: '사진 만들기', test: /사진/, sec: function (st) { return 90 * (nOf(st) || 6); } }] },
    shares: one('공유 문구를 짜고 있습니다', '문구 짜기', 60),
    homepage: one('홈페이지 글로 다시 쓰고 있습니다', '다시 쓰기', 120),
    schedule: one('예약 글을 쓰고 있습니다', '글 쓰기', 240),
    place: one('플레이스 글을 짓고 있습니다', '글 짓기', 120),
    reply: one('답글 초안을 쓰고 있습니다', '답글 쓰기', 40),
  };

  // 예상 소요 시간: 단계별 보통 시간의 합에서 앞뒤로 여유를 둔다. 120초 이상이면 「미리 알려야 하는 긴 작업」이다.
  function estimate(flow, count) {
    var F = FLOWS[flow] || FLOWS.write;
    var total = 0;
    F.steps.forEach(function (s) { total += typeof s.sec === 'function' ? s.sec(count ? ' ' + 1 + ' / ' + count : '') : s.sec; });
    var lo = Math.max(1, Math.round(total * 0.8 / 60));
    var hi = Math.max(lo, Math.ceil(total * 1.2 / 60));
    return { lo: lo, hi: hi, total: total, long: total >= 120, text: lo === hi ? '약 ' + lo + '분' : '약 ' + lo + '~' + hi + '분' };
  }
  function tag(flow, count) {
    var e = estimate(flow, count);
    return e.long ? '<span class="eta" title="시작하면 진행 막대로 단계와 남은 시간을 보여 드립니다">⏱ ' + e.text + ' 걸립니다</span>' : '';
  }

  function fmt(sec) {
    sec = Math.max(0, Math.round(sec));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m ? m + '분 ' + (s < 10 ? '0' : '') + s + '초' : s + '초';
  }
  var secOf = function (step, stage) { return typeof step.sec === 'function' ? step.sec(stage) : step.sec; };

  // st = { startedAt, idx, idxAt }  (호출할 때마다 idx 를 앞으로만 옮긴다)
  function calc(flow, stage, st, now) {
    now = now || Date.now();
    var F = FLOWS[flow] || FLOWS.write;
    var found = -1;
    for (var i = 0; i < F.steps.length; i += 1) if (F.steps[i].test.test(String(stage || ''))) { found = i; break; }
    if (found > st.idx) { st.idx = found; st.idxAt = now; }
    var cur = F.steps[st.idx];
    var t = (now - st.idxAt) / 1000;
    var curSec = secOf(cur, stage);
    var timeFrac = Math.min(0.92, 1 - Math.exp(-t / (curSec * 0.6)));
    var n = nOf(stage), k = iOf(stage);
    var frac = n ? Math.min(0.97, (k - 1 + timeFrac) / n) : timeFrac;
    var total = 0, done = 0;
    F.steps.forEach(function (s, j) {
      var sec = secOf(s, stage);
      total += sec;
      if (j < st.idx) done += sec;
    });
    done += frac * curSec;
    var pct = Math.max(3, Math.min(97, Math.round((done / total) * 100)));
    var elapsed = (now - st.startedAt) / 1000;
    return { pct: pct, idx: st.idx, steps: F.steps, label: cur.label, elapsed: elapsed, remaining: Math.max(0, total - done), total: total, over: elapsed > total * 1.15, title: F.title };
  }

  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  function html(flow, out, stage, opts) {
    opts = opts || {};
    var est = estimate(flow, opts.count);
    var single = out.steps.length === 1;
    var dots = single ? '' : '<ol class="prog-steps">' + out.steps.map(function (s, j) {
      var cls = j < out.idx ? 'done' : j === out.idx ? 'now' : 'todo';
      return '<li class="' + cls + '"><span class="dot">' + (j < out.idx ? '✓' : j + 1) + '</span><span class="lbl">' + esc(s.label) + '</span></li>';
    }).join('') + '</ol>';
    var eta = out.over ? '예상보다 조금 더 걸리고 있습니다. 멈춘 것이 아니라 계속 진행 중입니다' : '남은 시간 약 ' + (out.remaining < 60 ? '1분 안팎' : Math.ceil(out.remaining / 60) + '분');
    var detail = stage && stage !== '준비 중' ? '지금: ' + esc(stage) : '시작하는 중입니다';
    return '<div class="prog" role="status">'
      + (est.long ? '<div class="prog-est">⏱ 예상 소요 시간 ' + est.text + '</div>' : '')
      + '<div class="prog-head"><span class="spin"></span><b>' + esc(opts.title || out.title) + '</b><span class="prog-pct">' + out.pct + '%</span></div>'
      + '<div class="prog-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + out.pct + '"><i style="width:' + out.pct + '%"></i></div>'
      + dots
      + '<div class="prog-info"><span>' + detail + '</span><span>경과 ' + fmt(out.elapsed) + ' · ' + eta + '</span></div>'
      + '<p class="prog-hint">' + esc(opts.hint || '다른 메뉴를 보셔도 계속 진행됩니다. 이 창을 닫지 마세요.') + '</p></div>';
  }
  return { FLOWS: FLOWS, calc: calc, html: html, fmt: fmt, estimate: estimate, tag: tag };
})();
