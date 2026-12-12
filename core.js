// 영상·책 요약 노트 — 화면과 상관없는 계산 모음(주소 종류 알아내기, 클로드 요청문, 마크다운 보여 주기·파일 만들기, 찾기·정렬, 백업 합치기).
// 폰(브라우저)에서는 window.MemoCore, 시험(node)에서는 require('./core.js')로 쓴다.
(function (root) {
  'use strict';
  const TYPES = { video: '영상', web: '글', book: '책', etc: '기타' };
  const YT_HOSTS = /^(?:www\.|m\.|music\.)?(?:youtube\.com|youtube-nocookie\.com)$/i;
  const ID_RE = /^[A-Za-z0-9_-]{11}$/;

  // 유튜브 주소(또는 11자리 영상 번호)에서 영상 번호를 꺼낸다. 못 찾으면 null.
  function ytId(input) {
    let s = String(input == null ? '' : input).trim();
    if (!s) return null;
    if (ID_RE.test(s)) return s;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
      if (/^(?:www\.|m\.|music\.)?(?:youtube\.com|youtube-nocookie\.com|youtu\.be)\//i.test(s)) s = 'https://' + s;
      else return null;
    }
    let u;
    try { u = new URL(s); } catch (e) { return null; }
    const host = u.hostname.toLowerCase();
    let cand = null;
    if (host === 'youtu.be' || host === 'www.youtu.be') {
      cand = u.pathname.split('/')[1];
    } else if (YT_HOSTS.test(host)) {
      const parts = u.pathname.split('/').filter(Boolean);
      if (parts[0] === 'watch' || u.pathname === '/') cand = u.searchParams.get('v');
      else if (['shorts', 'embed', 'live', 'v', 'e'].indexOf(parts[0]) >= 0) cand = parts[1];
      else if (parts[0] === 'attribution_link') {
        const inner = u.searchParams.get('u') || '';
        const m = inner.match(/[?&]v=([A-Za-z0-9_-]{11})/);
        cand = m ? m[1] : null;
      }
    } else return null;
    cand = cand ? decodeURIComponent(cand).slice(0, 11) : null;
    return cand && ID_RE.test(cand) ? cand : null;
  }
  const ytThumb = (id, q) => 'https://img.youtube.com/vi/' + id + '/' + (q || 'hqdefault') + '.jpg';
  const ytWatch = (id) => 'https://www.youtube.com/watch?v=' + id;

  function pad(n) { return String(n).padStart(2, '0'); }
  function todayStr(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  // 꼬리표: 쉼표·띄어쓰기·#으로 나눈다. 같은 것은 한 번만.
  function parseTags(v) {
    const arr = Array.isArray(v) ? v : String(v == null ? '' : v).split(/[,\s#、，]+/);
    const out = [];
    arr.forEach((t) => { t = String(t).replace(/^#+/, '').trim().slice(0, 30); if (t && out.indexOf(t) < 0) out.push(t); });
    return out.slice(0, 20);
  }

  function newNote(p) {
    const now = Date.now();
    return normalizeNote(Object.assign({ id: uid(), type: 'video', date: todayStr(), createdAt: now, updatedAt: now }, p || {}));
  }
  // 가져온 백업 등 바깥 자료를 안전한 모양으로 바꾼다. 쓸 수 없으면 null.
  function normalizeNote(o) {
    if (!o || typeof o !== 'object') return null;
    const str = (v, max) => (v == null ? '' : String(v)).slice(0, max);
    const id = str(o.id, 40).replace(/[^\w-]/g, '');
    if (!id) return null;
    const type = TYPES[o.type] ? o.type : 'etc';
    const stars = Math.max(0, Math.min(5, Math.round(Number(o.stars) || 0)));
    const date = /^\d{4}-\d{2}-\d{2}$/.test(o.date) ? o.date : todayStr(new Date(Number(o.createdAt) || Date.now()));
    const n = {
      id, type,
      title: str(o.title, 300), author: str(o.author, 200), link: str(o.link, 2000),
      memo: str(o.memo, 50000), summary: str(o.summary, 50000),
      tags: parseTags(o.tags), date, stars, again: !!o.again,
      createdAt: Number(o.createdAt) || Date.now(), updatedAt: Number(o.updatedAt) || Number(o.createdAt) || Date.now(),
      summaryAt: Number(o.summaryAt) || 0,
    };
    return n;
  }
  const hasContent = (n) => !!(n && (String(n.title || '').trim() || String(n.link || '').trim() || String(n.memo || '').trim() || String(n.summary || '').trim()));

  // ── 붙여넣은 글에서 종류 알아내기 (v1.2.0) ──
  // 유튜브 주소 → 영상, 다른 주소 → 글·책 페이지, 주소 없는 글 → 책 제목. 빈칸이면 kind ''.
  const URL_RE = /(https?:\/\/[^\s<>"'`]+)|((?:www\.)[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s<>"'`]*)?)|(\b(?:youtu\.be|(?:m\.)?youtube\.com)\/[^\s<>"'`]+)|(\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|kr|io|me|ly|ai|dev|app|blog|info|tv|news|co)(?:\/[^\s<>"'`]*)?)/i;
  function cleanUrl(u) {
    u = String(u || '').replace(/[.,;:!?。，、」』)\]>]+$/, (tail) => {
      // 주소 안에 여는 괄호가 있으면 닫는 괄호는 남긴다
      if (tail[0] === ')' && u.indexOf('(') >= 0) return tail.replace(/[^)]/g, '').slice(0, 1);
      return '';
    });
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    return u;
  }
  function detectInput(text) {
    const s = String(text == null ? '' : text).replace(/\r\n?/g, '\n').trim();
    if (!s) return { kind: '', type: '', link: '', title: '', id: null, host: '' };
    const m = s.match(URL_RE);
    if (m) {
      const link = cleanUrl(m[0]);
      let host = '';
      try { host = new URL(link).hostname.replace(/^www\./, ''); } catch (e) { host = ''; }
      // 공유할 때 같이 붙는 제목("[네이버 블로그] 제목 https://…") — 주소를 뺀 나머지
      const rest = s.replace(m[0], ' ').replace(/\s+/g, ' ').replace(/^[\s\-–—:|·]+|[\s\-–—:|·]+$/g, '').trim();
      const id = ytId(link);
      if (id) return { kind: 'video', type: 'video', link, title: rest.slice(0, 300), id, host };
      return { kind: 'web', type: 'web', link, title: rest.slice(0, 300), id: null, host };
    }
    const id = ytId(s);
    if (id && /\d/.test(s) && /[A-Za-z]/.test(s)) return { kind: 'video', type: 'video', link: ytWatch(id), title: '', id, host: 'youtube.com' };
    const lines = s.split('\n').map((x) => x.trim()).filter(Boolean);
    return { kind: 'book', type: 'book', link: '', title: lines[0].slice(0, 300), memo: lines.slice(1).join('\n'), id: null, host: '' };
  }

  // ── 집 PC 클로드에게 보낼 요약 요청문 ──
  // 답은 마크다운 + 이 앱만의 색 표시. 앱이 색 입혀 보여 준다(renderMd).
  const MD_RULES = [
    '[쓰는 법 — 마크다운]',
    '- 쉬운 한국어, 짧은 문장. 인사말·머리말·맺음말 없이 아래 양식 순서대로만 쓰세요.',
    '- 첫 줄은 "# " 뒤에 실제 제목(영상·글·책의 진짜 제목)을 쓰세요. 제목을 모르면 "# 제목 확인 필요".',
    '- 쓸 수 있는 것: ## 큰 제목, ### 작은 제목, **굵게**, - 목록, 1. 번호 목록, > 핵심 한 줄, 표(| 칸 | 칸 |, 비교할 때만).',
    '- 색 표시 (이 앱이 색으로 보여 줘요. 꼭 이 모양 그대로):',
    '  {빨강|주의·위험·틀리기 쉬운 것·확인 못 함}',
    '  {파랑|숫자·날짜·이름 같은 사실}',
    '  {초록|해 볼 것·좋은 방법}',
    '  ==가장 중요한 한 구절== (형광펜)',
    '- 색 표시는 꼭 필요한 곳에만, 한 줄에 1~2개. 색 표시 안에 다른 표시(굵게·링크)는 넣지 마세요.',
    '- HTML 태그는 쓰지 마세요. 양식에 있는 제목 이모지는 그대로 두세요.',
  ].join('\n');

  // 영상은 사람별 핵심까지 길게(12-12 사장님: "진행자와 패널이 하는 핵심을, 글자 수가 많더라도")
  const VIDEO_FORMAT = [
    '# (영상 실제 제목)',
    '',
    '## 📌 한 줄 요약',
    '> (영상 전체를 한두 문장으로)',
    '',
    '## 🎬 영상 정보',
    '- 채널 · 올린 날 · 길이',
    '',
    '## 👥 나온 사람',
    '- **진행자**: (이름) — (역할)',
    '- **손님/패널**: (이름) — (영상에서 소개된 직업·경력·책)',
    '',
    '## ⏱ 흐름 (시간 순서)',
    '- {파랑|[시작~끝 시간]} 무슨 이야기 (5~12개)',
    '',
    '## 🗣 사람별 핵심',
    '### 진행자 (이름)',
    '- 던진 핵심 질문과 정리한 말',
    '### 손님 (이름)',
    '1. **주장** — 근거·예시·숫자 (2~4문장, 빠짐없이. 보통 6~15개. 패널이 여럿이면 사람마다 따로)',
    '',
    '## ✅ 가장 중요한 결론',
    '1. ',
    '2. ',
    '3. ',
    '',
    '## 💬 기억할 말·숫자',
    '> "인상 깊은 말" (시간)',
    '- {파랑|숫자·이름·책·도구}',
    '',
    '## 🛠 내가 써먹을 것',
    '- **업무**: {초록|바로 해 볼 것}',
    '- **생활**: {초록|바로 해 볼 것}',
    '',
    '## ⚠️ 확인 필요한 것',
    '- {빨강|확인 못 한 내용, 내 메모와 다른 내용, 다시 봐야 할 숫자·이름}',
    '',
    '## 📚 읽은 자료',
    '- (자막 전체·설명란 등 실제로 읽은 것 / 못 읽은 것)',
  ].join('\n');

  // 기사·블로그·책 소개 페이지
  const WEB_FORMAT = [
    '# (글의 실제 제목)',
    '',
    '## 📌 한 줄 요약',
    '> (글 전체를 한두 문장으로)',
    '',
    '## 📰 글 정보',
    '- 출처(사이트) · 쓴 사람 · 날짜 (모르면 "확인 필요")',
    '- 종류: 기사 / 블로그 / 책 소개 / 기타',
    '',
    '## 🧭 글의 흐름',
    '- 앞부분부터 끝까지 부분별로 무슨 이야기인지 (4~10개)',
    '',
    '## 🔑 핵심 내용',
    '1. **주장·내용** — 근거·예시·숫자 (2~4문장, 빠짐없이. 보통 5~12개)',
    '',
    '## ✅ 가장 중요한 결론',
    '1. ',
    '2. ',
    '3. ',
    '',
    '## 💬 기억할 말·숫자',
    '> "글에서 그대로 옮긴 중요한 문장"',
    '- {파랑|숫자·이름·책·도구}',
    '',
    '## 🛠 내가 써먹을 것',
    '- **업무**: {초록|바로 해 볼 것}',
    '- **생활**: {초록|바로 해 볼 것}',
    '',
    '## ⚠️ 확인 필요한 것',
    '- {빨강|확인 못 한 내용, 광고·과장 같은 부분, 다시 봐야 할 숫자·이름}',
    '',
    '## 📚 읽은 자료',
    '- (실제로 열어서 읽은 주소 / 못 읽은 것)',
  ].join('\n');

  // 책 (제목만 있을 때)
  const BOOK_FORMAT = [
    '# (책 제목)',
    '',
    '## 📌 한 줄 요약',
    '> (이 책이 말하는 것을 한두 문장으로)',
    '',
    '## 📚 책 정보',
    '- 지은이 · 출판사 · 나온 해 (확인한 것만)',
    '',
    '## 🧭 책의 흐름',
    '- 장(부)별로 무슨 이야기인지 (차례를 확인한 만큼)',
    '',
    '## 🔑 핵심 내용',
    '1. **주장·내용** — 근거·예시 (2~4문장. 보통 5~10개)',
    '',
    '## ✅ 가장 중요한 결론',
    '1. ',
    '2. ',
    '3. ',
    '',
    '## 💬 기억할 말·숫자',
    '- ',
    '',
    '## 🛠 내가 써먹을 것',
    '- **업무**: {초록|바로 해 볼 것}',
    '- **생활**: {초록|바로 해 볼 것}',
    '',
    '## ⚠️ 확인 필요한 것',
    '- {빨강|확인 못 한 내용, 같은 제목의 다른 책일 가능성 등}',
    '',
    '## 📚 읽은 자료',
    '- (실제로 열어서 읽은 주소. 없으면 "없음")',
  ].join('\n');

  function buildPrompt(note, opt) {
    const n = normalizeNote(note) || newNote();
    const who = String((opt && opt.who) || '').trim() || '작은 사업을 하는 사장님';
    const L = [];
    const memo = n.memo.trim() ? n.memo.trim() : '(메모 없음)';
    let format = WEB_FORMAT;
    if (n.type === 'video') {
      const id = ytId(n.link);
      format = VIDEO_FORMAT;
      // 첫 줄 "유튜브 영상을 요약"과 "영상 번호:"는 집 PC 처리기가 자막을 붙이는 신호 — 바꾸지 말 것
      L.push('아래 유튜브 영상을 요약해 주세요.', '');
      L.push('[영상 정보]');
      if (id) { L.push('- 주소: ' + ytWatch(id)); L.push('- 영상 번호: ' + id); }
      else if (n.link.trim()) L.push('- 주소(유튜브 번호를 못 찾음): ' + n.link.trim());
      else L.push('- 주소: 없음');
      L.push('- 내가 적은 제목: ' + (n.title.trim() || '(없음)'));
      L.push('- 본 날: ' + n.date);
      L.push('', '[내 메모]', memo, '');
      L.push('[읽는 방법]');
      L.push('1. 이 영상의 제목·설명란·자막(대본) 전체를 처음부터 끝까지 읽은 뒤 쓰세요. 앞부분이나 제목만 보고 쓰지 마세요.');
      L.push('   (집 PC 처리기는 자막 전체를 직접 받아 이 요청문 뒤에 붙여 줍니다.)');
      L.push('2. 진행자와 손님·패널을 가려내고, 사람마다 한 핵심 말을 근거·예시·숫자와 함께 빠짐없이 정리하세요. 글이 길어져도 괜찮습니다.');
      L.push('3. 실제로 읽은 내용과 내 메모만 근거로 쓰세요. 짐작해서 지어내지 마세요. 읽지 못한 부분은 "확인 못 함"이라고 쓰세요.');
      L.push('4. 자막을 못 읽었으면 제목 다음 줄에 "{빨강|영상 내용 확인 못 함 — 내 메모 기준}" 이라고 쓰고 내 메모만으로 정리하세요.');
    } else if (n.type === 'book' && !n.link.trim()) {
      format = BOOK_FORMAT;
      L.push('아래 책을 요약해 주세요.', '');
      L.push('[책 정보]');
      L.push('- 책 제목: ' + (n.title.trim() || '(없음)'));
      L.push('- 지은이: ' + (n.author.trim() || '(모름)'));
      L.push('- 읽은 날: ' + n.date);
      L.push('', '[내 메모]', memo, '');
      L.push('[읽는 방법]');
      L.push('1. 책 본문은 볼 수 없어요. WebSearch로 출판사·서점(교보문고·예스24·알라딘 등) 책 소개·차례·지은이 소개를 찾고, WebFetch로 그 페이지를 끝까지 읽으세요.');
      L.push('2. 확인한 책 소개와 내 메모만 근거로 쓰세요. 책 내용을 짐작해서 지어내지 마세요.');
      L.push('3. 확인하지 못한 것은 "확인 못 함"이라고 분명히 쓰세요.');
      L.push('4. 같은 제목의 다른 책일 수 있으면 "확인 필요한 것"에 적으세요.');
    } else {
      const isBook = n.type === 'book';
      L.push(isBook ? '아래 책 소개 페이지를 읽고 요약해 주세요.' : '아래 웹 페이지(기사·블로그·책 소개 등)를 읽고 요약해 주세요.', '');
      L.push('[자료 정보]');
      L.push('- 주소: ' + (n.link.trim() || '없음'));
      L.push('- 내가 적은 제목: ' + (n.title.trim() || '(없음)'));
      if (n.author.trim()) L.push('- 지은이: ' + n.author.trim());
      L.push('- 본 날: ' + n.date);
      L.push('', '[내 메모]', memo, '');
      L.push('[읽는 방법]');
      L.push('1. WebFetch로 위 주소를 열어 글 전체를 처음부터 끝까지 읽은 뒤 쓰세요. 앞부분이나 제목만 보고 쓰지 마세요.');
      L.push('   글이 길어 한 번에 다 안 보이면 나눠서 다시 읽어 끝까지 확인하세요. 광고·메뉴·댓글은 빼고 본문만 정리하세요.');
      L.push('2. 실제로 읽은 내용과 내 메모만 근거로 쓰세요. 짐작해서 지어내지 마세요. 읽지 못한 부분은 "확인 못 함"이라고 쓰세요.');
      L.push('3. 주소가 안 열리거나 본문이 안 보이면 제목 다음 줄에 "{빨강|글을 열지 못함 — 내 메모 기준}" 이라고 쓰고, 지어내지 말고 내 메모만으로 정리하세요.');
      L.push('4. 책 소개 페이지면 "핵심 내용"에 책이 말하는 것을, "글 정보"에 지은이·출판사를 적으세요.');
    }
    L.push('');
    L.push('[읽는 사람] ' + who + '. "내가 써먹을 것"은 이 사람이 일과 생활에서 바로 해 볼 수 있는 것으로 쓰세요.');
    L.push('');
    L.push(MD_RULES);
    L.push('');
    L.push('[양식]');
    L.push(format);
    return L.join('\n');
  }

  // ── 마크다운 보여 주기 (v1.2.0) ──
  // 안전: 먼저 HTML을 모두 막고(escape) 그다음 표시만 바꾼다. 링크는 http(s)만.
  const escHtml = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const COLOR = { '빨강': 'r', '파랑': 'b', '초록': 'g', '주황': 'o', red: 'r', blue: 'b', green: 'g', orange: 'o' };
  const MARK_RE = /\{(빨강|파랑|초록|주황|red|blue|green|orange)\s*[|｜]\s*([^{}\n]+?)\s*\}/gi;
  const URL_IN = /https?:\/\/(?:(?!&quot;|&#39;|&lt;|&gt;)[^\s<])+/g;

  function trimUrl(u) {
    let tail = '';
    const m = u.match(/(?:[.,;:!?。，、]|&amp;|\))+$/);
    if (m) {
      let t = m[0];
      if (t[0] === ')' && u.slice(0, -t.length).indexOf('(') >= 0) t = t.slice(1);
      if (t) { tail = t; u = u.slice(0, -t.length); }
    }
    return [u, tail];
  }
  function inline(s, noLink) {
    const keep = [];
    const put = (h) => '\u0000' + (keep.push(h) - 1) + '\u0000';
    s = s.replace(/`([^`\n]+)`/g, (m, c) => put('<code>' + c + '</code>'));
    if (!noLink) {
      s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (m, t, u) => put('<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + inline(t, true) + '</a>'));
      s = s.replace(URL_IN, (u) => { const [url, tail] = trimUrl(u); return put('<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + '</a>') + tail; });
    }
    s = s.replace(MARK_RE, (m, c, t) => '<span class="mk mk-' + COLOR[c.toLowerCase()] + '">' + t + '</span>');
    s = s.replace(/==(?!\s)([^=\n]+?)==/g, '<mark class="hl">$1</mark>');
    s = s.replace(/\*\*(?!\s)([^*\n]+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*\w])\*(?![\s*])([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>');
    let guard = 0;
    while (/\u0000\d+\u0000/.test(s) && guard++ < 5) s = s.replace(/\u0000(\d+)\u0000/g, (m, i) => keep[+i]);
    return s;
  }
  // 표 한 줄을 칸으로 — 색 표시 {빨강|…} 안의 | 는 칸 나눔이 아님
  function splitRow(line) {
    let t = line.trim();
    if (t[0] === '|') t = t.slice(1);
    if (t[t.length - 1] === '|') t = t.slice(0, -1);
    const cells = []; let cur = ''; let depth = 0;
    for (const ch of t) {
      if (ch === '{') depth++;
      else if (ch === '}') depth = Math.max(0, depth - 1);
      if ((ch === '|') && depth === 0) { cells.push(cur.trim()); cur = ''; } else cur += ch;
    }
    cells.push(cur.trim());
    return cells;
  }
  const isSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l || '') && (l || '').indexOf('-') >= 0;

  // 예전(v1.1.0까지) 글자 양식 요약을 마크다운으로 바꿔 보기 좋게 — "한 줄 요약:", "핵심:", "[진행자 (이름)]" 등
  const LEGACY = { '한 줄 요약': '📌', '영상 정보': '🎬', '책 정보': '📚', '글 정보': '📰', '나온 사람': '👥', '흐름': '⏱', '사람별 핵심': '🗣', '핵심': '🔑', '핵심 내용': '🔑', '가장 중요한 결론': '✅', '결론': '✅', '기억할 말·숫자': '💬', '내가 써먹을 것': '🛠', '확인 필요한 것': '⚠️', '읽은 곳': '📚', '읽은 자료': '📚' };
  function legacyToMd(text) {
    let first = true;
    return text.split('\n').map((l) => {
      const t = l.trim();
      if (!t) return l;
      const wasFirst = first; first = false;
      let m = t.match(/^([^:：\-*•\d[>#|{"“][^:：]{0,24}?)\s*[:：]\s*(.*)$/);
      if (m && !/^https?$/i.test(m[1])) {
        const label = m[1].trim();
        const key = label.replace(/\s*\(.*\)\s*$/, '').trim();
        if (LEGACY[key]) {
          const head = '## ' + LEGACY[key] + ' ' + label;
          if (!m[2]) return head;
          return head + '\n' + (key === '한 줄 요약' ? '> ' : '') + m[2];
        }
        if (!m[2] && label.length <= 20) return '### ' + label;
      }
      if (/^\[[^\]\d][^\]]{0,39}\]$/.test(t)) return '### ' + t.slice(1, -1);
      if (wasFirst && /(확인 못 함|자막 없음|열지 못함)/.test(t)) return '{빨강|' + t.replace(/[{}]/g, '') + '}';
      let x = l.replace(/^(\s*[-*•]\s+)([^:：\s*[\d"“][^:：*"“]{0,11}?)\s*([:：])\s+/, '$1**$2**$3 ');
      x = x.replace(/\[(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[~\-–]\s*\d{1,2}:\d{2}(?::\d{2})?)?)\]/g, '{파랑|[$1]}');
      x = x.replace(/확인 못 함/g, '{빨강|확인 못 함}');
      return x;
    }).join('\n');
  }
  const isLegacy = (text) => !/^\s{0,3}#{1,6}\s/m.test(text);

  function renderMd(src) {
    let text = String(src == null ? '' : src).replace(/\r\n?/g, '\n').replace(/\u0000/g, '');
    if (!text.trim()) return '';
    if (isLegacy(text)) text = legacyToMd(text);
    const lines = escHtml(text).split('\n');
    const out = [];
    let para = [], quote = [], list = null;
    const flushPara = () => { if (para.length) out.push('<p>' + para.map((x) => inline(x)).join('<br>') + '</p>'); para = []; };
    const flushQuote = () => { if (quote.length) out.push('<blockquote>' + quote.map((x) => inline(x)).join('<br>') + '</blockquote>'); quote = []; };
    const flushList = () => {
      if (!list) return;
      const cls = list.sub ? ' class="sub"' : '';
      const start = list.tag === 'ol' && list.start > 1 ? ' start="' + list.start + '"' : '';
      out.push('<' + list.tag + cls + start + '>' + list.items.map((x) => '<li>' + x + '</li>').join('') + '</' + list.tag + '>');
      list = null;
    };
    const flushAll = () => { flushPara(); flushQuote(); flushList(); };
    const addItem = (tag, indent, body, num) => {
      const sub = indent >= 2;
      if (list && (list.tag !== tag || list.sub !== sub)) flushList();
      if (!list) list = { tag, sub, start: num || 1, items: [] };
      list.items.push(inline(body));
    };
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      const line = raw.replace(/\s+$/, '');
      let m;
      if (/^\s*```/.test(line)) {
        flushAll();
        const code = [];
        while (++i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i]);
        out.push('<pre><code>' + code.join('\n') + '</code></pre>');
        continue;
      }
      if (!line.trim()) { flushAll(); continue; }
      if ((m = line.match(/^\s{0,3}(#{1,6})\s+(.+?)(?:\s+#+)?$/))) {
        flushAll();
        const lv = m[1].length <= 2 ? 2 : m[1].length === 3 ? 3 : 4;
        out.push('<h' + lv + '>' + inline(m[2]) + '</h' + lv + '>');
        continue;
      }
      if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) { flushAll(); out.push('<hr>'); continue; }
      if ((m = line.match(/^\s{0,3}&gt;\s?(.*)$/))) { flushPara(); flushList(); quote.push(m[1]); continue; }
      if (line.trim()[0] === '|' && isSep(lines[i + 1])) {
        flushAll();
        const head = splitRow(line);
        i++;
        const rows = [];
        while (i + 1 < lines.length && lines[i + 1].trim()[0] === '|') rows.push(splitRow(lines[++i]));
        const cell = (tag, c) => '<' + tag + '>' + inline(c) + '</' + tag + '>';
        out.push('<div class="tbl"><table><thead><tr>' + head.map((c) => cell('th', c)).join('') + '</tr></thead><tbody>' +
          rows.map((r) => '<tr>' + head.map((h, k) => cell('td', r[k] == null ? '' : r[k])).join('') + '</tr>').join('') + '</tbody></table></div>');
        continue;
      }
      if ((m = line.match(/^(\s*)[-*•+]\s+(.*)$/))) { flushPara(); flushQuote(); addItem('ul', m[1].length, m[2]); continue; }
      if ((m = line.match(/^(\s*)(\d{1,3})[.)]\s+(.*)$/))) { flushPara(); flushQuote(); addItem('ol', m[1].length, m[3], +m[2]); continue; }
      if (list && /^\s{2,}\S/.test(raw)) { list.items[list.items.length - 1] += '<br>' + inline(line.trim()); continue; }
      flushList(); flushQuote();
      para.push(line.trim());
    }
    flushAll();
    return out.join('\n');
  }

  // 마크다운 표시를 빼고 보통 글로 (보내기·메일·복사용)
  function mdToText(src) {
    const text = String(src == null ? '' : src).replace(/\r\n?/g, '\n');
    const strip = (s) => s
      .replace(MARK_RE, '$2')
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1 ($2)')
      .replace(/==(?!\s)([^=\n]+?)==/g, '$1')
      .replace(/\*\*(?!\s)([^*\n]+?)\*\*/g, '$1')
      .replace(/(^|[^*\w])\*(?![\s*])([^*\n]+?)\*(?!\*)/g, '$1$2')
      .replace(/`([^`\n]+)`/g, '$1');
    const out = [];
    text.split('\n').forEach((l) => {
      let m;
      if (/^\s*```/.test(l)) return;
      if (isSep(l) && /\|/.test(l)) return;
      if ((m = l.match(/^\s{0,3}(#{1,6})\s+(.+?)(?:\s+#+)?$/))) {
        if (out.length && out[out.length - 1] !== '') out.push('');
        out.push((m[1].length === 1 ? '' : m[1].length === 2 ? '■ ' : '▷ ') + strip(m[2]));
        return;
      }
      if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push('──────────'); return; }
      if ((m = l.match(/^\s{0,3}>\s?(.*)$/))) { out.push('▶ ' + strip(m[1])); return; }
      if (/^\s*\|.*\|\s*$/.test(l)) { out.push(splitRow(l).map(strip).join(' | ')); return; }
      out.push(strip(l));
    });
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  // 요약 첫 줄 "# 제목" 꺼내기
  function mdTitle(src) {
    const m = String(src || '').match(/^\s*#\s+(.+?)\s*#*\s*$/m);
    if (!m) return '';
    const first = String(src).split('\n').find((x) => x.trim());
    if (!first || !/^\s*#\s/.test(first)) return '';
    const t = mdToText(m[1]).trim();
    return /^\(?제목 확인 필요\)?$|^\(.*제목\)$/.test(t) ? '' : t.slice(0, 300);
  }
  // 화면에 제목을 따로 보여 줄 때, 요약 맨 위 "# 제목" 줄은 빼고 그린다
  function dropTitle(src) {
    const s = String(src || '');
    const lines = s.split('\n');
    const k = lines.findIndex((x) => x.trim());
    if (k >= 0 && /^\s*#\s/.test(lines[k])) { lines.splice(k, 1); return lines.join('\n'); }
    return s;
  }

  // 제목을 위에 따로 보여 줄 때 그릴 요약 본문: 요약 첫 줄 "# 제목"이 보여 주는 제목과 같거나 노트 제목이 없으면 뺀다
  function sumBody(note, shownTitle) {
    const s = String((note && note.summary) || '');
    const mt = mdTitle(s);
    const own = String((note && note.title) || '').trim();
    if (!own || !mt || mt === String(shownTitle || own).trim()) return dropTitle(s);
    return s;
  }

  // 요약 글에서 '한 줄 요약' 한 줄만 꺼낸다(목록에 보여 줄 때). 마크다운·예전 글 모두.
  function oneLine(summary) {
    const lines = String(summary || '').split('\n').map((x) => x.trim());
    const plain = (x) => mdToText(x).replace(/^[■▷▶\s]+/, '').replace(/^[-*•]\s+/, '').trim();
    for (let i = 0; i < lines.length; i++) {
      if (!/한\s*줄\s*요약/.test(lines[i])) continue;
      const m = lines[i].match(/한\s*줄\s*요약\s*[:：]\s*(.+)/);
      if (m && plain(m[1])) return plain(m[1]);
      for (let j = i + 1; j < lines.length; j++) if (lines[j]) { if (/^#/.test(lines[j])) break; return plain(lines[j]); }
    }
    const first = lines.filter(Boolean).filter((x) => !/^#\s/.test(x))[0];
    return first ? plain(first) : '';
  }

  // 파일 이름: 제목_날짜 (윈도우·폰에서 안 되는 글자 빼기)
  function fileName(title, date) {
    let t = String(title || '').replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, ' ').replace(/[.\s]+$/g, '').replace(/\s+/g, '_').replace(/^[._]+/, '').slice(0, 60).replace(/_+$/, '');
    if (!t) t = '요약노트';
    return t + '_' + (/^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : todayStr());
  }

  // 요약 글자 모양 — 앱 화면·인쇄·저장한 html 파일이 함께 쓴다(흰 바탕·인쇄에서 잘 보이는 색)
  const MD_CSS = [
    '.md{line-height:1.75;color:#1e293b;word-break:keep-all;overflow-wrap:anywhere}',
    '.md h2{font-size:1.16em;color:#0f766e;margin:1.4em 0 .5em;padding-bottom:.25em;border-bottom:2px solid #99f6e4;line-height:1.4}',
    '.md>h2:first-child,.md>h3:first-child{margin-top:.2em}',
    '.md h3{font-size:1.05em;color:#4338ca;margin:1.1em 0 .4em;line-height:1.4}',
    '.md h4{font-size:1em;color:#9a3412;margin:1em 0 .3em}',
    '.md p{margin:.5em 0}',
    '.md ul,.md ol{margin:.4em 0;padding-left:1.4em}',
    '.md ul.sub,.md ol.sub{padding-left:2.7em}',
    '.md li{margin:.3em 0}',
    '.md li::marker{color:#0f766e;font-weight:700}',
    '.md blockquote{margin:.6em 0;padding:.6em .9em;border:1.5px solid #99f6e4;background:#f0fdfa;border-radius:10px;color:#134e4a;font-weight:600}',
    '.md strong{color:#0f172a;font-weight:800}',
    '.md em{font-style:italic}',
    '.md .mk{font-weight:700}',
    '.md .mk-r{color:#b91c1c}.md .mk-b{color:#1d4ed8}.md .mk-g{color:#15803d}.md .mk-o{color:#c2410c}',
    '.md mark.hl{background:#fde68a;color:inherit;padding:0 .15em;border-radius:3px}',
    '.md code{background:#f1f5f9;padding:.1em .35em;border-radius:5px;font-size:.9em;font-family:Consolas,monospace}',
    '.md pre{background:#f1f5f9;padding:.7em;border-radius:8px;overflow-x:auto;white-space:pre-wrap}',
    '.md pre code{background:none;padding:0}',
    '.md .tbl{overflow-x:auto;margin:.6em 0}',
    '.md table{border-collapse:collapse;width:100%;font-size:.93em}',
    '.md th,.md td{border:1px solid #cbd5e1;padding:.4em .55em;text-align:left;vertical-align:top}',
    '.md th{background:#f1f5f9;color:#0f172a}',
    '.md hr{border:0;border-top:1px dashed #cbd5e1;margin:1.2em 0}',
    '.md a{color:#1d4ed8;text-decoration:underline;word-break:break-all}',
    '.md,.md *{-webkit-print-color-adjust:exact;print-color-adjust:exact}',
    '@media print{.md h2,.md h3,.md h4{break-after:avoid;page-break-after:avoid}.md li,.md blockquote,.md tr{break-inside:avoid;page-break-inside:avoid}}',
  ].join('\n');

  // 어디서나 열리는 html 파일 한 장(색 그대로)
  function docHtml(note, opt) {
    const n = normalizeNote(note) || newNote();
    const title = (opt && opt.title) || n.title || mdTitle(n.summary) || '요약 노트';
    const link = /^https?:\/\//i.test(n.link.trim()) ? n.link.trim() : '';
    const body = renderMd(sumBody(n, title));
    const ver = (opt && opt.version) ? ' v' + escHtml(opt.version) : '';
    return '<!DOCTYPE html>\n<html lang="ko">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
      '<title>' + escHtml(title) + '</title>\n<style>\n' +
      '@page{size:A4;margin:16mm 15mm}\n' +
      'body{margin:0;background:#fff;color:#1e293b;font-family:"Pretendard","Malgun Gothic","Apple SD Gothic Neo",system-ui,sans-serif;font-size:16px}\n' +
      '.doc{max-width:760px;margin:0 auto;padding:28px 20px 40px}\n' +
      '.meta{color:#5b6b6a;font-size:.9em}\n' +
      'h1{font-size:1.5em;line-height:1.35;margin:.3em 0 .4em;color:#0f172a}\n' +
      '.src{margin:0 0 1.2em;font-size:.9em;word-break:break-all}.src a{color:#1d4ed8}\n' +
      'footer{margin-top:2.5em;padding-top:.8em;border-top:1px solid #e2e8f0;color:#94a3b8;font-size:.8em}\n' +
      '@media print{body{font-size:11pt}.doc{padding:0;max-width:none}}\n' +
      MD_CSS + '\n</style>\n</head>\n<body>\n<article class="doc">\n' +
      '<div class="meta">' + escHtml((TYPES[n.type] || '') + ' · ' + n.date) + '</div>\n' +
      '<h1>' + escHtml(title) + '</h1>\n' +
      (link ? '<p class="src"><a href="' + escHtml(link) + '">' + escHtml(link) + '</a></p>\n' : '') +
      '<div class="md">\n' + body + '\n</div>\n' +
      '<footer>영상·책 요약 노트' + ver + '로 만든 요약</footer>\n</article>\n</body>\n</html>\n';
  }
  // .md 파일 내용
  function docMd(note, opt) {
    const n = normalizeNote(note) || newNote();
    const title = (opt && opt.title) || n.title || mdTitle(n.summary) || '요약 노트';
    const head = ['# ' + title, '', (n.link.trim() ? '- 주소: ' + n.link.trim() + '\n' : '') + '- 날짜: ' + n.date, ''];
    return head.join('\n') + '\n' + sumBody(n, title).trim() + '\n';
  }

  // ── 찾기·거르기·정렬 ──
  function matchNote(n, q) {
    const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    const hay = [n.title, n.author, n.memo, n.summary, (n.tags || []).join(' '), (n.tags || []).map((t) => '#' + t).join(' ')].join('\n').toLowerCase();
    return words.every((w) => hay.indexOf(w) >= 0);
  }
  function filterSort(notes, f) {
    f = f || {};
    const out = (notes || []).filter((n) =>
      (!f.type || f.type === 'all' || n.type === f.type) &&
      (!f.again || n.again) &&
      (!f.tag || (n.tags || []).indexOf(f.tag) >= 0) &&
      matchNote(n, f.q));
    const byDate = (a, b) => (b.date || '').localeCompare(a.date || '') || (b.updatedAt || 0) - (a.updatedAt || 0);
    if (f.sort === 'old') out.sort((a, b) => -byDate(a, b));
    else if (f.sort === 'star') out.sort((a, b) => (b.stars || 0) - (a.stars || 0) || byDate(a, b));
    else out.sort(byDate);
    return out;
  }
  function allTags(notes) {
    const c = {};
    (notes || []).forEach((n) => (n.tags || []).forEach((t) => { c[t] = (c[t] || 0) + 1; }));
    return Object.keys(c).map((t) => ({ tag: t, count: c[t] })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  }

  // ── 백업 ──
  function exportData(notes, version) {
    return { app: 'memo-note', version: version || '', exportedAt: new Date().toISOString(), count: (notes || []).length, notes: notes || [] };
  }
  // 백업 파일 내용을 읽어 노트 목록으로. 모양이 틀리면 오류.
  function parseBackup(text) {
    let d;
    try { d = JSON.parse(text); } catch (e) { throw new Error('백업 파일을 읽지 못했어요 (JSON 아님)'); }
    const list = Array.isArray(d) ? d : d && Array.isArray(d.notes) ? d.notes : null;
    if (!list) throw new Error('요약 노트 백업 파일이 아니에요');
    const notes = list.map(normalizeNote).filter(Boolean);
    return { notes, bad: list.length - notes.length };
  }
  // 같은 번호는 더 늦게 고친 것을 남긴다.
  function mergeNotes(existing, incoming) {
    const map = {};
    (existing || []).forEach((n) => { map[n.id] = n; });
    let added = 0, updated = 0, same = 0;
    const changed = [];
    (incoming || []).forEach((n) => {
      const old = map[n.id];
      if (!old) { map[n.id] = n; added++; changed.push(n); }
      else if ((n.updatedAt || 0) > (old.updatedAt || 0)) { map[n.id] = n; updated++; changed.push(n); }
      else same++;
    });
    return { notes: Object.keys(map).map((k) => map[k]), changed, added, updated, same };
  }

  const M = { TYPES, ytId, ytThumb, ytWatch, todayStr, uid, parseTags, newNote, normalizeNote, hasContent, detectInput, buildPrompt, escHtml, renderMd, mdToText, mdTitle, dropTitle, sumBody, oneLine, fileName, MD_CSS, docHtml, docMd, matchNote, filterSort, allTags, exportData, parseBackup, mergeNotes };
  if (typeof module !== 'undefined' && module.exports) module.exports = M;
  else root.MemoCore = M;
})(typeof window !== 'undefined' ? window : this);
