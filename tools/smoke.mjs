// 화면 시험(헤드리스 크롬): 노트 쓰기·찾기·저장 유지·연결 링크·⚡ 요약(가짜 시트 응답)·실패 때 복사 안내·백업·서비스 워커·한 파일판.
// 바깥 주소는 모두 막는다. 시트 주소는 가짜(FAKE)이고 page.route가 가로채 대답하므로 실제 시트·집 PC로는 아무것도 안 간다.
// 사용: PW_MODULE=<playwright 폴더> CHROME=<chrome.exe> node tools/smoke.mjs http://localhost:8803/ <한 파일판 html> <스크린샷 폴더>
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_MODULE || 'playwright');
const BASE = process.argv[2] || 'http://localhost:8803/';
const SINGLE = process.argv[3];
const SHOTS = process.argv[4];
const ID = 'dQw4w9WgXcQ';
const FAKE = { u: 'https://script.google.com/macros/s/FAKE-test-only/exec', t: 'abcdef0123456789abcdef' };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

let fails = 0;
const ok = (cond, msg) => { if (cond) console.log('  ✓', msg); else { fails++; console.log('  ✗', msg); } };
const sheet = { calls: [], mode: 'ok', gets: 0 };

async function guard(ctx) {
  await ctx.route('**/*', async (route) => {
    const u = new URL(route.request().url());
    if (u.protocol === 'file:' || u.protocol === 'data:' || u.hostname === 'localhost' || u.hostname === '127.0.0.1') return route.continue();
    if (u.hostname === 'img.youtube.com') return route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    if (route.request().url().startsWith(FAKE.u)) {
      let body = {}; try { body = JSON.parse(route.request().postData() || '{}'); } catch (e) { /* */ }
      sheet.calls.push(body);
      const json = (o) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
      if (body.ct !== FAKE.t) return route.fulfill({ status: 200, body: 'denied', headers: { 'access-control-allow-origin': '*' } });
      if (body.action === 'claudeAsk') { sheet.gets = 0; return json({ ok: true, id: 'job-' + sheet.calls.length }); }
      if (body.action === 'claudeGet') {
        if (body.cancel) return json({ ok: true, status: '취소' });
        sheet.gets++;
        if (sheet.mode === 'fail') return json({ ok: true, status: '실패', why: '시험용 실패' });
        if (sheet.gets < 2) return json({ ok: true, status: '처리중' });
        return json({ ok: true, status: '완료', text: '한 줄 요약: 시험 요약입니다\n\n핵심:\n1. 하나\n2. 둘\n3. 셋\n\n내가 써먹을 것:\n- 업무: 후기 모으기\n- 생활: 메모 습관\n\n확인 필요한 것:\n- 자막: 확인 못 함\n\n읽은 곳: 없음' });
      }
      return json({ ok: false, error: '모르는 요청' });
    }
    console.log('  (막음)', u.href.slice(0, 80));
    return route.abort();
  });
}
function watch(page, errs) {
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
}

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true });
try {
  // ── 1. 기능 시험 (서비스 워커 끔: 가로채기가 확실하게) ──
  console.log('[1] 기능 시험', BASE);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', acceptDownloads: true, locale: 'ko-KR' });
  await guard(ctx);
  const page = await ctx.newPage();
  const errs = []; watch(page, errs);
  await page.goto(BASE);
  await page.waitForSelector('.empty');
  ok((await page.textContent('#view')).includes('아직 노트가 없어요'), '처음 화면: 빈 목록 안내');

  await page.click('.tabbar [data-tab="new"]');
  await page.fill('[data-f="link"]', `https://youtu.be/${ID}?si=abc`);
  ok((await page.getAttribute('#yt img', 'src') || '').includes(`/vi/${ID}/`), '유튜브 미리보기 그림 주소');
  ok((await page.textContent('#yt')).includes(ID), '영상 번호 표시');
  await page.fill('[data-f="title"]', '고객 후기 모으는 법');
  await page.fill('[data-f="memo"]', '후기를 사진과 같이 받기');
  await page.fill('[data-f="tagsText"]', '마케팅, 영업');
  await page.click('[data-a="star"][data-n="4"]');
  await page.check('[data-f="again"]');
  ok((await page.$$('.starbtn.on')).length === 4, '별 4개');

  await page.click('[data-a="showPrompt"]');
  const pr = await page.inputValue('.modal textarea');
  ok(pr.includes('확인 못 함') && pr.includes(`watch?v=${ID}`) && pr.includes('후기를 사진과 같이 받기') && pr.includes('한 줄 요약:'), '요청문 내용');
  await page.click('[data-a="closeModal"]');

  await page.click('[data-a="claudeRun"]');
  await page.waitForSelector('.modal');
  ok((await page.textContent('.modal')).includes('아직 연결이 안 돼'), '연결 전 ⚡ → 연결 안내 창');
  ok(sheet.calls.length === 0, '연결 전에는 시트로 아무것도 안 보냄');
  await page.click('[data-a="closeModal"]');

  await page.click('[data-a="saveBack"]');
  await page.waitForSelector('.item');
  ok((await page.$$('.item')).length === 1, '저장 후 목록 1개');
  ok((await page.getAttribute('.item img.thumb', 'src') || '').includes(ID), '목록 썸네일');

  // 책 노트
  await page.click('.tabbar [data-tab="new"]');
  await page.click('[data-a="type"][data-x="book"]');
  await page.fill('[data-f="title"]', '돈의 속성');
  await page.fill('[data-f="author"]', '김승호');
  await page.fill('[data-f="memo"]', 'Excel 정리 습관');
  await page.click('[data-a="star"][data-n="5"]');
  await page.click('[data-a="saveBack"]');
  await page.waitForFunction(() => document.querySelectorAll('.item').length === 2);
  ok(true, '책 노트 저장 → 목록 2개');

  await page.fill('#q', 'excel');
  ok((await page.$$('.item')).length === 1 && (await page.textContent('.item')).includes('돈의 속성'), '찾기: 메모(대소문자 무시)');
  await page.fill('#q', '없는낱말');
  ok((await page.textContent('#items')).includes('찾는 노트가 없어요'), '찾기: 없음 안내');
  await page.click('[data-a="resetFilter"]');
  await page.click('[data-a="tag"][data-x="마케팅"]');
  ok((await page.$$('.item')).length === 1, '꼬리표 거르기');
  await page.click('[data-a="tag"][data-x="마케팅"]');
  await page.selectOption('#sort', 'star');
  ok((await page.textContent('.item .it-title')).includes('돈의 속성'), '별점순 정렬');
  await page.click('[data-a="again"]');
  ok((await page.$$('.item')).length === 1, '다시 볼 것 거르기');
  await page.click('[data-a="again"]');

  await page.reload();
  await page.waitForSelector('.item');
  ok((await page.$$('.item')).length === 2, '다시 열어도 노트 2개 남음(IndexedDB)');

  // 연결 링크(가짜) → ⚡ 요약
  const b64 = Buffer.from(JSON.stringify(FAKE)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  await page.goto('about:blank'); // 새로 여는 것처럼(같은 주소에 # 만 바꾸면 다시 읽지 않음)
  await page.goto(BASE + '#cl=' + b64);
  await page.waitForSelector('#toast.on', { timeout: 5000 });
  ok((await page.textContent('#toast')).includes('연결됨'), '연결 링크 열기 → 연결됨');
  ok(!(await page.evaluate(() => location.hash)), '주소창에서 연결 코드 지움');
  ok(await page.evaluate(() => !!JSON.parse(localStorage.getItem('claudeLink') || 'null')), "localStorage 'claudeLink' 저장");

  await page.selectOption('#sort', 'new');
  await page.click(`.item:has-text("고객 후기")`);
  await page.click('[data-a="claudeRun"]');
  ok(await page.waitForFunction(() => document.querySelector('#runBtn').textContent.includes('멈추기'), null, { timeout: 3000 }).then(() => true, () => false), '⚡ 누르면 멈추기 단추로');
  await page.waitForFunction(() => (document.querySelector('[data-f="summary"]') || {}).value?.includes('시험 요약입니다'), null, { timeout: 30000 });
  ok(true, '⚡ 요약 받아 칸에 넣음');
  const ask = sheet.calls.find((c) => c.action === 'claudeAsk');
  ok(ask && ask.prompt.includes(`watch?v=${ID}`) && ask.app === '요약 노트 영상', '시트로 간 요청(가짜 주소): 요청문·앱 이름');
  ok((await page.textContent('[data-cst]')).includes('받았어요'), '상태 줄: 받았어요');
  await page.click('[data-a="back"]');
  await page.waitForSelector('.item');
  ok((await page.textContent('#items')).includes('시험 요약입니다'), '목록에 한 줄 요약');
  await page.fill('#q', '후기 모으기');
  ok((await page.$$('.item')).length === 1, '찾기: 요약 안의 말');
  await page.fill('#q', '');

  // 실패 → 복사 안내
  sheet.mode = 'fail';
  await page.click(`.item:has-text("돈의 속성")`);
  await page.click('[data-a="claudeRun"]');
  await page.waitForSelector('.offhint', { timeout: 20000 });
  const cst = await page.textContent('[data-cst]');
  ok(cst.includes('시험용 실패') && cst.includes('요청문 복사'), '실패 → 요청문 복사 안내');
  await page.click('.offhint [data-a="copyPrompt"]');
  await page.waitForSelector('#toast.on');
  ok(/요청문을 복사했어요|복사 실패/.test(await page.textContent('#toast')), '요청문 복사 단추 동작');
  await page.click('[data-a="back"]');

  // 설정·백업
  await page.click('.tabbar [data-tab="set"]');
  ok(!!(await page.$('[data-upd="1.0.0"]')), '새 버전 확인 단추(1.0.0)');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-a="export"]')]);
  const dlPath = await dl.path();
  const back = JSON.parse(readFileSync(dlPath, 'utf8'));
  ok(back.app === 'memo-note' && back.notes.length === 2 && back.notes.some((n) => n.summary.includes('시험 요약')), '백업 내보내기: 2개·요약 포함');
  await page.click('[data-a="wipe"]');
  await page.waitForFunction(() => document.querySelector('#view').textContent.includes('노트 0개'));
  ok(true, '모두 지우기');
  await page.setInputFiles('#importFile', dlPath);
  await page.waitForFunction(() => document.querySelector('#view').textContent.includes('노트 2개'));
  ok(true, '백업 가져오기 → 2개');
  await page.click('[data-a="font"][data-x="xl"]');
  ok(await page.evaluate(() => document.documentElement.className === 'fs-xl'), '글자 아주 크게');
  await page.click('[data-a="font"][data-x="l"]');
  await page.click('.tabbar [data-tab="list"]');
  await page.waitForSelector('.item');
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'memo-list.png'), fullPage: true });
  await page.click(`.item:has-text("고객 후기")`);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'memo-edit.png'), fullPage: true });
  ok(sheet.calls.every((c) => c.ct === FAKE.t), '시트 요청은 모두 가짜 주소로만');
  ok(errs.length === 0, '콘솔 오류 없음' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close();

  // ── 2. 서비스 워커(오프라인 저장) ──
  console.log('[2] 서비스 워커');
  const ctx2 = await browser.newContext();
  await guard(ctx2);
  const p2 = await ctx2.newPage(); const errs2 = []; watch(p2, errs2);
  await p2.goto(BASE);
  await p2.evaluate(() => navigator.serviceWorker.ready);
  await p2.waitForFunction(async () => (await caches.keys()).includes('memo-note-v1.0.0'), null, { timeout: 10000 });
  ok(true, "캐시 'memo-note-v1.0.0' 만들어짐");
  ok(errs2.length === 0, '콘솔 오류 없음' + (errs2.length ? ': ' + errs2.join(' | ') : ''));
  await ctx2.close();

  // ── 3. 한 파일판 ──
  if (SINGLE) {
    console.log('[3] 한 파일판', SINGLE);
    const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await guard(ctx3);
    const p3 = await ctx3.newPage(); const errs3 = []; watch(p3, errs3);
    await p3.goto(pathToFileURL(SINGLE).href);
    await p3.waitForSelector('.empty');
    await p3.click('.tabbar [data-tab="new"]');
    await p3.fill('[data-f="link"]', `https://www.youtube.com/shorts/${ID}`);
    await p3.fill('[data-f="memo"]', '한 파일판 시험');
    await p3.click('[data-a="saveBack"]');
    await p3.waitForSelector('.item');
    ok(true, '한 파일판: 노트 쓰고 저장');
    ok(errs3.length === 0, '한 파일판 콘솔 오류 없음' + (errs3.length ? ': ' + errs3.join(' | ') : ''));
    await ctx3.close();
  }
} finally {
  await browser.close();
}
console.log(fails ? `실패 ${fails}개` : '모두 통과');
process.exit(fails ? 1 : 0);
