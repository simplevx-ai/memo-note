// 영상·책 요약 노트 — 주소만 붙여넣으면 집 PC 클로드가 끝까지 읽고 색 넣어 요약, 읽어 보고 보내기·PDF·파일·메일로 내보낸다.
// 노트는 이 폰 안(IndexedDB)에만 저장. 요약을 받을 때만 요청문이 사장님 시트 → 집 PC 클로드로 간다.
const APP_VERSION = '1.2.0';
const C = window.MemoCore;
const SKEY = 'memo-note-settings';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TYPE_ICON = { video: '🎬', web: '🌐', book: '📚', etc: '📝' };
const MAIL_MAX = 1800; // 메일 본문에 바로 넣을 수 있는 글자 수(넘으면 줄여 넣고 전체는 복사)

// 요약 글자 모양(색·제목)은 core.js 한 곳에서 — 화면·인쇄·저장 파일이 같은 모양
document.head.insertAdjacentHTML('beforeend', '<style id="mdcss">' + C.MD_CSS + '</style>');

function loadSet() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(SKEY) || '{}'); } catch (e) { s = {}; }
  return Object.assign({ who: '', font: 'l', sort: 'new' }, s);
}
let SET = loadSet();
const saveSet = () => localStorage.setItem(SKEY, JSON.stringify(SET));
function applyFont() { document.documentElement.className = 'fs-' + (SET.font || 'l'); }
applyFont();

let NOTES = [];
let tab = 'list';
const F = { q: '', type: 'all', tag: '', again: false, sort: SET.sort || 'new' };
let D = null; // 지금 보고 있는 노트(초안)
let START = null; // 새 노트 첫 화면에 적는 중인 것
let saveT = null;

