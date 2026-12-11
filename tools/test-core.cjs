// core.js 시험: 유튜브 번호 읽기, 요청문 만들기, 꼬리표·찾기·정렬·백업 합치기. 사용: node tools/test-core.cjs
const assert = require('assert');
const C = require('../core.js');
let pass = 0;
const t = (name, fn) => { try { fn(); pass++; } catch (e) { console.error('실패:', name, '\n ', e.message); process.exitCode = 1; } };

// ── 유튜브 번호 ──
const ID = 'dQw4w9WgXcQ';
const good = [
  'https://www.youtube.com/watch?v=' + ID,
  'https://youtube.com/watch?v=' + ID + '&t=42s',
  'https://m.youtube.com/watch?feature=share&v=' + ID,
  'https://music.youtube.com/watch?v=' + ID + '&list=RD',
  'https://youtu.be/' + ID,
  'https://youtu.be/' + ID + '?si=AbCdEfGh123',
  'youtu.be/' + ID,
  'www.youtube.com/watch?v=' + ID,
  'https://www.youtube.com/shorts/' + ID,
  'https://youtube.com/shorts/' + ID + '?feature=share',
  'https://www.youtube.com/embed/' + ID + '?start=10',
  'https://www.youtube-nocookie.com/embed/' + ID,
  'https://www.youtube.com/live/' + ID + '?si=x',
  'https://www.youtube.com/v/' + ID,
  '  https://youtu.be/' + ID + '  ',
  ID,
  'http://www.youtube.com/attribution_link?u=%2Fwatch%3Fv%3D' + ID + '%26feature%3Dshare',
];
good.forEach((u) => t('ytId ' + u, () => assert.strictEqual(C.ytId(u), ID)));
t('ytId 밑줄·빼기 포함 번호', () => assert.strictEqual(C.ytId('https://youtu.be/a-b_c1234XY'), 'a-b_c1234XY'));
const bad = ['', null, undefined, 'https://www.youtube.com/', 'https://www.youtube.com/watch?v=short', 'https://vimeo.com/123456789',
  'https://example.com/watch?v=' + ID, 'https://notyoutube.com/watch?v=' + ID, 'https://www.youtube.com/@channelname', '돈의 속성', 'abc def ghi', 'https://youtu.be/',
  'https://www.youtube.com/playlist?list=PL123'];
bad.forEach((u) => t('ytId 아님 ' + JSON.stringify(u), () => assert.strictEqual(C.ytId(u), null)));
t('ytThumb', () => assert.strictEqual(C.ytThumb(ID), 'https://img.youtube.com/vi/' + ID + '/hqdefault.jpg'));

// ── 요청문 ──
const FORMAT_HEADS = ['한 줄 요약:', '핵심:', '내가 써먹을 것:', '- 업무:', '- 생활:', '확인 필요한 것:', '읽은 곳:'];
t('요청문 영상', () => {
  const p = C.buildPrompt({ id: 'a1', type: 'video', link: 'https://youtu.be/' + ID + '?si=zz', title: '마케팅 기초', memo: '고객 후기를 모으라는 말이 좋았다', date: '2026-12-01' }, { who: '집수리 사장님' });
  assert(p.includes('https://www.youtube.com/watch?v=' + ID), '정리된 주소');
  assert(p.includes('영상 번호: ' + ID));
  assert(p.includes('마케팅 기초') && p.includes('고객 후기를 모으라는 말이 좋았다') && p.includes('2026-12-01'));
  assert(/WebFetch/.test(p) && /WebSearch/.test(p), '읽는 도구 안내');
  assert(p.includes('제목') && p.includes('설명란') && p.includes('자막'), '제목·설명·자막');
  assert(p.includes('"확인 못 함"'), '확인 못 함 지시');
  assert(p.includes('지어내지 마세요'), '지어내지 말 것');
  assert(p.includes('영상 내용 확인 못 함 — 내 메모 기준'));
  assert(p.includes('집수리 사장님'));
  FORMAT_HEADS.forEach((h) => assert(p.includes(h), '양식 ' + h));
  assert(p.includes('(3~5개)'));
  assert(!p.includes('si=zz'), '추적 꼬리 빼기');
});
t('요청문 영상 주소 틀림', () => {
  const p = C.buildPrompt({ id: 'a2', type: 'video', link: 'https://vimeo.com/1', title: 'x' });
  assert(p.includes('유튜브 번호를 못 찾음'));
});
t('요청문 책', () => {
  const p = C.buildPrompt({ id: 'b1', type: 'book', title: '돈의 속성', author: '김승호', memo: '' });
  assert(p.includes('책 제목: 돈의 속성') && p.includes('지은이: 김승호'));
  assert(p.includes('(메모 없음)'));
  assert(p.includes('책 본문은 볼 수 없어요'));
  assert(p.includes('"확인 못 함"') && p.includes('지어내지 마세요'));
  assert(p.includes('작은 사업을 하는 사장님'), '기본 읽는 사람');
  FORMAT_HEADS.forEach((h) => assert(p.includes(h), '양식 ' + h));
  assert(!p.includes('영상 번호'));
});
t('요청문 기타', () => {
  const p = C.buildPrompt({ id: 'c1', type: 'etc', title: '세미나', link: 'https://example.com/a', memo: '메모' });
  assert(p.includes('주소: https://example.com/a') && p.includes('"확인 못 함"'));
  FORMAT_HEADS.forEach((h) => assert(p.includes(h), '양식 ' + h));
});
t('요청문 빈 노트도 오류 없음', () => { assert(C.buildPrompt(null).includes('한 줄 요약:')); });

