// core.js 시험: 유튜브 번호 읽기, 붙여넣은 글 종류, 요청문(마크다운), 마크다운 보여 주기·보통 글·파일, 꼬리표·찾기·정렬·백업 합치기. 사용: node tools/test-core.cjs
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

// ── 요청문 (v1.2.0 마크다운) ──
const VIDEO_HEADS = ['## 📌 한 줄 요약', '## 🎬 영상 정보', '## 👥 나온 사람', '## ⏱ 흐름 (시간 순서)', '## 🗣 사람별 핵심', '## ✅ 가장 중요한 결론', '## 💬 기억할 말·숫자', '## 🛠 내가 써먹을 것', '**업무**', '**생활**', '## ⚠️ 확인 필요한 것', '## 📚 읽은 자료'];
const WEB_HEADS = ['## 📌 한 줄 요약', '## 📰 글 정보', '## 🧭 글의 흐름', '## 🔑 핵심 내용', '## ✅ 가장 중요한 결론', '## 💬 기억할 말·숫자', '## 🛠 내가 써먹을 것', '## ⚠️ 확인 필요한 것', '## 📚 읽은 자료'];
const MD_MARKS = ['{빨강|', '{파랑|', '{초록|', '==가장 중요한 한 구절==', '[쓰는 법 — 마크다운]', '"# "'];
t('요청문 영상', () => {
  const p = C.buildPrompt({ id: 'a1', type: 'video', link: 'https://youtu.be/' + ID + '?si=zz', title: '마케팅 기초', memo: '고객 후기를 모으라는 말이 좋았다', date: '2026-12-01' }, { who: '집수리 사장님' });
  assert(p.startsWith('아래 유튜브 영상을 요약해 주세요.'), '집 PC 처리기 신호 문구');
  assert(p.includes('https://www.youtube.com/watch?v=' + ID), '정리된 주소');
  assert(p.includes('영상 번호: ' + ID), '집 PC 처리기가 찾는 영상 번호');
  assert(p.includes('마케팅 기초') && p.includes('고객 후기를 모으라는 말이 좋았다') && p.includes('2026-12-01'));
  assert(p.includes('처음부터 끝까지') && p.includes('진행자') && p.includes('사람별 핵심'), '전체 읽기·사람별 핵심 안내');
  assert(p.includes('제목') && p.includes('설명란') && p.includes('자막'), '제목·설명·자막');
  assert(p.includes('"확인 못 함"'), '확인 못 함 지시');
  assert(p.includes('지어내지 마세요'), '지어내지 말 것');
  assert(p.includes('영상 내용 확인 못 함 — 내 메모 기준'));
  assert(p.includes('집수리 사장님'));
  VIDEO_HEADS.forEach((h) => assert(p.includes(h), '양식 ' + h));
  MD_MARKS.forEach((h) => assert(p.includes(h), '마크다운 규칙 ' + h));
  assert(!p.includes('표·굵은 글씨·# 제목은 쓰지 마세요'), '옛 금지 문구 없음');
  assert(!p.includes('si=zz'), '추적 꼬리 빼기');
});
t('요청문 영상 주소 틀림', () => {
  const p = C.buildPrompt({ id: 'a2', type: 'video', link: 'https://vimeo.com/1', title: 'x' });
  assert(p.includes('유튜브 번호를 못 찾음'));
});
t('요청문 웹 페이지', () => {
  const p = C.buildPrompt({ id: 'w1', type: 'web', link: 'https://blog.naver.com/a/1', memo: '' });
  assert(p.includes('웹 페이지') && p.includes('주소: https://blog.naver.com/a/1'));
  assert(!p.includes('유튜브 영상을 요약'), '웹은 집 PC 유튜브 처리 신호 없음');
  assert(!/영상 번호:/.test(p));
  assert(p.includes('WebFetch') && p.includes('끝까지'), '페이지 끝까지 읽기');
  assert(p.includes('글을 열지 못함 — 내 메모 기준'));
  assert(p.includes('"확인 못 함"') && p.includes('지어내지 마세요'));
  WEB_HEADS.forEach((h) => assert(p.includes(h), '양식 ' + h));
  MD_MARKS.forEach((h) => assert(p.includes(h), '마크다운 규칙 ' + h));
});
t('요청문 책 (제목만)', () => {
  const p = C.buildPrompt({ id: 'b1', type: 'book', title: '돈의 속성', author: '김승호', memo: '' });
  assert(p.includes('책 제목: 돈의 속성') && p.includes('지은이: 김승호'));
  assert(p.includes('(메모 없음)'));
  assert(p.includes('책 본문은 볼 수 없어요') && p.includes('WebSearch'));
  assert(p.includes('"확인 못 함"') && p.includes('지어내지 마세요'));
  assert(p.includes('작은 사업을 하는 사장님'), '기본 읽는 사람');
  ['## 📌 한 줄 요약', '## 📚 책 정보', '## 🔑 핵심 내용', '## 🛠 내가 써먹을 것', '## ⚠️ 확인 필요한 것', '## 📚 읽은 자료'].forEach((h) => assert(p.includes(h), '양식 ' + h));
  assert(!p.includes('영상 번호'));
});
t('요청문 책 소개 주소 있음 → 페이지 읽기', () => {
  const p = C.buildPrompt({ id: 'b2', type: 'book', title: '돈의 속성', link: 'https://product.kyobobook.co.kr/x' });
  assert(p.includes('책 소개 페이지') && p.includes('WebFetch'));
});
t('요청문 기타', () => {
  const p = C.buildPrompt({ id: 'c1', type: 'etc', title: '세미나', link: 'https://example.com/a', memo: '메모' });
  assert(p.includes('주소: https://example.com/a') && p.includes('"확인 못 함"'));
  WEB_HEADS.forEach((h) => assert(p.includes(h), '양식 ' + h));
});
t('요청문 빈 노트도 오류 없음', () => { assert(C.buildPrompt(null).includes('## 📌 한 줄 요약')); });