let toastT;
function toast(msg, bad) {
  const t = $('#toast'); if (!t) return;
  t.textContent = msg; t.className = 'on' + (bad ? ' bad' : '');
  clearTimeout(toastT); toastT = setTimeout(() => (t.className = ''), bad ? 4500 : 2600);
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch (e) {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (er) { ok = false; } ta.remove(); return ok;
  }
}
function modal(html) { $('#modal').innerHTML = html ? `<div class="modal" data-a="bgClose"><div class="card">${html}</div></div>` : ''; }
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
const isHttp = (u) => /^https?:\/\//i.test(String(u || '').trim());
function download(text, name, type) {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ───────── 저장 ─────────
function draftToNote(d) { return C.normalizeNote(Object.assign({}, d, { tags: C.parseTags(d.tagsText) })); }
async function saveDraft() {
  clearTimeout(saveT); saveT = null;
  if (!D) return;
  const n = draftToNote(D);
  if (!n || !C.hasContent(n)) return;
  n.updatedAt = Date.now(); D.updatedAt = n.updatedAt;
  try {
    await NoteDB.put(n);
    const i = NOTES.findIndex((x) => x.id === n.id);
    if (i >= 0) NOTES[i] = n; else NOTES.push(n);
    if (D && D.id === n.id) D.isNew = false; // 저장하는 사이 목록으로 나가면 D 가 비어 있음
    const s = $('#savedState'); if (s) s.textContent = '✓ 저장됨 ' + new Date().toTimeString().slice(0, 5);
  } catch (e) { toast('저장하지 못했어요: ' + (e && e.message || e), true); }
}
function saveSoon() { clearTimeout(saveT); saveT = setTimeout(saveDraft, 700); const s = $('#savedState'); if (s) s.textContent = '저장 중…'; }

// ───────── 화면 전환 ─────────
function openEdit(note, isNew) {
  D = Object.assign({}, note, { tagsText: (note.tags || []).join(', '), isNew: !!isNew, editing: false });
  tab = 'edit';
  history.pushState({ v: 'edit' }, '');
  render();
}
async function showList() { await saveDraft(); D = null; tab = 'list'; render(); } // 저장이 끝난 뒤 목록을 그림(방금 쓴 노트가 바로 보이게)
function goList() { if (history.state && history.state.v === 'edit') history.back(); else showList(); }
window.addEventListener('popstate', () => { if (tab === 'edit') showList(); });
function goTab(t) {
  if (tab === 'edit') { saveDraft(); if (history.state && history.state.v === 'edit') history.replaceState(null, ''); D = null; }
  tab = t; render();
}

// ───────── 목록 ─────────
function noteTitle(n) {
  return (n.title || '').trim() || C.mdTitle(n.summary) || (n.type === 'video' ? '유튜브 영상' : hostOf(n.link) || '(제목 없음)');
}
function renderList() {
  const tags = C.allTags(NOTES);
  if (F.tag && !tags.some((t) => t.tag === F.tag)) F.tag = '';
  const chip = (key, val, label) => `<button class="chip ${F[key] === val ? 'on' : ''}" data-a="filter" data-k="${key}" data-x="${esc(String(val))}">${label}</button>`;
  $('#view').innerHTML = `
    <div class="searchbar"><input id="q" type="search" enterkeyhint="search" placeholder="🔎 제목·메모·요약·꼬리표에서 찾기" value="${esc(F.q)}" autocomplete="off"></div>
    <div class="chips">
      ${chip('type', 'all', '전체')}${chip('type', 'video', '🎬 영상')}${chip('type', 'web', '🌐 글')}${chip('type', 'book', '📚 책')}${chip('type', 'etc', '📝 기타')}
      <button class="chip ${F.again ? 'on' : ''}" data-a="again">🔁 다시 볼 것</button>
    </div>
    ${tags.length ? `<div class="chips tags">${tags.slice(0, 40).map((t) => `<button class="chip tag ${F.tag === t.tag ? 'on' : ''}" data-a="tag" data-x="${esc(t.tag)}">#${esc(t.tag)} <small>${t.count}</small></button>`).join('')}</div>` : ''}
    <div class="row between listhead"><span id="cnt" class="muted"></span>
      <select id="sort" aria-label="정렬"><option value="new">최신순</option><option value="old">오래된순</option><option value="star">별점 높은순</option></select></div>
    <div id="items"></div>`;
  $('#sort').value = F.sort;
  $('#sort').onchange = (e) => { F.sort = e.target.value; SET.sort = F.sort; saveSet(); drawItems(); };
  $('#q').oninput = (e) => { F.q = e.target.value; drawItems(); };
  drawItems();
}
function itemHtml(n) {
  const id = n.type === 'video' ? C.ytId(n.link) : null;
  const pic = id
    ? `<img class="thumb" src="${C.ytThumb(id, 'mqdefault')}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`
    : `<div class="thumb ph">${TYPE_ICON[n.type]}</div>`;
  const line = C.oneLine(n.summary) || n.memo.replace(/\s+/g, ' ').slice(0, 80);
  return `<button class="item" data-a="open" data-id="${esc(n.id)}">${pic}
    <div class="grow">
      <div class="it-title">${esc(noteTitle(n))}</div>
      <div class="it-meta"><span class="badge b-${n.type}">${TYPE_ICON[n.type]} ${C.TYPES[n.type]}</span> ${esc(n.date)}${n.author ? ' · ' + esc(n.author) : ''}
        ${n.stars ? `<span class="st">${'★'.repeat(n.stars)}</span>` : ''}${n.again ? ' <span class="again">🔁</span>' : ''}${n.summary ? ' <span class="has">🤖</span>' : ''}</div>
      ${line ? `<div class="it-sum">${esc(line)}</div>` : ''}
      ${n.tags.length ? `<div class="it-tags">${n.tags.map((t) => '#' + esc(t)).join(' ')}</div>` : ''}
    </div></button>`;
}
function drawItems() {
  const list = C.filterSort(NOTES, F);
  const cnt = $('#cnt'); if (cnt) cnt.textContent = NOTES.length ? `노트 ${NOTES.length}개 중 ${list.length}개` : '';
  const box = $('#items'); if (!box) return;
  if (!NOTES.length) { box.innerHTML = `<div class="card empty">아직 노트가 없어요.<br>아래 <b>➕ 새 노트</b>를 눌러 유튜브·기사·블로그 주소를 붙여넣어 보세요.</div>`; return; }
  if (!list.length) { box.innerHTML = `<div class="card empty">찾는 노트가 없어요.<br><button class="btn" data-a="resetFilter">찾기 조건 지우기</button></div>`; return; }
  box.innerHTML = list.map(itemHtml).join('');
}

// ───────── ➕ 새 노트: 주소 붙여넣기 + ⚡ 요약하기 ─────────
const blankStart = () => ({ text: '', title: '', author: '', memo: '', tagsText: '', date: C.todayStr(), stars: 0, again: false });
const canPaste = () => !!(navigator.clipboard && navigator.clipboard.readText);
function starRow(n, act) { return [1, 2, 3, 4, 5].map((i) => `<button type="button" class="starbtn ${i <= (n || 0) ? 'on' : ''}" data-a="${act}" data-n="${i}" aria-label="별 ${i}개">★</button>`).join(''); }
function renderStart() {
  if (!START) START = blankStart();
  const S = START;
  const f = (key, label, o = {}) => {
    const v = esc(S[key] || '');
    const tag = o.area ? `<textarea data-s="${key}" rows="${o.rows || 4}" placeholder="${esc(o.ph || '')}">${v}</textarea>`
      : `<input data-s="${key}" type="${o.type || 'text'}" value="${v}" placeholder="${esc(o.ph || '')}"${o.type === 'date' ? ' class="date"' : ''}>`;
    return `<label class="fld"><span>${label}</span>${tag}</label>`;
  };
  $('#view').innerHTML = `
    <div class="card startcard">
      <label class="fld big"><span class="lead">🔗 주소 붙여넣기</span>
        <textarea id="startIn" rows="3" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="유튜브·기사·블로그·책 소개 주소를 붙여넣으세요&#10;(주소가 없으면 책 제목만 적어도 돼요)">${esc(S.text)}</textarea></label>
      <div class="${canPaste() ? 'btns2' : ''} pastebar">
        ${canPaste() ? '<button class="btn" data-a="paste">📋 붙여넣기</button>' : ''}
        <button class="btn${canPaste() ? '' : ' block'}" data-a="clearStart">✖ 지우기</button>
      </div>
      <div id="detect" class="detect" aria-live="polite"></div>
      <button class="btn primary big block go" data-a="startRun">⚡ 요약하기</button>
      <div class="muted small center">집 PC 클로드가 끝까지 읽고 색을 넣어 정리해 줘요. 보통 1~3분.</div>
    </div>
    <details class="card more"><summary>✏️ 더 적기 (안 해도 돼요)</summary>
      <div class="morebody">
        ${f('title', '제목', { ph: '몰라도 돼요 — 클로드가 채워 줘요' })}
        ${f('author', '지은이·채널 (책일 때)', { ph: '예: 김승호' })}
        ${f('memo', '내 메모', { area: true, ph: '기억하고 싶은 것, 느낀 점' })}
        ${f('tagsText', '꼬리표', { ph: '예: 마케팅, 건강, 돈' })}
        ${f('date', '날짜', { type: 'date' })}
        <div class="fld"><span>별점</span><div class="stars" id="sstars">${starRow(S.stars, 'sstar')}</div></div>
        <label class="check"><input type="checkbox" data-s="again" ${S.again ? 'checked' : ''}> 🔁 다시 볼 것</label>
      </div>
    </details>
    <div class="card howto"><h2>이렇게 써요</h2><ol class="muted steps">
      <li>유튜브 앱 → 공유 → <b>링크 복사</b> (기사·블로그는 주소 복사)</li>
      <li>위 칸에 붙여넣고 <b>⚡ 요약하기</b></li>
      <li>요약을 읽어 보고 마음에 들면 <b>📤 보내기 · 📄 PDF · ✉️ 메일</b></li></ol></div>`;
  $('#startIn').addEventListener('input', (e) => { S.text = e.target.value; drawDetect(); });
  $$('[data-s]').forEach((el) => {
    const ev = el.type === 'checkbox' || el.type === 'date' ? 'change' : 'input';
    el.addEventListener(ev, () => { S[el.dataset.s] = el.type === 'checkbox' ? el.checked : el.value; });
  });
  drawDetect();
}
function drawDetect() {
  const box = $('#detect'); if (!box || !START) return;
  const d = C.detectInput(START.text);
  if (!d.kind) { box.innerHTML = ''; return; }
  if (d.kind === 'video') {
    box.innerHTML = `<div class="kind k-video">🎬 <b>유튜브 영상</b>이에요 — 자막 전체를 읽고 요약해요</div><img class="ytsmall" src="${C.ytThumb(d.id, 'mqdefault')}" alt="영상 미리보기" onerror="this.style.display='none'">`;
  } else if (d.kind === 'web') {
    box.innerHTML = `<div class="kind k-web">🌐 <b>글·책 페이지</b>예요 — ${esc(d.host || '웹 페이지')}</div>${d.title ? `<div class="muted small">제목: ${esc(d.title)}</div>` : ''}`;
  } else {
    box.innerHTML = `<div class="kind k-book">📚 주소가 없어서 <b>책 제목</b>으로 찾아볼게요: “${esc(d.title)}”</div>`;
  }
}
async function startRun() {
  if (!START) START = blankStart();
  const S = START;
  const d = C.detectInput(S.text);
  if (!d.kind && !S.title.trim()) { toast('주소를 붙여넣어 주세요.', true); const i = $('#startIn'); if (i) i.focus(); return; }
  const type = d.type || 'book';
  const note = C.newNote({
    type, link: d.link, title: S.title.trim() || d.title || '', author: S.author,
    memo: [S.memo.trim(), d.memo || ''].filter(Boolean).join('\n'),
    tags: C.parseTags(S.tagsText), date: S.date || C.todayStr(), stars: S.stars, again: S.again,
  });
  try { await NoteDB.put(note); NOTES.push(note); } catch (e) { toast('저장하지 못했어요: ' + (e && e.message || e), true); return; }
  START = null;
  openEdit(note, false);
  if (type === 'video' && !note.title) ytTitle(note.id, d.id);
  claudeRun();
}
// 유튜브 제목·채널 이름 채우기 (유튜브 공개 정보, 실패하면 그냥 둠)
async function ytTitle(noteId, vid) {
  try {
    const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 8000);
    const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(C.ytWatch(vid)), { signal: ac.signal });
    clearTimeout(tm);
    if (!r.ok) return;
    const j = await r.json();
    const title = String(j.title || '').slice(0, 300); const ch = String(j.author_name || '').slice(0, 200);
    if (!title) return;
    if (D && D.id === noteId) {
      if (!D.title) D.title = title; if (!D.author) D.author = ch;
      const ti = $('[data-f="title"]'); if (ti && !ti.value) ti.value = D.title;
      drawHead(); saveSoon();
    } else {
      const n = NOTES.find((x) => x.id === noteId); if (!n || n.title) return;
      const m = Object.assign({}, n, { title, author: n.author || ch, updatedAt: Date.now() });
      await NoteDB.put(m); NOTES[NOTES.indexOf(n)] = m;
    }
  } catch (e) { /* 제목은 클로드 요약에서도 채워짐 */ }
}

