// 영상·책 요약 노트 — 화면과 상관없는 계산 모음(유튜브 주소 읽기, 클로드 요청문, 찾기·정렬, 백업 합치기).
// 폰(브라우저)에서는 window.MemoCore, 시험(node)에서는 require('./core.js')로 쓴다.
(function (root) {
  'use strict';
  const TYPES = { video: '영상', book: '책', etc: '기타' };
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

  // ── 집 PC 클로드에게 보낼 요약 요청문 ──
  const FORMAT = [
    '한 줄 요약: (한 문장)',
    '',
    '핵심:',
    '1. ',
    '2. ',
    '3. ',
    '(3~5개)',
    '',
    '내가 써먹을 것:',
    '- 업무: ',
    '- 생활: ',
    '',
    '확인 필요한 것:',
    '- (확인 못 한 내용, 내 메모와 다른 내용, 숫자·이름처럼 다시 봐야 할 것)',
    '',
    '읽은 곳: (실제로 열어서 읽은 주소. 없으면 "없음")',
  ].join('\n');

  function buildPrompt(note, opt) {
    const n = normalizeNote(note) || newNote();
    const who = String((opt && opt.who) || '').trim() || '작은 사업을 하는 사장님';
    const L = [];
    const memo = n.memo.trim() ? n.memo.trim() : '(메모 없음)';
    if (n.type === 'video') {
      const id = ytId(n.link);
      L.push('아래 유튜브 영상을 요약해 주세요.', '');
      L.push('[영상 정보]');
      if (id) { L.push('- 주소: ' + ytWatch(id)); L.push('- 영상 번호: ' + id); }
      else if (n.link.trim()) L.push('- 주소(유튜브 번호를 못 찾음): ' + n.link.trim());
      else L.push('- 주소: 없음');
      L.push('- 내가 적은 제목: ' + (n.title.trim() || '(없음)'));
      L.push('- 본 날: ' + n.date);
      L.push('', '[내 메모]', memo, '');
      L.push('[읽는 방법]');
      L.push('1. WebFetch·WebSearch로 이 영상의 제목·설명란·자막(대본)을 읽을 수 있는 만큼 읽으세요.');
      L.push('2. 실제로 읽은 내용과 내 메모만 근거로 쓰세요. 영상 내용을 짐작해서 지어내지 마세요.');
      L.push('3. 읽지 못한 부분은 "확인 못 함"이라고 분명히 쓰세요. 예: "자막: 확인 못 함".');
      L.push('4. 영상 내용을 하나도 못 읽었으면 맨 첫 줄에 "영상 내용 확인 못 함 — 내 메모 기준" 이라고 쓰고 내 메모만으로 정리하세요.');
    } else if (n.type === 'book') {
      L.push('아래 책을 요약해 주세요.', '');
      L.push('[책 정보]');
      L.push('- 책 제목: ' + (n.title.trim() || '(없음)'));
      L.push('- 지은이: ' + (n.author.trim() || '(모름)'));
      if (n.link.trim()) L.push('- 참고 주소: ' + n.link.trim());
      L.push('- 읽은 날: ' + n.date);
      L.push('', '[내 메모]', memo, '');
      L.push('[읽는 방법]');
      L.push('1. 책 본문은 볼 수 없어요. WebSearch·WebFetch로 출판사·서점 책 소개를 찾을 수 있는 만큼 확인하세요.');
      L.push('2. 확인한 책 소개와 내 메모만 근거로 쓰세요. 책 내용을 짐작해서 지어내지 마세요.');
      L.push('3. 확인하지 못한 것은 "확인 못 함"이라고 분명히 쓰세요.');
      L.push('4. 같은 제목의 다른 책일 수 있으면 "확인 필요한 것"에 적으세요.');
    } else {
      L.push('아래 자료를 요약해 주세요.', '');
      L.push('[자료 정보]');
      L.push('- 제목: ' + (n.title.trim() || '(없음)'));
      L.push('- 주소: ' + (n.link.trim() || '없음'));
      L.push('- 본 날: ' + n.date);
      L.push('', '[내 메모]', memo, '');
      L.push('[읽는 방법]');
      L.push('1. 주소가 있으면 WebFetch로 읽을 수 있는 만큼 읽으세요.');
      L.push('2. 실제로 읽은 내용과 내 메모만 근거로 쓰세요. 지어내지 마세요.');
      L.push('3. 읽지 못한 부분은 "확인 못 함"이라고 분명히 쓰세요.');
    }
    L.push('');
    L.push('[읽는 사람] ' + who + '. "내가 써먹을 것"은 이 사람이 일과 생활에서 바로 해 볼 수 있는 것으로 쓰세요.');
    L.push('');
    L.push('[쓰는 법] 쉬운 한국어, 짧은 문장. 인사말·머리말 없이 아래 양식 그대로만 쓰세요. 표·굵은 글씨·# 제목은 쓰지 마세요.');
    L.push('');
    L.push(FORMAT);
    return L.join('\n');
  }

  // 요약 글에서 '한 줄 요약' 한 줄만 꺼낸다(목록에 보여 줄 때).
  function oneLine(summary) {
    const s = String(summary || '');
    const m = s.match(/한\s*줄\s*요약\s*[:：]\s*(.+)/);
    if (m) return m[1].trim();
    const first = s.split('\n').map((x) => x.trim()).filter(Boolean)[0];
    return first || '';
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

  const M = { TYPES, ytId, ytThumb, ytWatch, todayStr, uid, parseTags, newNote, normalizeNote, hasContent, buildPrompt, oneLine, matchNote, filterSort, allTags, exportData, parseBackup, mergeNotes };
  if (typeof module !== 'undefined' && module.exports) module.exports = M;
  else root.MemoCore = M;
})(typeof window !== 'undefined' ? window : this);
