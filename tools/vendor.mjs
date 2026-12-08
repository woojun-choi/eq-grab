// node_modules에서 필요한 라이브러리만 vendor/로 옮긴다 (GitHub Pages·인터넷 끊김 대비).
// 실행: npm i && npm run vendor
import { copyFileSync, mkdirSync } from 'node:fs';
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
