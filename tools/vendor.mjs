// node_modules에서 필요한 라이브러리만 vendor/로 옮긴다 (GitHub Pages·인터넷 끊김 대비).
// 실행: npm i && npm run vendor
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

mkdirSync('vendor', { recursive: true });
for (const [from, to] of [
  ['node_modules/three/build/three.module.js', 'vendor/three.module.js'],
  ['node_modules/three/examples/jsm/environments/RoomEnvironment.js', 'vendor/RoomEnvironment.js'],
  ['node_modules/@dimforge/rapier3d-compat/rapier.es.js', 'vendor/rapier.es.js'],
]) { copyFileSync(from, to); console.log('copied', to); }

// Firebase(앱 + Realtime Database)와 QR 만들기를 파일 하나씩으로 묶는다
const bundle = (contents, outfile) => build({
  stdin: { contents, resolveDir: process.cwd(), loader: 'js' },
  bundle: true, format: 'esm', minify: true, target: 'es2020', outfile, legalComments: 'none',
}).then(() => console.log('bundled', outfile));

await bundle(`
export { initializeApp } from 'firebase/app';
export { getDatabase, ref, set, update, remove, push, onValue, onChildAdded, onChildChanged, onChildRemoved,
  onDisconnect, serverTimestamp, get, child } from 'firebase/database';
`, 'vendor/firebase.js');
await bundle(`import qrcode from 'qrcode-generator'; export default qrcode;`, 'vendor/qrcode.js');

// 글꼴: Pretendard(본문)·Gaegu Bold(손글씨). 둘 다 SIL OFL. 인터넷 없이도 뜨도록 파일로 둔다.
mkdirSync('vendor/fonts', { recursive: true });
copyFileSync('node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2', 'vendor/fonts/PretendardVariable.woff2');
copyFileSync('node_modules/pretendard/dist/LICENSE.txt', 'vendor/fonts/LICENSE-Pretendard.txt');
copyFileSync('node_modules/@fontsource/gaegu/LICENSE', 'vendor/fonts/LICENSE-Gaegu.txt');
let gaegu = readFileSync('node_modules/@fontsource/gaegu/700.css', 'utf8');
// woff2만 쓴다 (요즘 브라우저는 다 됨). 한글은 조각 파일로 나뉘어 있어 화면에 쓰인 글자 조각만 받는다.
gaegu = gaegu.replace(/, url\(\.\/files\/[^)]+\.woff\) format\('woff'\)/g, '').replaceAll('./files/', './gaegu/');
mkdirSync('vendor/fonts/gaegu', { recursive: true });
for (const [, f] of gaegu.matchAll(/\.\/gaegu\/([^)]+\.woff2)/g)) copyFileSync(`node_modules/@fontsource/gaegu/files/${f}`, `vendor/fonts/gaegu/${f}`);
writeFileSync('vendor/fonts/fonts.css', `@font-face {
  font-family: 'Pretendard Variable';
  font-weight: 45 920;
  font-style: normal;
  font-display: swap;
  src: url(./PretendardVariable.woff2) format('woff2');
}
${gaegu}`);
console.log('fonts -> vendor/fonts');
