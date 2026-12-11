// 시험판 한 파일 만들기: index.html에 style.css·js·아이콘을 모두 넣어 파일 하나로(폰·PC에서 바로 열어 보기용).
// 사용: node tools/build-single.mjs <출력 폴더>   → <출력 폴더>/MemoNote_v<버전>.html
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2];
if (!out) { console.error('출력 폴더를 적어 주세요'); process.exit(1); }
const read = (p) => readFileSync(join(root, p), 'utf8');
const ver = read('app.js').match(/APP_VERSION = '([\d.]+)'/)[1];
const cache = read('sw.js').match(/CACHE = 'memo-note-v([\d.]+)'/)[1];
if (ver !== cache) { console.error(`버전이 다름: app.js ${ver} / sw.js ${cache}`); process.exit(1); }
const icon = 'data:image/png;base64,' + readFileSync(join(root, 'icons/icon-192.png')).toString('base64');

let html = read('index.html');
html = html.replace(/\s*<link rel="manifest"[^>]*>/, '');
html = html.replace(/href="icons\/icon-192\.png"/g, () => `href="${icon}"`);
html = html.replace(/src="icons\/icon-192\.png"/g, () => `src="${icon}"`);
html = html.replace('<link rel="stylesheet" href="style.css">', () => `<style>${read('style.css')}</style>`);
html = html.replace(/<script src="([\w.-]+\.js)"><\/script>/g, (m, f) => `<script>${read(f).replace(/<\/script/gi, '<\\/script')}</script>`);
if (/(?:src|href)="(?!data:|https?:)[^"]+\.(?:js|css|png)"/.test(html)) { console.error('넣지 못한 파일이 남음'); process.exit(1); }

mkdirSync(out, { recursive: true });
const file = join(out, `MemoNote_v${ver}.html`);
writeFileSync(file, html);
console.log(file, html.length);