// ── 그 밖 ──
t('꼬리표', () => {
  assert.deepStrictEqual(C.parseTags('#마케팅, 건강  돈,마케팅'), ['마케팅', '건강', '돈']);
  assert.deepStrictEqual(C.parseTags(''), []);
  assert.deepStrictEqual(C.parseTags(['a', '#a', 'b']), ['a', 'b']);
});
t('한 줄 요약 꺼내기', () => {
  assert.strictEqual(C.oneLine('한 줄 요약: 후기가 가장 강한 광고다\n핵심:\n1. ...'), '후기가 가장 강한 광고다');
  assert.strictEqual(C.oneLine('영상 내용 확인 못 함 — 내 메모 기준\n한 줄 요약：메모 정리'), '메모 정리');
  assert.strictEqual(C.oneLine('그냥 글\n둘째 줄'), '그냥 글');
  assert.strictEqual(C.oneLine(''), '');
});
t('노트 정리', () => {
  assert.strictEqual(C.normalizeNote(null), null);
  assert.strictEqual(C.normalizeNote({ title: 'x' }), null, '번호 없으면 버림');
  const n = C.normalizeNote({ id: 'z<1>', type: 'movie', stars: 9, date: 'nope', tags: 'a b', again: 1, createdAt: Date.UTC(2026, 0, 5, 3) });
  assert.strictEqual(n.id, 'z1'); assert.strictEqual(n.type, 'etc'); assert.strictEqual(n.stars, 5);
  assert(/^\d{4}-\d{2}-\d{2}$/.test(n.date)); assert.deepStrictEqual(n.tags, ['a', 'b']); assert.strictEqual(n.again, true);
  assert.strictEqual(C.hasContent(C.newNote()), false);
  assert.strictEqual(C.hasContent(C.newNote({ memo: ' 메모 ' })), true);
});
const N = [
  C.normalizeNote({ id: 'n1', type: 'video', title: '고객 응대 비법', memo: '친절', tags: ['영업'], date: '2026-12-01', stars: 3, updatedAt: 1 }),
  C.normalizeNote({ id: 'n2', type: 'book', title: '돈의 속성', author: '김승호', summary: '한 줄 요약: 돈은 인격체', tags: ['돈', '영업'], date: '2026-11-20', stars: 5, again: true, updatedAt: 2 }),
  C.normalizeNote({ id: 'n3', type: 'etc', title: '세미나', memo: 'Excel 단축키', date: '2026-12-05', stars: 0, updatedAt: 3 }),
];
t('찾기', () => {
  assert.deepStrictEqual(C.filterSort(N, { q: '인격체' }).map((n) => n.id), ['n2'], '요약에서');
  assert.deepStrictEqual(C.filterSort(N, { q: 'excel' }).map((n) => n.id), ['n3'], '대소문자 무시');
  assert.deepStrictEqual(C.filterSort(N, { q: '#영업' }).map((n) => n.id).sort(), ['n1', 'n2'], '꼬리표');
  assert.deepStrictEqual(C.filterSort(N, { q: '김승호 돈' }).map((n) => n.id), ['n2'], '여러 낱말 모두');
  assert.deepStrictEqual(C.filterSort(N, { q: '없는말' }), []);
});
t('거르기·정렬', () => {
  assert.deepStrictEqual(C.filterSort(N, {}).map((n) => n.id), ['n3', 'n1', 'n2'], '최신순');
  assert.deepStrictEqual(C.filterSort(N, { sort: 'old' }).map((n) => n.id), ['n2', 'n1', 'n3'], '오래된순');
  assert.deepStrictEqual(C.filterSort(N, { sort: 'star' }).map((n) => n.id), ['n2', 'n1', 'n3'], '별점순');
  assert.deepStrictEqual(C.filterSort(N, { type: 'book' }).map((n) => n.id), ['n2']);
  assert.deepStrictEqual(C.filterSort(N, { again: true }).map((n) => n.id), ['n2']);
  assert.deepStrictEqual(C.filterSort(N, { tag: '영업' }).map((n) => n.id), ['n1', 'n2']);
  assert.deepStrictEqual(C.allTags(N), [{ tag: '영업', count: 2 }, { tag: '돈', count: 1 }]);
});
t('백업 내보내기·가져오기·합치기', () => {
  const text = JSON.stringify(C.exportData(N, '1.0.0'));
  const { notes, bad } = C.parseBackup(text);
  assert.strictEqual(notes.length, 3); assert.strictEqual(bad, 0);
  assert.throws(() => C.parseBackup('not json'), /JSON/);
  assert.throws(() => C.parseBackup('{"a":1}'), /백업 파일이 아니에요/);
  assert.strictEqual(C.parseBackup('[{"id":"q"},{"x":1}]').bad, 1, '배열도 받음');
  const newer = Object.assign({}, N[0], { title: '바뀜', updatedAt: 99 });
  const older = Object.assign({}, N[1], { title: '옛것', updatedAt: 0 });
  const r = C.mergeNotes(N, [newer, older, C.normalizeNote({ id: 'n4', title: '새것' })]);
  assert.strictEqual(r.added, 1); assert.strictEqual(r.updated, 1); assert.strictEqual(r.same, 1);
  assert.strictEqual(r.notes.length, 4);
  assert.strictEqual(r.notes.find((n) => n.id === 'n1').title, '바뀜');
  assert.strictEqual(r.notes.find((n) => n.id === 'n2').title, '돈의 속성');
  assert.deepStrictEqual(r.changed.map((n) => n.id).sort(), ['n1', 'n4']);
});

console.log(process.exitCode ? '실패 있음' : `통과 ${pass}개`);
