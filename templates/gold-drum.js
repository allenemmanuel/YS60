// Gold drum template for the YS60 draw page (three.js r186, pinned in draw.html).
// Ported from the YS60 studio's drum design: capsules tumble inside a gold drum, the drum
// slows, one capsule rolls down the chute onto the velvet tray, opens, and the name rises out
// on a card.
//
// This file never touches Firebase. draw.html picks and saves the winner first, then calls
// stop() (resolves when the capsule is on the tray) and reveal(text) (opens it and shows the name).

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const R = 1.15;                    // drum radius
const HALF = 0.9;                  // half the drum length
const DRUM_Y = 2.25;
const BALL_R = 0.16;
const NBALLS = 30;
const BARS = 18;
const WALL = R - 0.06 - BALL_R;
const END = HALF - 0.07 - BALL_R;
const G = 9.8;
const IDLE_W = 0.45;               // rad/s while waiting
const MAX_W = 6.2;                 // rad/s while spinning
const SLOW_SECS = 2.4;
const ROLL_SECS = 3.4;
const PALETTE = [0xd21f2c, 0xf2b630, 0x1f5fd1, 0x1c9a57, 0x7d3cc8, 0xf4f1ea];
const CONFETTI_COUNT = 420;
const SPARK_COUNT = 160;

const HOME_POS = new THREE.Vector3(5.2, 3.6, 7.4);
const HOME_TARGET = new THREE.Vector3(0, 1.9, 0.3);
const CLOSE_TARGET = new THREE.Vector3(0, 1.22, 2.35);
const CLOSE_OFFSET = new THREE.Vector3(0.9, 0.53, 2.4);
const TRAY_P = new THREE.Vector3(0, 0.62, 2.35);
const CHUTE_A = new THREE.Vector3(0, DRUM_Y - R - 0.05, R * 0.55);
const CHUTE_B = new THREE.Vector3(0, 0.95, 1.95);
const CHUTE_CURVE = new THREE.CatmullRomCurve3([
  CHUTE_A,
  new THREE.Vector3(0, DRUM_Y - R - 0.12, R * 0.95),
  new THREE.Vector3(0, 1.25, 1.6),
  CHUTE_B
]);
const CARD_REST = TRAY_P.clone().add(new THREE.Vector3(0, 0.62, 0));
const CARD_W = 1.5;
const CARD_H = 0.62;
const CW = 1536;
const CH = Math.round((CW * CARD_H) / CARD_W);

const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOut3 = (x) => 1 - Math.pow(1 - x, 3);
const clamp01 = (x) => Math.min(1, Math.max(0, x));