// ───────── 노트 보기 (요약 읽기 → 보내기·저장) ─────────
function ytPreview() {
  const box = $('#yt'); if (!box || !D) return;
  if (D.type !== 'video') { box.innerHTML = ''; return; }
  const link = (D.link || '').trim();
  const id = C.ytId(link);
  if (id) box.innerHTML = `<img src="${C.ytThumb(id)}" alt="영상 미리보기" onerror="this.style.display='none'">`;
  else box.innerHTML = link ? '<div class="warn">유튜브 주소가 아닌 것 같아요. 아래 ✏️ 노트 정보 고치기에서 종류를 🌐 글로 바꾸거나, 유튜브 앱 → 공유 → 링크 복사로 다시 넣어 주세요.</div>' : '';
}
function starHtml() { return starRow(D.stars, 'star'); }
function runLabel() {
  if (claudeJob.busy && D && claudeJob.busy === D.id) return '⏹ 멈추기 (클로드가 쓰는 중)';
  return D && D.summary && D.summary.trim() ? '🔄 다시 요약하기' : '⚡ 요약하기';
}
function drawRun() {
  const b = $('#runBtn'); if (!b || !D) return;
  b.textContent = runLabel();
  const has = !!(D.summary && D.summary.trim());
  b.className = 'btn block ' + (has && claudeJob.busy !== D.id ? '' : 'primary big');
}
function drawHead() {
  if (!D) return;
  const h = $('#docTitle'); if (h) h.textContent = noteTitle(D);
  const m = $('#docMeta'); if (m) m.innerHTML = `<span class="badge b-${D.type}">${TYPE_ICON[D.type]} ${C.TYPES[D.type]}</span> ${esc(D.date)}${D.author ? ' · ' + esc(D.author) : ''}`;
  const s = $('#docSrc'); if (s) { const l = (D.link || '').trim(); s.innerHTML = isHttp(l) ? `<a href="${esc(l)}" target="_blank" rel="noopener noreferrer">${esc(l)}</a>` : esc(l); }
}
function drawSum() {
  const box = $('#sumBox'); if (!box || !D) return;
  const has = !!(D.summary && D.summary.trim());
  const bar = $('#sumbar');
  if (bar) bar.innerHTML = has || D.editing
    ? `<h2>🤖 요약</h2><button class="btn small-btn" data-a="toggleEdit">${D.editing ? '👀 읽기로 보기' : '✏️ 고치기'}</button>` : '';
  if (D.editing) {
    box.innerHTML = `<textarea data-f="summary" rows="18" class="sumedit" placeholder="클로드 답을 여기에 붙여넣거나 고치세요.">${esc(D.summary || '')}</textarea>
      <div class="muted small">고치는 법: <code>## 제목</code> · <code>**굵게**</code> · <code>{빨강|글}</code> <code>{파랑|글}</code> <code>{초록|글}</code> · <code>==형광==</code> · <code>- 목록</code> · <code>&gt; 핵심 한 줄</code></div>`;
    const ta = $('[data-f="summary"]', box);
    ta.addEventListener('input', () => { D.summary = ta.value; saveSoon(); });
  } else if (has) {
    box.innerHTML = `<div class="md" id="sumView">${C.renderMd(C.sumBody(D, noteTitle(D)))}</div>`;
  } else {
    box.innerHTML = `<div class="sumempty muted noprint">아직 요약이 없어요. 위 <b>⚡ 요약하기</b>를 누르세요.<br>클로드 앱에서 받은 답이 있으면 <button class="btn ghost" data-a="toggleEdit">✏️ 직접 붙여넣기</button></div>`;
  }
  const sc = $('#shareCard'); if (sc) sc.hidden = !has;
  drawRun();
}
function renderEdit() {
  const t = D.type;
  const f = (key, label, o = {}) => {
    const v = esc(D[key] || '');
    const tag = o.area
      ? `<textarea data-f="${key}" rows="${o.rows || 5}" placeholder="${esc(o.ph || '')}">${v}</textarea>`
      : `<input data-f="${key}" type="${o.type || 'text'}" value="${v}" placeholder="${esc(o.ph || '')}"${o.type === 'url' ? ' inputmode="url" autocomplete="off"' : ''}>`;
    return `<label class="fld"><span>${label}</span>${tag}${o.after || ''}</label>`;
  };
  const seg = Object.keys(C.TYPES).map((k) => `<button type="button" class="${t === k ? 'on' : ''}" data-a="type" data-x="${k}">${TYPE_ICON[k]} ${C.TYPES[k]}</button>`).join('');
  let fields = '';
  if (t === 'video') fields = f('link', '유튜브 주소', { type: 'url', ph: '유튜브 공유 → 링크 복사 → 여기 붙여넣기' }) + f('title', '제목', { ph: '영상 제목 (몰라도 돼요)' });
  else if (t === 'web') fields = f('link', '글 주소', { type: 'url', ph: '기사·블로그·책 소개 주소' }) + f('title', '제목', { ph: '몰라도 돼요' });
  else if (t === 'book') fields = f('title', '책 제목', { ph: '예: 돈의 속성' }) + f('author', '지은이', { ph: '예: 김승호' }) + f('link', '책 소개 주소 (없어도 돼요)', { type: 'url', ph: '서점·소개 글 주소' });
  else fields = f('title', '제목', { ph: '무엇을 보거나 읽었나요?' }) + f('link', '주소 (없어도 돼요)', { type: 'url', ph: 'https://' });
  $('#view').innerHTML = `
    <div class="row between topline noprint"><button class="btn ghost" data-a="back">← 목록</button><span id="savedState" class="muted small">${D.isNew ? '새 노트' : '저장된 노트'}</span></div>
    <section class="card printdoc">
      <div class="docmeta" id="docMeta"></div>
      <h1 class="doctitle" id="docTitle"></h1>
      <div class="docsrc" id="docSrc"></div>
      <div id="yt" class="yt noprint"></div>
      <div class="runbox noprint">
        <button class="btn primary big block" data-a="claudeRun" id="runBtn">${runLabel()}</button>
        <div class="cst" data-cst="${esc(D.id)}">${D.summary ? '요약을 읽어 보고, 마음에 들면 아래 📤 보내기·저장을 쓰세요.' : '집 PC 클로드(내 계정)가 끝까지 읽고 요약해 줘요. 처음 쓰는 기기는 🔗 연결하기 한 번.'}</div>
      </div>
      <div class="sumbar row between noprint" id="sumbar"></div>
      <div id="sumBox"></div>
    </section>
    <section class="card noprint sharecard" id="shareCard" hidden>
      <h2>📤 보내기 · 저장</h2>
      <div class="muted small" style="margin-bottom:8px">요약을 다 읽어 보고, 마음에 들면 보내거나 저장하세요.</div>
      <div class="sharegrid">
        <button class="btn primary wide" data-a="shareIt">📤 보내기 · 공유</button>
        <button class="btn" data-a="pdf">📄 PDF로 저장</button>
        <button class="btn" data-a="mail">✉️ 메일 보내기</button>
        <button class="btn" data-a="copyPlain">📋 복사</button>
        <button class="btn" data-a="copyMd">📋 복사 (마크다운)</button>
        <button class="btn" data-a="saveHtml">💾 파일로 저장</button>
        <button class="btn" data-a="saveMd">💾 .md 파일</button>
      </div>
      <div class="tip">📄 PDF: 인쇄 창에서 <b>'대상: PDF로 저장'</b> → 저장 위치를 <b>바탕화면</b>으로 고르세요.<br>💾 파일로 저장: 색이 그대로인 html 파일 — 아무 기기에서나 열려요.</div>
    </section>
    <details class="card noprint more"><summary>✏️ 노트 정보 고치기 (종류·제목·주소·메모·꼬리표·별점)</summary>
      <div class="morebody">
        <div class="seg">${seg}</div>
        ${fields}
        ${f('memo', '내 메모', { area: true, rows: 5, ph: '기억하고 싶은 것, 느낀 점을 짧게 적어 두세요' })}
        ${f('tagsText', '꼬리표', { ph: '예: 마케팅, 건강, 돈 (쉼표나 띄어쓰기로 나눔)' })}
        <label class="fld"><span>날짜</span><input data-f="date" type="date" value="${esc(D.date)}" class="date"></label>
        <div class="fld"><span>별점 (한 번 더 누르면 지워져요)</span><div class="stars" id="stars">${starHtml()}</div></div>
        <label class="check"><input type="checkbox" data-f="again" ${D.again ? 'checked' : ''}> 🔁 다시 볼 것</label>
      </div>
    </details>
    <details class="card noprint more"><summary>🧰 직접 물어보기 · 연결 (집 PC가 꺼져 있을 때)</summary>
      <div class="morebody">
        <div class="muted small">집 PC가 꺼져 있으면: 📋 요청문 복사 → 클로드 열기 → 붙여넣고 보내기 → 답을 복사해 위 ✏️ 고치기 칸에 붙여넣기.</div>
        <div class="btns4">
          <button class="btn" data-a="copyPrompt">📋 요청문 복사</button>
          <button class="btn" data-a="openClaude">클로드 열기</button>
          <button class="btn" data-a="showPrompt">요청문 보기</button>
          <button class="btn" data-a="connect">🔗 연결하기</button>
        </div>
      </div>
    </details>
    <div class="btns2 noprint">
      <button class="btn primary big" data-a="saveBack">💾 저장하고 목록으로</button>
      <button class="btn danger big" data-a="del">🗑 지우기</button>
    </div>`;
  drawHead(); ytPreview(); drawSum();
  $$('[data-f]', $('#view')).forEach((el) => {
    if (el.dataset.f === 'summary') return;
    const ev = el.type === 'checkbox' || el.type === 'date' ? 'change' : 'input';
    el.addEventListener(ev, () => {
      const k = el.dataset.f;
      D[k] = el.type === 'checkbox' ? el.checked : el.value;
      if (k === 'link') ytPreview();
      if (k === 'link' || k === 'title' || k === 'date' || k === 'author') { drawHead(); if (k === 'title' && !D.editing) drawSum(); }
      saveSoon();
    });
  });
}

