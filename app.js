// 영상·책 요약 노트 — 본 영상·읽은 책을 짧게 적고, 버튼 하나로 집 PC 클로드 요약을 받아 두고, 나중에 찾는다.
// 노트는 이 폰 안(IndexedDB)에만 저장. 요약을 받을 때만 요청문이 사장님 시트 → 집 PC 클로드로 간다.
const APP_VERSION = '1.0.0';
const C = window.MemoCore;
const SKEY = 'memo-note-settings';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TYPE_ICON = { video: '🎬', book: '📚', etc: '📝' };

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
let D = null; // 지금 고치는 노트(초안)
let saveT = null;

let toastT;
function toast(msg, bad) {
  const t = $('#toast'); if (!t) return;
  t.textContent = msg; t.className = 'on' + (bad ? ' bad' : '');
  clearTimeout(toastT); toastT = setTimeout(() => (t.className = ''), bad ? 4500 : 2200);
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch (e) {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (er) { ok = false; } ta.remove(); return ok;
  }
}
function modal(html) { $('#modal').innerHTML = html ? `<div class="modal" data-a="bgClose"><div class="card">${html}</div></div>` : ''; }
const stars = (n) => '★'.repeat(n || 0) + '☆'.repeat(5 - (n || 0));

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
    D.isNew = false;
    const s = $('#savedState'); if (s) s.textContent = '✓ 저장됨 ' + new Date().toTimeString().slice(0, 5);
  } catch (e) { toast('저장하지 못했어요: ' + (e && e.message || e), true); }
}
function saveSoon() { clearTimeout(saveT); saveT = setTimeout(saveDraft, 700); const s = $('#savedState'); if (s) s.textContent = '저장 중…'; }

// ───────── 화면 전환 ─────────
function openEdit(note, isNew) {
  D = Object.assign({}, note, { tagsText: (note.tags || []).join(', '), isNew: !!isNew });
  tab = 'edit';
  history.pushState({ v: 'edit' }, '');
  render();
}
function showList() { saveDraft(); D = null; tab = 'list'; render(); }
function goList() { if (history.state && history.state.v === 'edit') history.back(); else showList(); }
window.addEventListener('popstate', () => { if (tab === 'edit') showList(); });
function goTab(t) {
  if (tab === 'edit') { saveDraft(); if (history.state && history.state.v === 'edit') history.replaceState(null, ''); D = null; }
  if (t === 'new') { openEdit(C.newNote({ type: 'video' }), true); return; }
  tab = t; render();
}

