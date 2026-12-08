// 폰 게임 패드를 진짜 3D로 그린다(Three.js).
// 화면 배치·누르기 판정은 그대로 HTML(.well/.dpad/.gwell/.grab)이 하고, 이 파일은 그 자리에 맞춰
// 점토 같은 십자키와 GRAB 버튼을 빛·그림자로 그려 덮는다. 3D가 안 되면 CSS 패드가 그대로 보인다.
let THREE = null, RoomEnvironment = null;
export function preload3d() {
  if (!THREE) THREE = import('three').then(async m => { ({ RoomEnvironment } = await import('../vendor/RoomEnvironment.js')); return m; });
  return THREE;
}

const TILT = 14 * Math.PI / 180;   // 카메라는 거의 위에서 내려다본다(많이 기울이면 위·아래 누를 때 어색해 보임)
const LEAN = .085;                 // 십자키가 기우는 정도(라디안)

export async function mountPad3d(pad, color) {
  let T;
  try { T = await preload3d(); } catch { return null; }
  if (!pad.isConnected) return null;
  try { await document.fonts.load('900 80px "Pretendard Variable"'); } catch { }

  const canvas = document.createElement('canvas');
  canvas.className = 'pad3d';
  let renderer;
  try { renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch { return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.toneMapping = T.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;

  const scene = new T.Scene();
  const pm = new T.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture;
  scene.environmentIntensity = .38;
  scene.environmentRotation.set(Math.PI / 2, 0, 0);   // 방 조명은 y가 위라서 z가 위인 이 장면에 맞게 눕힌다(안 하면 위·아래 기울일 때 밝기가 확 바뀜)
  const sun = new T.DirectionalLight(0xfff4e6, 1.0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 6;
  scene.add(sun, sun.target);
  const cam = new T.OrthographicCamera(-1, 1, 1, -1, 1, 4000);

  let world = null, cross = null, button = null, W = 0, H = 0;
  const st = { dx: 0, dz: 0, rx: 0, ry: 0, down: false, z: 0, dirty: true };

  // ---------- 모양 도우미
  const rrect = (w, h, r) => {
    const s = new T.Shape(), x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    return s;
  };
  const rrectPath = (w, h, r) => { const p = new T.Path(); p.setFromPoints(rrect(w, h, r).getPoints(12).reverse()); return p; };
  // 십자: 바깥 모서리는 둥글게, 안쪽 모서리는 살짝만
  const plus = (L, a, r, f) => {
    const s = new T.Shape(), h = L / 2, q = a / 2;
    const pts = [[q, h], [q, q], [h, q], [h, -q], [q, -q], [q, -h], [-q, -h], [-q, -q], [-h, -q], [-h, q], [-q, q], [-q, h]];
    const rad = [r, f, r, r, f, r, r, f, r, r, f, r];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const [px, py] = pts[i], [ax, ay] = pts[(i + n - 1) % n], [bx, by] = pts[(i + 1) % n], k = rad[i];
      const ux = Math.sign(ax - px), uy = Math.sign(ay - py), vx = Math.sign(bx - px), vy = Math.sign(by - py);
      const p1 = [px + ux * k, py + uy * k], p2 = [px + vx * k, py + vy * k];
      i === 0 ? s.moveTo(...p1) : s.lineTo(...p1);
      s.quadraticCurveTo(px, py, ...p2);
    }
    s.closePath();
    return s;
  };
  const extrude = (shape, depth, bev, seg = 6) => new T.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: bev, bevelSize: bev * .8, bevelSegments: seg, curveSegments: 18,
  });
  // 윗면에 붙일 그림(색)과 높낮이(범프): 같은 캔버스 두 장
  const capTex = (size, draw) => {
    const mk = mode => {
      const c = document.createElement('canvas'); c.width = c.height = 512;
      const g = c.getContext('2d'); draw(g, 512, mode);
      const t = new T.CanvasTexture(c);
      t.repeat.set(1 / size, 1 / size); t.offset.set(.5, .5);
      if (mode === 'color') t.colorSpace = T.SRGBColorSpace;
      t.anisotropy = 4;
      return t;
    };
    return { map: mk('color'), bumpMap: mk('bump') };
  };
  const mat = (o) => new T.MeshPhysicalMaterial({ roughness: .55, clearcoat: .25, clearcoatRoughness: .5, ...o });
  const shade = (hex, k) => new T.Color(hex).multiplyScalar(k);

  function build() {
    if (world) { world.traverse(o => { o.geometry?.dispose(); [].concat(o.material || []).forEach(m => { m.map?.dispose(); m.bumpMap?.dispose(); m.dispose(); }); }); scene.remove(world); }
    world = new T.Group(); scene.add(world);
    // 화면이 90° 돌아가 있을 수 있어서 화면 좌표(getBoundingClientRect) 대신 레이아웃 크기·위치를 쓴다
    W = pad.clientWidth; H = pad.clientHeight;
    renderer.setSize(W, H, false);
    const k = Math.cos(TILT);
    cam.left = -W / 2; cam.right = W / 2; cam.top = H / 2; cam.bottom = -H / 2;
    cam.position.set(0, -2000 * Math.sin(TILT), 2000 * Math.cos(TILT)); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
    const at = el => ({ x: el.offsetLeft + el.offsetWidth / 2 - W / 2, y: (H / 2 - (el.offsetTop + el.offsetHeight / 2)) / k, w: el.offsetWidth });

    const floor = new T.Mesh(new T.PlaneGeometry(W * 3, H * 4), new T.ShadowMaterial({ opacity: .32, depthWrite: false }));
    floor.receiveShadow = true; floor.renderOrder = -1; world.add(floor);
    const S = Math.max(W, H);
    sun.position.set(-.3 * S, .05 * S, 1.3 * S);   // 거의 위에서: 기울여도 면 밝기가 크게 안 바뀌게 sun.target.position.set(0, 0, 0);
    Object.assign(sun.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 1, far: 4 * S });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -.0006;

    const cream = 0xF6EFE4, dish = 0xECE4D8;
    // --- 십자키 자리(둘레 원 없이 십자만)
    const wl = at(pad.querySelector('.well')), R = wl.w / 2;
    // --- 십자키
    const C = pad.querySelector('.dpad').offsetWidth * 1.02, b = C * .035;
    const L = C - 2 * b * .8, A = C * .34;
    const ct = capTex(L, (g, n, mode) => {
      const s = n / L, cx = n / 2;
      g.fillStyle = mode === 'bump' ? '#fff' : '#FFF6E8'; g.fillRect(0, 0, n, n);
      if (mode === 'color') {       // 위가 살짝 밝게
        const gr = g.createLinearGradient(0, 0, 0, n); gr.addColorStop(0, 'rgba(255,255,255,.1)'); gr.addColorStop(1, 'rgba(200,170,130,.25)');
        g.fillStyle = gr; g.fillRect(0, 0, n, n);
      }
      // 가운데 오목
      const rg = g.createRadialGradient(cx, cx, 0, cx, cx, A * .36 * s);
      rg.addColorStop(0, mode === 'bump' ? '#888' : 'rgba(205,180,145,.55)'); rg.addColorStop(1, mode === 'bump' ? '#fff' : 'rgba(205,180,145,0)');
      g.fillStyle = rg; g.beginPath(); g.arc(cx, cx, A * .36 * s, 0, 7); g.fill();
      // 새긴 화살표
      g.strokeStyle = mode === 'bump' ? '#555' : '#B99F7E'; g.lineWidth = A * .07 * s; g.lineCap = g.lineJoin = 'round';
      const d = (L / 2 - A * .32) * s, w = A * .17 * s;
      [[0, -1], [0, 1], [-1, 0], [1, 0]].forEach(([ux, uy]) => {
        const tx = cx + ux * d, ty = cx + uy * d, px = -uy, py = ux, back = w * .9;
        g.beginPath(); g.moveTo(tx - ux * back + px * w, ty - uy * back + py * w); g.lineTo(tx, ty); g.lineTo(tx - ux * back - px * w, ty - uy * back - py * w); g.stroke();
      });
    });
    const crossMesh = new T.Mesh(extrude(plus(L, A - 2 * b * .8, A * .3, A * .1), C * .07, b, 7), [
      mat({ color: 0xffffff, map: ct.map, bumpMap: ct.bumpMap, bumpScale: 5, roughness: .78, clearcoat: 0 }),
      mat({ color: shade(0xF0DFC6, 1), roughness: .78, clearcoat: 0 }),
    ]);
    crossMesh.castShadow = crossMesh.receiveShadow = true;
    crossMesh.position.z = C * .03;
    cross = new T.Group(); cross.userData.sink = C * .025; cross.add(crossMesh); cross.position.set(wl.x, wl.y, 0); world.add(cross);

    // --- GRAB 자리: 둥근 네모 테두리 + 바닥
    const gw = at(pad.querySelector('.gwell'));
    const gS = rrect(gw.w - 10, gw.w - 10, gw.w * .3); gS.holes.push(rrectPath(gw.w * .8, gw.w * .8, gw.w * .24));
    const gring = new T.Mesh(extrude(gS, 2, 7), mat({ color: cream, roughness: .7, clearcoat: 0 }));
    gring.position.set(gw.x, gw.y, 0); gring.castShadow = gring.receiveShadow = true; world.add(gring);
    const gfloor = new T.Mesh(new T.ShapeGeometry(rrect(gw.w * .84, gw.w * .84, gw.w * .26), 12), mat({ color: dish, roughness: .9, clearcoat: 0 }));
    gfloor.position.set(gw.x, gw.y, .5); gfloor.receiveShadow = true; world.add(gfloor);

    // --- GRAB 버튼(자리 색)
    const B = pad.querySelector('.grab').offsetWidth, bb = B * .06, Bs = B - 2 * bb * .8;
    const col = new T.Color(color);
    const gt = capTex(Bs, (g, n, mode) => {
      const s = n / Bs, cx = n / 2, iw = Bs * .66 * s, ih = Bs * .5 * s;
      g.fillStyle = mode === 'bump' ? '#fff' : color; g.fillRect(0, 0, n, n);
      if (mode === 'color') { const gr = g.createLinearGradient(0, 0, 0, n); gr.addColorStop(0, 'rgba(255,255,255,.1)'); gr.addColorStop(1, 'rgba(0,0,0,.08)'); g.fillStyle = gr; g.fillRect(0, 0, n, n); }
      // 가운데 오목한 접시
      const rr = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
      if (mode === 'bump') { g.filter = `blur(${n * .02}px)`; g.fillStyle = '#9a9a9a'; rr(cx - iw / 2, cx - ih / 2, iw, ih, ih * .45); g.fill(); g.filter = 'none'; }
      else { g.fillStyle = 'rgba(0,0,0,.08)'; rr(cx - iw / 2, cx - ih / 2, iw, ih, ih * .45); g.fill(); }
      // 새긴 글자
      g.font = `900 ${Bs * .2 * s}px "Pretendard Variable", Pretendard, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      if (mode === 'bump') { g.filter = `blur(${n * .004}px)`; g.fillStyle = '#5a5a5a'; g.fillText('GRAB', cx, cx + n * .006); g.filter = 'none'; }
      else { g.fillStyle = 'rgba(255,255,255,.92)'; g.fillText('GRAB', cx, cx + n * .006); }
    });
    const btn = new T.Mesh(extrude(rrect(Bs, Bs, Bs * .3), B * .14, bb, 7), [
      mat({ color: 0xffffff, map: gt.map, bumpMap: gt.bumpMap, bumpScale: 3, roughness: .45, clearcoat: .3 }),
      mat({ color: shade(col, .8), roughness: .45, clearcoat: .3 }),
    ]);
    btn.castShadow = btn.receiveShadow = true;
    button = new T.Group(); button.add(btn); button.position.set(gw.x, gw.y, 2); world.add(button);
    st.dirty = true;
  }

  build();
  pad.prepend(canvas);
  pad.classList.add('gl');
  const ro = new ResizeObserver(() => { build(); });
  ro.observe(pad);

  let raf = 0;
  const loop = () => {
    if (!canvas.isConnected) { ro.disconnect(); renderer.dispose(); scene.environment?.dispose(); pm.dispose(); return; }
    raf = requestAnimationFrame(loop);
    const tx = -st.dz * LEAN, ty = st.dx * LEAN, tz = st.down ? -button.children[0].geometry.parameters.options.depth * .55 : 0;
    const e = .45;
    const moving = Math.abs(tx - st.rx) + Math.abs(ty - st.ry) + Math.abs(tz - st.z) > .0005;
    if (!moving && !st.dirty) return;
    st.rx += (tx - st.rx) * e; st.ry += (ty - st.ry) * e; st.z += (tz - st.z) * e;
    cross.rotation.set(st.rx, st.ry, 0);
    cross.position.z = -Math.hypot(st.rx, st.ry) / LEAN * cross.userData.sink;   // 누르면 살짝 내려앉는다
    button.position.z = 2 + st.z;
    st.dirty = false;
    renderer.render(scene, cam);
  };
  loop();

  return {
    dir(dx, dz) { st.dx = dx; st.dz = dz; },
    press(down) { st.down = down; },
  };
}
