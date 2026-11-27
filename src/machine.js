// 집 모양 유리 기계: 보이는 모양(Three.js) + 부딪히는 벽(Rapier)
import * as THREE from 'three';
import { COLORS, MACHINE as M, EXIT } from './config.js';

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });

function box(w, h, d, material, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// 고정된 상자 충돌체. (x,y,z)는 가운데, (w,h,d)는 전체 크기
function staticBox(world, RAPIER, w, h, d, x, y, z) {
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z));
  world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setFriction(0.7), body);
}

export function buildMachine(scene, world, RAPIER) {
  const g = new THREE.Group();
  scene.add(g);

  const W = M.halfW * 2;
  const D = M.frontZ - M.backZ;
  const midZ = (M.frontZ + M.backZ) / 2;
  const wood = mat(COLORS.wood);
  const woodDark = mat(COLORS.woodDark);
  const cream = mat(COLORS.cream);
  const glass = new THREE.MeshPhysicalMaterial({
    color: '#ffffff', transparent: true, opacity: 0.1, roughness: 0.05, depthWrite: false,
  });

  // 받침대
  const baseY = -M.baseH / 2;
  g.add(box(W + 0.5, M.baseH, D + 0.4, cream, 0, baseY, midZ));
  g.add(box(W + 0.62, 0.12, D + 0.52, woodDark, 0, -M.baseH, midZ)); // 발
  g.add(box(W + 0.56, 0.1, D + 0.46, wood, 0, -0.02, midZ)); // 바닥 테두리
  // 받침대 앞면 출구 문
  const door = box(EXIT.w + 0.1, 0.6, 0.04, mat('#6F6A66'), EXIT.x, -0.6, M.frontZ + 0.21);
  door.castShadow = false;
  g.add(door);

  // 안쪽 바닥 (캡슐 더미 쪽)
  g.add(box(W, 0.04, M.barrierZ - M.backZ, cream, 0, 0.0, (M.barrierZ + M.backZ) / 2));
  // 출구 띠 바닥: 구멍 왼쪽·오른쪽
  const stripD = M.frontZ - M.barrierZ;
  const stripZ = (M.frontZ + M.barrierZ) / 2;
  const holeL = EXIT.x - EXIT.w / 2;
  const holeR = EXIT.x + EXIT.w / 2;
  const leftW = holeL + M.halfW;
  const rightW = M.halfW - holeR;
  const stripMat = mat('#EFE3CF');
  if (leftW > 0) g.add(box(leftW, 0.04, stripD, stripMat, -M.halfW + leftW / 2, 0, stripZ));
  if (rightW > 0) g.add(box(rightW, 0.04, stripD, stripMat, M.halfW - rightW / 2, 0, stripZ));
  // 구멍 테두리 (살구색 고리)
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(EXIT.w / 2 - 0.02, 0.035, 8, 40),
    mat('#EBA88F', { roughness: 0.5 }),
  );
  rim.rotation.x = Math.PI / 2;
  rim.scale.y = stripD / EXIT.w; // 띠 깊이에 맞춰 납작하게
  rim.position.set(EXIT.x, 0.03, stripZ);
  g.add(rim);

  // 뒷벽 (불투명, 캡슐이 잘 보이게 연한 벽지색)
  g.add(box(W, M.glassH, 0.06, mat('#FBF3E4'), 0, M.glassH / 2, M.backZ - 0.03));
  // 유리: 앞·양옆·낮은 칸막이
  const front = box(W, M.glassH, 0.03, glass, 0, M.glassH / 2, M.frontZ + 0.015);
  const left = box(0.03, M.glassH, D, glass, -M.halfW - 0.015, M.glassH / 2, midZ);
  const right = box(0.03, M.glassH, D, glass, M.halfW + 0.015, M.glassH / 2, midZ);
  const barrier = box(W, M.barrierH, 0.03, glass, 0, M.barrierH / 2, M.barrierZ);
  for (const m of [front, left, right, barrier]) { m.castShadow = false; m.receiveShadow = false; g.add(m); }
  g.add(box(W, 0.05, 0.06, wood, 0, M.barrierH, M.barrierZ)); // 칸막이 위 나무 띠

  // 기둥 4개
  for (const x of [-M.halfW - 0.06, M.halfW + 0.06]) {
    for (const z of [M.backZ - 0.06, M.frontZ + 0.06]) {
      g.add(box(0.14, M.glassH + 0.1, 0.14, wood, x, M.glassH / 2, z));
    }
  }
  // 윗판
  const topY = M.glassH + 0.1;
  g.add(box(W + 0.5, 0.2, D + 0.4, cream, 0, topY, midZ));
  g.add(box(W + 0.56, 0.06, D + 0.46, wood, 0, topY - 0.12, midZ));

  // 지붕 (삼각 기둥, 앞에서 보면 집 모양)
  const roofW = W + 0.9;
  const roofH = 1.15;
  const shape = new THREE.Shape();
  shape.moveTo(-roofW / 2, 0);
  shape.lineTo(roofW / 2, 0);
  shape.lineTo(0, roofH);
  shape.closePath();
  const roofDepth = D + 0.5;
  const roof = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: roofDepth, bevelEnabled: false }),
    mat(COLORS.roof, { roughness: 0.7 }),
  );
  roof.position.set(0, topY + 0.1, midZ - roofDepth / 2);
  roof.castShadow = true;
  g.add(roof);
  // 지붕 앞 박공(크림색 삼각형) + 간판
  const gable = new THREE.Mesh(new THREE.ShapeGeometry(shape), cream);
  gable.scale.set(0.86, 0.86, 1);
  gable.position.set(0, topY + 0.16, midZ + roofDepth / 2 + 0.005);
  g.add(gable);
  const sign = makeSign();
  sign.position.set(0, topY + 0.52, midZ + roofDepth / 2 + 0.02);
  g.add(sign);

  // 집게 레일 (천장 아래)
  const railY = M.glassH - 0.08;
  for (const z of [M.backZ + 0.08, M.frontZ - 0.08]) {
    g.add(box(W, 0.06, 0.06, woodDark, 0, railY, z));
  }

  // --- 충돌체 ---
  const T = 0.4; // 벽 두께 (캡슐이 뚫고 나가지 않게 넉넉히)
  // 캡슐 더미 쪽 바닥
  staticBox(world, RAPIER, W, T, M.barrierZ - M.backZ, 0, -T / 2, (M.barrierZ + M.backZ) / 2);
  // 출구 띠 바닥 (구멍 빼고)
  if (leftW > 0) staticBox(world, RAPIER, leftW, T, stripD, -M.halfW + leftW / 2, -T / 2, stripZ);
  if (rightW > 0) staticBox(world, RAPIER, rightW, T, stripD, M.halfW - rightW / 2, -T / 2, stripZ);
  // 벽
  const wallH = M.glassH + 2;
  staticBox(world, RAPIER, W + 2 * T, wallH, T, 0, wallH / 2 - 0.5, M.backZ - T / 2);
  staticBox(world, RAPIER, W + 2 * T, wallH, T, 0, wallH / 2 - 0.5, M.frontZ + T / 2);
  staticBox(world, RAPIER, T, wallH, D, -M.halfW - T / 2, wallH / 2 - 0.5, midZ);
  staticBox(world, RAPIER, T, wallH, D, M.halfW + T / 2, wallH / 2 - 0.5, midZ);
  staticBox(world, RAPIER, W, M.barrierH, 0.04, 0, M.barrierH / 2, M.barrierZ);
  // 천장 (튀어 오른 캡슐이 밖으로 안 나가게)
  staticBox(world, RAPIER, W, T, D, 0, M.glassH + T / 2, midZ);

  return g;
}

// 지붕 간판: 캔버스에 글씨를 써서 텍스처로
function makeSign() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = COLORS.cream;
  roundRect(ctx, 8, 8, 1008, 240, 60);
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = COLORS.outline;
  ctx.stroke();
  ctx.fillStyle = COLORS.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const text = '오늘의 질문 뽑기';
  let size = 130;
  do { ctx.font = `700 ${size}px Gaegu, sans-serif`; size -= 4; } while (ctx.measureText(text).width > 880);
  ctx.fillText(text, 512, 136);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 0.6),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }),
  );
  return m;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