// ── 붙여넣은 글 종류 알아내기 ──
t('종류: 유튜브', () => {
  const d = C.detectInput('https://youtu.be/' + ID + '?si=abc');
  assert.strictEqual(d.kind, 'video'); assert.strictEqual(d.id, ID); assert.strictEqual(d.type, 'video');
  assert.strictEqual(C.detectInput('  https://www.youtube.com/shorts/' + ID + '  ').kind, 'video');
  assert.strictEqual(C.detectInput('m.youtube.com/watch?v=' + ID).kind, 'video');
  const s = C.detectInput('이 영상 꼭 봐 https://youtu.be/' + ID);
  assert.strictEqual(s.kind, 'video'); assert.strictEqual(s.title, '이 영상 꼭 봐');
});
t('종류: 웹 페이지', () => {
  const d = C.detectInput('[네이버 블로그] 방충망 교체 후기\nhttps://blog.naver.com/abc/123');
  assert.strictEqual(d.kind, 'web'); assert.strictEqual(d.link, 'https://blog.naver.com/abc/123');
  assert.strictEqual(d.host, 'blog.naver.com'); assert.strictEqual(d.title, '[네이버 블로그] 방충망 교체 후기');
  assert.strictEqual(C.detectInput('https://n.news.naver.com/article/001/0012345678?sid=101').kind, 'web');
  assert.strictEqual(C.detectInput('www.hankyung.com/article/2026').link, 'https://www.hankyung.com/article/2026');
  assert.strictEqual(C.detectInput('example.com/post/1').link, 'https://example.com/post/1');
  assert.strictEqual(C.detectInput('기사 (https://ex.com/a).').link, 'https://ex.com/a', '끝 괄호·마침표 빼기');
  assert.strictEqual(C.detectInput('https://ko.wikipedia.org/wiki/A_(b)').link, 'https://ko.wikipedia.org/wiki/A_(b)', '주소 안 괄호는 남김');
  assert.strictEqual(C.detectInput('https://vimeo.com/123').kind, 'web', '유튜브 아닌 영상 주소는 웹');
});
t('종류: 책 제목 / 빈칸', () => {
  const d = C.detectInput('돈의 속성');
  assert.strictEqual(d.kind, 'book'); assert.strictEqual(d.title, '돈의 속성'); assert.strictEqual(d.link, '');
  const d2 = C.detectInput('역행자\n자청 지음');
  assert.strictEqual(d2.title, '역행자'); assert.strictEqual(d2.memo, '자청 지음');
  assert.strictEqual(C.detectInput('Atomic Habits').kind, 'book');
  assert.strictEqual(C.detectInput('   ').kind, '');
  assert.strictEqual(C.detectInput(null).kind, '');
});

