/* ───────── ⚡ 집 PC 클로드로 바로 받기 — 네이버 글쓰기 도우미(naver-writer v1.6.0)의 연결 방식을 그대로 옮김 ─────────
 * ONE LIFE 앱과 같은 시트 스크립트(claudeAsk·claudeGet)를 쓴다. 집 PC 처리기가 사장님 계정 Claude Code로 답을 쓴다.
 * 연결 링크(ONE LIFE ⚙️ 설정 → 🔗 연결 링크 만들기)를 한 번 열면 이 기기가 기억한다(localStorage 'claudeLink', 글쓰기 전용 코드).
 * 같은 주소(simplevx-ai.github.io)에서 열면 네이버 글쓰기 도우미에서 이미 연결한 폰은 다시 연결할 필요 없음.
 * 주의: 시트 주소·코드는 이 파일에 적지 않는다. 연결 링크로만 들어온다. 화면·기록에 출력하지 않는다. */
const claudeJob = { busy: null, stop: false };
function clSaveLink(text) {
  const m = String(text || '').trim().match(/(?:#cl=)?([A-Za-z0-9_-]{20,})\s*$/); if (!m) return false;
  try {
    let b = m[1].replace(/-/g, '+').replace(/_/g, '/'); while (b.length % 4) b += '=';
    const o = JSON.parse(atob(b));
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(o.u) || !/^[a-f0-9]{20,}$/.test(o.t)) return false;
    localStorage.setItem('claudeLink', JSON.stringify({ u: o.u, t: o.t, at: Date.now() })); return true;
  } catch { return false; }
}
if (/^#cl=/.test(location.hash)) {
  const okLink = clSaveLink(location.hash);
  history.replaceState(null, '', location.pathname + location.search);
  setTimeout(() => toast(okLink ? '✅ 클로드 연결됨 — 이 기기에서 ⚡ 요약 받기를 쓸 수 있어요.' : '연결 링크가 잘못됐어요. ONE LIFE 설정에서 다시 만들어 주세요.', !okLink), 800);
}
function clLinked() { try { const l = JSON.parse(localStorage.getItem('claudeLink') || 'null'); return !!(l && l.u && l.t); } catch { return false; } }
async function claudeConn() {
  let l = null; try { l = JSON.parse(localStorage.getItem('claudeLink') || 'null'); } catch { }
  if (l && l.u && l.t) return { url: l.u, ct: l.t };
  return oneLifeSheet();
}
async function oneLifeSheet() {
  const none = '이 기기는 아직 클로드 연결이 안 돼 있어요. [🔗 연결하기]를 눌러 연결 링크를 넣어 주세요(한 번만).';
  if (!window.indexedDB) throw new Error(none);
  if (indexedDB.databases) { const l = await indexedDB.databases(); if (!l.some(d => d.name === 'onelife')) throw new Error(none); }
  const db = await new Promise((res, rej) => { const r = indexedDB.open('onelife'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  try {
    if (!db.objectStoreNames.contains('settings')) throw new Error(none);
    const v = await new Promise((res, rej) => { const q = db.transaction('settings').objectStore('settings').get('sheet'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    const c = v && v.value; if (!c || !c.url || !c.key) throw new Error(none);
    return c;
  } finally { db.close(); }
}
async function sheetCall(cfg, action, extra) {
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 40000);
  let t;
  const body = cfg.ct ? { ct: cfg.ct, action, ...extra } : { key: cfg.key, kind: '연결 테스트', action, ...extra };
  try { t = await (await fetch(cfg.url, { method: 'POST', body: JSON.stringify(body), signal: ac.signal })).text(); }
  catch (e) { throw new Error(e && e.name === 'AbortError' ? '시트 연결이 너무 느려요(40초). 잠시 뒤 다시 눌러 주세요.' : '인터넷 연결을 확인해 주세요.'); }
  finally { clearTimeout(timer); }
  if (t.trim() === 'denied') throw new Error(cfg.ct ? '연결 코드가 맞지 않아요. 새 연결 링크를 넣어 주세요.' : 'ONE LIFE 시트 비밀 키가 달라요.');
  let d; try { d = JSON.parse(t); } catch { throw new Error('시트 응답을 읽지 못했어요.'); }
  if (!d.ok) throw new Error(d.error === 'denied' ? 'ONE LIFE 시트 비밀 키가 달라요.' : d.error || '시트 오류');
  return d;
}
async function claudeAskWait(cfg, prompt, app, say, ms = 20 * 60000) {
  say('집 PC 클로드에 맡기는 중…');
  const a = await sheetCall(cfg, 'claudeAsk', { prompt, app });
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    await new Promise(r => setTimeout(r, 6000));
    if (claudeJob.stop) { try { await sheetCall(cfg, 'claudeGet', { id: a.id, cancel: true }); } catch { } throw new Error('멈췄어요'); }
    let g; try { g = await sheetCall(cfg, 'claudeGet', { id: a.id }); } catch { continue; }
    const sec = Math.round((Date.now() - t0) / 1000);
    if (g.status === '완료' && g.text) return g.text;
    if (g.status === '실패') throw new Error('집 PC 클로드가 못 썼어요: ' + (g.why || '이유 모름'));
    if (g.status === '취소') throw new Error('멈췄어요');
    say(g.status === '대기' ? `집 PC가 가져가길 기다리는 중… ${sec}초` : `집 PC 클로드가 쓰는 중… ${sec}초 (보통 1~3분, 이 화면을 떠나도 돼요)`);
  }
  try { await sheetCall(cfg, 'claudeGet', { id: a.id, cancel: true }); } catch { }
  throw new Error('20분 안에 답이 안 와서 멈췄어요');
}
