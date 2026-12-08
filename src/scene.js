// 렌더러·카메라·빛·상자. 룩 시안(docs/look/look.html)과 같은 모양.
import * as THREE from 'three';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';
import { BOX } from './config.js';

const { W, H, D, FR } = BOX;

export function paperTexture(base, amt = 12) {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  const img = g.getImageData(0, 0, 512, 512);
  for (let i = 0; i < img.data.length; i += 4) { const n = (Math.random() - .5) * amt; img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n; }
  g.putImageData(img, 0, 0);
  g.globalAlpha = .05; g.strokeStyle = '#8a7a66';
  for (let i = 0; i < 260; i++) {
    g.lineWidth = Math.random() * 1.4; g.beginPath();
    const x = Math.random() * 512, y = Math.random() * 512, a = Math.random() * 6.28, l = 6 + Math.random() * 26;
    g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createStage(canvas, { quality = 'high' } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 'high' ? 2 : 1));
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#F4F0E8');
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;

  const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 100);

  // 화면은 늘 16:9로 그린다. 창 비율이 다르면(노트북 창·다른 모니터) 가운데에 맞추고 남는 곳은 바탕색.
  // 글자 층(#ui)도 같은 16:9 상자에 맞춰 늘리니, 3D와 글자가 어떤 창에서도 어긋나지 않는다.
  function resize() {
    const k = Math.min(innerWidth / 1920, innerHeight / 1080), w = Math.round(1920 * k), h = Math.round(1080 * k);
    renderer.setSize(w, h, false);
    Object.assign(renderer.domElement.style, { width: w + 'px', height: h + 'px', left: (innerWidth - w) / 2 + 'px', top: (innerHeight - h) / 2 + 'px' });
    camera.aspect = 16 / 9;
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const distW = (W / 2 + FR) / (halfH * camera.aspect);
    const distH = (H / 2 + FR) / halfH;
    camera.position.set(0, H / 2, 0.5 + Math.max(distW * 0.985, distH * 0.9));
    camera.lookAt(0, H / 2, 0);
    camera.updateProjectionMatrix();
  }
  resize(); addEventListener('resize', resize);

  // 빛
  scene.add(new THREE.HemisphereLight('#FFFBF2', '#E9DFCF', 1.1));
  const key = new THREE.SpotLight('#FFF8EC', 380, 40, 0.75, 0.7, 1.6);
  key.position.set(0, H + 5.5, 1.5); key.target.position.set(0, 0.5, -D / 2);
  key.castShadow = true; key.shadow.mapSize.set(quality === 'high' ? 2048 : 1024, quality === 'high' ? 2048 : 1024);
  key.shadow.bias = -0.0004; key.shadow.radius = 6;
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight('#FFFFFF', 0.6); fill.position.set(-4, 6, 12); scene.add(fill);

  // 상자
  const wallMat = new THREE.MeshStandardMaterial({ map: paperTexture('#F6F1E8'), roughness: .95 });
  const sideMat = new THREE.MeshStandardMaterial({ map: paperTexture('#EFE8DC'), roughness: .95 });
  const floorMat = new THREE.MeshStandardMaterial({ map: paperTexture('#E9E1D3', 10), roughness: .9 });
  const plane = (w, h, mat, pos, rot) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(...pos); m.rotation.set(...rot); m.receiveShadow = true; scene.add(m);
  };
  plane(W, H, wallMat, [0, H / 2, -D], [0, 0, 0]);
  plane(D, H, sideMat, [-W / 2, H / 2, -D / 2], [0, Math.PI / 2, 0]);
  plane(D, H, sideMat, [W / 2, H / 2, -D / 2], [0, -Math.PI / 2, 0]);
  plane(W, D, floorMat, [0, 0, -D / 2], [-Math.PI / 2, 0, 0]);
  plane(W, D, sideMat, [0, H, -D / 2], [Math.PI / 2, 0, 0]);
  const lamp = new THREE.Mesh(new THREE.PlaneGeometry(W * .7, 1.1), new THREE.MeshBasicMaterial({ color: '#FFFDF8' }));
  lamp.position.set(0, H - 0.01, -D * .45); lamp.rotation.x = Math.PI / 2; scene.add(lamp);

  // 앞 테두리
  const rr = (s, x, y, w, h, r) => {
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
    s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  };
  const shape = new THREE.Shape(); rr(shape, -W / 2 - FR, -FR, W + FR * 2, H + FR * 2, .5);
  const hole = new THREE.Path(); rr(hole, -W / 2, 0, W, H, .25); shape.holes.push(hole);
  const frame = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: .5, bevelEnabled: true, bevelThickness: .08, bevelSize: .08, bevelSegments: 4, curveSegments: 16 }),
    new THREE.MeshPhysicalMaterial({ color: '#FBF7EF', roughness: .45, clearcoat: .4 }));
  frame.castShadow = frame.receiveShadow = true; scene.add(frame);

  // 집게 레일
  const rail = new THREE.Mesh(new THREE.BoxGeometry(W, .16, .3), new THREE.MeshStandardMaterial({ color: '#E2D8C8', roughness: .6 }));
  rail.position.set(0, H - .45, -D / 2); rail.castShadow = true; scene.add(rail);

  // 글자 층(#ui)은 1920×1080 기준으로 그리고 화면에 맞춰 늘린다. 그래서 좌표도 1920×1080.
  const toScreen = (x, y, z) => {
    const v = new THREE.Vector3(x, y, z).project(camera);
    return [(v.x + 1) / 2 * 1920, (1 - v.y) / 2 * 1080];
  };

  return { renderer, scene, camera, toScreen };
}
