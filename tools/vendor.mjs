// node_modules에서 필요한 라이브러리만 vendor/로 복사한다 (GitHub Pages·인터넷 끊김 대비).
import { copyFileSync, mkdirSync } from 'node:fs';
const files = [
  ['node_modules/three/build/three.module.js', 'vendor/three.module.js'],
  ['node_modules/three/build/three.core.js', 'vendor/three.core.js', true],
  ['node_modules/three/examples/jsm/environments/RoomEnvironment.js', 'vendor/RoomEnvironment.js'],
  ['node_modules/@dimforge/rapier3d-compat/rapier.es.js', 'vendor/rapier.es.js'],
];
mkdirSync('vendor', { recursive: true });
for (const [from, to, optional] of files) {
  try { copyFileSync(from, to); console.log('copied', to); }
  catch (e) { if (!optional) throw e; }
}
