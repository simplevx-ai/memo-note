// 노트 저장소 — 폰 안의 IndexedDB('memo-note')에 저장. IndexedDB를 못 쓰는 브라우저면 localStorage로 대신한다.
// 인터넷으로 보내지 않는다. 다른 앱 저장소(onelife 등)는 건드리지 않는다.
const NoteDB = (() => {
  const NAME = 'memo-note', STORE = 'notes', LSKEY = 'memo-note-notes';
  let dbp = null;
  let mode = 'idb';
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      if (!window.indexedDB) return rej(new Error('IndexedDB 없음'));
      const r = indexedDB.open(NAME, 1);
      r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' }); };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error('저장소가 막힘'));
    }).catch(() => { mode = 'ls'; return null; });
    return dbp;
  }
  const lsAll = () => { try { const a = JSON.parse(localStorage.getItem(LSKEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const lsSet = (a) => localStorage.setItem(LSKEY, JSON.stringify(a));
  function run(db, rw, fn) {
    return new Promise((res, rej) => {
      const t = db.transaction(STORE, rw);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => res(req && 'result' in req ? req.result : undefined);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('저장 취소됨'));
    });
  }
  return {
    get mode() { return mode; },
    async all() { const db = await open(); return db ? run(db, 'readonly', (s) => s.getAll()) : lsAll(); },
    async put(n) {
      const db = await open();
      if (db) return run(db, 'readwrite', (s) => s.put(n));
      const a = lsAll().filter((x) => x.id !== n.id); a.push(n); lsSet(a);
    },
    async putMany(list) {
      const db = await open();
      if (db) return run(db, 'readwrite', (s) => { let last = null; list.forEach((n) => { last = s.put(n); }); return last; });
      const ids = {}; list.forEach((n) => { ids[n.id] = n; });
      const a = lsAll().filter((x) => !ids[x.id]).concat(list); lsSet(a);
    },
    async del(id) {
      const db = await open();
      if (db) return run(db, 'readwrite', (s) => s.delete(id));
      lsSet(lsAll().filter((x) => x.id !== id));
    },
    async clear() {
      const db = await open();
      if (db) return run(db, 'readwrite', (s) => s.clear());
      localStorage.removeItem(LSKEY);
    },
  };
})();
