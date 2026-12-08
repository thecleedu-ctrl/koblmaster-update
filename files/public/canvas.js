// 그림 줄이기와 글자 이미지 그리기. 서버에는 이미지 부품이 없어서 화면이 맡는다.
const KoblCanvas = (() => {
  const toBlob = (c, type, q) => new Promise((r) => c.toBlob(r, type, q));
  async function load(file) {
    if (window.createImageBitmap) {
      try { return await createImageBitmap(file); } catch (e) { /* 아래 방식으로 */ }
    }
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = () => rej(new Error('그림 파일을 읽지 못했습니다.'));
      img.src = URL.createObjectURL(file);
    });
  }
  async function resizeToJpeg(file, width = 1200, quality = 0.84) {
    const img = await load(file);
    const w = Math.min(width, img.width);
    const h = Math.round((img.height * w) / img.width);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
    x.drawImage(img, 0, 0, w, h);
    return toBlob(c, 'image/jpeg', quality);
  }
  function wrap(x, text, maxW) {
    const lines = [];
    for (const para of String(text).split('\n')) {
      let cur = '';
      for (const word of para.split(' ')) {
        const t = cur ? cur + ' ' + word : word;
        if (x.measureText(t).width <= maxW) { cur = t; continue; }
        if (cur) lines.push(cur);
        cur = '';
        let w = word;
        while (x.measureText(w).width > maxW) {
          let i = w.length - 1;
          while (i > 1 && x.measureText(w.slice(0, i)).width > maxW) i -= 1;
          lines.push(w.slice(0, i)); w = w.slice(i);
        }
        cur = w;
      }
      if (cur) lines.push(cur);
    }
    return lines;
  }
  const SERIF = '"Nanum Myeongjo","AppleMyungjo","Batang",serif';
  const SANS = '-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif';
  // 대표 이미지 글자는 네이버 블로그 기본서체(나눔고딕, se-nanumgothic)로 쓴다(원장 지시 2026-12-08). 글꼴 파일은 public/fonts 에 함께 둔다(OFL)
  const NAVER = '"KoblNanum","NanumGothic","Nanum Gothic",sans-serif';
  // 글자 이미지 디자인(원장 지시 2026-12-06): 캐릭터·이모티콘·벨벳 없이, 글 내용에 맞춘 차분한 색과 큰 제목으로 그린다.
  // 주제는 글 이름·제목에 든 말로 고르고, 같은 주제 안에서도 글마다 바탕(짙은 색 둘 · 한지 다섯)과 색이 달라진다.
  // 한 글의 대표 이미지·소제목 띠·요약 카드는 같은 바탕을 쓴다.
  const TOPICS = [
    { key: 'exam', re: /시험|고사|내신|기출|서술형|중간|기말|동형|대비/g, label: '내신 대비',
      dark: [['#10263f', '#1b3c61', '#e8b04a'], ['#1d2440', '#2e3866', '#f0c36a']], ink: '#14263c', accent: '#b0322a' },
    { key: 'grammar', re: /문법|어법|구문|시제|관계사|부정사|분사|동명사/g, label: '문법',
      dark: [['#15392f', '#21544a', '#86d3b2'], ['#1e3a2a', '#2f5a40', '#d9c27a']], ink: '#173a30', accent: '#9a3b2c' },
    { key: 'reading', re: /독해|수능|모의고사|학평|지문|빈칸|순서|요지/g, label: '독해',
      dark: [['#20252c', '#343d48', '#f08a64'], ['#2a2420', '#463b33', '#e3b77a']], ink: '#26292e', accent: '#a8452a' },
    { key: 'voca', re: /단어|어휘|숙어/g, label: '어휘',
      dark: [['#30233c', '#4a3760', '#e7a8c0'], ['#3a2330', '#5a3448', '#efc28c']], ink: '#352640', accent: '#9c3550' },
    { key: 'season', re: /방학|특강|모집|개강|설명회|이벤트/g, label: '특강 안내',
      dark: [['#0f474c', '#1a646b', '#f2c45a'], ['#173e5c', '#245a80', '#f4b27a']], ink: '#123f45', accent: '#b6402c' },
    { key: 'guide', re: /학부모|상담|진학|진로|고교|입시|공부법|습관|학습법/g, label: '학습 안내',
      dark: [['#2b2a33', '#45434f', '#e6b98a'], ['#28343a', '#3e5058', '#cfe0a8']], ink: '#2a261f', accent: '#a5462b' },
  ];
  const BASE = { key: 'base', label: '영어 학습', dark: [['#1b3d33', '#27574a', '#f2cb5e'], ['#22303f', '#33475c', '#9fd3c7']], ink: '#1d3a31', accent: '#a83a2a' };
  // 한지 바탕 다섯 빛깔: 백지 · 치자 · 쪽 · 쑥 · 홍화
  const HANJI = [['백지', '#f4efe3'], ['치자', '#f1e4bd'], ['쪽', '#e1e8e6'], ['쑥', '#e4e6d1'], ['홍화', '#f2e0d8']];
  function topicOf(text) {
    const s = String(text || '').normalize('NFC').replace(/[-_]/g, ' ');
    let best = BASE, most = 0;
    for (const t of TOPICS) { const n = (s.match(t.re) || []).length; if (n > most) { best = t; most = n; } }
    return best;
  }
  const hash = (t) => [...String(t)].reduce((h, ch) => (Math.imul(h, 31) + ch.codePointAt(0)) >>> 0, 7);
  // 고전 유럽풍 종이 두 가지(원장 지시 2026-12-06 «고전적인 유럽풍·이오니아식·도리아식»): 대리석 · 양피지
  const CLASSIC = [['대리석', '#f1eee8'], ['양피지', '#eee0c0']];
  // 그림 바탕(원장 지시 2026-12-06): 수묵담채 · 번짐 수채 · 민화 · 공필화. 지브리풍 수채 하늘은 원장 지시로 뺐다.
  const PAINTED = [['수묵담채', '#f2ede1'], ['번짐 수채', '#fbf8f1'], ['민화', '#eedfba'], ['공필화', '#e8dcc2'], ['어반스케치', '#faf7f0']]; // 어반스케치: 원장 지시 2026-12-06 // 공필화: 원장 지시 2026-12-06 «중국 공필화 느낌» // 민화: 원장 지시 2026-12-06 «한국 민화 느낌»
  // 르네상스·신화(원장 지시 2026-12-06 «미켈란젤로와 신화풍»): 실제 작품을 베끼지 않고 프레스코 벽과 그리스 도기의 느낌만 낸다.
  const EPIC = [['프레스코', '#e8dac0'], ['신화', '#c4683a'], ['로코코', '#f7ebe6']]; // 로코코: 원장 지시 2026-12-06
  // 여러 소재 바탕(원장 지시 2026-12-06 «한지로 고정하지 말고 상황에 맞게»)
  const MATERIAL = [['크라프트지', '#c9a678'], ['캔버스', '#ebe5d8'], ['칠판', '#2d463c'], ['모눈 노트', '#fbfaf4'], ['나무결', '#c99a68'], ['파스텔', '#f6eef2']]; // 파스텔: 원장 지시 2026-12-06
  const VARIANTS = 2 + HANJI.length + CLASSIC.length + PAINTED.length + EPIC.length + MATERIAL.length;
  // 'exam:3' 같은 열쇠를 실제 색으로 푼다. 0·1 은 짙은 바탕, 2~6 은 한지.
  const LAYOUTS = 4; // 0 왼쪽 정렬 · 1 가운데 액자 · 2 옆 띠 · 3 신전(양옆 기둥)
  function lookOfKey(key) {
    const [k, v, l, f] = String(key || '').split(':');
    const t = TOPICS.find((x) => x.key === k) || BASE;
    const i = Math.abs(Number(v) || 0) % VARIANTS;
    let layout = Math.abs(Number(l) || 0) % LAYOUTS;
    if (i >= 2 + HANJI.length + CLASSIC.length && layout === 2) layout = 0; // 풍경 그림은 아래쪽이 그림이라 제목을 아래에 두지 않는다
    if (i >= 2 && i < 2 + HANJI.length + CLASSIC.length && i >= 2 + HANJI.length) layout = 3; // 대리석·양피지는 늘 신전 배치
    else if (i >= 2 && i < 2 + HANJI.length + CLASSIC.length + PAINTED.length && layout === 3) layout = 1; // 한지·동양화·스케치에는 기둥을 세우지 않는다(프레스코·신화는 세운다)
    const font = Number(f) === 1 ? SERIF : SANS;
    const E0 = 2 + HANJI.length + CLASSIC.length + PAINTED.length, M0 = E0 + EPIC.length;
    if (i >= M0) {
      const [name, paper] = MATERIAL[i - M0];
      if (layout === 3) layout = 1;
      if (name === '파스텔') return { key: t.key, label: t.label, bg: paper, bg2: paper, accent: '#c95f86', ink: '#3a3450', sub: 'rgba(58,52,80,.68)', light: true, material: name, layout, font };
      if (name === '칠판') return { key: t.key, label: t.label, bg: paper, bg2: '#22392f', accent: '#f3d36b', ink: '#f6f3ea', sub: 'rgba(246,243,234,.7)', light: false, material: name, layout, font };
      if (name === '나무결') return { key: t.key, label: t.label, bg: paper, bg2: '#b98a58', accent: '#7a2e1c', ink: '#24170d', sub: 'rgba(36,23,13,.72)', light: true, material: name, layout, font };
      if (name === '크라프트지') return { key: t.key, label: t.label, bg: paper, bg2: '#bf9a6a', accent: '#8f2f22', ink: '#2a1d12', sub: 'rgba(42,29,18,.72)', light: true, material: name, layout, font };
      return { key: t.key, label: t.label, bg: paper, bg2: paper, accent: t.accent, ink: t.ink, sub: rgba(t.ink, 0.62), light: true, material: name, layout, font };
    }
    if (i >= E0) {
      const [name, paper] = EPIC[i - E0];
      if (layout === 2) layout = 1;
      if (name === '로코코') return { key: t.key, label: t.label, bg: paper, bg2: '#eaf3ee', accent: '#b0893d', ink: '#4a3442', sub: 'rgba(74,52,66,.7)', light: true, epic: name, layout: 1, font: SERIF };
      if (name === '신화') return { key: t.key, label: t.label, bg: paper, bg2: '#b25a30', accent: '#f4dfae', ink: '#1a110b', sub: 'rgba(26,17,11,.75)', light: true, epic: name, layout, font };
      return { key: t.key, label: t.label, bg: paper, bg2: paper, accent: '#a5672a', ink: '#2a2118', sub: 'rgba(42,33,24,.7)', light: true, epic: name, layout, font };
    }
    if (i < 2) { const [bg, bg2, accent] = t.dark[i]; return { key: t.key, label: t.label, bg, bg2, accent, ink: '#ffffff', sub: 'rgba(255,255,255,.72)', light: false, layout, font }; }
    if (i >= 2 + HANJI.length + CLASSIC.length) {
      const [name, paper] = PAINTED[i - 2 - HANJI.length - CLASSIC.length];
      if (name === '공필화') return { key: t.key, label: t.label, bg: paper, bg2: paper, accent: '#9e3b32', ink: '#2b2520', sub: 'rgba(43,37,32,.66)', light: true, painted: name, layout, font };
      if (name === '민화') return { key: t.key, label: t.label, bg: paper, bg2: paper, accent: '#b5302a', ink: '#2a1f16', sub: 'rgba(42,31,22,.68)', light: true, painted: name, layout, font };
      if (name === '어반스케치') return { key: t.key, label: t.label, bg: paper, bg2: paper, accent: '#c05a3c', ink: '#262422', sub: 'rgba(38,36,34,.68)', light: true, painted: name, layout, font };
      if (name === '수묵담채') return { key: t.key, label: t.label, bg: paper, bg2: paper, accent: '#a2412f', ink: '#1f1f1d', sub: 'rgba(31,31,29,.66)', light: true, painted: name, layout, font };
      return { key: t.key, label: t.label, bg: paper, bg2: paper, accent: t.accent, ink: '#24303a', sub: 'rgba(36,48,58,.68)', light: true, painted: name, layout, font };
    }
    if (i >= 2 + HANJI.length) {
      const [name, paper] = CLASSIC[i - 2 - HANJI.length];
      return { key: t.key, label: t.label, bg: paper, bg2: paper, accent: '#9a7330', ink: t.ink, sub: rgba(t.ink, 0.62), light: true, classic: name, layout, font };
    }
    const [paperName, paper] = HANJI[i - 2];
    return { key: t.key, label: t.label, bg: paper, bg2: paper, accent: t.accent, ink: t.ink, sub: rgba(t.ink, 0.62), light: true, hanji: paperName, layout, font };
  }
  // 글을 저장할 때마다 새로 뽑는다(원장 지시 2026-12-06 «고정하지 말고 랜덤으로»). 주제 색 갈래는 글 내용으로, 바탕·배치는 무작위.
  // 내용에 맞는 화풍(원장 지시 2026-12-06 «내용에 따라 최적화»): 글 주제마다 어울리는 화풍 몇 가지 안에서만 무작위로 고른다.
  // 글 이름에 특별한 낱말(신화·전통·도시·산 등)이 있으면 그 화풍을 먼저 쓴다.
  const FIT = {
    exam: ['짙은색', '칠판', '모눈 노트', '대리석', '양피지', '수묵담채', '한지'],
    grammar: ['칠판', '모눈 노트', '양피지', '공필화', '프레스코', '캔버스', '짙은색'],
    reading: ['수묵담채', '번짐 수채', '양피지', '프레스코', '어반스케치', '캔버스'],
    voca: ['번짐 수채', '공필화', '민화', '크라프트지', '모눈 노트', '파스텔', '로코코', '한지'],
    season: ['번짐 수채', '어반스케치', '민화', '신화', '크라프트지', '나무결', '파스텔', '로코코'],
    guide: ['어반스케치', '수묵담채', '크라프트지', '캔버스', '나무결', '대리석', '파스텔'],
    base: ['짙은색', '크라프트지', '캔버스', '번짐 수채', '수묵담채', '어반스케치', '양피지', '모눈 노트', '파스텔'],
  };
  const CUES = [
    [/신화|그리스|로마|올림포스|영웅|별자리/, ['신화', '프레스코']],
    [/르네상스|미켈란젤로|명화|미술|예술|유럽|서양/, ['프레스코', '대리석', '양피지']],
    [/전통|설날|추석|한국|한복|민속/, ['민화', '한지']],
    [/중국|한자|고사성어|사자성어/, ['공필화', '한지']],
    [/도시|여행|동네 산책|거리 풍경|캠퍼스/, ['어반스케치']], // 동네 이름은 거의 모든 글 이름에 있어 낱말로 쓰지 않는다
    [/설경|눈 내리|고요|명상|산수화/, ['수묵담채']],
    [/봄|꽃|새학기|입학/, ['공필화', '번짐 수채']],
    [/칠판|강의|판서|개념 수업/, ['칠판', '모눈 노트']],
    [/노트 필기|필기|오답 노트|공부 계획|플래너/, ['모눈 노트', '크라프트지']],
    [/나무|숲|캠핑|자연/, ['나무결', '수묵담채']],
    [/파스텔|감성|귀여운|초등|어린이/, ['파스텔', '번짐 수채']],
    [/로코코|공주|프랑스|발레|궁전|귀족/, ['로코코']],
  ];
  const STYLES = ['짙은색', '한지', ...[...CLASSIC, ...PAINTED, ...EPIC, ...MATERIAL].map(([n]) => n)];
  function variantOf(name, rnd) {
    if (name === '짙은색') return Math.floor(rnd() * 2);
    if (name === '한지') return 2 + Math.floor(rnd() * HANJI.length);
    const all = [...CLASSIC, ...PAINTED, ...EPIC, ...MATERIAL].map(([n]) => n);
    return 2 + HANJI.length + all.indexOf(name);
  }
  function fitStyles(text) {
    const s = String(text || '').normalize('NFC').replace(/[-_]/g, ' ');
    for (const [re, names] of CUES) if (re.test(s)) return names;
    return FIT[topicOf(s).key] || FIT.base;
  }
  // 주된 스타일은 어반스케치(원장 지시 2026-12-07): 절반 넘게 어반으로 뽑고, 나머지는 글 내용에 맞는 화풍에서 고른다.
  // pick: 원장이 고른 화풍 이름(2026-12-08). 비어 있으면 위 규칙으로 스스로 고른다
  function randomLook(text, rnd = Math.random, pick = '') {
    const names = fitStyles(text), name = STYLES.includes(pick) ? pick : rnd() < 0.6 ? '어반스케치' : names[Math.floor(rnd() * names.length)];
    return topicOf(text).key + ':' + variantOf(name, rnd) + ':' + Math.floor(rnd() * LAYOUTS) + ':' + (rnd() < 0.45 ? 1 : 0);
  }
  function rgba(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
  }
  // 한지 결: 고르지 않은 얼룩 + 짧게 휜 닥나무 섬유 + 가장자리 살짝 어둡게. 같은 글은 늘 같은 결이 나온다.
  function hanjiTexture(x, W, H, paper, seed) {
    x.fillStyle = paper; x.fillRect(0, 0, W, H);
    const r = rng(hash(seed) || 1);
    for (let i = 0; i < 40; i += 1) {
      const cx = r() * W, cy = r() * H, rad = 40 + r() * 180;
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
      const dark = r() < 0.5;
      g.addColorStop(0, dark ? 'rgba(120,100,70,.022)' : 'rgba(255,255,255,.2)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    }
    x.lineCap = 'round';
    const n = Math.round((W * H) / 520);
    for (let i = 0; i < n; i += 1) {
      const x0 = r() * W, y0 = r() * H, len = 8 + r() * 46, ang = r() * Math.PI * 2, bend = (r() - 0.5) * 18;
      x.strokeStyle = r() < 0.72 ? `rgba(110,90,60,${0.05 + r() * 0.09})` : `rgba(255,255,255,${0.25 + r() * 0.3})`;
      x.lineWidth = 0.5 + r() * 1.3;
      x.beginPath(); x.moveTo(x0, y0);
      x.quadraticCurveTo(x0 + Math.cos(ang) * len / 2 - Math.sin(ang) * bend, y0 + Math.sin(ang) * len / 2 + Math.cos(ang) * bend, x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len);
      x.stroke();
    }
    const v = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(90,70,40,.12)');
    x.fillStyle = v; x.fillRect(0, 0, W, H);
  }
  // 수묵담채: 먹의 농담으로 겹겹 산을 번지게 칠하고, 사이에 안개 띠를 둔 뒤 엷은 쪽빛·황토를 살짝 얹는다.
  function sumukTexture(x, W, H, t, seed) {
    const r = rng(hash(seed) || 19), small = H < 400;
    x.fillStyle = t.bg; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 25; i += 1) { const cx = r() * W, cy = r() * H, rad = 60 + r() * 200; const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad); g.addColorStop(0, `rgba(120,105,80,${0.02 + r() * 0.03})`); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(cx - rad, cy - rad, rad * 2, rad * 2); }
    const layers = small ? [[0.6, 0.2], [0.78, 0.36]] : [[0.66, 0.2], [0.76, 0.34], [0.86, 0.55]];
    const side = 1; // 산은 늘 오른쪽에 몰아 왼쪽 제목을 가리지 않는다
    layers.forEach(([base, ink], li) => {
      const top = H * base, peakH = H * (small ? 0.3 : 0.2) * (1 - li * 0.15);
      const pts = []; const ph = r() * 6;
      for (let px = -20; px <= W + 20; px += 16) {
        const u = px / W, lean = side > 0 ? u : 1 - u;
        pts.push([px, top + H * 0.08 - peakH * (0.25 + lean * 0.9) * (0.6 + 0.4 * Math.abs(Math.sin(u * 5 + ph))) - Math.sin(u * 13 + ph) * peakH * 0.08]);
      }
      x.save(); x.filter = `blur(${small ? 2 : 4 - li}px)`;
      const g = x.createLinearGradient(0, top - peakH, 0, H);
      g.addColorStop(0, `rgba(30,32,34,${ink})`); g.addColorStop(0.35, `rgba(40,42,44,${ink * 0.55})`); g.addColorStop(1, 'rgba(40,42,44,0)');
      x.fillStyle = g; x.beginPath(); x.moveTo(-20, H); pts.forEach(([px, py]) => x.lineTo(px, py)); x.lineTo(W + 20, H); x.closePath(); x.fill();
      // 산마루를 따라 마른 붓으로 한 번 더
      x.filter = 'none'; x.strokeStyle = `rgba(25,25,25,${ink * 0.9})`; x.lineWidth = small ? 1.2 : 2;
      x.beginPath(); pts.forEach(([px, py], k) => { const jy = py + (r() - 0.5) * 3; if (k === 0) x.moveTo(px, jy); else if (r() > 0.12) x.lineTo(px, jy); else x.moveTo(px, jy); }); x.stroke();
      x.restore();
      // 안개 띠
      const mist = x.createLinearGradient(0, top + H * 0.02, 0, top + H * 0.12);
      mist.addColorStop(0, 'rgba(242,237,225,0)'); mist.addColorStop(0.5, 'rgba(242,237,225,.85)'); mist.addColorStop(1, 'rgba(242,237,225,0)');
      x.fillStyle = mist; x.fillRect(0, top, W, H * 0.14);
    });
    // 담채: 엷은 쪽빛·황토 번짐
    x.save(); x.filter = `blur(${small ? 10 : 24}px)`;
    [['rgba(90,120,150,.16)', 0.3], ['rgba(190,150,80,.14)', 0.7]].forEach(([c, u]) => { x.fillStyle = c; x.beginPath(); x.ellipse(W * (side > 0 ? 0.4 + u * 0.5 : 0.6 - u * 0.5), H * 0.78, W * 0.18, H * 0.1, 0, 0, 7); x.fill(); });
    x.restore();
    if (!small) { // 하늘에 나는 새 두어 마리
      x.strokeStyle = 'rgba(30,30,30,.55)'; x.lineWidth = 1.6;
      for (let k = 0; k < 3; k += 1) { const bx = W * 0.76 + k * 34 + r() * 20, by = H * 0.14 + r() * 30; x.beginPath(); x.moveTo(bx - 10, by); x.quadraticCurveTo(bx - 4, by - 6, bx, by); x.quadraticCurveTo(bx + 4, by - 6, bx + 10, by); x.stroke(); }
    }
  }
  // 번짐 수채: 젖은 종이에 물감을 떨군 듯 가장자리가 짙어지는 얼룩을 구석 쪽에 두고, 가운데는 비워 글자가 읽히게 한다.
  function bleedTexture(x, W, H, t, seed) {
    const r = rng(hash(seed) || 23), small = H < 400;
    x.fillStyle = t.bg; x.fillRect(0, 0, W, H);
    for (let yy = 0; yy < H; yy += 4) { x.fillStyle = `rgba(140,120,90,${r() * 0.025})`; x.fillRect(0, yy, W, 1); } // 종이 결
    const PAL = { exam: ['#6f8fb8', '#e2b35c'], grammar: ['#6fa88f', '#c9b66a'], reading: ['#d98a6a', '#8aa0b4'], voca: ['#b88ab8', '#e7a7a0'], season: ['#5fa7a8', '#f0c060'], guide: ['#c99a6a', '#8fae8a'], base: ['#7aa58f', '#e0b860'] };
    const cols = PAL[t.key] || PAL.base;
    const spots = small ? [[0.06, 0.3], [0.95, 0.6], [0.8, 0.1]] : [[0.05, 0.08], [0.95, 0.1], [0.92, 0.92], [0.08, 0.95], [0.6, 0.02]];
    spots.forEach(([u, v], k) => {
      const cx = W * u + (r() - 0.5) * 60, cy = H * v + (r() - 0.5) * 60, rad = (small ? 110 : 230) * (0.7 + r() * 0.5), col = cols[k % 2];
      for (let layer = 0; layer < 2; layer += 1) {
        const rr = rad * (layer ? 0.62 : 1), ox = layer ? (r() - 0.5) * rad * 0.5 : 0, oy = layer ? (r() - 0.5) * rad * 0.5 : 0;
        const pts = []; for (let a = 0; a < 6.28; a += 0.42) pts.push([cx + ox + Math.cos(a) * rr * (0.8 + r() * 0.3), cy + oy + Math.sin(a) * rr * (0.8 + r() * 0.3)]);
        const path = () => { // 점 사이 가운데를 지나는 매끈한 곡선
          x.beginPath(); const n = pts.length, mid = (i) => [(pts[i][0] + pts[(i + 1) % n][0]) / 2, (pts[i][1] + pts[(i + 1) % n][1]) / 2];
          let [mx, my] = mid(n - 1); x.moveTo(mx, my);
          for (let i = 0; i < n; i += 1) { const [nx, ny] = mid(i); x.quadraticCurveTo(pts[i][0], pts[i][1], nx, ny); }
          x.closePath();
        };
        x.save();
        const g = x.createRadialGradient(cx + ox, cy + oy, 0, cx + ox, cy + oy, rr);
        g.addColorStop(0, rgba(col, 0.16)); g.addColorStop(0.75, rgba(col, 0.3)); g.addColorStop(1, rgba(col, 0.42));
        x.filter = `blur(${small ? 4 : 7}px)`; x.fillStyle = g; path(); x.fill();
        x.filter = `blur(${small ? 1.2 : 2}px)`; x.strokeStyle = rgba(col, 0.32); x.lineWidth = small ? 2 : 3.5; path(); x.stroke();
        x.restore();
      }
      x.save(); x.globalAlpha = 0.5; x.fillStyle = col; // 물감 튄 점
      for (let d = 0; d < 10; d += 1) { x.beginPath(); x.arc(cx + (r() - 0.5) * rad * 2.4, cy + (r() - 0.5) * rad * 2.4, 1 + r() * (small ? 3 : 6), 0, 7); x.fill(); }
      x.restore();
    });
  }
  // 민화: 바랜 누런 종이에 오방색. 붉은 해, 먹선 두른 다섯 봉우리(청록), 영지 모양 구름, 맨 아래 물결.
  function minhwaTexture(x, W, H, t, seed) {
    const r = rng(hash(seed) || 13);
    x.fillStyle = t.bg; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 40; i += 1) { const cx = r() * W, cy = r() * H, rad = 50 + r() * 200; const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad); g.addColorStop(0, `rgba(150,110,50,${0.03 + r() * 0.05})`); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(cx - rad, cy - rad, rad * 2, rad * 2); }
    const small = H < 400, INK = 'rgba(40,28,18,.8)';
    x.lineJoin = 'round'; x.lineCap = 'round';
    // 해
    const sr = 56, sx = W - sr - 46, sy = sr + 46; // 해와 구름은 오른쪽 위 구석에만(제목을 가리지 않게), 소제목 띠에는 넣지 않는다
    if (!small) { x.fillStyle = 'rgba(196,52,38,.82)'; x.beginPath(); x.arc(sx, sy, sr, 0, 7); x.fill(); }
    // 영지 구름(동그란 꼬리를 말아 올린 구름 문양)
    const cloud = (cx, cy, sc) => {
      x.save(); x.translate(cx, cy); x.scale(sc, sc);
      x.fillStyle = 'rgba(250,244,230,.92)'; x.strokeStyle = INK; x.lineWidth = 2.4 / sc;
      x.beginPath(); x.moveTo(-70, 10);
      x.bezierCurveTo(-90, -20, -50, -40, -30, -18); x.bezierCurveTo(-25, -50, 25, -50, 28, -16);
      x.bezierCurveTo(50, -38, 90, -18, 70, 10); x.bezierCurveTo(50, 22, -50, 22, -70, 10); x.closePath(); x.fill(); x.stroke();
      x.beginPath(); x.arc(-34, -2, 9, 0.3, 5.2); x.stroke(); x.beginPath(); x.arc(30, -2, 9, -2, 3.2); x.stroke();
      x.beginPath(); x.moveTo(70, 10); x.bezierCurveTo(95, 14, 110, 2, 104, -10); x.stroke(); // 꼬리
      x.restore();
    };
    if (!small) cloud(sx - sr * 0.9, sy + sr * 0.9, 0.7);
    // 다섯 봉우리
    const base = small ? H * 0.97 : H - 34, peakH = small ? 44 : 110;
    const peaks = [[0.12, 0.6], [0.3, 0.85], [0.5, 1], [0.7, 0.85], [0.88, 0.6]];
    peaks.forEach(([px, ph], k) => {
      const cx = W * px, w = W * 0.15, top = base - peakH * ph;
      x.fillStyle = k % 2 ? 'rgba(42,110,96,.9)' : 'rgba(58,128,108,.92)'; x.strokeStyle = INK; x.lineWidth = small ? 2 : 3;
      x.beginPath(); x.moveTo(cx - w, base); x.bezierCurveTo(cx - w * 0.5, base - peakH * ph * 0.35, cx - w * 0.25, top, cx, top);
      x.bezierCurveTo(cx + w * 0.25, top, cx + w * 0.5, base - peakH * ph * 0.35, cx + w, base); x.closePath(); x.fill(); x.stroke();
      x.strokeStyle = 'rgba(240,230,200,.35)'; x.lineWidth = small ? 1.5 : 2.5; // 봉우리 결
      x.beginPath(); x.moveTo(cx, top + 8); x.quadraticCurveTo(cx - w * 0.15, (top + base) / 2, cx - w * 0.3, base - 6); x.stroke();
    });
    // 물결
    const wy = H - (small ? 10 : 34);
    x.fillStyle = 'rgba(46,82,140,.92)'; x.fillRect(0, wy, W, H - wy);
    x.strokeStyle = 'rgba(245,238,220,.85)'; x.lineWidth = small ? 1.5 : 2.4;
    for (let row = 0; row < (small ? 1 : 2); row += 1) for (let px = -20 + row * 24; px < W + 40; px += 48) { x.beginPath(); x.arc(px, wy + 12 + row * 12, 14, Math.PI, Math.PI * 2); x.stroke(); }
  }
  // 공필화: 바랜 비단(가는 씨실·날실) 위에 오른쪽 위에서 늘어지는 매화 가지. 가는 먹선 윤곽에 엷은 분홍 채색.
  function gongbiTexture(x, W, H, t, seed) {
    const r = rng(hash(seed) || 17), small = H < 400;
    x.fillStyle = t.bg; x.fillRect(0, 0, W, H);
    x.lineWidth = 1;
    for (let yy = 0; yy < H; yy += 3) { x.strokeStyle = `rgba(120,95,60,${0.025 + r() * 0.03})`; x.beginPath(); x.moveTo(0, yy); x.lineTo(W, yy); x.stroke(); }
    for (let xx = 0; xx < W; xx += 3) { x.strokeStyle = `rgba(120,95,60,${0.015 + r() * 0.02})`; x.beginPath(); x.moveTo(xx, 0); x.lineTo(xx, H); x.stroke(); }
    const v = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(100,70,30,.22)'); x.fillStyle = v; x.fillRect(0, 0, W, H);
    const sc = small ? 0.3 : 1;
    x.save(); x.translate(W, 0); x.scale(sc, sc); x.lineCap = 'round'; x.lineJoin = 'round';
    const flowers = [];
    // 가지: 굵은 줄기에서 갈라지는 잔가지, 먹으로 두 번 그어 마른 붓 느낌
    const branch = (x0, y0, ang, len, w, depth) => {
      let px = x0, py = y0, a = ang;
      x.strokeStyle = 'rgba(58,44,34,.85)';
      for (let k = 0; k < len; k += 1) {
        a += (r() - 0.5) * 0.35; const nx = px + Math.cos(a) * 14, ny = py + Math.sin(a) * 14;
        x.lineWidth = Math.max(1, w * (1 - k / len)); x.beginPath(); x.moveTo(px, py); x.lineTo(nx, ny); x.stroke();
        px = nx; py = ny;
        if (depth > 0 && r() < 0.16) branch(px, py, a + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.5), Math.floor(len * 0.45), w * 0.55, depth - 1);
        if (r() < 0.22) flowers.push([px + (r() - 0.5) * 16, py + (r() - 0.5) * 16, r() < 0.3]);
      }
      flowers.push([px, py, true]);
    };
    branch(10, 40 + r() * 40, Math.PI * (0.78 + r() * 0.1), 26, 14, 2);
    // 꽃: 다섯 잎 분홍, 가는 붉은 윤곽, 노란 꽃술. 봉오리는 작은 붉은 점.
    flowers.forEach(([fx, fy, bud]) => {
      if (bud) { x.fillStyle = 'rgba(176,58,64,.85)'; x.beginPath(); x.arc(fx, fy, 5, 0, 7); x.fill(); return; }
      const rot = r() * 6.28;
      for (let k = 0; k < 5; k += 1) {
        const a = rot + (k * Math.PI * 2) / 5, px = fx + Math.cos(a) * 11, py = fy + Math.sin(a) * 11;
        x.fillStyle = 'rgba(244,196,198,.92)'; x.strokeStyle = 'rgba(160,60,64,.75)'; x.lineWidth = 1.1;
        x.beginPath(); x.arc(px, py, 10, 0, 7); x.fill(); x.stroke();
      }
      x.fillStyle = 'rgba(250,232,220,1)'; x.beginPath(); x.arc(fx, fy, 6, 0, 7); x.fill();
      x.strokeStyle = 'rgba(150,100,40,.8)'; x.lineWidth = 0.8;
      for (let k = 0; k < 9; k += 1) { const a = (k / 9) * 6.28; x.beginPath(); x.moveTo(fx, fy); x.lineTo(fx + Math.cos(a) * 9, fy + Math.sin(a) * 9); x.stroke(); x.fillStyle = 'rgba(214,166,50,.95)'; x.beginPath(); x.arc(fx + Math.cos(a) * 9, fy + Math.sin(a) * 9, 1.6, 0, 7); x.fill(); }
    });
    x.restore();
  }
  // 어반스케치: 흰 스케치북 위에 펜으로 두 번씩 그은 건물 거리(선이 모서리를 조금 넘는다), 그 위로 선 밖까지 번진 수채.
  function urbanTexture(x, W, H, t, seed) {
    const r = rng(hash(seed) || 29), small = H < 400;
    x.fillStyle = t.bg; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 300; i += 1) { x.fillStyle = `rgba(120,110,90,${r() * 0.04})`; x.fillRect(r() * W, r() * H, 2, 2); }
    const summary = String(seed).endsWith('summary'); // 요약 카드는 목록이 아래까지 내려오므로 건물을 낮게
    const INK = 'rgba(38,34,30,.82)', ground = small ? H - 6 : H - 40, maxH = small ? H * 0.34 : summary ? H * 0.12 : H * 0.3;
    const sline = (x1, y1, x2, y2, w = 1.6) => {
      x.strokeStyle = INK; x.lineCap = 'round';
      for (let k = 0; k < 2; k += 1) {
        const o = 4 + r() * 5, dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
        x.lineWidth = w * (k ? 0.6 : 1); x.beginPath();
        x.moveTo(x1 - ux * o * r() + (r() - 0.5) * 2, y1 - uy * o * r() + (r() - 0.5) * 2);
        x.quadraticCurveTo((x1 + x2) / 2 + (r() - 0.5) * 3, (y1 + y2) / 2 + (r() - 0.5) * 3, x2 + ux * o * r() + (r() - 0.5) * 2, y2 + uy * o * r() + (r() - 0.5) * 2);
        x.stroke();
      }
    };
    const WASH = ['#d98f6b', '#8fb0c9', '#e3c27a', '#9fbf9a', '#c9a0a0', '#b8b0a4'];
    const blds = []; let bx = W * (small ? 0.78 : summary ? 0.5 : 0.38) + r() * 30; // 건물은 오른쪽 아래에 모아 제목 자리를 비운다
    while (bx < W + 40) { const w = (small ? 50 : 90) + r() * (small ? 50 : 100), h = maxH * (0.45 + r() * 0.55); blds.push([bx, w, h, Math.floor(r() * 3)]); bx += w - 2; }
    // 1) 수채: 건물 위로 조금 어긋나게, 번지게
    x.save(); x.filter = `blur(${small ? 2 : 4}px)`;
    blds.forEach(([x0, w, h]) => { x.fillStyle = rgba(WASH[Math.floor(r() * WASH.length)], 0.38); x.beginPath(); x.roundRect(x0 + (r() - 0.5) * 16, ground - h - (r() - 0.3) * 14, w * (0.85 + r() * 0.25), h * (0.8 + r() * 0.25), 10); x.fill(); });
    x.fillStyle = 'rgba(143,176,201,.28)'; if (!small && !summary) { x.beginPath(); x.ellipse(W * 0.84, H * 0.12, W * 0.13, H * 0.05, 0, 0, 7); x.fill(); } // 하늘 한 붓(오른쪽 위 구석)
    x.restore();
    // 2) 펜 선
    blds.forEach(([x0, w, h, roof]) => {
      const top = ground - h;
      sline(x0, ground, x0, top); sline(x0 + w, ground, x0 + w, top); sline(x0, top, x0 + w, top);
      if (roof === 1) { sline(x0 - 4, top, x0 + w / 2, top - w * 0.35); sline(x0 + w / 2, top - w * 0.35, x0 + w + 4, top); }
      else if (roof === 2) { sline(x0 + w * 0.2, top, x0 + w * 0.2, top - 14); sline(x0 + w * 0.2, top - 14, x0 + w * 0.8, top - 14); sline(x0 + w * 0.8, top - 14, x0 + w * 0.8, top); }
      const cols = Math.max(2, Math.floor(w / (small ? 22 : 32))), rows = Math.max(1, Math.floor((h - 30) / (small ? 22 : 40)));
      const cw = w / cols;
      for (let c = 0; c < cols; c += 1) for (let rr = 0; rr < rows; rr += 1) {
        if (r() < 0.15) continue;
        const wx = x0 + c * cw + cw * 0.28, wy = top + 16 + rr * ((h - 30) / rows), ww = cw * 0.44, wh = (h - 30) / rows * 0.5;
        x.strokeStyle = INK; x.lineWidth = 1.1; x.strokeRect(wx + (r() - 0.5) * 2, wy + (r() - 0.5) * 2, ww, wh);
        if (r() < 0.4) { x.fillStyle = 'rgba(38,34,30,.5)'; x.fillRect(wx + 2, wy + 2, ww * 0.4, wh - 4); } // 창 그림자 빗금 대신 짧은 칠
      }
    });
    sline(W * (small ? 0.74 : summary ? 0.45 : 0.3), ground, W + 10, ground, 2);
    if (!small && !summary) { // 가로등과 나무 한 그루
      const lx = blds[0][0] - 50; sline(lx, ground, lx, ground - maxH * 0.9, 1.8); sline(lx, ground - maxH * 0.9, lx + 22, ground - maxH * 0.9 + 6);
      x.save(); x.filter = 'blur(3px)'; x.fillStyle = 'rgba(159,191,154,.5)'; x.beginPath(); x.arc(lx - 70, ground - maxH * 0.55, maxH * 0.22, 0, 7); x.fill(); x.restore();
      x.strokeStyle = INK; x.lineWidth = 1.2; x.beginPath();
      for (let a = 0; a < 6.28 * 3; a += 0.25) { const rr = maxH * 0.2 * (0.8 + r() * 0.3); const px = lx - 70 + Math.cos(a) * rr, py = ground - maxH * 0.55 + Math.sin(a) * rr * 0.9; if (a === 0) x.moveTo(px, py); else x.lineTo(px, py); }
      x.stroke(); sline(lx - 70, ground, lx - 70, ground - maxH * 0.35, 2);
    }
  }
  // 프레스코: 회벽 결과 잔금, 위쪽은 바랜 하늘빛, 한쪽 구석 구름 뒤에서 금빛 빛줄기, 위아래 칠한 처마 띠.
  function frescoTexture(x, W, H, t, seed) {
    const r = rng(hash(seed) || 31), small = H < 400;
    x.fillStyle = t.bg; x.fillRect(0, 0, W, H);
    const sky = x.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, 'rgba(120,160,185,.55)'); sky.addColorStop(0.6, 'rgba(160,185,195,.25)'); sky.addColorStop(1, 'rgba(232,218,192,0)');
    x.fillStyle = sky; x.fillRect(0, 0, W, H);
    const left = r() < 0.5, ox = left ? 0 : W, oy = 0;
    x.save(); x.globalCompositeOperation = 'lighter'; x.filter = `blur(${small ? 4 : 10}px)`; // 빛줄기(번지게)
    for (let k = 0; k < 9; k += 1) {
      const a = (left ? 0.15 : Math.PI - 0.15 - 1.1) + (k / 8) * 1.1 + (r() - 0.5) * 0.05, len = Math.hypot(W, H);
      x.fillStyle = `rgba(255,214,140,${0.018 + r() * 0.022})`;
      x.beginPath(); x.moveTo(ox, oy); x.lineTo(ox + Math.cos(a - 0.03) * len, oy + Math.sin(a - 0.03) * len); x.lineTo(ox + Math.cos(a + 0.03) * len, oy + Math.sin(a + 0.03) * len); x.closePath(); x.fill();
    }
    x.restore();
    // 구름: 회색 그늘 위에 흰 덩이, 빛 쪽 가장자리는 금빛
    x.save(); x.filter = `blur(${small ? 2 : 5}px)`;
    const cx0 = left ? W * 0.12 : W * 0.88, cy0 = H * (small ? 0.25 : 0.12), sc = small ? 0.5 : 1;
    for (let k = 0; k < 14; k += 1) {
      const bx = cx0 + (r() - 0.5) * 300 * sc, by = cy0 + (r() - 0.3) * 90 * sc, br = (45 + r() * 55) * sc;
      const g = x.createRadialGradient(bx + (left ? -br * 0.3 : br * 0.3), by - br * 0.3, br * 0.1, bx, by, br);
      g.addColorStop(0, 'rgba(255,240,205,.95)'); g.addColorStop(0.55, 'rgba(236,228,214,.8)'); g.addColorStop(0.85, 'rgba(160,160,165,.35)'); g.addColorStop(1, 'rgba(160,160,165,0)');
      x.fillStyle = g; x.beginPath(); x.arc(bx, by, br, 0, 7); x.fill();
    }
    x.restore();
    for (let i = 0; i < 500; i += 1) { x.fillStyle = `rgba(110,90,60,${r() * 0.06})`; x.fillRect(r() * W, r() * H, 2, 2); } // 회벽 알갱이
    x.strokeStyle = 'rgba(80,60,40,.16)'; x.lineWidth = 0.9; // 잔금
    for (let c = 0; c < (small ? 8 : 22); c += 1) {
      let px = r() * W, py = r() * H, a = r() * 6.28; x.beginPath(); x.moveTo(px, py);
      for (let k = 0; k < 8; k += 1) { a += (r() - 0.5) * 1.2; px += Math.cos(a) * (10 + r() * 30); py += Math.sin(a) * (10 + r() * 30); x.lineTo(px, py); }
      x.stroke();
    }
    if (!small) { // 칠한 처마 띠(위아래)
      [[0, 26], [H - 26, 26]].forEach(([y0, h]) => {
        const g = x.createLinearGradient(0, y0, 0, y0 + h); g.addColorStop(0, '#b98a52'); g.addColorStop(0.5, '#d9b47c'); g.addColorStop(1, '#8a6235');
        x.fillStyle = g; x.fillRect(0, y0, W, h);
        x.fillStyle = 'rgba(70,45,20,.45)'; for (let dx = 8; dx < W; dx += 30) x.fillRect(dx, y0 + 7, 14, h - 14);
      });
    }
    const v = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(90,60,30,.25)'); x.fillStyle = v; x.fillRect(0, 0, W, H);
  }
  // 신화: 테라코타 도기 바탕, 위아래 검은 띠에 그리스 뇌문, 오른쪽 위 금빛 별자리, 가운데 옅은 월계관.
  function mythTexture(x, W, H, t, seed) {
    const r = rng(hash(seed) || 37), small = H < 400;
    const g0 = x.createLinearGradient(0, 0, W, H); g0.addColorStop(0, t.bg); g0.addColorStop(1, t.bg2);
    x.fillStyle = g0; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 600; i += 1) { x.fillStyle = `rgba(${r() < 0.5 ? '255,220,180' : '80,30,10'},${r() * 0.07})`; x.fillRect(r() * W, r() * H, 2, 2); }
    const band = small ? 30 : 64, u = band / 6;
    const meander = (y0) => {
      x.fillStyle = '#1b120c'; x.fillRect(0, y0, W, band);
      x.strokeStyle = t.bg; x.lineWidth = u * 0.7; x.lineJoin = 'miter'; x.lineCap = 'square';
      const top = y0 + u, h = band - 2 * u;
      for (let cx = 0; cx < W; cx += 4 * u) {
        x.beginPath();
        x.moveTo(cx, top + h); x.lineTo(cx, top); x.lineTo(cx + 3 * u, top); x.lineTo(cx + 3 * u, top + h * 0.75);
        x.lineTo(cx + u, top + h * 0.75); x.lineTo(cx + u, top + h * 0.35); x.lineTo(cx + 2 * u, top + h * 0.35);
        x.moveTo(cx, top + h); x.lineTo(cx + 4 * u, top + h); x.stroke();
      }
    };
    meander(0); meander(H - band);
    if (!small) {
      // 월계관: 아래가 트인 고리를 따라 잎을 양쪽으로
      x.save(); x.translate(W / 2, H * 0.52); x.fillStyle = 'rgba(26,17,11,.12)';
      [-1, 1].forEach((sd) => {
        for (let k = 0; k < 14; k += 1) {
          const a = Math.PI / 2 + sd * (0.35 + k * 0.17), R = Math.min(W, H) * 0.36;
          const px = Math.cos(a) * R, py = Math.sin(a) * R;
          x.save(); x.translate(px, py); x.rotate(a + sd * 0.9);
          x.beginPath(); x.ellipse(0, 0, 26, 9, 0, 0, 7); x.fill(); x.restore();
        }
      });
      x.restore();
      // 별자리
      const stars = []; const sx0 = W * 0.7, sy0 = band + 40;
      for (let k = 0; k < 7; k += 1) stars.push([sx0 + r() * W * 0.26, sy0 + r() * H * 0.22]);
      x.strokeStyle = 'rgba(244,223,174,.5)'; x.lineWidth = 1.2; x.beginPath(); stars.forEach(([px, py], k) => (k ? x.lineTo(px, py) : x.moveTo(px, py))); x.stroke();
      stars.forEach(([px, py]) => {
        x.fillStyle = 'rgba(250,232,180,.95)'; x.beginPath();
        for (let k = 0; k < 8; k += 1) { const rr = k % 2 ? 2 : 7, a = (k / 8) * 6.28; x.lineTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr); }
        x.closePath(); x.fill();
      });
    }
  }
  // 소재 바탕: 크라프트지 · 캔버스 천 · 칠판 · 모눈 노트 · 나무결
  function materialTexture(x, W, H, t, seed) {
    const r = rng(hash(seed) || 41), m = t.material;
    const g0 = x.createLinearGradient(0, 0, W, H); g0.addColorStop(0, t.bg); g0.addColorStop(1, t.bg2);
    x.fillStyle = g0; x.fillRect(0, 0, W, H);
    x.lineCap = 'round';
    if (m === '크라프트지') {
      for (let i = 0; i < (W * H) / 260; i += 1) { const px = r() * W, py = r() * H, a = r() * 6.28, l = 3 + r() * 12; x.strokeStyle = r() < 0.6 ? `rgba(90,60,30,${0.06 + r() * 0.1})` : `rgba(255,235,200,${0.1 + r() * 0.15})`; x.lineWidth = 0.6 + r(); x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); }
      for (let i = 0; i < 25; i += 1) { const cx = r() * W, cy = r() * H, rad = 40 + r() * 160; const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad); g.addColorStop(0, `rgba(110,75,40,${0.04 + r() * 0.05})`); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(cx - rad, cy - rad, rad * 2, rad * 2); }
    } else if (m === '캔버스') {
      for (let yy = 0; yy < H; yy += 4) { x.fillStyle = `rgba(120,100,70,${0.04 + r() * 0.05})`; x.fillRect(0, yy, W, 1.5); }
      for (let xx = 0; xx < W; xx += 4) { x.fillStyle = `rgba(255,255,255,${0.05 + r() * 0.08})`; x.fillRect(xx, 0, 1.5, H); }
      for (let i = 0; i < 400; i += 1) { x.fillStyle = `rgba(90,70,40,${r() * 0.12})`; x.fillRect(r() * W, r() * H, 3 + r() * 6, 1); } // 굵은 실마디
    } else if (m === '칠판') {
      for (let i = 0; i < 18; i += 1) { const cx = r() * W, cy = r() * H, rad = 80 + r() * 260; const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad); g.addColorStop(0, `rgba(255,255,255,${0.03 + r() * 0.04})`); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(cx - rad, cy - rad, rad * 2, rad * 2); }
      x.save(); x.filter = 'blur(3px)'; // 지우개 자국
      for (let k = 0; k < 4; k += 1) { x.strokeStyle = `rgba(255,255,255,${0.035 + r() * 0.03})`; x.lineWidth = 40 + r() * 40; x.beginPath(); const y0 = r() * H; x.moveTo(-20, y0); x.bezierCurveTo(W * 0.3, y0 + (r() - 0.5) * 120, W * 0.7, y0 + (r() - 0.5) * 120, W + 20, y0 + (r() - 0.5) * 60); x.stroke(); }
      x.restore();
      for (let i = 0; i < 300; i += 1) { x.fillStyle = `rgba(255,255,255,${r() * 0.08})`; x.fillRect(r() * W, r() * H, 1.5, 1.5); }
      x.fillStyle = 'rgba(120,85,50,.9)'; if (H > 400) { x.fillRect(0, H - 18, W, 18); x.fillStyle = 'rgba(255,255,255,.7)'; x.fillRect(W * 0.7, H - 26, 60, 8); } // 분필 받침과 분필
    } else if (m === '모눈 노트') {
      const step = H < 400 ? 20 : 30;
      x.strokeStyle = 'rgba(110,150,200,.22)'; x.lineWidth = 1;
      for (let xx = 0; xx < W; xx += step) { x.beginPath(); x.moveTo(xx + 0.5, 0); x.lineTo(xx + 0.5, H); x.stroke(); }
      for (let yy = 0; yy < H; yy += step) { x.beginPath(); x.moveTo(0, yy + 0.5); x.lineTo(W, yy + 0.5); x.stroke(); }
      x.strokeStyle = 'rgba(110,150,200,.38)';
      for (let xx = 0; xx < W; xx += step * 5) { x.beginPath(); x.moveTo(xx + 0.5, 0); x.lineTo(xx + 0.5, H); x.stroke(); }
      for (let yy = 0; yy < H; yy += step * 5) { x.beginPath(); x.moveTo(0, yy + 0.5); x.lineTo(W, yy + 0.5); x.stroke(); }
      x.strokeStyle = 'rgba(214,90,90,.55)'; x.lineWidth = 2; x.beginPath(); x.moveTo(68, 0); x.lineTo(68, H); x.stroke(); // 빨간 여백선
      if (H > 400) { x.fillStyle = 'rgba(0,0,0,.08)'; for (let yy = 120; yy < H; yy += 220) { x.beginPath(); x.arc(30, yy, 13, 0, 7); x.fill(); } } // 펀치 구멍
    } else if (m === '파스텔') {
      // 부드러운 파스텔 빛 덩이 서너 개를 크게 번지게 겹치고, 고운 입자와 파스텔 크레용 결을 얹는다.
      const SETS = [['#f8c8d8', '#cfc4f2', '#bfe8dc', '#fde2c4'], ['#ffd6c9', '#f9e7a8', '#c9e4f6', '#e6d3f3'], ['#c8eedd', '#d8d0f6', '#fbd3e3', '#fff1bf']];
      const pal = SETS[Math.floor(r() * SETS.length)];
      x.save(); x.filter = `blur(${H < 400 ? 40 : 90}px)`;
      pal.forEach((c, k) => { x.fillStyle = c; x.globalAlpha = 0.85; x.beginPath(); x.ellipse(W * [0.1, 0.9, 0.85, 0.15][k] + (r() - 0.5) * W * 0.15, H * [0.15, 0.2, 0.9, 0.85][k] + (r() - 0.5) * H * 0.15, W * (0.32 + r() * 0.12), H * (0.38 + r() * 0.15), 0, 0, 7); x.fill(); });
      x.restore();
      for (let i = 0; i < (W * H) / 900; i += 1) { x.fillStyle = `rgba(255,255,255,${r() * 0.35})`; x.fillRect(r() * W, r() * H, 1.5, 1.5); }
      x.globalAlpha = 0.25; x.lineWidth = 1.2;
      for (let i = 0; i < 90; i += 1) { const px = r() * W, py = r() * H, l = 20 + r() * 50; x.strokeStyle = pal[i % pal.length]; x.beginPath(); x.moveTo(px, py); x.lineTo(px + l, py - l * 0.35); x.stroke(); }
      x.globalAlpha = 1;
    } else if (m === '나무결') {
      const plank = H < 400 ? H : H / 3;
      for (let p0 = 0; p0 < H; p0 += plank) {
        const shade = (r() - 0.5) * 0.12; x.fillStyle = shade > 0 ? `rgba(255,230,190,${shade})` : `rgba(80,45,15,${-shade})`; x.fillRect(0, p0, W, plank);
        for (let k = 0; k < plank / 5; k += 1) {
          const y0 = p0 + r() * plank, amp = 3 + r() * 8, ph = r() * 6;
          x.strokeStyle = `rgba(90,52,20,${0.06 + r() * 0.12})`; x.lineWidth = 0.7 + r() * 1.5; x.beginPath();
          for (let xx = 0; xx <= W; xx += 20) x.lineTo(xx, y0 + Math.sin(xx / 140 + ph) * amp);
          x.stroke();
        }
        if (r() < 0.6) { const kx = r() * W, ky = p0 + plank * (0.3 + r() * 0.4); x.strokeStyle = 'rgba(80,45,15,.35)'; x.lineWidth = 1.5; for (let k = 1; k < 5; k += 1) { x.beginPath(); x.ellipse(kx, ky, 8 * k, 3.5 * k, 0, 0, 7); x.stroke(); } } // 옹이
        x.fillStyle = 'rgba(60,30,10,.35)'; x.fillRect(0, p0 + plank - 2, W, 2); // 널 이음
      }
    }
  }
  // 로코코: 크림·분홍·민트가 섞인 바탕에 옅은 다마스크 무늬, 금빛 겹테두리와 모서리 소용돌이, 위 가운데 조개 문양, 꽃 장식 줄과 장미.
  function rococoTexture(x, W, H, t, seed) {
    const r = rng(hash(seed) || 43), small = H < 400;
    const g0 = x.createLinearGradient(0, 0, W, H); g0.addColorStop(0, '#f8e9e6'); g0.addColorStop(0.5, '#fbf3ea'); g0.addColorStop(1, '#e6f1ea');
    x.fillStyle = g0; x.fillRect(0, 0, W, H);
    const GOLD = 'rgba(176,137,61,.9)', GOLD2 = 'rgba(176,137,61,.45)';
    // 다마스크: 옅은 꽃잎 무늬를 엇갈려 반복
    x.fillStyle = 'rgba(205,150,160,.08)'; const st = small ? 70 : 120;
    for (let yy = 0; yy < H + st; yy += st) for (let xx = (yy / st) % 2 ? st / 2 : 0; xx < W + st; xx += st) {
      for (let k = 0; k < 5; k += 1) { x.save(); x.translate(xx, yy); x.rotate((k * Math.PI * 2) / 5); x.beginPath(); x.ellipse(0, -st * 0.09, st * 0.055, st * 0.085, 0, 0, 7); x.fill(); x.restore(); } // 다섯 잎 꽃
      x.save(); x.fillStyle = 'rgba(190,150,90,.12)'; x.beginPath(); x.arc(xx, yy, st * 0.03, 0, 7); x.fill(); x.restore();
    }
    const m = small ? 14 : 34;
    x.strokeStyle = GOLD; x.lineWidth = small ? 1.5 : 2.5; x.strokeRect(m, m, W - 2 * m, H - 2 * m);
    x.strokeStyle = GOLD2; x.lineWidth = 1.2; x.strokeRect(m + 8, m + 8, W - 2 * m - 16, H - 2 * m - 16);
    const scroll = (cx, cy, sx, sy, sc) => { // 모서리 C자 소용돌이 두 개
      x.save(); x.translate(cx, cy); x.scale(sx * sc, sy * sc); x.strokeStyle = GOLD; x.lineWidth = 2.2 / sc; x.lineCap = 'round';
      [[0, 1], [1, 0]].forEach(([a, b]) => {
        x.beginPath();
        for (let k = 0; k <= 60; k += 1) { const th = k / 60 * Math.PI * 2.4, rr = 46 * (1 - k / 75); const px = 18 + Math.cos(th) * rr * 0.6, py = 18 + Math.sin(th) * rr * 0.6; const X = a ? py : px, Y = a ? px : py; if (!k) x.moveTo(X + (a ? 30 : 0), Y + (b ? 30 : 0)); else x.lineTo(X + (a ? 30 : 0), Y + (b ? 30 : 0)); }
        x.stroke();
      });
      x.fillStyle = GOLD; [[10, 60], [60, 10], [28, 28]].forEach(([px, py]) => { x.beginPath(); x.ellipse(px, py, 7, 3, Math.PI / 4, 0, 7); x.fill(); }); // 잎
      x.restore();
    };
    const sc = small ? 0.45 : 1;
    scroll(m - 4, m - 4, 1, 1, sc); scroll(W - m + 4, m - 4, -1, 1, sc); scroll(m - 4, H - m + 4, 1, -1, sc); scroll(W - m + 4, H - m + 4, -1, -1, sc);
    // 위 가운데 조개(로카유)
    x.save(); x.translate(W / 2, m + 2); x.scale(sc, sc);
    x.fillStyle = 'rgba(250,240,225,.95)'; x.strokeStyle = GOLD; x.lineWidth = 2;
    x.beginPath(); x.moveTo(-60, 0); x.quadraticCurveTo(-64, 46, 0, 58); x.quadraticCurveTo(64, 46, 60, 0); x.closePath(); x.fill(); x.stroke();
    for (let k = -4; k <= 4; k += 1) { x.beginPath(); x.moveTo(0, 2); x.lineTo(k * 13, 50 - Math.abs(k) * 6); x.stroke(); }
    [-1, 1].forEach((sd) => { x.beginPath(); x.arc(sd * 72, 10, 12, sd > 0 ? Math.PI : 0, sd > 0 ? Math.PI * 2.6 : Math.PI * 1.6, sd < 0); x.stroke(); });
    x.restore();
    // 꽃 장식 줄과 장미(큰 그림에서만)
    if (!small) {
      const rose = (cx, cy, rad) => {
        for (let k = 0; k < 6; k += 1) { const a = k / 6 * 6.28; x.fillStyle = 'rgba(236,160,175,.9)'; x.beginPath(); x.arc(cx + Math.cos(a) * rad * 0.5, cy + Math.sin(a) * rad * 0.5, rad * 0.55, 0, 7); x.fill(); }
        x.fillStyle = 'rgba(214,112,136,.95)'; x.beginPath(); x.arc(cx, cy, rad * 0.45, 0, 7); x.fill();
        x.strokeStyle = 'rgba(160,70,95,.6)'; x.lineWidth = 1.2; x.beginPath(); x.arc(cx, cy, rad * 0.25, 0, 5); x.stroke();
        [-1, 1].forEach((sd) => { x.fillStyle = 'rgba(140,175,140,.9)'; x.beginPath(); x.ellipse(cx + sd * rad * 1.2, cy + rad * 0.3, rad * 0.6, rad * 0.25, sd * 0.5, 0, 7); x.fill(); });
      };
      [[W * 0.26, 1], [W * 0.74, -1]].forEach(([ex, sd]) => { // 꽃 줄: 조개에서 양옆으로 늘어진 곡선
        const sx0 = W / 2 + sd * -80, ex0 = sd > 0 ? m + 120 : W - m - 120, ey = m + 4;
        x.strokeStyle = 'rgba(140,175,140,.85)'; x.lineWidth = 3; x.beginPath(); x.moveTo(sx0, ey); x.quadraticCurveTo((sx0 + ex0) / 2, ey + 70, ex0, ey); x.stroke();
        for (let k = 1; k < 8; k += 1) { const u = k / 8, px = (1 - u) * (1 - u) * sx0 + 2 * (1 - u) * u * ((sx0 + ex0) / 2) + u * u * ex0, py = (1 - u) * (1 - u) * ey + 2 * (1 - u) * u * (ey + 70) + u * u * ey; if (k % 3 === 0) rose(px, py, 9); else { x.fillStyle = 'rgba(140,175,140,.85)'; x.beginPath(); x.ellipse(px, py + 4, 8, 3.5, r() * 3, 0, 7); x.fill(); } }
        rose(ex0, ey + 2, 13);
      });
      rose(m + 40, H - m - 40, 16); rose(W - m - 40, H - m - 40, 16);
    }
  }
  function paintedTexture(x, W, H, t, seed) {
    if (t.painted === '어반스케치') return urbanTexture(x, W, H, t, seed);
    if (t.painted === '민화') return minhwaTexture(x, W, H, t, seed);
    if (t.painted === '공필화') return gongbiTexture(x, W, H, t, seed);
    if (t.painted === '수묵담채') return sumukTexture(x, W, H, t, seed);
    if (t.painted === '번짐 수채') return bleedTexture(x, W, H, t, seed);
  }
  // 대리석: 옅은 얼룩 위에 굽이치는 회색 결과 잔가지. 양피지: 누런 얼룩과 짙은 가장자리.
  function classicTexture(x, W, H, t, seed) {
    x.fillStyle = t.bg; x.fillRect(0, 0, W, H);
    const r = rng(hash(seed) || 9);
    const marble = t.classic === '대리석';
    for (let i = 0; i < 30; i += 1) {
      const cx = r() * W, cy = r() * H, rad = 60 + r() * 220;
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
      g.addColorStop(0, marble ? 'rgba(150,145,140,.05)' : 'rgba(140,100,40,.06)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    }
    if (marble) {
      x.lineCap = 'round';
      for (let v = 0; v < 7; v += 1) {
        let px = r() * W, py = -20; const drift = (r() - 0.5) * 2;
        x.strokeStyle = `rgba(110,105,100,${0.08 + r() * 0.12})`; x.lineWidth = 0.8 + r() * 1.6;
        x.beginPath(); x.moveTo(px, py);
        while (py < H + 20) {
          const nx = px + drift * 30 + (r() - 0.5) * 60, ny = py + 30 + r() * 50;
          x.quadraticCurveTo(px + (r() - 0.5) * 40, (py + ny) / 2, nx, ny); px = nx; py = ny;
          if (r() < 0.18) { x.stroke(); x.save(); x.lineWidth *= 0.5; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (r() - 0.5) * 140, py + r() * 90); x.stroke(); x.restore(); x.beginPath(); x.moveTo(px, py); }
        }
        x.stroke();
      }
    } else {
      for (let i = 0; i < 260; i += 1) { x.fillStyle = `rgba(120,85,30,${r() * 0.07})`; x.beginPath(); x.arc(r() * W, r() * H, r() * 2.2, 0, 7); x.fill(); }
    }
    const v = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.72);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, marble ? 'rgba(80,75,70,.12)' : 'rgba(110,70,20,.28)');
    x.fillStyle = v; x.fillRect(0, 0, W, H);
  }
  const ROMAN = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ', 'Ⅺ', 'Ⅻ'];
  const roman = (n) => ROMAN[n - 1] || String(n);
  // 고전 기둥 하나: 배흘림 기둥몸에 세로 홈, 도리아식은 둥근 받침(에키누스)+네모 판, 이오니아식은 양쪽 소용돌이와 주춧돌.
  function column(x, cx, top, bottom, w, color, ionic) {
    x.save(); x.strokeStyle = color; x.fillStyle = color; x.lineWidth = 2; x.lineJoin = 'round';
    const capH = ionic ? w * 0.42 : w * 0.38, baseH = ionic ? w * 0.3 : 0;
    const sTop = top + capH, sBot = bottom - baseH, wb = w * 0.42, wt = w * 0.36;
    x.beginPath(); x.moveTo(cx - wb, sBot); x.quadraticCurveTo(cx - wb * 1.04, (sTop + sBot) / 2, cx - wt, sTop);
    x.lineTo(cx + wt, sTop); x.quadraticCurveTo(cx + wb * 1.04, (sTop + sBot) / 2, cx + wb, sBot); x.closePath(); x.stroke();
    x.globalAlpha = 0.55; x.lineWidth = 1.2;
    for (let k = -2; k <= 2; k += 1) { const f = k / 2.6; x.beginPath(); x.moveTo(cx + wb * f, sBot - 4); x.lineTo(cx + wt * f, sTop + 4); x.stroke(); }
    x.globalAlpha = 1; x.lineWidth = 2;
    if (ionic) {
      x.strokeRect(cx - w * 0.52, top, w * 1.04, capH * 0.28);
      x.beginPath(); x.moveTo(cx - w * 0.5, top + capH * 0.42); x.lineTo(cx + w * 0.5, top + capH * 0.42); x.stroke();
      [-1, 1].forEach((sd) => {
        const vx = cx + sd * w * 0.48, vy = top + capH * 0.66; x.beginPath();
        for (let a = 0; a < 12.5; a += 0.15) { const rr = capH * 0.36 * (1 - a / 14); const px = vx + sd * Math.cos(a) * rr, py = vy + Math.sin(a) * rr; if (a === 0) x.moveTo(px, py); else x.lineTo(px, py); }
        x.stroke();
      });
      x.strokeRect(cx - w * 0.5, sBot, w, baseH * 0.45); x.strokeRect(cx - w * 0.56, sBot + baseH * 0.45, w * 1.12, baseH * 0.55);
    } else {
      x.strokeRect(cx - w * 0.54, top, w * 1.08, capH * 0.42);
      x.beginPath(); x.moveTo(cx - w * 0.5, top + capH * 0.42); x.quadraticCurveTo(cx - w * 0.44, top + capH, cx - wt, top + capH);
      x.lineTo(cx + wt, top + capH); x.quadraticCurveTo(cx + w * 0.44, top + capH, cx + w * 0.5, top + capH * 0.42); x.stroke();
    }
    x.restore();
  }
  // 신전 틀: 양옆 기둥 + 위 처마(겹선과 이빨 장식) + 아래 계단
  function temple(x, W, H, t, seed, o = {}) {
    const col = t.epic === '신화' ? 'rgba(26,17,11,.7)' : t.light ? rgba(t.classic || t.epic ? '#5b4a2e' : t.ink, 0.55) : rgba(t.accent, 0.75);
    const ionic = hash(seed) % 2 === 1, cw = o.cw || 96, top = o.top || 110, bottom = o.bottom || H - 90, m = o.m || 70;
    column(x, m + cw / 2, top, bottom, cw, col, ionic); column(x, W - m - cw / 2, top, bottom, cw, col, ionic);
    x.save(); x.strokeStyle = col; x.fillStyle = col; x.lineWidth = 2;
    x.beginPath(); x.moveTo(m - 14, top - 4); x.lineTo(W - m + 14, top - 4); x.stroke();
    if (!o.slim) {
      x.beginPath(); x.moveTo(m - 14, top - 16); x.lineTo(W - m + 14, top - 16); x.stroke();
      for (let dx = m; dx < W - m; dx += 22) x.fillRect(dx, top - 30, 10, 10);
      x.beginPath(); x.moveTo(m - 24, top - 36); x.lineTo(W - m + 24, top - 36); x.stroke();
      [0, 12].forEach((d) => { x.beginPath(); x.moveTo(m - 14 - d, bottom + d); x.lineTo(W - m + 14 + d, bottom + d); x.stroke(); });
    } else { x.beginPath(); x.moveTo(m - 14, bottom); x.lineTo(W - m + 14, bottom); x.stroke(); }
    x.restore();
    return ionic;
  }
  function ornamentRule(x, cx, y, w, color) {
    x.save(); x.strokeStyle = color; x.fillStyle = color; x.lineWidth = 1.6;
    x.beginPath(); x.moveTo(cx - w / 2, y); x.lineTo(cx - 16, y); x.moveTo(cx + 16, y); x.lineTo(cx + w / 2, y); x.stroke();
    x.beginPath(); x.moveTo(cx, y - 8); x.lineTo(cx + 9, y); x.lineTo(cx, y + 8); x.lineTo(cx - 9, y); x.closePath(); x.fill();
    [-1, 1].forEach((sd) => { x.beginPath(); x.arc(cx + sd * (w / 2 + 6), y, 3, 0, 7); x.fill(); });
    x.restore();
  }
  // 손으로 그린 듯한 요소(원장 지시 2026-12-06 «사람의 감성으로»): 정확한 도형 대신 조금씩 흔들리는 선을 쓴다.
  function wobblyRing(x, cx, cy, r, r0, color, width) {
    x.strokeStyle = color; x.lineWidth = width; x.lineCap = 'round';
    for (let pass = 0; pass < 2; pass += 1) {
      x.beginPath();
      const start = r0() * 6.28, span = 5.6 + r0() * 0.9;
      for (let a = 0; a <= span; a += 0.05) {
        const rr = r * (1 + Math.sin(a * 3 + pass) * 0.012 + (r0() - 0.5) * 0.006);
        const px = cx + Math.cos(start + a) * rr, py = cy + Math.sin(start + a) * rr;
        if (a === 0) x.moveTo(px, py); else x.lineTo(px, py);
      }
      x.stroke();
    }
  }
  // 붓 한 획: 가는 선 여러 가닥을 겹쳐 끝이 갈라지는 붓 자국을 낸다.
  function brushStroke(x, x0, y0, w, h, color, r0) {
    x.save(); x.strokeStyle = color; x.lineCap = 'round';
    const n = 26;
    for (let i = 0; i < n; i += 1) {
      const off = (i / (n - 1) - 0.5) * h, end = w * (0.78 + r0() * 0.22), begin = r0() * w * 0.06;
      x.globalAlpha = 0.25 + r0() * 0.5; x.lineWidth = 1.5 + r0() * 3.5;
      x.beginPath(); x.moveTo(x0 + begin, y0 + off + (r0() - 0.5) * 4);
      x.bezierCurveTo(x0 + end * 0.33, y0 + off - h * 0.18, x0 + end * 0.66, y0 + off + h * 0.12, x0 + end, y0 + off - h * 0.1 + (r0() - 0.5) * 6);
      x.stroke();
    }
    x.restore();
  }
  // 붉은 낙관: 살짝 기울어지고 가장자리가 고르지 않은 도장.
  function seal(x, cx, cy, size, label, r0) {
    x.save(); x.translate(cx, cy); x.rotate((r0() - 0.5) * 0.12);
    x.fillStyle = 'rgba(178,42,32,.86)';
    x.beginPath();
    const h = size / 2;
    [[-h, -h], [h, -h], [h, h], [-h, h]].forEach(([px, py], i) => { const j = () => (r0() - 0.5) * size * 0.05; if (i === 0) x.moveTo(px + j(), py + j()); else x.lineTo(px + j(), py + j()); });
    x.closePath(); x.fill();
    x.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 40; i += 1) { x.globalAlpha = 0.25 + r0() * 0.5; x.beginPath(); x.arc((r0() - 0.5) * size, (r0() - 0.5) * size, 0.6 + r0() * 2.2, 0, 7); x.fill(); }
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    x.fillStyle = '#fbefe6'; x.textAlign = 'center'; x.textBaseline = 'middle';
    const chars = [...String(label || '글').replace(/\s|영어|학원/g, '')].slice(0, 2);
    x.font = `800 ${Math.round(size * (chars.length > 1 ? 0.36 : 0.56))}px ${SERIF}`;
    if (chars.length > 1) { x.fillText(chars[0], 0, -size * 0.2); x.fillText(chars[1], 0, size * 0.2); } else x.fillText(chars[0] || '글', 0, 2);
    x.restore();
  }
  // 바탕: 짙은 색은 사선 그러데이션 + 옅은 사선 + 큰 원 두 개, 한지는 종이 결 + 먹빛 가는 원. 원 자리는 글마다 조금 다르다.
  function plate(x, W, H, t, seed) {
    x.save();
    if (t.hanji) hanjiTexture(x, W, H, t.bg, seed);
    else if (t.classic) classicTexture(x, W, H, t, seed);
    else if (t.painted) paintedTexture(x, W, H, t, seed);
    else if (t.epic === '프레스코') frescoTexture(x, W, H, t, seed);
    else if (t.epic === '신화') mythTexture(x, W, H, t, seed);
    else if (t.epic === '로코코') rococoTexture(x, W, H, t, seed);
    else if (t.material) materialTexture(x, W, H, t, seed);
    else {
      const g = x.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, t.bg); g.addColorStop(1, t.bg2);
      x.fillStyle = g; x.fillRect(0, 0, W, H);
      x.strokeStyle = 'rgba(255,255,255,.04)'; x.lineWidth = 2;
      for (let i = -H; i < W; i += 26) { x.beginPath(); x.moveTo(i, H); x.lineTo(i + H, 0); x.stroke(); }
    }
    const h = hash(seed), cx = W * (0.8 + (h % 9) / 100), cy = H * (0.18 + ((h >> 4) % 12) / 100), r = Math.max(W, H) * 0.3;
    if (t.layout === 3 || t.painted || t.epic || t.material) { x.restore(); return; } // 신전 배치는 원 대신 기둥, 수채 풍경은 그림 그대로
    const ring = t.hanji ? t.ink : t.accent, r0 = rng(h || 3);
    wobblyRing(x, cx, cy, r, r0, rgba(ring, t.hanji ? 0.12 : 0.22), 3);
    wobblyRing(x, cx, cy, r * 0.68, r0, rgba(ring, t.hanji ? 0.07 : 0.12), 2);
    x.restore();
  }
  function fit(x, text, maxW, maxLines, start, min, weight, family, keepWords) {
    let size = start, lines;
    do {
      x.font = `${weight} ${size}px ${family}`;
      lines = wrap(x, text, maxW);
      size -= 4;
    } while ((lines.length > maxLines || (keepWords && String(text).split(/\s+/).some((w) => x.measureText(w).width > maxW))) && size >= min);
    return { size: size + 4, lines: lines.slice(0, maxLines) };
  }
  async function drawTextImage(kind, text, brand, bgImage, logo, look = {}) {
    const t = lookOfKey(look.style || autoStyle(look.seed || text, 'text'));
    if (kind === 'thumb' && globalThis.document?.fonts) await document.fonts.load('700 40px KoblNanum').catch(() => {}); // 캔버스는 글꼴이 다 받아진 뒤에 그려야 한다
    const seed = look.seed || text;
    const r0 = rng(hash(seed + kind + (look.style || '')) || 5); // 붓 자국·낙관의 떨림
    const c = document.createElement('canvas');
    const x = c.getContext('2d');
    x.textAlign = 'left';
    if (kind === 'banner') {
      c.width = 1200; c.height = 300;
      plate(x, 1200, 300, t, seed + kind);
      x.textBaseline = 'middle';
      const no = String((look.index || 0) + 1).padStart(2, '0');
      if (t.layout === 3) { // 신전: 짧은 기둥 사이에 로마 숫자와 제목
        temple(x, 1200, 300, t, seed, { cw: 58, top: 40, bottom: 268, m: 40, slim: true });
        x.textAlign = 'center'; x.fillStyle = t.accent; x.font = `700 40px ${SERIF}`; x.fillText(roman((look.index || 0) + 1), 600, 82);
        ornamentRule(x, 600, 112, 220, rgba(t.accent, 0.8));
        x.fillStyle = t.ink;
        const f = fit(x, text, 900, 2, 54, 30, 800, SERIF);
        const lh = f.size * 1.24;
        f.lines.forEach((ln, i) => x.fillText(ln, 600, 190 - ((f.lines.length - 1) * lh) / 2 + i * lh));
        x.textAlign = 'left';
      } else if (t.layout === 1) { // 가운데: 작은 번호 위에 제목
        x.textAlign = 'center';
        x.fillStyle = t.accent; x.font = `800 30px ${SANS}`; x.fillText('— ' + no + ' —', 600, 70);
        x.fillStyle = t.ink;
        const f = fit(x, text, 1000, 2, 58, 30, 800, t.font);
        const lh = f.size * 1.26;
        f.lines.forEach((ln, i) => x.fillText(ln, 600, 175 - ((f.lines.length - 1) * lh) / 2 + i * lh));
        x.textAlign = 'left';
      } else if (t.layout === 2) { // 옆 띠: 왼쪽 색 칸 안에 번호
        x.fillStyle = t.accent; x.fillRect(0, 0, 220, 300);
        x.fillStyle = t.light ? '#ffffff' : t.bg; x.font = `800 104px ${SANS}`; x.textAlign = 'center'; x.fillText(no, 110, 154); x.textAlign = 'left';
        x.fillStyle = t.ink;
        const f = fit(x, text, 880, 2, 60, 32, 800, t.font);
        const lh = f.size * 1.28;
        f.lines.forEach((ln, i) => x.fillText(ln, 270, 150 - ((f.lines.length - 1) * lh) / 2 + i * lh));
      } else {
        x.fillStyle = t.accent; x.font = `800 112px ${SANS}`;
        x.fillText(no, 70, 154);
        x.fillStyle = rgba(t.accent, 0.6); x.fillRect(250, 80, 3, 140);
        x.fillStyle = t.ink;
        const f = fit(x, text, 860, 2, 60, 32, 800, t.font);
        const lh = f.size * 1.28;
        f.lines.forEach((ln, i) => x.fillText(ln, 292, 150 - ((f.lines.length - 1) * lh) / 2 + i * lh));
      }
    } else if (kind === 'summary') {
      c.width = 1200; c.height = 900;
      plate(x, 1200, 900, t, seed + kind);
      const items = String(text).split('\n').filter(Boolean).slice(0, 6);
      const line = t.light ? 'rgba(0,0,0,.1)' : 'rgba(255,255,255,.12)';
      const L = t.layout === 1 ? { x0: 170, w: 860, title: 'center' } : t.layout === 3 ? { x0: 240, w: 720, title: 'center' } : { x0: 100, w: 1000, title: 'left' };
      if (t.layout === 3) temple(x, 1200, 900, t, seed, { cw: 84, top: 130, bottom: 800, m: 60 });
      if (t.layout === 1 && t.epic !== '로코코') { x.strokeStyle = rgba(t.light ? t.ink : '#ffffff', 0.28); x.lineWidth = 2; x.strokeRect(60, 60, 1080, 780); x.strokeRect(72, 72, 1056, 756); }
      x.textBaseline = 'alphabetic';
      if (t.layout === 3) { x.textAlign = 'center'; x.fillStyle = t.ink; x.font = `800 52px ${SERIF}`; x.fillText('이 글에서 다루는 내용', 600, 210); ornamentRule(x, 600, 240, 300, t.accent); x.textAlign = 'left'; }
      else if (L.title === 'center') { x.textAlign = 'center'; brushStroke(x, 540, 124, 120, 14, t.accent, r0); x.fillStyle = t.ink; x.font = `800 54px ${t.font}`; x.fillText('이 글에서 다루는 내용', 600, 196); x.textAlign = 'left'; }
      else { brushStroke(x, 100, 96, 130, 14, t.accent, r0); x.fillStyle = t.ink; x.font = `800 56px ${t.font}`; x.fillText('이 글에서 다루는 내용', 100, 172); }
      const top = t.layout === 3 ? 280 : L.title === 'center' ? 250 : 230, bottom = 760, gap = (bottom - top) / Math.max(items.length, 1);
      x.textBaseline = 'middle';
      items.forEach((it, i) => {
        const y = top + gap * (i + 0.5);
        const no = String(i + 1).padStart(2, '0');
        if (t.layout === 2) { // 동그라미 번호
          x.fillStyle = t.accent; x.beginPath(); x.arc(L.x0 + 30, y, 30, 0, 7); x.fill();
          x.fillStyle = t.light ? '#ffffff' : t.bg; x.font = `800 28px ${SANS}`; x.textAlign = 'center'; x.fillText(String(i + 1), L.x0 + 30, y + 1); x.textAlign = 'left';
        } else if (t.layout === 3) { x.fillStyle = t.accent; x.font = `700 40px ${SERIF}`; x.fillText(roman(i + 1), L.x0, y); }
        else { x.fillStyle = t.accent; x.font = `800 40px ${SANS}`; x.fillText(no, L.x0, y); }
        x.fillStyle = t.ink;
        const tx = L.x0 + 100, tw = L.w - 120;
        let f = fit(x, it, tw, 1, 40, 30, 700, SANS);
        if (x.measureText(it).width > tw) f = fit(x, it, tw, 2, 34, 24, 700, SANS);
        f.lines.forEach((ln, k) => x.fillText(ln, tx, y - ((f.lines.length - 1) * f.size * 1.2) / 2 + k * f.size * 1.2));
        if (i < items.length - 1 && t.layout !== 2 && t.layout !== 3) { x.fillStyle = line; x.fillRect(L.x0, y + gap / 2, L.w, 2); }
      });
    } else if (bgImage) {
      c.width = 1200; c.height = 900;
      const r = Math.max(1200 / bgImage.width, 900 / bgImage.height);
      x.drawImage(bgImage, (1200 - bgImage.width * r) / 2, (900 - bgImage.height * r) / 2, bgImage.width * r, bgImage.height * r);
      const g = x.createLinearGradient(0, 0, 0, 900);
      g.addColorStop(0, 'rgba(18,24,30,.35)'); g.addColorStop(1, 'rgba(18,24,30,.8)');
      x.fillStyle = g; x.fillRect(0, 0, 1200, 900);
      x.fillStyle = '#fff'; x.textBaseline = 'middle';
      const f = fit(x, text, 980, 5, 88, 44, 800, NAVER, true);
      const lh = f.size * 1.3;
      f.lines.forEach((ln, i) => x.fillText(ln, 110, 430 - ((f.lines.length - 1) * lh) / 2 + i * lh));
      x.fillStyle = t.accent; x.fillRect(110, 430 + (f.lines.length * lh) / 2 + 24, 120, 8);
    } else {
      c.width = 1200; c.height = 900;
      plate(x, 1200, 900, t, seed + kind);
      const top = logo ? 290 : 150;
      const rule = t.light ? 'rgba(0,0,0,.14)' : 'rgba(255,255,255,.18)';
      if (t.layout === 3) { // 신전: 양옆 기둥 사이 가운데에 명조 제목
        temple(x, 1200, 900, t, seed, { cw: 100, top: logo ? 270 : 130, bottom: 790, m: 60 });
        x.textAlign = 'center'; x.textBaseline = 'alphabetic';
        x.fillStyle = t.accent; x.font = `700 32px ${NAVER}`; x.fillText(t.label, 600, logo ? 330 : 220);
        ornamentRule(x, 600, logo ? 356 : 248, 260, t.accent);
        x.fillStyle = t.ink; x.textBaseline = 'middle';
        const f = fit(x, text, 760, 4, logo ? 70 : 80, 40, 800, NAVER, true);
        const lh = f.size * 1.3, mid = logo ? 550 : 480;
        f.lines.forEach((ln, i) => x.fillText(ln, 600, mid - ((f.lines.length - 1) * lh) / 2 + i * lh));
        ornamentRule(x, 600, mid + (f.lines.length * lh) / 2 + 34, 180, t.accent);
        x.textAlign = 'left';
      } else if (t.layout === 1) { // 가운데 액자: 겹테두리 안에 가운데 정렬
        if (t.epic !== '로코코') { x.strokeStyle = rgba(t.light ? t.ink : '#ffffff', 0.3); x.lineWidth = 2; x.strokeRect(56, 56, 1088, 788); x.strokeRect(70, 70, 1060, 760); }
        x.textAlign = 'center'; x.textBaseline = 'alphabetic';
        x.fillStyle = t.accent; x.font = `700 34px ${NAVER}`; x.fillText('— ' + t.label + ' —', 600, logo ? 300 : 230);
        x.fillStyle = t.ink; x.textBaseline = 'middle';
        const f = fit(x, text, 900, 4, logo ? 80 : 90, 44, 800, NAVER, true);
        const lh = f.size * 1.3, mid = logo ? 540 : 480;
        f.lines.forEach((ln, i) => x.fillText(ln, 600, mid - ((f.lines.length - 1) * lh) / 2 + i * lh));
        brushStroke(x, 520, mid + (f.lines.length * lh) / 2 + 36, 160, 16, t.accent, r0);
        x.textAlign = 'left';
      } else if (t.layout === 2) { // 옆 띠: 왼쪽 세로 색띠, 제목은 아래쪽에 크게
        x.fillStyle = t.accent; x.fillRect(0, 0, 48, 900);
        x.textBaseline = 'alphabetic'; x.fillStyle = t.accent; x.font = `700 34px ${NAVER}`; x.fillText(t.label, 110, top + 40);
        x.fillStyle = t.ink; x.textBaseline = 'alphabetic';
        const f = fit(x, text, 980, 4, logo ? 84 : 96, 44, 800, NAVER, true);
        const lh = f.size * 1.26;
        f.lines.forEach((ln, i) => x.fillText(ln, 110, 760 - (f.lines.length - 1 - i) * lh));
        brushStroke(x, 110, 806, t.hanji ? 520 : 700, 10, rgba(t.accent, 0.9), r0);
      } else {
        x.textBaseline = 'alphabetic';
        brushStroke(x, 106, top + 4, 170, 16, t.accent, r0);
        x.fillStyle = t.accent; x.font = `700 34px ${NAVER}`; x.fillText(t.label, 110, top + 60);
        x.fillStyle = t.ink; x.textBaseline = 'middle';
        const f = fit(x, text, 980, 4, logo ? 84 : 96, 44, 800, NAVER, true);
        const lh = f.size * 1.28;
        const mid = (top + 100 + 760) / 2;
        f.lines.forEach((ln, i) => x.fillText(ln, 110, mid - ((f.lines.length - 1) * lh) / 2 + i * lh));
        x.fillStyle = rule; x.fillRect(110, 790, t.hanji ? 820 : 980, 2);
      }
      if (t.hanji) seal(x, 1046, 812, 88, brand, r0); // 한지에는 붉은 낙관
    }
    // 학원 로고가 있으면 대표 이미지 왼쪽 위에 흰 판을 깔고 얹는다. 로고가 없으면 아무것도 바꾸지 않는다.
    if (logo && kind === 'thumb') {
      const maxW = 330, maxH = 130, pad = 22;
      const r = Math.min(maxW / logo.width, maxH / logo.height, 1.6);
      const w = Math.round(logo.width * r), h = Math.round(logo.height * r);
      x.save();
      x.fillStyle = 'rgba(255,255,255,.95)';
      x.beginPath(); x.roundRect(90, 70, w + pad * 2, h + pad * 2, 18); x.fill();
      x.drawImage(logo, 90 + pad, 70 + pad, w, h);
      x.restore();
    }
    if (brand && kind !== 'banner') {
      x.font = `700 32px ${kind === 'thumb' ? NAVER : SANS}`; x.textBaseline = 'alphabetic'; x.textAlign = 'left';
      if ((t.painted || t.epic) && !bgImage) { // 풍경 그림 위에서는 종이 띠를 깔아 글자가 묻히지 않게
        const bw = x.measureText(brand).width;
        x.fillStyle = 'rgba(250,245,232,.88)'; x.beginPath(); x.roundRect(94, 812, bw + 32, 48, 10); x.fill();
      }
      x.fillStyle = kind === 'thumb' && bgImage ? 'rgba(255,255,255,.85)' : t.sub;
      x.fillText(brand, 110, 846);
    }
    return toBlob(c, 'image/jpeg', 0.9);
  }
  const RATIOS = { '1:1': [1080, 1080], '4:5': [1080, 1350], '9:16': [1080, 1920] };
  const P = { green: '#1e4a3d', deep: '#143329', chalk: '#f4cf57', cream: '#f3f6f3', ink: '#18221e', sub: '#5a6861' };
  function lines(x, text, maxW, font) {
    x.font = font;
    return wrap(x, text, maxW);
  }
  // 카드 한 장. slide = {type:'cover'|'content'|'closing', tag, heading, sub, body, n, cta}, o = {ratio, brand, handle, bgImage}
  async function drawCard(s, i, total, o) {
    if (o.style === 'ai' || o.style === 'photo') return drawPhotoCard(s, i, total, o);
    if (VELVET[o.style]) return drawVelvetCard(s, i, total, o);
    const [W, H] = RATIOS[o.ratio] || RATIOS['4:5'];
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d');
    const pad = 84;
    const maxW = W - pad * 2;
    const photo = s.type === 'cover' && o.bgImage;
    const dark = s.type === 'cover';
    // 배경
    x.fillStyle = dark ? P.green : P.cream; x.fillRect(0, 0, W, H);
    if (photo) {
      const r = Math.max(W / o.bgImage.width, H / o.bgImage.height);
      x.drawImage(o.bgImage, (W - o.bgImage.width * r) / 2, (H - o.bgImage.height * r) / 2, o.bgImage.width * r, o.bgImage.height * r);
      const g = x.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(18,24,30,.30)'); g.addColorStop(1, 'rgba(18,24,30,.78)');
      x.fillStyle = g; x.fillRect(0, 0, W, H);
    }
    const fg = dark ? '#fff' : P.ink;
    // 상단: 학원 표지(이름 첫 글자 + 이름)
    x.fillStyle = dark ? '#fff' : P.green;
    x.beginPath(); x.roundRect(pad, 96, 44, 44, 13); x.fill();
    x.fillStyle = dark ? P.green : '#fff'; x.font = `800 26px ${SANS}`; x.textBaseline = 'middle'; x.textAlign = 'center';
    x.fillText([...String(o.brand || '')][0] || '', pad + 22, 119);
    x.textAlign = 'left'; x.fillStyle = fg; x.font = `800 34px ${SANS}`;
    x.fillText(o.brand || '', pad + 60, 119);
    x.textBaseline = 'alphabetic';
    // 본문 블록: 아래에서 위로 쌓는다
    const blocks = [];
    const add = (text, size, weight, family, color, gap, lh = 1.2) => {
      const f = fit(x, text, maxW, 4, size, Math.round(size * 0.6), weight, family);
      blocks.push({ lines: f.lines, size: f.size, weight, family, color, gap, lh });
    };
    if (s.type === 'cover') {
      if (s.tag) blocks.push({ tag: s.tag, gap: 34 });
      add(s.heading, 96, 900, SERIF, '#fff', 30, 1.18);
      if (s.sub) add(s.sub, 40, 700, SANS, 'rgba(255,255,255,.92)', 0, 1.4);
    } else if (s.type === 'closing') {
      blocks.push({ bar: true, gap: 36 });
      add(s.heading, 88, 900, SERIF, P.ink, 26, 1.18);
      if (s.sub) add(s.sub, 40, 700, SANS, P.sub, 44, 1.4);
      if (s.cta) blocks.push({ cta: s.cta, gap: 0 });
    } else {
      if (s.n) blocks.push({ label: `POINT ${s.n}`, gap: 20 });
      add(s.heading, 74, 900, SERIF, P.ink, 34, 1.18);
      if (s.body) add(s.body, 44, 500, SANS, P.sub, 0, 1.5);
    }
    const height = (b) => (b.lines ? b.lines.length * b.size * b.lh : b.tag ? 62 : b.bar ? 12 : b.label ? 34 : b.cta ? 92 : 0) + b.gap;
    const total_h = blocks.reduce((a, b) => a + height(b), 0) - (blocks.at(-1)?.gap || 0);
    const top = pet && pet !== 'none' ? Math.round(56 + 352 * ps) : 230; // 캐릭터 발치(책) 근처에서 글이 시작한다
    let y = s.type === 'cover' ? Math.max(top, H - 180 - total_h) : Math.max(top, (H - total_h) / 2 - 20);
    for (const b of blocks) {
      if (b.tag) {
        x.font = `800 30px ${SANS}`;
        const w = x.measureText(b.tag).width + 52;
        x.fillStyle = 'rgba(15,23,35,.78)'; x.beginPath(); x.roundRect(pad, y, w, 62, 31); x.fill(); // 밝은 바탕에서도 글이 보이도록 진한 바탕에 흰 글
        x.fillStyle = '#ffffff'; x.textBaseline = 'middle'; x.fillText(b.tag, pad + 26, y + 32); x.textBaseline = 'alphabetic';
      } else if (b.bar) {
        x.fillStyle = P.chalk; x.beginPath(); x.roundRect(pad, y, 120, 12, 6); x.fill();
      } else if (b.label) {
        x.fillStyle = P.green; x.font = `900 30px ${SANS}`; x.fillText(b.label, pad, y + 28);
      } else if (b.cta) {
        x.font = `800 38px ${SANS}`;
        const w = Math.min(maxW, x.measureText(b.cta).width + 80);
        x.fillStyle = P.green; x.beginPath(); x.roundRect(pad, y, w, 92, 18); x.fill();
        x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.fillText(b.cta, pad + 40, y + 47); x.textBaseline = 'alphabetic';
      } else {
        x.font = `${b.weight} ${b.size}px ${b.family}`; x.fillStyle = b.color;
        b.lines.forEach((ln, k) => x.fillText(ln, pad, y + b.size * b.lh * k + b.size * 0.95));
      }
      y += height(b);
    }
    // 하단
    x.font = `700 28px ${SANS}`; x.fillStyle = dark ? 'rgba(255,255,255,.9)' : P.sub;
    x.fillText(o.handle || '', pad, H - 84);
    x.textAlign = 'right'; x.fillText(s.type === 'cover' ? '넘겨보기 →' : `${i + 1} / ${total}`, W - pad, H - 84); x.textAlign = 'left';
    return toBlob(c, 'image/png');
  }

  // ── 벨벳 카드: 주름진 벨벳 바탕(남색·버건디) + 금박 나뭇잎. 사진 없이 캔버스로만 그린다. ──
  const VELVET = {
    navy: { base: '#060a1a', mid: '#101b4a', hi: '#2b44a8', sheen: '#6f86e6' },
    burgundy: { base: '#16040a', mid: '#4a0c1c', hi: '#8f1c36', sheen: '#e0728a' },
  };
  const IVORY = '#f6efe0';
  const VELVET_IMG = {};
  function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function goldGrad(x, x0, y0, x1, y1) {
    const g = x.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, '#8a6426'); g.addColorStop(0.25, '#e9cf8c'); g.addColorStop(0.5, '#b88a3a'); g.addColorStop(0.75, '#f7e7b4'); g.addColorStop(1, '#94702e');
    return g;
  }
  function velvetBg(x, W, H, pal, seed) {
    const r = rng(seed);
    x.fillStyle = pal.base; x.fillRect(0, 0, W, H);
    const fold = (color, width, blur, alpha) => {
      // 화면을 비스듬히 가로지르는 굽은 주름 한 줄
      const y0 = r() * H * 1.3 - H * 0.15, tilt = (r() - 0.35) * H * 0.55, bend = (r() - 0.5) * H * 0.5;
      x.save(); x.filter = `blur(${blur}px)`; x.globalAlpha = alpha; x.strokeStyle = color; x.lineWidth = width; x.lineCap = 'round';
      x.beginPath(); x.moveTo(-W * 0.2, y0);
      x.bezierCurveTo(W * 0.3, y0 + bend, W * 0.6, y0 + tilt - bend, W * 1.2, y0 + tilt);
      x.stroke(); x.restore();
    };
    for (let k = 0; k < 7; k += 1) fold(pal.mid, 150 + r() * 220, 70, 0.9);
    for (let k = 0; k < 9; k += 1) { fold('#000', 60 + r() * 120, 38, 0.75); fold(pal.hi, 26 + r() * 70, 26, 0.55 + r() * 0.3); }
    for (let k = 0; k < 6; k += 1) fold(pal.sheen, 5 + r() * 12, 9, 0.16 + r() * 0.2);
    // 벨벳 결(잔 알갱이)
    const n = document.createElement('canvas'); n.width = n.height = 256;
    const nx = n.getContext('2d'); const d = nx.createImageData(256, 256);
    for (let k = 0; k < d.data.length; k += 4) { const v = r() * 255; d.data[k] = d.data[k + 1] = d.data[k + 2] = v; d.data[k + 3] = 26; }
    nx.putImageData(d, 0, 0);
    x.save(); x.globalCompositeOperation = 'overlay'; x.fillStyle = x.createPattern(n, 'repeat'); x.fillRect(0, 0, W, H); x.restore();
    // 가장자리를 어둡게, 글 자리는 조금 가라앉힌다
    const vg = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,.18)'); vg.addColorStop(1, 'rgba(0,0,0,.72)');
    x.fillStyle = vg; x.fillRect(0, 0, W, H);
  }
  // 금박 잎가지: (x0,y0) 에서 angle 쪽으로 len 만큼 뻗는다.
  function sprig(x, x0, y0, angle, len, seed) {
    const r = rng(seed);
    x.save(); x.translate(x0, y0); x.rotate(angle);
    x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 8; x.shadowOffsetY = 3;
    const sway = len * 0.12, yAt = (t) => Math.sin(t * Math.PI) * -sway;
    x.strokeStyle = goldGrad(x, 0, 0, len, 0); x.lineWidth = 3; x.lineCap = 'round';
    x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(len / 2, -sway * 2, len, 0); x.stroke();
    const leaves = Math.max(6, Math.round(len / 46));
    for (let k = 1; k <= leaves; k += 1) {
      const t = k / (leaves + 0.6), side = k % 2 ? 1 : -1;
      const L = (64 + r() * 30) * (1 - t * 0.45), wd = L * 0.34, a = side * (0.62 + r() * 0.3);
      x.save(); x.translate(t * len, yAt(t)); x.rotate(a);
      x.fillStyle = goldGrad(x, 0, -wd, L, wd);
      x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(L * 0.45, -wd, L, 0); x.quadraticCurveTo(L * 0.45, wd, 0, 0); x.fill();
      x.shadowColor = 'transparent'; x.strokeStyle = 'rgba(70,46,10,.6)'; x.lineWidth = 1.4;
      x.beginPath(); x.moveTo(2, 0); x.lineTo(L * 0.92, 0); x.stroke();
      for (let v = 1; v <= 3; v += 1) { x.beginPath(); x.moveTo(L * v * 0.22, 0); x.lineTo(L * (v * 0.22 + 0.14), -wd * 0.5 * (1 - v * 0.2)); x.moveTo(L * v * 0.22, 0); x.lineTo(L * (v * 0.22 + 0.14), wd * 0.5 * (1 - v * 0.2)); x.stroke(); }
      x.restore();
      if (k % 3 === 0) { // 작은 열매
        x.save(); x.translate(t * len, yAt(t)); x.rotate(-side * 1.1); x.strokeStyle = '#c9a251'; x.lineWidth = 1.6;
        x.beginPath(); x.moveTo(0, 0); x.lineTo(26, 0); x.stroke();
        x.fillStyle = goldGrad(x, 20, -6, 34, 6); x.beginPath(); x.arc(30, 0, 6, 0, Math.PI * 2); x.fill(); x.restore();
      }
    }
    x.restore();
  }
  function spaced(x, text, cx, y, gap) { // 글자 사이를 벌려 가운데에 쓴다
    const ch = [...String(text)], ws = ch.map((c) => x.measureText(c).width);
    let px = cx - (ws.reduce((a, b) => a + b, 0) + gap * (ch.length - 1)) / 2;
    x.save(); x.textAlign = 'left'; ch.forEach((c, k) => { x.fillText(c, px, y); px += ws[k] + gap; }); x.restore();
  }
  // 바탕: 벨벳 사진(public/velvet/<모양>.jpg)을 쓰고, 못 읽으면 그려서 대신한다. 장마다 좌우·위아래를 뒤집어 주름이 겹쳐 보이지 않게 한다.
  async function velvetFill(x, W, H, style, i) {
    const pal = VELVET[style] || VELVET.navy;
    const photo = await (VELVET_IMG[style] || (VELVET_IMG[style] = loadUrl(`/velvet/${style}.jpg`)));
    if (photo) {
      const k = Math.max(W / photo.width, H / photo.height), fx = i % 2 ? -1 : 1, fy = i % 4 > 1 ? -1 : 1;
      x.save(); x.translate(W / 2, H / 2); x.scale(fx, fy); x.drawImage(photo, (-photo.width * k) / 2, (-photo.height * k) / 2, photo.width * k, photo.height * k); x.restore();
      const vg = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.2, W / 2, H / 2, Math.max(W, H) * 0.75);
      vg.addColorStop(0, 'rgba(0,0,0,.22)'); vg.addColorStop(1, 'rgba(0,0,0,.55)');
      x.fillStyle = vg; x.fillRect(0, 0, W, H);
    } else velvetBg(x, W, H, pal, 7 + i * 131 + (style === 'burgundy' ? 977 : 0));
  }
  async function drawVelvetCard(s, i, total, o) {
    const [W, H] = RATIOS[o.ratio] || RATIOS['4:5'];
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'), cx = W / 2, pad = 110, maxW = W - pad * 2;
    const photoBg = o.style === 'photo' && o.bgImage;
    if (photoBg) { // 실사 사진을 꽉 채우고, 글자가 읽히게 어둡게 덮는다
      const k = Math.max(W / photoBg.width, H / photoBg.height);
      x.drawImage(photoBg, (W - photoBg.width * k) / 2, (H - photoBg.height * k) / 2, photoBg.width * k, photoBg.height * k);
      const g = x.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(8,12,22,.62)'); g.addColorStop(0.5, 'rgba(8,12,22,.7)'); g.addColorStop(1, 'rgba(8,12,22,.8)');
      x.fillStyle = g; x.fillRect(0, 0, W, H);
    } else await velvetFill(x, W, H, o.style, i);
    const gold = goldGrad(x, pad, 0, W - pad, 0);
    // 금박 테두리(가는 두 줄)와 네 귀의 잎가지
    const m = 46;
    x.strokeStyle = gold; x.lineWidth = 2; x.strokeRect(m, m, W - m * 2, H - m * 2);
    x.globalAlpha = 0.45; x.lineWidth = 1; x.strokeRect(m + 12, m + 12, W - m * 2 - 24, H - m * 2 - 24); x.globalAlpha = 1;
    const big = s.type !== 'content', L = big ? 340 : 260;
    if (!photoBg) { sprig(x, m + 6, m + 6, 0.62, L, 11 + i); sprig(x, W - m - 6, m + 6, Math.PI - 0.62, L, 23 + i); }
    const foot = [o.handle, s.type === 'cover' ? '넘겨보기 →' : `${i + 1} / ${total}`].filter(Boolean).join('   ·   ');
    if (big && !photoBg) { // 아래 잎가지는 맨 아랫줄 글자에 닿지 않는 길이로 줄인다
      x.font = `700 28px ${SERIF}`;
      const room = cx - x.measureText(foot).width / 2 - (m + 6) - 50;
      const Lb = Math.max(110, Math.min(L * 0.85, room / Math.cos(0.62)));
      sprig(x, m + 6, H - m - 6, -0.62, Lb, 37 + i); sprig(x, W - m - 6, H - m - 6, Math.PI + 0.62, Lb, 41 + i);
    }
    x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 14; x.shadowOffsetY = 4; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    // 상단: 학원 이름
    x.fillStyle = gold; x.font = `800 46px ${SERIF}`; spaced(x, o.brand || '', cx, big ? 330 : 250, 10);
    const blocks = [];
    const add = (text, size, weight, color, gap, lh = 1.3, lines = 4) => { const f = fit(x, text, maxW, lines, size, Math.round(size * 0.6), weight, SERIF); blocks.push({ lines: f.lines, size: f.size, weight, color, gap, lh }); };
    if (s.type === 'cover') {
      if (s.tag) blocks.push({ small: s.tag, gap: 34 });
      add(s.heading, 88, 800, IVORY, 44);
      blocks.push({ rule: true, gap: 44 });
      if (s.sub) add(s.sub, 40, 700, gold, 0, 1.5, 3);
    } else if (s.type === 'closing') {
      add(s.heading, 80, 800, IVORY, 36);
      if (s.sub) add(s.sub, 42, 700, gold, 64, 1.4, 2);
      if (s.cta) blocks.push({ cta: s.cta, gap: 0 });
    } else {
      blocks.push({ small: `POINT ${s.n}`, gap: 30 });
      add(s.heading, 72, 800, IVORY, 40);
      blocks.push({ rule: true, gap: 44 });
      if (s.body) add(s.body, 42, 500, 'rgba(246,239,224,.9)', 0, 1.6, 5);
    }
    if (blocks.length && blocks.at(-1).rule) blocks.pop();
    const height = (b) => (b.lines ? b.lines.length * b.size * b.lh : b.small ? 34 : b.rule ? 2 : b.cta ? 110 : 0) + b.gap;
    const th = blocks.reduce((a, b) => a + height(b), 0) - (blocks.at(-1)?.gap || 0);
    let y = Math.max(big ? 400 : 320, (H - th) / 2 + (big ? 40 : 30));
    for (const b of blocks) {
      if (b.small) { x.fillStyle = gold; x.font = `700 30px ${SERIF}`; spaced(x, b.small, cx, y + 28, 12); }
      else if (b.rule) { x.save(); x.shadowColor = 'transparent'; const g = x.createLinearGradient(cx - 150, 0, cx + 150, 0); g.addColorStop(0, 'rgba(233,207,140,0)'); g.addColorStop(0.5, '#e9cf8c'); g.addColorStop(1, 'rgba(233,207,140,0)'); x.fillStyle = g; x.fillRect(cx - 150, y, 300, 2); x.restore(); }
      else if (b.cta) {
        x.font = `700 40px ${SERIF}`;
        const w = Math.min(maxW, x.measureText(b.cta + '   ↗').width + 120);
        x.save(); x.shadowColor = 'transparent'; x.fillStyle = 'rgba(0,0,0,.28)'; x.fillRect(cx - w / 2, y, w, 110); x.strokeStyle = gold; x.lineWidth = 2; x.strokeRect(cx - w / 2, y, w, 110); x.restore();
        x.fillStyle = IVORY; x.textBaseline = 'middle'; x.fillText(b.cta + '   ↗', cx, y + 57); x.textBaseline = 'alphabetic';
      } else { x.font = `${b.weight} ${b.size}px ${SERIF}`; x.fillStyle = b.color; b.lines.forEach((ln, k) => x.fillText(ln, cx, y + b.size * b.lh * k + b.size * 0.95)); }
      y += height(b);
    }
    // 하단
    x.fillStyle = gold; x.font = `700 28px ${SERIF}`;
    x.fillText(foot, cx, H - (big ? 150 : 104));
    return toBlob(c, 'image/png');
  }
  // ── 실사 카드: 카드마다 글에 맞게 새로 만든 사진을 꽉 채우고, 아래쪽을 어둡게 덮어 글자만 얹는다.
  // 테두리·잎가지·캐릭터 같은 꾸밈은 넣지 않는다 (원장 지시 2026-12-05: 템플릿 대신 글에 맞는 실사).
  async function drawPhotoCard(s, i, total, o) {
    const [W, H] = RATIOS[o.ratio] || RATIOS['4:5'];
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'), pad = 84, maxW = W - pad * 2;
    const ACC = '#ffd27a';
    if (o.bgImage) {
      const k = Math.max(W / o.bgImage.width, H / o.bgImage.height);
      x.drawImage(o.bgImage, (W - o.bgImage.width * k) / 2, (H - o.bgImage.height * k) / 2, o.bgImage.width * k, o.bgImage.height * k);
    } else { // 사진을 못 만든 장: 무늬 없는 짙은 바탕
      const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#2b3442'); g.addColorStop(1, '#141a24');
      x.fillStyle = g; x.fillRect(0, 0, W, H);
    }
    // 글자가 읽히도록: 위는 살짝, 아래는 짙게
    const top = x.createLinearGradient(0, 0, 0, 260); top.addColorStop(0, 'rgba(10,14,20,.55)'); top.addColorStop(1, 'rgba(10,14,20,0)');
    x.fillStyle = top; x.fillRect(0, 0, W, 260);
    const bot = x.createLinearGradient(0, H * 0.32, 0, H); bot.addColorStop(0, 'rgba(10,14,20,0)'); bot.addColorStop(0.45, 'rgba(10,14,20,.62)'); bot.addColorStop(1, 'rgba(10,14,20,.9)');
    x.fillStyle = bot; x.fillRect(0, H * 0.32, W, H * 0.68);
    x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 12; x.shadowOffsetY = 2;
    // 위: 학원 이름(글자만)
    x.fillStyle = '#fff'; x.font = `800 32px ${SANS}`; x.textBaseline = 'middle'; x.textAlign = 'left';
    x.fillText(o.brand || '', pad, 108);
    if (s.type !== 'cover') { x.textAlign = 'right'; x.font = `700 28px ${SANS}`; x.fillStyle = 'rgba(255,255,255,.85)'; x.fillText(`${i + 1} / ${total}`, W - pad, 108); x.textAlign = 'left'; }
    x.textBaseline = 'alphabetic';
    const blocks = [];
    const add = (text, size, weight, color, gap, lh, lines) => { const f = fit(x, text, maxW, lines, size, Math.round(size * 0.6), weight, SANS); blocks.push({ lines: f.lines, size: f.size, weight, color, gap, lh }); };
    if (s.type === 'cover') {
      if (s.tag) blocks.push({ tag: s.tag, gap: 30 });
      add(s.heading, 92, 900, '#fff', 28, 1.2, 4);
      if (s.sub) add(s.sub, 40, 600, 'rgba(255,255,255,.9)', 0, 1.45, 3);
    } else if (s.type === 'closing') {
      add(s.heading, 80, 900, '#fff', 24, 1.2, 4);
      if (s.sub) add(s.sub, 40, 600, 'rgba(255,255,255,.9)', 40, 1.45, 2);
      if (s.cta) blocks.push({ cta: s.cta, gap: 0 });
    } else {
      blocks.push({ label: `POINT ${s.n}`, gap: 18 });
      add(s.heading, 72, 900, '#fff', 26, 1.2, 4);
      if (s.body) add(s.body, 40, 500, 'rgba(255,255,255,.9)', 0, 1.55, 5);
    }
    const height = (b) => (b.lines ? b.lines.length * b.size * b.lh : b.tag ? 58 : b.label ? 34 : b.cta ? 88 : 0) + b.gap;
    const th = blocks.reduce((a, b) => a + height(b), 0) - (blocks.at(-1)?.gap || 0);
    let y = Math.max(200, H - 150 - th);
    for (const b of blocks) {
      if (b.tag) {
        x.font = `800 28px ${SANS}`;
        const w = x.measureText(b.tag).width + 48;
        x.save(); x.shadowColor = 'transparent'; x.fillStyle = ACC; x.beginPath(); x.roundRect(pad, y, w, 58, 29); x.fill(); x.restore();
        x.fillStyle = '#1b2230'; x.textBaseline = 'middle'; x.save(); x.shadowColor = 'transparent'; x.fillText(b.tag, pad + 24, y + 30); x.restore(); x.textBaseline = 'alphabetic';
      } else if (b.label) {
        x.fillStyle = ACC; x.font = `900 30px ${SANS}`; x.fillText(b.label, pad, y + 28);
      } else if (b.cta) {
        x.font = `800 36px ${SANS}`;
        const w = Math.min(maxW, x.measureText(b.cta + '  →').width + 72);
        x.save(); x.shadowColor = 'transparent'; x.fillStyle = '#fff'; x.beginPath(); x.roundRect(pad, y, w, 88, 44); x.fill();
        x.fillStyle = '#1b2230'; x.textBaseline = 'middle'; x.fillText(b.cta + '  →', pad + 36, y + 46); x.restore(); x.textBaseline = 'alphabetic';
      } else {
        x.font = `${b.weight} ${b.size}px ${SANS}`; x.fillStyle = b.color;
        b.lines.forEach((ln, k) => x.fillText(ln, pad, y + b.size * b.lh * k + b.size * 0.95));
      }
      y += height(b);
    }
    // 아래
    x.font = `700 28px ${SANS}`; x.fillStyle = 'rgba(255,255,255,.85)';
    x.fillText(o.handle || '', pad, H - 76);
    if (s.type === 'cover') { x.textAlign = 'right'; x.fillText('넘겨보기 →', W - pad, H - 76); x.textAlign = 'left'; }
    return toBlob(c, 'image/png');
  }
  function loadUrl(url) {
    return new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = url; });
  }
  // 로고 파일을 가로 600px 이하 PNG 로 줄인다 (투명 배경은 그대로 둔다).
  async function logoToPng(file) {
    const img = await load(file);
    const w = Math.min(600, img.width), h = Math.round((img.height * w) / img.width);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    return toBlob(c, 'image/png');
  }
  // 모양 「자동」: 카드는 늘 새 실사 사진(ai). 글자 이미지는 글 이름·제목에 든 말로 주제 색을 고른다(원장 지시 2026-12-06).
  function autoStyle(id, kind, hasPhotos) {
    if (kind === 'card') return 'ai'; // 카드는 고정 틀 없이 카드마다 글에 맞춘 실사 사진 (원장 지시 2026-12-05)
    return topicOf(id).key + ':' + (hash(String(id).normalize('NFC')) % VARIANTS); // 글마다 바탕·색이 달라진다 (원장 지시 2026-12-06)
  }
  // 그리는 방식을 바꿀 때마다 올린다. 이 값이 다르면 예전 방식으로 그린 글자 이미지를 새로 그린다.
  const DRAW_VERSION = '2026-12-06e';
  return { DRAW_VERSION, STYLES, topicOf, lookOfKey, randomLook, fitStyles, resizeToJpeg, drawTextImage, drawCard, loadUrl, logoToPng, autoStyle };
})();