// ───────── ⚡ 클로드 요약 ─────────
function promptFor(d) { return C.buildPrompt(draftToNote(d), { who: SET.who }); }
const fallbackHtml = (lead) => `<div class="offhint">${lead}<br>① 📋 요청문 복사 → ② 클로드 열기 → 붙여넣고 보내기 → ③ 클로드 답을 복사해 ✏️ 고치기 칸에 붙여넣기.
  <div class="btns2" style="margin-top:8px"><button class="btn" data-a="copyPrompt">📋 요청문 복사</button><button class="btn" data-a="openClaude">클로드 열기</button></div></div>`;
function setCst(id, html) { const st = $(`[data-cst="${id}"]`); if (st) st.innerHTML = html; }
async function applySummary(id, text) {
  const mt = C.mdTitle(text);
  if (D && D.id === id) {
    D.summary = text; D.summaryAt = Date.now(); D.editing = false;
    if (!String(D.title || '').trim() && mt) { D.title = mt; const ti = $('[data-f="title"]'); if (ti) ti.value = mt; }
    drawHead(); drawSum();
    await saveDraft();
    return;
  }
  const n = NOTES.find((x) => x.id === id); if (!n) return;
  const m = Object.assign({}, n, { summary: text, summaryAt: Date.now(), updatedAt: Date.now() });
  if (!String(m.title || '').trim() && mt) m.title = mt;
  await NoteDB.put(m); NOTES[NOTES.indexOf(n)] = m;
}
async function claudeRun() {
  if (!D) return;
  const id = D.id;
  if (claudeJob.busy === id) { claudeJob.stop = true; setCst(id, '멈추는 중…'); return; }
  if (claudeJob.busy) return toast('다른 노트에서 클로드가 요약하는 중이에요. 끝나면 눌러 주세요.', true);
  const n = draftToNote(D);
  if (!C.hasContent(n)) return toast('주소나 제목을 먼저 넣어 주세요.', true);
  if (n.type === 'video' && !C.ytId(n.link) && !n.title.trim()) return toast('유튜브 주소를 넣어 주세요.', true);
  if (n.type === 'web' && !n.link.trim()) return toast('글 주소를 넣어 주세요.', true);
  if (n.type === 'book' && !n.title.trim() && !n.link.trim()) return toast('책 제목을 적어 주세요.', true);
  if (n.summary.trim() && !confirm('지금 요약을 새 요약으로 바꿀까요?\n(지금 요약은 사라져요. 남기려면 먼저 📋 복사해 두세요)')) return;
  await saveDraft();
  const prompt = promptFor(D);
  let cfg; try { cfg = await claudeConn(); } catch (err) { setCst(id, '⚠️ ' + esc(err.message)); openConnect(); return; }
  claudeJob.busy = id; claudeJob.stop = false;
  drawRun();
  const t0 = Date.now();
  const say = (m) => {
    let h = esc(m);
    if (/^집 PC가 가져가길/.test(m) && Date.now() - t0 > 120000) h += fallbackHtml('2분 넘게 집 PC가 가져가지 않아요. 집 PC가 꺼져 있을 수 있어요. 계속 기다리거나 직접 물어보세요.');
    setCst(id, h);
  };
  try {
    const text = await claudeAskWait(cfg, prompt, '요약 노트 ' + C.TYPES[n.type], say);
    await applySummary(id, text);
    setCst(id, `✅ 받았어요 (${text.length.toLocaleString()}자). 아래 요약을 읽어 보고, 마음에 들면 📤 보내기·저장을 쓰세요.`);
    toast('요약을 받았어요.');
  } catch (err) {
    setCst(id, '⚠️ ' + esc(err.message) + (err.message === '멈췄어요' ? '' : fallbackHtml('집 PC가 꺼져 있거나 연결이 안 될 때는 직접 물어볼 수 있어요.')));
    toast(err.message, true);
  } finally {
    claudeJob.busy = null; claudeJob.stop = false;
    drawRun();
  }
}
function openConnect() {
  const linked = clLinked();
  modal(`<div class="row between"><h2 style="margin:0">🔗 클로드 연결 (이 기기에 한 번만)</h2><button class="btn" data-a="closeModal">닫기</button></div>
    <div class="muted" style="margin:8px 0">${linked ? '✅ 이 기기는 연결돼 있어요. 다시 넣으면 바뀌어요.' : '이 기기는 아직 연결이 안 돼 있어요.'}</div>
    <ol class="muted steps"><li>폰의 <b>ONE LIFE</b> 앱 → ⚙️ 설정 → <b>🔗 연결 링크 만들기</b></li><li>📤 보내기로 이 기기에 보내서(예: 카톡 나에게) <b>링크를 열면 끝</b>이에요. 네이버 글쓰기 도우미에서 이미 연결했으면 같은 폰에서는 그대로 돼요.</li><li>또는 그 링크를 복사해 아래 칸에 붙여넣고 [연결]을 눌러도 돼요.</li></ol>
    <input id="clIn" placeholder="연결 링크 전체를 붙여넣기 (…#cl=…)" autocomplete="off">
    <div class="btns2" style="margin-top:8px"><button class="btn primary" data-a="clSave">연결</button>${linked ? '<button class="btn" data-a="clForget">이 기기 연결 끊기</button>' : ''}</div>
    <div class="muted small" style="margin-top:6px">한 번 연결하면 이 기기(이 브라우저)가 기억해요. 링크엔 글쓰기 전용 코드만 있어 시트 자료는 못 봐요. 남에게 보내지 마세요.</div>`);
}