// ── 마크다운 보여 주기 ──
t('마크다운: 제목·굵게·기울임·목록·번호·인용·코드', () => {
  const h = C.renderMd('## 큰 제목\n### 작은 제목\n#### 더 작은\n**굵게** *기울임* `코드`\n\n- 하나\n- 둘\n  - 아래\n\n3. 셋\n4. 넷\n\n> 핵심 한 줄\n> 둘째 줄\n\n---');
  assert(h.includes('<h2>큰 제목</h2>') && h.includes('<h3>작은 제목</h3>') && h.includes('<h4>더 작은</h4>'));
  assert(h.includes('<strong>굵게</strong>') && h.includes('<em>기울임</em>') && h.includes('<code>코드</code>'));
  assert(h.includes('<ul><li>하나</li><li>둘</li></ul>') && h.includes('<ul class="sub"><li>아래</li></ul>'));
  assert(h.includes('<ol start="3"><li>셋</li><li>넷</li></ol>'), '번호 이어 가기');
  assert(h.includes('<blockquote>핵심 한 줄<br>둘째 줄</blockquote>'));
  assert(h.includes('<hr>'));
});
t('마크다운: 색 표시·형광', () => {
  const h = C.renderMd('{빨강|위험} {파랑|3억 원} {초록|해 보기} {주황|참고} ==가장 중요== {red|영어}');
  assert(h.includes('<span class="mk mk-r">위험</span>') && h.includes('<span class="mk mk-b">3억 원</span>'));
  assert(h.includes('<span class="mk mk-g">해 보기</span>') && h.includes('<span class="mk mk-o">참고</span>'));
  assert(h.includes('<mark class="hl">가장 중요</mark>') && h.includes('<span class="mk mk-r">영어</span>'));
  assert(C.renderMd('{보라|모르는 색}').includes('{보라|모르는 색}'), '모르는 색은 그대로');
});
t('마크다운: 표 (색 표시 안의 | 는 칸 나눔 아님)', () => {
  const h = C.renderMd('| 이름 | 값 |\n|:--|--:|\n| {파랑|a|b} | **3** |\n| 혼자 |');
  assert(h.includes('<table>') && h.includes('<th>이름</th><th>값</th>'));
  assert(h.includes('<td><span class="mk mk-b">a|b</span></td><td><strong>3</strong></td>'));
  assert(h.includes('<td>혼자</td><td></td>'), '빈 칸 채움');
});
t('마크다운: 링크는 http(s)만, HTML은 막음', () => {
  const h = C.renderMd('<script>alert(1)</script> <img src=x onerror=alert(1)> [나쁨](javascript:alert(1)) [좋음](https://ex.com/a?b=1&c=2) https://ex.com/z. "https://q.com/x"');
  assert(!/<script|<img/i.test(h), 'HTML 태그 막음');
  assert(h.includes('&lt;script&gt;'));
  assert(!/href="javascript/i.test(h), 'javascript 링크 없음');
  assert(h.includes('<a href="https://ex.com/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer">좋음</a>'));
  assert(h.includes('<a href="https://ex.com/z" target="_blank" rel="noopener noreferrer">https://ex.com/z</a>.'), '끝 마침표는 링크 밖');
  assert(h.includes('<a href="https://q.com/x"'), '따옴표 안 주소');
  assert(!/href="[^"]*&quot;/.test(h), '따옴표가 주소에 붙지 않음');
  assert(!/on\w+=/.test(h.replace(/&lt;img src=x onerror=alert\(1\)&gt;/, '')), '속성 끼워 넣기 없음');
});
t('마크다운: 빈 글·이상한 글자', () => {
  assert.strictEqual(C.renderMd(''), ''); assert.strictEqual(C.renderMd(null), '');
  assert(!C.renderMd('a\u0000b').includes('\u0000'));
  assert(C.renderMd('```\n<b>x</b>\n```').includes('<pre><code>&lt;b&gt;x&lt;/b&gt;</code></pre>'));
});
const OLD = '영상 내용 확인 못 함 — 내 메모 기준\n한 줄 요약: 후기가 가장 강한 광고다\n\n나온 사람:\n- 진행자: 정영진 — 질문\n\n흐름 (시간 순서):\n- [00:00~03:10] 시작\n\n사람별 핵심:\n[손님 (강정수)]\n1. 주장 — 근거\n\n내가 써먹을 것:\n- 업무: 후기 모으기\n\n확인 필요한 것:\n- 이름: 확인 못 함\n\n읽은 곳: 없음';
t('예전 글자 양식 요약도 보기 좋게', () => {
  const h = C.renderMd(OLD);
  assert(h.includes('<span class="mk mk-r">영상 내용 확인 못 함 — 내 메모 기준</span>'), '첫 줄 경고 빨강');
  assert(h.includes('<h2>📌 한 줄 요약</h2>') && h.includes('<blockquote>후기가 가장 강한 광고다</blockquote>'));
  assert(h.includes('<h2>👥 나온 사람</h2>') && h.includes('<h2>⏱ 흐름 (시간 순서)</h2>') && h.includes('<h2>🗣 사람별 핵심</h2>'));
  assert(h.includes('<h3>손님 (강정수)</h3>'), '[사람] 줄은 작은 제목');
  assert(h.includes('<strong>진행자</strong>:') && h.includes('<strong>업무</strong>:'), '목록 앞 이름 굵게');
  assert(h.includes('<span class="mk mk-b">[00:00~03:10]</span>'), '시간 파랑');
  assert(h.includes('<span class="mk mk-r">확인 못 함</span>'));
  assert(h.includes('<h2>📚 읽은 곳</h2>') && h.includes('<p>없음</p>'));
  const plain = C.renderMd('그냥 한 줄 메모\n둘째 줄');
  assert.strictEqual(plain, '<p>그냥 한 줄 메모<br>둘째 줄</p>', '양식 없는 글은 문단');
});
t('보통 글로 바꾸기 (보내기·메일용)', () => {
  const s = C.mdToText('# 제목\n## 📌 한 줄 요약\n> 핵심 {빨강|조심} ==형광== **굵게**\n- [링크](https://a.com)\n| a | b |\n|---|---|\n| 1 | {파랑|2} |\n---');
  assert.strictEqual(s, '제목\n\n■ 📌 한 줄 요약\n▶ 핵심 조심 형광 굵게\n- 링크 (https://a.com)\na | b\n1 | 2\n──────────');
  assert.strictEqual(C.mdToText(OLD), OLD, '예전 글은 그대로');
});
t('요약 제목 꺼내기·빼기', () => {
  assert.strictEqual(C.mdTitle('# 돈의 속성\n## 📌 한 줄 요약'), '돈의 속성');
  assert.strictEqual(C.mdTitle('\n\n# **굵은** 제목 #\n'), '굵은 제목');
  assert.strictEqual(C.mdTitle('# 제목 확인 필요\n'), '');
  assert.strictEqual(C.mdTitle('## 📌 한 줄 요약\n# 늦은 제목'), '', '첫 줄이 # 제목일 때만');
  assert.strictEqual(C.dropTitle('# 제목\n## 둘'), '## 둘');
  assert.strictEqual(C.sumBody({ title: '', summary: '# A\n본문' }, 'A'), '본문');
  assert.strictEqual(C.sumBody({ title: '내 제목', summary: '# 다른 제목\n본문' }, '내 제목'), '# 다른 제목\n본문', '다르면 남김');
});
t('파일 이름', () => {
  assert.strictEqual(C.fileName('돈의 속성: 최소한의/부자 "원칙"?', '2026-12-12'), '돈의_속성_최소한의_부자_원칙_2026-12-12');
  assert.strictEqual(C.fileName('', '2026-12-12'), '요약노트_2026-12-12');
  assert.strictEqual(C.fileName('...', 'x').slice(0, 5), '요약노트_'.slice(0, 5));
  assert(C.fileName('가'.repeat(200), '2026-01-01').length <= 71);
});
t('html·md 파일 만들기', () => {
  const n = { id: 'f1', type: 'web', title: '<제목>', link: 'https://a.com/x?y=1&z=2', date: '2026-12-12', summary: '# <제목>\n## 📌 한 줄 요약\n> {빨강|조심}' };
  const h = C.docHtml(n, { version: '1.2.0' });
  assert(h.startsWith('<!DOCTYPE html>') && h.includes('<meta charset="utf-8">'));
  assert(h.includes('<title>&lt;제목&gt;</title>') && h.includes('<h1>&lt;제목&gt;</h1>'));
  assert(h.includes('href="https://a.com/x?y=1&amp;z=2"'));
  assert(h.includes('.md .mk-r{color:#b91c1c}'), '색 모양 포함');
  assert(h.includes('<span class="mk mk-r">조심</span>'));
  assert.strictEqual((h.match(/&lt;제목&gt;/g) || []).length, 2, '요약 첫 줄 제목은 한 번만');
  assert(h.includes('v1.2.0'));
  assert(!C.docHtml({ id: 'f2', link: 'javascript:alert(1)', summary: 'x' }).includes('javascript:'), '이상한 주소는 링크 안 함');
  const md = C.docMd(n);
  assert(md.startsWith('# <제목>\n') && md.includes('- 주소: https://a.com/x?y=1&z=2') && md.includes('- 날짜: 2026-12-12') && md.includes('## 📌 한 줄 요약'));
});

// ── 그 밖 ──
t('꼬리표', () => {
  assert.deepStrictEqual(C.parseTags('#마케팅, 건강  돈,마케팅'), ['마케팅', '건강', '돈']);
  assert.deepStrictEqual(C.parseTags(''), []);
  assert.deepStrictEqual(C.parseTags(['a', '#a', 'b']), ['a', 'b']);
});
t('한 줄 요약 꺼내기', () => {
  assert.strictEqual(C.oneLine('# 제목\n\n## 📌 한 줄 요약\n> 후기가 **가장** 강한 {빨강|광고}다\n## 다음'), '후기가 가장 강한 광고다', '마크다운');
  assert.strictEqual(C.oneLine('# 제목만 있는 글\n본문 첫 줄'), '본문 첫 줄');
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