// ───────── 목록 ─────────
function renderList() {
  const tags = C.allTags(NOTES);
  if (F.tag && !tags.some((t) => t.tag === F.tag)) F.tag = '';
  const chip = (key, val, label) => `<button class="chip ${F[key] === val ? 'on' : ''}" data-a="filter" data-k="${key}" data-x="${esc(String(val))}">${label}</button>`;
  $('#view').innerHTML = `
    <div class="searchbar"><input id="q" type="search" enterkeyhint="search" placeholder="🔎 제목·메모·요약·꼬리표에서 찾기" value="${esc(F.q)}" autocomplete="off"></div>
    <div class="chips">
      ${chip('type', 'all', '전체')}${chip('type', 'video', '🎬 영상')}${chip('type', 'book', '📚 책')}${chip('type', 'etc', '📝 기타')}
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
      <div class="it-title">${esc(n.title || (n.type === 'video' && id ? '유튜브 영상' : '(제목 없음)'))}</div>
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
  if (!NOTES.length) { box.innerHTML = `<div class="card empty">아직 노트가 없어요.<br>아래 <b>➕ 새 노트</b>를 눌러 본 영상이나 읽은 책을 적어 보세요.</div>`; return; }
  if (!list.length) { box.innerHTML = `<div class="card empty">찾는 노트가 없어요.<br><button class="btn" data-a="resetFilter">찾기 조건 지우기</button></div>`; return; }
  box.innerHTML = list.map(itemHtml).join('');
}

// ───────── 노트 쓰기·고치기 ─────────
function ytPreview() {
  const box = $('#yt'); if (!box || !D) return;
  const link = (D.link || '').trim();
  const id = C.ytId(link);
  if (id) box.innerHTML = `<img src="${C.ytThumb(id)}" alt="영상 미리보기" onerror="this.style.display='none'"><div class="row between"><span class="muted small">영상 번호: ${esc(id)}</span><a class="btn ghost" href="${C.ytWatch(id)}" target="_blank" rel="noopener">▶ 유튜브에서 보기</a></div>`;
  else box.innerHTML = link ? '<div class="warn">유튜브 주소가 아닌 것 같아요. 유튜브 앱 → 공유 → 링크 복사 후 붙여넣어 주세요.</div>' : '';
}
function starHtml() { return [1, 2, 3, 4, 5].map((i) => `<button type="button" class="starbtn ${i <= (D.stars || 0) ? 'on' : ''}" data-a="star" data-n="${i}" aria-label="별 ${i}개">★</button>`).join(''); }
function runLabel() { return claudeJob.busy && D && claudeJob.busy === D.id ? '⏹ 멈추기 (클로드가 쓰는 중)' : '⚡ 클로드로 요약 받기'; }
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
  if (t === 'video') fields = f('link', '유튜브 주소', { type: 'url', ph: '유튜브 공유 → 링크 복사 → 여기 붙여넣기', after: '<div id="yt" class="yt"></div>' }) + f('title', '제목', { ph: '영상 제목 (몰라도 돼요)' });
  else if (t === 'book') fields = f('title', '책 제목', { ph: '예: 돈의 속성' }) + f('author', '지은이', { ph: '예: 김승호' }) + f('link', '참고 주소 (없어도 돼요)', { type: 'url', ph: '서점·소개 글 주소' });
  else fields = f('title', '제목', { ph: '무엇을 보거나 읽었나요?' }) + f('link', '주소 (없어도 돼요)', { type: 'url', ph: 'https://' });
  $('#view').innerHTML = `
    <div class="row between topline"><button class="btn ghost" data-a="back">← 목록</button><span id="savedState" class="muted small">${D.isNew ? '새 노트' : '저장된 노트'}</span></div>
    <div class="card">
      <div class="seg">${seg}</div>
      ${fields}
      ${f('memo', '내 메모', { area: true, rows: 6, ph: '기억하고 싶은 것, 느낀 점을 짧게 적어 두세요' })}
      ${f('tagsText', '꼬리표', { ph: '예: 마케팅, 건강, 돈 (쉼표나 띄어쓰기로 나눔)' })}
      <label class="fld"><span>날짜</span><input data-f="date" type="date" value="${esc(D.date)}" class="date"></label>
      <div class="fld"><span>별점 (한 번 더 누르면 지워져요)</span><div class="stars" id="stars">${starHtml()}</div></div>
      <label class="check"><input type="checkbox" data-f="again" ${D.again ? 'checked' : ''}> 🔁 다시 볼 것</label>
    </div>
    <div class="card aibox">
      <h2>🤖 클로드 요약</h2>
      <button class="btn primary big block" data-a="claudeRun" id="runBtn">${runLabel()}</button>
      <div class="cst" data-cst="${esc(D.id)}">집 PC 클로드(내 계정)가 읽고 요약해 아래 칸에 넣어 줘요. 처음 쓰는 기기는 🔗 연결하기 한 번. 집 PC가 꺼져 있으면 📋 요청문 복사로.</div>
      <div class="btns4">
        <button class="btn" data-a="copyPrompt">📋 요청문 복사</button>
        <button class="btn" data-a="openClaude">클로드 열기</button>
        <button class="btn" data-a="showPrompt">요청문 보기</button>
        <button class="btn" data-a="connect">🔗 연결하기</button>
      </div>
      ${f('summary', '요약 (고칠 수 있어요)', { area: true, rows: 12, ph: '⚡ 버튼으로 받거나, 클로드 답을 여기에 붙여넣으세요.\n\n한 줄 요약:\n핵심:\n내가 써먹을 것:\n확인 필요한 것:' })}
    </div>
    <div class="btns2">
      <button class="btn primary big" data-a="saveBack">💾 저장하고 목록으로</button>
      <button class="btn danger big" data-a="del">🗑 지우기</button>
    </div>`;
  if (t === 'video') ytPreview();
  $$('[data-f]').forEach((el) => {
    const ev = el.type === 'checkbox' || el.type === 'date' ? 'change' : 'input';
    el.addEventListener(ev, () => {
      const k = el.dataset.f;
      D[k] = el.type === 'checkbox' ? el.checked : el.value;
      if (k === 'link' && D.type === 'video') ytPreview();
      saveSoon();
    });
  });
}

// ───────── ⚡ 클로드 요약 ─────────
function promptFor(d) { return C.buildPrompt(draftToNote(d), { who: SET.who }); }
const fallbackHtml = (lead) => `<div class="offhint">${lead}<br>① 📋 요청문 복사 → ② 클로드 열기 → 붙여넣고 보내기 → ③ 클로드 답을 복사해 아래 요약 칸에 붙여넣기.
  <div class="btns2" style="margin-top:8px"><button class="btn" data-a="copyPrompt">📋 요청문 복사</button><button class="btn" data-a="openClaude">클로드 열기</button></div></div>`;
function setCst(id, html) { const st = $(`[data-cst="${id}"]`); if (st) st.innerHTML = html; }
async function applySummary(id, text) {
  if (D && D.id === id) {
    D.summary = text; D.summaryAt = Date.now();
    const ta = $('[data-f="summary"]'); if (ta) ta.value = text;
    await saveDraft();
    return;
  }
  const n = NOTES.find((x) => x.id === id); if (!n) return;
  const m = Object.assign({}, n, { summary: text, summaryAt: Date.now(), updatedAt: Date.now() });
  await NoteDB.put(m); NOTES[NOTES.indexOf(n)] = m;
}
async function claudeRun() {
  const id = D.id;
  if (claudeJob.busy === id) { claudeJob.stop = true; setCst(id, '멈추는 중…'); return; }
  if (claudeJob.busy) return toast('다른 노트에서 클로드가 요약하는 중이에요. 끝나면 눌러 주세요.', true);
  const n = draftToNote(D);
  if (!C.hasContent(n)) return toast('제목이나 주소, 메모를 먼저 적어 주세요.', true);
  if (n.type === 'video' && !C.ytId(n.link) && !n.title.trim()) return toast('유튜브 주소를 넣어 주세요.', true);
  if (n.type === 'book' && !n.title.trim()) return toast('책 제목을 적어 주세요.', true);
  await saveDraft();
  const prompt = promptFor(D);
  let cfg; try { cfg = await claudeConn(); } catch (err) { setCst(id, '⚠️ ' + esc(err.message)); openConnect(); return; }
  claudeJob.busy = id; claudeJob.stop = false;
  const rb = $('#runBtn'); if (rb) rb.textContent = runLabel();
  const t0 = Date.now();
  const say = (m) => {
    let h = esc(m);
    if (/^집 PC가 가져가길/.test(m) && Date.now() - t0 > 120000) h += fallbackHtml('2분 넘게 집 PC가 가져가지 않아요. 집 PC가 꺼져 있을 수 있어요. 계속 기다리거나 직접 물어보세요.');
    setCst(id, h);
  };
  try {
    const text = await claudeAskWait(cfg, prompt, '요약 노트 ' + C.TYPES[n.type], say);
    await applySummary(id, text);
    setCst(id, `✅ 받았어요 (${text.length.toLocaleString()}자). 아래 요약을 확인하고 필요하면 고치세요.`);
    toast('요약을 노트에 넣었어요.');
  } catch (err) {
    setCst(id, '⚠️ ' + esc(err.message) + (err.message === '멈췄어요' ? '' : fallbackHtml('집 PC가 꺼져 있거나 연결이 안 될 때는 직접 물어볼 수 있어요.')));
    toast(err.message, true);
  } finally {
    claudeJob.busy = null; claudeJob.stop = false;
    const b = $('#runBtn'); if (b) b.textContent = runLabel();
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
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `요약노트_백업_${C.todayStr()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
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
  type(el) { D.type = el.dataset.x; saveSoon(); renderEdit(); },
  star(el) { const v = +el.dataset.n; D.stars = D.stars === v ? 0 : v; $('#stars').innerHTML = starHtml(); saveSoon(); },
  async saveBack() { if (D && !C.hasContent(draftToNote(D))) { toast('적은 내용이 없어서 저장하지 않았어요.'); goList(); return; } await saveDraft(); toast('저장했어요.'); goList(); },
  async del() {
    if (!D) return;
    if (D.isNew && !NOTES.some((x) => x.id === D.id)) { D = null; goList(); return; }
    if (!confirm(`"${D.title || '제목 없는 노트'}"를 지울까요? 되돌릴 수 없어요.`)) return;
    const id = D.id; clearTimeout(saveT); D = null;
    await NoteDB.del(id); NOTES = NOTES.filter((x) => x.id !== id);
    toast('지웠어요.'); goList();
  },
  claudeRun() { claudeRun(); },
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
  clSave() { const ok = clSaveLink($('#clIn') && $('#clIn').value); toast(ok ? '✅ 연결했어요. 이제 ⚡ 요약 받기를 누르세요.' : '링크가 맞지 않아요. ONE LIFE 설정에서 만든 링크 전체를 붙여넣어 주세요.', !ok); if (ok) { modal(''); if (tab === 'set') renderSet(); } },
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
  const on = tab === 'edit' ? (D && D.isNew ? 'new' : 'list') : tab;
  $$('.tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === on));
  ({ list: renderList, edit: renderEdit, set: renderSet })[tab]();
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