export function createGoldDrum({ host }) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let engine = null; // built on first use, so the page does no 3D work until this style is chosen

  function build() {
    // ---------- renderer and scene ----------
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.9;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    // PCFSoftShadowMap is deprecated in r182+, so use PCFShadowMap (already soft)
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.className = 'drum-canvas';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.45;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.copy(HOME_POS);
    camera.lookAt(HOME_TARGET);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(HOME_TARGET);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 1.8; // keep below the close-up distance or OrbitControls snaps the camera back
    controls.maxDistance = 14;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.enablePan = false;
    controls.autoRotate = !reduced;
    controls.autoRotateSpeed = 0.45;

    // ---------- lights ----------
    scene.add(new THREE.HemisphereLight(0x3a2f22, 0x050408, 0.5));
    const key = new THREE.SpotLight(0xffd59a, 85, 20, Math.PI * 0.16, 0.55, 1.6);
    key.position.set(1.5, 9, 3);
    key.target.position.set(0, 1.5, 0.5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024); // lighter than the studio's 2048, plenty for a phone
    key.shadow.bias = -0.0004;
    scene.add(key, key.target);
    const rim = new THREE.DirectionalLight(0x8fb4ff, 0.9);
    rim.position.set(-4, 4, -6);
    scene.add(rim);
    const fill = new THREE.PointLight(0xff9a4a, 8, 12, 1.8);
    fill.position.set(-3.5, 1.5, 3);
    scene.add(fill);

    // Everything created here is tracked so dispose() can free it
    const geometries = [];
    const materials = [];
    const textures = [];
    const geo = (g) => { geometries.push(g); return g; };
    const mat = (m) => { materials.push(m); return m; };
    const tex = (t) => { textures.push(t); return t; };

    // ---------- floor ----------
    const floor = new THREE.Mesh(
      geo(new THREE.CircleGeometry(30, 64)),
      mat(new THREE.MeshStandardMaterial({ color: 0x0a080b, roughness: 0.9, metalness: 0 }))
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.002;
    floor.receiveShadow = true;
    scene.add(floor);

    // soft pool of light on the floor
    const poolCanvas = document.createElement('canvas');
    poolCanvas.width = poolCanvas.height = 256;
    const pg = poolCanvas.getContext('2d');
    const pgr = pg.createRadialGradient(128, 128, 0, 128, 128, 128);
    pgr.addColorStop(0, 'rgba(255,205,130,0.22)');
    pgr.addColorStop(0.5, 'rgba(255,180,90,0.06)');
    pgr.addColorStop(1, 'rgba(0,0,0,0)');
    pg.fillStyle = pgr;
    pg.fillRect(0, 0, 256, 256);
    const poolTex = tex(new THREE.CanvasTexture(poolCanvas));
    const pool = new THREE.Mesh(
      geo(new THREE.PlaneGeometry(9, 9)),
      mat(new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0, 0.004, 0.6);
    scene.add(pool);

    // ---------- materials (satin finishes) ----------
    const gold = mat(new THREE.MeshStandardMaterial({ color: 0xe6bc68, metalness: 0.9, roughness: 0.42, envMapIntensity: 0.8 }));
    const goldDark = mat(new THREE.MeshStandardMaterial({ color: 0xb3842f, metalness: 0.9, roughness: 0.5 }));
    const lacquer = mat(new THREE.MeshStandardMaterial({ color: 0x12080a, metalness: 0, roughness: 0.85, envMapIntensity: 0.2 }));
    const acrylic = mat(new THREE.MeshPhysicalMaterial({
      color: 0xffffff, metalness: 0, roughness: 0.3, transparent: true, opacity: 0.05,
      side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 0.4
    }));
    const chuteMat = mat(new THREE.MeshStandardMaterial({
      color: 0xe6bc68, metalness: 0.9, roughness: 0.45, side: THREE.DoubleSide,
      transparent: true, opacity: 0.55, envMapIntensity: 0.6
    }));
    const velvetMat = mat(new THREE.MeshPhysicalMaterial({
      color: 0x7a0b18, roughness: 0.95, sheen: 1, sheenColor: new THREE.Color(0xff5a6a), sheenRoughness: 0.4
    }));
    const clearTop = mat(new THREE.MeshPhysicalMaterial({
      color: 0xfff4e0, metalness: 0, roughness: 0.35, transparent: true, opacity: 0.32,
      side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 0.5
    }));
    const slipMat = mat(new THREE.MeshStandardMaterial({ color: 0xf3e6c4, roughness: 0.8 }));

    function shadowy(m) { m.castShadow = true; m.receiveShadow = true; return m; }
    function rod(a, b, r, material) {
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = dir.length();
      const m = shadowy(new THREE.Mesh(geo(new THREE.CylinderGeometry(r, r, len, 16)), material));
      m.position.copy(a).addScaledVector(dir, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      return m;
    }

    // ---------- drum ----------
    const drumRoot = new THREE.Group();
    drumRoot.position.y = DRUM_Y;
    scene.add(drumRoot);
    const drum = new THREE.Group(); // rotates about X
    drumRoot.add(drum);

    for (let i = 0; i < BARS; i++) {
      const a = (i / BARS) * Math.PI * 2;
      const y = Math.cos(a) * R;
      const z = Math.sin(a) * R;
      drum.add(rod(new THREE.Vector3(-HALF, y, z), new THREE.Vector3(HALF, y, z), 0.022, gold));
    }
    for (const x of [-HALF, HALF]) {
      const ring = shadowy(new THREE.Mesh(geo(new THREE.TorusGeometry(R, 0.06, 20, 120)), gold));
      ring.rotation.y = Math.PI / 2;
      ring.position.x = x;
      drum.add(ring);
      const inner = shadowy(new THREE.Mesh(geo(new THREE.TorusGeometry(R * 0.45, 0.03, 12, 80)), gold));
      inner.rotation.y = Math.PI / 2;
      inner.position.x = x;
      drum.add(inner);
      for (let s = 0; s < 8; s++) {
        const a = (s / 8) * Math.PI * 2;
        drum.add(rod(new THREE.Vector3(x, 0, 0), new THREE.Vector3(x, Math.cos(a) * R, Math.sin(a) * R), 0.026, gold));
      }
      const hub = shadowy(new THREE.Mesh(geo(new THREE.SphereGeometry(0.13, 24, 16)), gold));
      hub.position.x = x;
      drum.add(hub);
    }
    for (const x of [-HALF * 0.33, HALF * 0.33]) {
      const r = shadowy(new THREE.Mesh(geo(new THREE.TorusGeometry(R, 0.022, 12, 120)), gold));
      r.rotation.y = Math.PI / 2;
      r.position.x = x;
      drum.add(r);
    }
    const shell = new THREE.Mesh(geo(new THREE.CylinderGeometry(R - 0.03, R - 0.03, HALF * 2, 72, 1, true)), acrylic);
    shell.rotation.z = Math.PI / 2;
    shell.renderOrder = 2;
    drum.add(shell);

    // crank turns with the drum
    const crank = new THREE.Group();
    crank.position.x = HALF + 0.62;
    drum.add(crank);
    crank.add(rod(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.55, 0), 0.035, gold));
    crank.add(rod(new THREE.Vector3(0, 0.55, 0), new THREE.Vector3(0.28, 0.55, 0), 0.03, gold));
    const knob = shadowy(new THREE.Mesh(geo(new THREE.CapsuleGeometry(0.06, 0.16, 6, 16)), lacquer));
    knob.rotation.z = Math.PI / 2;
    knob.position.set(0.3, 0.55, 0);
    crank.add(knob);
    crank.add(shadowy(new THREE.Mesh(geo(new THREE.SphereGeometry(0.08, 20, 14)), gold)));

    // axle and stand (fixed)
    drumRoot.add(rod(new THREE.Vector3(-HALF - 0.62, 0, 0), new THREE.Vector3(HALF + 0.62, 0, 0), 0.045, goldDark));
    for (const sx of [-1, 1]) {
      const x = sx * (HALF + 0.38);
      const top = new THREE.Vector3(x, DRUM_Y, 0);
      scene.add(rod(top, new THREE.Vector3(x, 0.22, 0.95), 0.05, gold));
      scene.add(rod(top, new THREE.Vector3(x, 0.22, -0.95), 0.05, gold));
      scene.add(rod(new THREE.Vector3(x, 0.9, 0.67), new THREE.Vector3(x, 0.9, -0.67), 0.03, gold));
      const bearing = shadowy(new THREE.Mesh(geo(new THREE.CylinderGeometry(0.12, 0.12, 0.12, 24)), goldDark));
      bearing.rotation.z = Math.PI / 2;
      bearing.position.copy(top);
      scene.add(bearing);
      for (const z of [0.95, -0.95]) {
        const foot = shadowy(new THREE.Mesh(geo(new THREE.CylinderGeometry(0.11, 0.15, 0.22, 24)), gold));
        foot.position.set(x, 0.11, z);
        scene.add(foot);
      }
    }
    const plinth = shadowy(new THREE.Mesh(geo(new THREE.BoxGeometry(3.6, 0.08, 2.6)), lacquer));
    plinth.position.y = 0.04;
    scene.add(plinth);
    const plinthTrim = shadowy(new THREE.Mesh(geo(new THREE.BoxGeometry(3.66, 0.02, 2.66)), gold));
    plinthTrim.position.y = 0.068;
    scene.add(plinthTrim);

    // chute from the drum to the tray
    const chute = shadowy(new THREE.Mesh(geo(new THREE.TubeGeometry(CHUTE_CURVE, 48, 0.17, 20, false)), chuteMat));
    scene.add(chute);
    for (const sx of [-1, 1]) {
      scene.add(rod(new THREE.Vector3(sx * 0.17, 1.25, 1.6), new THREE.Vector3(sx * 0.17, 0.09, 1.6), 0.02, gold));
    }

    // velvet tray on a pedestal
    const tray = new THREE.Group();
    tray.position.set(TRAY_P.x, 0, TRAY_P.z);
    scene.add(tray);
    const pedestal = shadowy(new THREE.Mesh(geo(new THREE.CylinderGeometry(0.1, 0.18, 0.5, 24)), gold));
    pedestal.position.y = 0.3;
    tray.add(pedestal);
    const dish = shadowy(new THREE.Mesh(geo(new THREE.CylinderGeometry(0.42, 0.34, 0.08, 48)), gold));
    dish.position.y = 0.56;
    tray.add(dish);
    const velvet = shadowy(new THREE.Mesh(geo(new THREE.CylinderGeometry(0.37, 0.37, 0.02, 48)), velvetMat));
    velvet.position.y = 0.6;
    tray.add(velvet);

    // ---------- capsules ----------
    const topGeo = geo(new THREE.SphereGeometry(BALL_R, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2));
    const botGeo = geo(new THREE.SphereGeometry(BALL_R, 36, 18, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2));
    const bandGeo = geo(new THREE.TorusGeometry(BALL_R * 0.985, 0.012, 8, 48));
    const slipGeo = geo(new THREE.CylinderGeometry(0.035, 0.035, BALL_R * 1.3, 12));
    const shellMats = PALETTE.map((c) => mat(new THREE.MeshPhysicalMaterial({
      color: c, roughness: 0.45, clearcoat: 0.15, clearcoatRoughness: 0.5
    })));

    function makeCapsule(i) {
      const g = new THREE.Group();
      g.add(shadowy(new THREE.Mesh(botGeo, shellMats[i % shellMats.length])));
      const band = new THREE.Mesh(bandGeo, gold);
      band.rotation.x = Math.PI / 2;
      g.add(band);
      const slip = new THREE.Mesh(slipGeo, slipMat);
      slip.rotation.z = Math.PI / 2;
      slip.position.y = -0.02;
      g.add(slip);
      // the lid hinges at its back edge so it can flip open on the tray
      const hinge = new THREE.Group();
      hinge.position.z = -BALL_R;
      g.add(hinge);
      const lid = new THREE.Mesh(topGeo, clearTop);
      lid.position.z = BALL_R;
      lid.renderOrder = 3;
      hinge.add(lid);
      g.userData = { hinge, slip };
      return g;
    }

    const balls = [];
    for (let i = 0; i < NBALLS; i++) {
      const mesh = makeCapsule(i);
      drumRoot.add(mesh);
      const b = { n: i, mesh, p: new THREE.Vector3(), v: new THREE.Vector3(), w: new THREE.Vector3(), active: true };
      placeInside(b, i);
      mesh.quaternion.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
      balls.push(b);
    }
    function placeInside(b, i) {
      const cols = 6;
      const row = Math.floor(i / cols);
      const col = i % cols;
      b.p.set(-HALF + 0.2 + col * ((HALF * 2 - 0.4) / (cols - 1)), -R + 0.2 + row * 0.34, (Math.random() - 0.5) * 0.8);
      b.v.set(0, 0, 0);
      b.w.set(0, 0, 0);
      b.mesh.position.copy(b.p);
    }

    // ---------- winner card ----------
    const cardCanvas = document.createElement('canvas');
    cardCanvas.width = CW;
    cardCanvas.height = CH;
    const cardTex = tex(new THREE.CanvasTexture(cardCanvas));
    cardTex.colorSpace = THREE.SRGBColorSpace;
    cardTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); // WebGL renderer form
    const card = new THREE.Mesh(
      geo(new THREE.PlaneGeometry(CARD_W, CARD_H)),
      // unlit, so the name shows its own colours with no glare from the stage lights
      mat(new THREE.MeshBasicMaterial({ map: cardTex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, toneMapped: false, fog: false }))
    );
    card.visible = false;
    scene.add(card);

    // Name on the card. Text shrinks until it fits, and long names wrap.
    function wrapLines(ctx, text, maxW) {
      const words = text.split(/\s+/).filter(Boolean);
      const lines = [];
      let line = '';
      const breakWord = (w) => {
        while (ctx.measureText(w).width > maxW) {
          let k = w.length;
          while (k > 1 && ctx.measureText(w.slice(0, k) + '-').width > maxW) k--;
          lines.push(w.slice(0, k) + '-');
          w = w.slice(k);
        }
        return w;
      };
      for (const w of words) {
        const trial = line ? line + ' ' + w : w;
        if (ctx.measureText(trial).width <= maxW) { line = trial; continue; }
        if (line) lines.push(line);
        line = breakWord(w);
      }
      if (line) lines.push(line);
      return lines;
    }
    function drawCard(name) {
      const g = cardCanvas.getContext('2d');
      g.clearRect(0, 0, CW, CH);
      g.beginPath();
      g.roundRect(6, 6, CW - 12, CH - 12, 72);
      g.fillStyle = 'rgba(16,12,8,0.94)';
      g.fill();
      g.lineWidth = 4;
      g.strokeStyle = 'rgba(232,194,106,0.5)';
      g.stroke();
      g.fillStyle = '#b3a68a';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = '700 32px Roboto, "Segoe UI", system-ui, sans-serif';
      g.fillText('AND THE WINNER IS', CW / 2, 100);

      const boxW = CW - 180;
      const boxTop = 150;
      const boxH = CH - 150 - 60;
      let size = 150;
      let lines = [];
      for (; size >= 34; size -= 4) {
        g.font = `700 ${size}px "Playfair Display", Georgia, serif`;
        lines = wrapLines(g, name, boxW);
        if (lines.length * size * 1.15 <= boxH) break;
      }
      g.fillStyle = '#e8c26a';
      const lh = size * 1.15;
      const y0 = boxTop + boxH / 2 - ((lines.length - 1) * lh) / 2;
      lines.forEach((l, i) => g.fillText(l, CW / 2, y0 + i * lh));
      cardTex.needsUpdate = true;
    }

    // ---------- sparkles and confetti ----------
    const sparkCanvas = document.createElement('canvas');
    sparkCanvas.width = sparkCanvas.height = 64;
    const sg = sparkCanvas.getContext('2d');
    const sgr = sg.createRadialGradient(32, 32, 0, 32, 32, 32);
    sgr.addColorStop(0, 'rgba(255,255,255,1)');
    sgr.addColorStop(0.55, 'rgba(255,255,255,0.55)');
    sgr.addColorStop(1, 'rgba(255,255,255,0)');
    sg.fillStyle = sgr;
    sg.fillRect(0, 0, 64, 64);
    const sparkTex = tex(new THREE.CanvasTexture(sparkCanvas));
    const sparkGeo = geo(new THREE.BufferGeometry());
    const sp = new Float32Array(SPARK_COUNT * 3);
    const spSeed = new Float32Array(SPARK_COUNT);
    for (let i = 0; i < SPARK_COUNT; i++) {
      sp[i * 3] = (Math.random() - 0.5) * 6;
      sp[i * 3 + 1] = Math.random() * 5;
      sp[i * 3 + 2] = (Math.random() - 0.5) * 5;
      spSeed[i] = Math.random();
    }
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const sparks = new THREE.Points(sparkGeo, mat(new THREE.PointsMaterial({
      map: sparkTex, size: 0.07, color: 0xffd98a, transparent: true, opacity: 0.35,
      depthWrite: false, blending: THREE.AdditiveBlending
    })));
    scene.add(sparks);

    const confetti = new THREE.InstancedMesh(
      geo(new THREE.PlaneGeometry(0.06, 0.1)),
      mat(new THREE.MeshStandardMaterial({ metalness: 0.2, roughness: 0.75, side: THREE.DoubleSide, envMapIntensity: 0.5 })),
      CONFETTI_COUNT
    );
    confetti.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    confetti.visible = false;
    scene.add(confetti);
    const confCols = [0xf2c14e, 0xffe39a, 0xd21f2c, 0xfff4dc, 0xc98a2b];
    const conf = [];
    for (let i = 0; i < CONFETTI_COUNT; i++) {
      confetti.setColorAt(i, new THREE.Color(confCols[i % confCols.length]));
      conf.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), rv: new THREE.Vector3() });
    }
    function burst(at) {
      confetti.visible = true;
      for (const c of conf) {
        c.p.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.1, (Math.random() - 0.5) * 0.3));
        const a = Math.random() * Math.PI * 2;
        const s = 1.5 + Math.random() * 3.2;
        c.v.set(Math.cos(a) * s * 0.55, 3.2 + Math.random() * 3.5, Math.sin(a) * s * 0.55);
        c.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        c.rv.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
      }
    }
    const _m = new THREE.Matrix4();
    const _q = new THREE.Quaternion();
    const _s = new THREE.Vector3(1, 1, 1);
    function updateConfetti(dt) {
      if (!confetti.visible) return;
      conf.forEach((c, i) => {
        c.v.y -= 6.5 * dt;
        c.v.multiplyScalar(1 - 1.6 * dt);
        c.v.x += Math.sin(c.r.y * 2) * 0.6 * dt; // flutter
        c.p.addScaledVector(c.v, dt);
        if (c.p.y < 0.01) { c.p.y = 0.01; c.v.set(0, 0, 0); c.rv.set(0, 0, 0); c.r.x = -Math.PI / 2; }
        c.r.x += c.rv.x * dt;
        c.r.y += c.rv.y * dt;
        c.r.z += c.rv.z * dt;
        _q.setFromEuler(c.r);
        _m.compose(c.p, _q, _s);
        confetti.setMatrixAt(i, _m);
      });
      confetti.instanceMatrix.needsUpdate = true;
    }

    // ---------- physics: balls inside the rotating cage, in drum space ----------
    let omega = IDLE_W;
    let angle = 0;
    const tmp = new THREE.Vector3();
    const n = new THREE.Vector3();
    const wallV = new THREE.Vector3();
    const rel = new THREE.Vector3();
    const act = [];
    function physics(dt) {
      act.length = 0;
      for (const b of balls) if (b.active) act.push(b);
      for (const b of act) {
        b.v.y -= G * dt;
        b.v.multiplyScalar(1 - 0.08 * dt);
        b.p.addScaledVector(b.v, dt);
      }
      for (const b of act) {
        const ry = b.p.y;
        const rz = b.p.z;
        const rr = Math.hypot(ry, rz);
        if (rr > WALL) {
          n.set(0, ry / rr, rz / rr);
          b.p.y = n.y * WALL;
          b.p.z = n.z * WALL;
          const vn = b.v.dot(n);
          if (vn > 0) b.v.addScaledVector(n, -(1 + 0.45) * vn);
          // the bars drag each ball along with the drum surface
          wallV.set(0, -omega * b.p.z, omega * b.p.y);
          rel.copy(wallV).sub(b.v);
          rel.addScaledVector(n, -rel.dot(n));
          b.v.addScaledVector(rel, Math.min(1, 9 * dt));
          // rolling spin
          tmp.crossVectors(n, b.v).multiplyScalar(-1 / BALL_R);
          b.w.lerp(tmp, Math.min(1, 10 * dt));
        }
        if (b.p.x > END) { b.p.x = END; if (b.v.x > 0) b.v.x *= -0.5; }
        if (b.p.x < -END) { b.p.x = -END; if (b.v.x < 0) b.v.x *= -0.5; }
      }
      const D = BALL_R * 2;
      for (let i = 0; i < act.length; i++) {
        for (let j = i + 1; j < act.length; j++) {
          const a = act[i];
          const b = act[j];
          tmp.subVectors(b.p, a.p);
          const d2 = tmp.lengthSq();
          if (d2 < D * D && d2 > 1e-8) {
            const d = Math.sqrt(d2);
            tmp.multiplyScalar(1 / d);
            const pen = (D - d) * 0.5;
            a.p.addScaledVector(tmp, -pen);
            b.p.addScaledVector(tmp, pen);
            const vrel = tmp.dot(rel.subVectors(b.v, a.v));
            if (vrel < 0) {
              const imp = -(1 + 0.6) * vrel * 0.5;
              a.v.addScaledVector(tmp, -imp);
              b.v.addScaledVector(tmp, imp);
            }
          }
        }
      }
      for (const b of act) {
        b.mesh.position.copy(b.p);
        const wl = b.w.length();
        if (wl > 1e-4) {
          _q.setFromAxisAngle(tmp.copy(b.w).multiplyScalar(1 / wl), wl * dt);
          b.mesh.quaternion.premultiply(_q);
        }
      }
    }

    // Let the balls settle before anything is shown
    for (let i = 0; i < 240; i++) {
      physics(1 / 120);
      angle += IDLE_W / 120;
    }
    drum.rotation.x = angle;

    // ---------- state machine ----------
    // idle -> spin (drum turns) -> slow (drum stops) -> carry (capsule rolls down the chute)
    //   -> land (capsule upright on the tray) -> ready (waiting for the name)
    //   -> open (lid flips, card rises) -> shown -> return (camera home) -> idle
    let mode = 'idle';
    let t = 0;
    let slowFrom = 0;
    let winner = null;
    let winnerIndex = -1;
    let carryPath = null;
    let carryStart = new THREE.Vector3();
    let prevPos = new THREE.Vector3();
    let landQ = new THREE.Quaternion();
    let openPos = new THREE.Vector3();
    let finish = null;
    let camFrom = { p: new THREE.Vector3(), t: new THREE.Vector3() };
    let camTo = { p: new THREE.Vector3(), t: new THREE.Vector3() };
    let closeCam = CLOSE_TARGET.clone().add(CLOSE_OFFSET);
    const aimer = new THREE.Object3D();
    const UP = new THREE.Vector3(0, 1, 0);
    const rollAxis = new THREE.Vector3();

    // capsule stands upright (lid on top) and turns only around the vertical axis toward the camera
    function uprightToCamera(pos) {
      aimer.position.copy(pos);
      aimer.lookAt(camera.position.x, pos.y, camera.position.z);
      return aimer.quaternion;
    }

    function startCamTween(to) {
      camFrom.p.copy(camera.position);
      camFrom.t.copy(controls.target);
      camTo = to;
    }
    function tweenCamera(k) {
      const c = easeInOut(clamp01(k));
      camera.position.lerpVectors(camFrom.p, camTo.p, c);
      controls.target.lerpVectors(camFrom.t, camTo.t, c);
    }

    function beginCarry() {
      // choose one of the lowest capsules to be the winner
      const sorted = balls.filter((b) => b.active).sort((a, b) => (a.p.y - a.p.z * 0.5) - (b.p.y - b.p.z * 0.5));
      const pickFrom = Math.min(6, sorted.length);
      const r = crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
      winner = sorted[Math.floor(r * pickFrom)];
      winner.active = false;
      winnerIndex = balls.indexOf(winner);
      winner.mesh.getWorldPosition(carryStart);
      winner.mesh.removeFromParent();
      scene.add(winner.mesh);
      winner.mesh.position.copy(carryStart);
      const rest = TRAY_P.clone().add(new THREE.Vector3(0, BALL_R + 0.02, 0));
      carryPath = new THREE.CatmullRomCurve3([
        carryStart.clone(),
        CHUTE_A.clone(),
        CHUTE_CURVE.getPoint(0.33),
        CHUTE_CURVE.getPoint(0.66),
        CHUTE_B.clone(),
        rest
      ]);
      carryPath.updateArcLengths();
      prevPos.copy(carryStart);
      startCamTween({ p: closeCam.clone(), t: CLOSE_TARGET.clone() });
      mode = 'carry';
      t = 0;
    }

    function step(dt) {
      t += dt;
      switch (mode) {
        case 'idle':
          break;
        case 'spin':
          omega += (MAX_W - omega) * Math.min(1, dt * 2.2);
          break;
        case 'slow': {
          const k = clamp01(t / SLOW_SECS);
          omega = slowFrom * (1 - easeInOut(k));
          if (k >= 1) { omega = 0; beginCarry(); }
          break;
        }
        case 'carry': {
          const k = clamp01(t / ROLL_SECS);
          const u = 1 - Math.pow(1 - k, 2.2);
          winner.mesh.position.copy(carryPath.getPointAt(u));
          const d = winner.mesh.position.distanceTo(prevPos);
          rollAxis.subVectors(winner.mesh.position, prevPos);
          rollAxis.y = 0;
          if (d > 1e-6 && rollAxis.lengthSq() > 1e-10) {
            rollAxis.crossVectors(UP, rollAxis).normalize();
            _q.setFromAxisAngle(rollAxis, d / BALL_R);
            winner.mesh.quaternion.premultiply(_q);
          }
          prevPos.copy(winner.mesh.position);
          tweenCamera(t / 2.6);
          if (k >= 1) {
            mode = 'land';
            t = 0;
            landQ.copy(winner.mesh.quaternion);
          }
          break;
        }
        case 'land': {
          const k = clamp01(t / 1.2);
          const bounce = Math.abs(Math.sin(t * 9)) * Math.exp(-t * 4.5) * 0.12;
          winner.mesh.position.set(TRAY_P.x, TRAY_P.y + BALL_R + 0.02 + bounce, TRAY_P.z);
          winner.mesh.quaternion.slerpQuaternions(landQ, uprightToCamera(winner.mesh.position), easeInOut(k));
          tweenCamera(t / 2.4);
          if (k >= 1) {
            mode = 'ready';
            t = 0;
            if (finish) { const done = finish; finish = null; done(); }
          }
          break;
        }
        case 'ready':
          winner.mesh.position.set(TRAY_P.x, TRAY_P.y + BALL_R + 0.02, TRAY_P.z);
          winner.mesh.quaternion.slerp(uprightToCamera(winner.mesh.position), Math.min(1, dt * 8));
          break;
        case 'open': {
          // lid flips open; the card rises out of the capsule and unfurls
          winner.mesh.userData.hinge.rotation.x = -1.9 * easeInOut(clamp01(t / 0.7));
          const ck = clamp01((t - 0.35) / 1.3);
          const ce = easeOut3(ck);
          winner.mesh.userData.slip.visible = ck <= 0;
          card.position.lerpVectors(openPos, CARD_REST, ce);
          card.scale.setScalar(0.05 + 0.95 * ce);
          card.lookAt(camera.position);
          if (ck >= 1) { mode = 'shown'; t = 0; }
          break;
        }
        case 'shown':
          card.position.y = CARD_REST.y + Math.sin(t * 1.6) * 0.02; // gentle float
          card.lookAt(camera.position);
          break;
        case 'return': {
          const k = clamp01(t / 1.6);
          tweenCamera(k);
          if (k >= 1) { mode = 'idle'; t = 0; }
          break;
        }
      }
    }

    // ---------- loop ----------
    const timer = new THREE.Timer();
    timer.connect(document);
    let looping = false;
    function frame() {
      timer.update();
      const dt = Math.min(timer.getDelta(), 1 / 30);
      step(dt);
      angle += omega * dt; // omega is 0 once the drum has stopped
      drum.rotation.x = angle;
      const sub = 5;
      if (mode !== 'idle') for (let i = 0; i < sub; i++) physics(dt / sub);
      updateConfetti(dt);
      const pa = sparkGeo.attributes.position;
      for (let i = 0; i < SPARK_COUNT; i++) {
        let y = pa.getY(i) + dt * (0.08 + spSeed[i] * 0.15);
        if (y > 5) y = 0;
        pa.setY(i, y);
      }
      pa.needsUpdate = true;

      if (mode === 'carry' || mode === 'land' || mode === 'open' || mode === 'return') camera.lookAt(controls.target);
      else controls.update();
      renderer.render(scene, camera);

      if (mode === 'idle' && !confetti.visible) stopLoop(); // nothing left to animate
    }
    function startLoop() {
      if (looping) return;
      looping = true;
      renderer.setAnimationLoop(frame);
    }
    function stopLoop() {
      if (!looping) return;
      looping = false;
      renderer.setAnimationLoop(null);
    }

    // ---------- sizing ----------
    function resize() {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      const aspect = w / h;
      const portrait = aspect < 0.8;
      camera.aspect = aspect;
      camera.fov = portrait ? 52 : 38;
      camera.updateProjectionMatrix();
      // on tall phone screens pull back further so the whole card fits
      closeCam = CLOSE_TARGET.clone().addScaledVector(CLOSE_OFFSET, portrait ? 1.75 : 1);
      renderer.setSize(w, h, false);
      renderer.render(scene, camera);
    }
    const observer = new ResizeObserver(() => resize());
    observer.observe(host);

    // ---------- public actions ----------
    function start() {
      // If the previous draw is still returning the camera, cut that short and start again
      if (mode === 'return') mode = 'idle';
      if (mode !== 'idle') return;
      resize();
      controls.enabled = true;
      controls.autoRotate = !reduced;
      omega = IDLE_W;
      mode = 'spin';
      t = 0;
      // jolt the balls so they tumble up
      for (const b of balls) if (b.active) b.v.y += 1.5 + Math.random() * 2;
      startLoop();
    }

    function stop() {
      if (mode === 'ready' || mode === 'open' || mode === 'shown') return Promise.resolve();
      if (mode !== 'spin') return Promise.resolve();
      slowFrom = omega;
      mode = 'slow';
      t = 0;
      controls.autoRotate = false;
      startLoop();
      return new Promise((resolve) => { finish = resolve; });
    }

    function reveal(text) {
      if (mode !== 'ready' || !winner) return;
      drawCard(text);
      openPos = winner.mesh.position.clone();
      card.position.copy(openPos);
      card.scale.setScalar(0.05);
      card.visible = true;
      burst(openPos.clone().add(new THREE.Vector3(0, 0.5, 0)));
      mode = 'open';
      t = 0;
      startLoop();
    }

    function reset() {
      if (winner) {
        // put the capsule back in the drum
        winner.mesh.removeFromParent();
        drumRoot.add(winner.mesh);
        winner.active = true;
        placeInside(winner, winnerIndex);
        winner.mesh.userData.hinge.rotation.x = 0;
        winner.mesh.userData.slip.visible = true;
        winner = null;
      }
      card.visible = false;
      confetti.visible = false;
      if (mode === 'idle') return;
      startCamTween({ p: HOME_POS.clone(), t: HOME_TARGET.clone() });
      controls.enabled = true;
      mode = 'return';
      t = 0;
      startLoop();
    }

    function dispose() {
      stopLoop();
      observer.disconnect();
      timer.dispose();
      controls.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((x) => x.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    }

    return { start, stop, reveal, reset, dispose };
  }

  function ensure() {
    if (!engine) engine = build();
    return engine;
  }

  return {
    // Returns false if this browser cannot run WebGL, so the page can fall back
    start() {
      try {
        ensure().start();
        return true;
      } catch (err) {
        console.error('Gold drum could not start', err);
        return false;
      }
    },
    stop() {
      return engine ? engine.stop() : Promise.resolve();
    },
    reveal(text) {
      if (engine) engine.reveal(text);
    },
    reset() {
      if (engine) engine.reset();
    },
    dispose() {
      if (engine) { engine.dispose(); engine = null; }
    }
  };
}