// ───────── 📤 보내기·저장 ─────────
function shareParts() {
  const n = draftToNote(D);
  const title = noteTitle(D);
  const md = C.sumBody(n, title);
  const body = C.mdToText(md);
  const head = title + (n.link.trim() ? '\n' + n.link.trim() : '');
  return { n, title, md, body, head, text: head + '\n\n' + body };
}
function needSummary() {
  if (D && D.summary && D.summary.trim()) return true;
  toast('아직 요약이 없어요. ⚡ 요약하기를 먼저 눌러 주세요.', true); return false;
}
async function shareIt() {
  if (!needSummary()) return;
  const p = shareParts();
  if (navigator.share) {
    try { await navigator.share({ title: p.title, text: p.text }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  const ok = await copyText(p.text);
  toast(ok ? '이 기기는 바로 보내기가 안 돼요. 글을 복사했어요 — 카톡·문자에 붙여넣으세요.' : '복사하지 못했어요.', !ok);
}
function openPdf() {
  if (!needSummary()) return;
  modal(`<div class="row between"><h2 style="margin:0">📄 PDF로 저장</h2><button class="btn" data-a="closeModal">닫기</button></div>
    <ol class="steps"><li>아래 <b>🖨 인쇄 창 열기</b>를 누르세요.</li>
      <li>인쇄 창의 <b>대상(프린터)</b>을 <b>'PDF로 저장'</b>으로 고르세요.</li>
      <li><b>[저장]</b>을 누르고 저장 위치를 <b>바탕화면</b>으로 고르세요.<br><span class="muted small">폰은 '다운로드' 폴더에 저장돼요. 파일 이름은 제목_날짜예요.</span></li></ol>
    <button class="btn primary big block" data-a="doPrint">🖨 인쇄 창 열기</button>`);
}
function doPrint() {
  modal('');
  if (D.editing) { D.editing = false; drawSum(); }
  const old = document.title;
  document.title = C.fileName(noteTitle(D), D.date);
  const back = () => { document.title = old; };
  window.addEventListener('afterprint', back, { once: true });
  setTimeout(() => { window.print(); setTimeout(back, 60000); }, 80);
}
async function mailIt() {
  if (!needSummary()) return;
  const p = shareParts();
  let body = p.text;
  if (body.length > MAIL_MAX) {
    const one = C.oneLine(D.summary);
    let short = p.body.slice(0, 900);
    const cut = short.lastIndexOf('\n'); if (cut > 400) short = short.slice(0, cut);
    body = p.head + '\n\n' + (one ? '한 줄 요약: ' + one + '\n\n' : '') + short + '\n…\n\n(요약 전체가 길어서 복사해 두었어요. 이 아래에 길게 눌러 붙여넣기 하세요.)\n\n';
    const ok = await copyText(p.text);
    toast(ok ? '요약이 길어서 앞부분만 넣었어요. 전체 글은 복사해 두었으니 메일 본문에 붙여넣으세요.' : '요약이 길어요. 📋 복사를 먼저 누른 뒤 메일에 붙여넣으세요.', !ok);
  }
  const a = document.createElement('a');
  a.href = 'mailto:?subject=' + encodeURIComponent(p.title) + '&body=' + encodeURIComponent(body);
  a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
}

// ───────── 설정 ─────────
function renderSet() {
  const linked = clLinked();
  const fz = (k, label) => `<button type="button" class="${SET.font === k ? 'on' : ''}" data-a="font" data-x="${k}">${label}</button>`;
  $('#view').innerHTML = `
    <div class="card"><h2>🔠 글자 크기</h2><div class="seg">${fz('m', '보통')}${fz('l', '크게')}${fz('xl', '아주 크게')}</div></div>
    <div class="card"><h2>👤 요약에 참고할 내 일</h2>
      <input id="who" value="${esc(SET.who)}" placeholder="예: 집수리·시공 일을 하는 사장님">
      <div class="muted small" style="margin-top:6px">클로드가 '내가 써먹을 것'을 쓸 때 참고해요. 비워 두면 "작은 사업을 하는 사장님"으로 써요.</div></div>
    <div class="card"><h2>🤖 클로드 연결</h2>
      <div style="margin-bottom:8px">${linked ? '✅ 이 기기는 연결돼 있어요.' : '아직 연결 안 됨 — 연결하면 ⚡ 버튼 하나로 요약을 받아요.'}</div>
      <button class="btn block" data-a="connect">🔗 연결하기${linked ? ' / 끊기' : ''}</button></div>
    <div class="card"><h2>💾 백업</h2>
      <div style="margin-bottom:8px">노트 <b>${NOTES.length}개</b>가 이 폰 안에 저장돼 있어요${NoteDB.mode === 'ls' ? ' (간이 저장소)' : ''}.</div>
      <div class="btns2"><button class="btn" data-a="export">⬇️ 백업 파일 내보내기</button><button class="btn" data-a="import">⬆️ 백업 파일 가져오기</button></div>
      <div class="muted small" style="margin-top:6px">폰을 바꾸거나 앱을 지우기 전에 내보내 두세요. 가져오면 같은 노트는 더 최근에 고친 것으로 합쳐져요.</div></div>
    <div class="card"><h2>앱 정보</h2>
      <div class="muted">영상·책 요약 노트 v${APP_VERSION}<br>노트는 이 폰에만 저장됩니다. 요약 받을 때만 요청문이 내 시트를 거쳐 집 PC 클로드로 가요.<br>폰 홈 화면에 추가: 크롬 ⋮ → '홈 화면에 추가' 또는 '앱 설치'</div>
      ${updButton(APP_VERSION)}
      <button class="btn danger block" data-a="wipe" style="margin-top:10px">노트 모두 지우기</button></div>`;
  $('#who').oninput = (e) => { SET.who = e.target.value.slice(0, 200); saveSet(); };
}
function doExport() {
  const data = C.exportData(C.filterSort(NOTES, { sort: 'new' }), APP_VERSION);
  download(JSON.stringify(data, null, 1), `요약노트_백업_${C.todayStr()}.json`, 'application/json');
  toast(`노트 ${NOTES.length}개를 파일로 내보냈어요.`);
}
async function doImport(file) {
  try {
    const { notes, bad } = C.parseBackup(await file.text());
    const r = C.mergeNotes(NOTES, notes);
    if (r.changed.length) await NoteDB.putMany(r.changed);
    NOTES = r.notes;
    toast(`가져왔어요: 새 노트 ${r.added}개, 바뀐 노트 ${r.updated}개, 그대로 ${r.same}개${bad ? `, 못 읽은 것 ${bad}개` : ''}`);
    render();
  } catch (e) { toast(e.message || '가져오지 못했어요', true); }
}

// ───────── 버튼 처리 ─────────
const A = {
  filter(el) { F[el.dataset.k] = el.dataset.x; renderList(); },
  again() { F.again = !F.again; renderList(); },
  tag(el) { F.tag = F.tag === el.dataset.x ? '' : el.dataset.x; renderList(); },
  resetFilter() { F.q = ''; F.type = 'all'; F.tag = ''; F.again = false; renderList(); },
  open(el) { const n = NOTES.find((x) => x.id === el.dataset.id); if (n) openEdit(n, false); },
  back() { goList(); },
  // 새 노트 첫 화면
  async paste() {
    try {
      const t = await navigator.clipboard.readText();
      if (!t || !t.trim()) return toast('복사해 둔 글이 없어요.', true);
      START.text = t.trim(); $('#startIn').value = START.text; drawDetect();
    } catch (e) { toast('붙여넣기를 못 했어요. 칸을 길게 눌러 붙여넣어 주세요.', true); }
  },
  clearStart() { START.text = ''; $('#startIn').value = ''; drawDetect(); $('#startIn').focus(); },
  startRun() { startRun(); },
  sstar(el) { const v = +el.dataset.n; START.stars = START.stars === v ? 0 : v; $('#sstars').innerHTML = starRow(START.stars, 'sstar'); },
  // 노트 보기
  type(el) { D.type = el.dataset.x; saveSoon(); const o = $$('details.more').map((d) => d.open); renderEdit(); $$('details.more').forEach((d, i) => { d.open = !!o[i]; }); },
  star(el) { const v = +el.dataset.n; D.stars = D.stars === v ? 0 : v; $('#stars').innerHTML = starHtml(); saveSoon(); },
  toggleEdit() { D.editing = !D.editing; drawSum(); if (D.editing) { const ta = $('[data-f="summary"]'); if (ta) ta.focus(); } },
  async saveBack() { if (D && !C.hasContent(draftToNote(D))) { toast('적은 내용이 없어서 저장하지 않았어요.'); goList(); return; } await saveDraft(); toast('저장했어요.'); goList(); },
  async del() {
    if (!D) return;
    if (D.isNew && !NOTES.some((x) => x.id === D.id)) { D = null; goList(); return; }
    if (!confirm(`"${noteTitle(D)}"를 지울까요? 되돌릴 수 없어요.`)) return;
    const id = D.id; clearTimeout(saveT); D = null;
    await NoteDB.del(id); NOTES = NOTES.filter((x) => x.id !== id);
    toast('지웠어요.'); goList();
  },
  claudeRun() { claudeRun(); },
  shareIt() { shareIt(); },
  async copyPlain() { if (!needSummary()) return; const ok = await copyText(shareParts().text); toast(ok ? '복사했어요. 카톡·문자·메모에 붙여넣으세요.' : '복사하지 못했어요.', !ok); },
  async copyMd() { if (!needSummary()) return; const ok = await copyText(C.docMd(draftToNote(D), { title: noteTitle(D) })); toast(ok ? '마크다운으로 복사했어요. 노션·옵시디언 등에 붙여넣으세요.' : '복사하지 못했어요.', !ok); },
  pdf() { openPdf(); },
  doPrint() { doPrint(); },
  saveHtml() {
    if (!needSummary()) return;
    const n = draftToNote(D); const title = noteTitle(D);
    download(C.docHtml(n, { title, version: APP_VERSION }), C.fileName(title, n.date) + '.html', 'text/html;charset=utf-8');
    toast('html 파일로 저장했어요 (다운로드 폴더). 아무 기기에서나 열려요.');
  },
  saveMd() {
    if (!needSummary()) return;
    const n = draftToNote(D); const title = noteTitle(D);
    download(C.docMd(n, { title }), C.fileName(title, n.date) + '.md', 'text/markdown;charset=utf-8');
    toast('.md 파일로 저장했어요 (다운로드 폴더).');
  },
  mail() { mailIt(); },
  async copyPrompt() {
    if (!D) return;
    const t = promptFor(D);
    const ok = await copyText(t);
    toast(ok ? `요청문을 복사했어요 (${t.length.toLocaleString()}자). 클로드에 붙여넣으세요.` : '복사 실패 — [요청문 보기]에서 직접 복사하세요.', !ok);
  },
  openClaude() { window.open('https://claude.ai/new', '_blank', 'noopener'); },
  showPrompt() {
    if (!D) return;
    const t = promptFor(D);
    modal(`<div class="row between"><h2 style="margin:0">요청문 (${t.length.toLocaleString()}자)</h2><button class="btn" data-a="closeModal">닫기</button></div><textarea readonly rows="18">${esc(t)}</textarea>`);
  },
  connect() { openConnect(); },
  clSave() { const ok = clSaveLink($('#clIn') && $('#clIn').value); toast(ok ? '✅ 연결했어요. 이제 ⚡ 요약하기를 누르세요.' : '링크가 맞지 않아요. ONE LIFE 설정에서 만든 링크 전체를 붙여넣어 주세요.', !ok); if (ok) { modal(''); if (tab === 'set') renderSet(); } },
  clForget() { localStorage.removeItem('claudeLink'); toast('이 기기 연결을 끊었어요.'); modal(''); if (tab === 'set') renderSet(); },
  closeModal() { modal(''); },
  bgClose(el, e) { if (e.target === el) modal(''); },
  font(el) { SET.font = el.dataset.x; saveSet(); applyFont(); renderSet(); },
  export() { doExport(); },
  import() { const f = $('#importFile'); f.value = ''; f.click(); },
  async wipe() {
    if (!NOTES.length) return toast('지울 노트가 없어요.');
    if (!confirm(`노트 ${NOTES.length}개를 모두 지울까요? 되돌릴 수 없어요.\n(먼저 '백업 파일 내보내기'를 해 두면 안전해요)`)) return;
    await NoteDB.clear(); NOTES = []; toast('모두 지웠어요.'); renderSet();
  },
};
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (!el || !A[el.dataset.a]) return;
  if (el.tagName === 'A') return;
  A[el.dataset.a](el, e);
});
$('#importFile').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; if (f) doImport(f); });
document.addEventListener('visibilitychange', () => { if (document.hidden) saveDraft(); });

function render() {
  const on = tab === 'edit' ? 'list' : tab;
  $$('.tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === on));
  ({ list: renderList, new: renderStart, edit: renderEdit, set: renderSet })[tab]();
  window.scrollTo(0, 0);
}
$$('.tabbar button').forEach((b) => (b.onclick = () => goTab(b.dataset.tab)));

(async () => {
  try { NOTES = (await NoteDB.all()).map(C.normalizeNote).filter(Boolean); }
  catch (e) { toast('저장된 노트를 읽지 못했어요: ' + (e && e.message || e), true); }
  render();
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* 무시 */ }
})();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
