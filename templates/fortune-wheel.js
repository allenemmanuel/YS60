// Fortune Wheel template for the YS60 draw page.
// Three.js is pinned to r186 in the import map in draw.html.
//
// This file only draws and animates the wheel. It never touches Firebase:
// draw.html picks the winners and saves them, then calls stop() and reveal().
// The wheel lands on a random slice; it does not point at a particular name.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const SLICES = 24;
const SLICE = (Math.PI * 2) / SLICES;
const WHEEL_R = 4.3;               // radius of the coloured face
const NAVY = 0x0f1f5c;
const CREAM = 0xf5ecd0;
const GOLD = 0xc9a227;
const CAMERA_FOV = 35;
const ACCEL = 9;                   // rad/s gained each second while spinning
const MAX_SPEED = 12;              // rad/s
const MAX_SPEED_REDUCED = 5;       // used when the user asks for less motion
const KICK_DECAY = 14;             // how fast the pointer settles after a peg

const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// Fair random fraction in [0, 1), same idea as the draw page's picker
function randomFraction() {
  return crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
}

export function createFortuneWheel({ host, caption }) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let engine = null; // built on first use, so the page does no 3D work until the wheel is chosen

  function build() {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.domElement.className = 'wheel-canvas';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene(); // transparent: the page gradient shows through
    // Metal needs something to reflect. A built-in studio room (no download, no cost) gives the gold its shine.
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.55;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 100);
    camera.position.set(0, -0.4, 19.5);
    camera.lookAt(0, 0, 0);

    scene.add(new THREE.HemisphereLight(0xfff6e0, 0x1a1030, 1.4));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(3, 6, 8);
    scene.add(key);
    const backLight = new THREE.DirectionalLight(GOLD, 1.2);
    backLight.position.set(-6, 2, -4);
    scene.add(backLight);

    // Everything created here is listed so destroy() can free it
    const geometries = [];
    const materials = [];
    const geo = (g) => { geometries.push(g); return g; };
    const mat = (m) => { materials.push(m); return m; };

    const goldMetal = mat(new THREE.MeshStandardMaterial({ color: GOLD, roughness: 0.28, metalness: 1 }));
    const navy = mat(new THREE.MeshStandardMaterial({ color: NAVY, roughness: 0.4, metalness: 0.35 }));
    const cream = mat(new THREE.MeshStandardMaterial({ color: CREAM, roughness: 0.5, metalness: 0.05 }));
    const goldFace = mat(new THREE.MeshStandardMaterial({ color: GOLD, roughness: 0.25, metalness: 1 }));
    const pointerMat = mat(new THREE.MeshStandardMaterial({ color: 0xffd76a, roughness: 0.3, metalness: 0.9 }));

    const wheel = new THREE.Group();
    scene.add(wheel);

    // Base disc
    const baseGeo = geo(new THREE.CylinderGeometry(WHEEL_R + 0.25, WHEEL_R + 0.25, 0.3, 96));
    baseGeo.rotateX(Math.PI / 2); // axis along Z so the disc faces the camera
    const base = new THREE.Mesh(baseGeo, mat(new THREE.MeshStandardMaterial({ color: 0x0a0f2c, roughness: 0.6, metalness: 0.2 })));
    base.position.z = -0.05;
    wheel.add(base);

    // Coloured slices: navy and cream, with a gold slice every fourth
    for (let i = 0; i < SLICES; i++) {
      const sliceGeo = geo(new THREE.CircleGeometry(WHEEL_R, 4, i * SLICE, SLICE));
      const face = new THREE.Mesh(sliceGeo, i % 4 === 0 ? goldFace : (i % 2 ? navy : cream));
      face.position.z = 0.12;
      wheel.add(face);
    }

    // Gold rim and pegs
    const rim = new THREE.Mesh(geo(new THREE.TorusGeometry(WHEEL_R + 0.12, 0.16, 24, 160)), goldMetal);
    rim.position.z = 0.12;
    wheel.add(rim);

    const pegGeo = geo(new THREE.SphereGeometry(0.13, 16, 12));
    for (let i = 0; i < SLICES; i++) {
      const a = i * SLICE;
      const peg = new THREE.Mesh(pegGeo, goldMetal);
      peg.position.set(Math.cos(a) * (WHEEL_R + 0.12), Math.sin(a) * (WHEEL_R + 0.12), 0.32);
      wheel.add(peg);
    }

    // Hub
    const hubGeo = geo(new THREE.CylinderGeometry(0.75, 0.75, 0.5, 64));
    hubGeo.rotateX(Math.PI / 2);
    const hub = new THREE.Mesh(hubGeo, goldMetal);
    hub.position.z = 0.3;
    wheel.add(hub);
    const capGeo = geo(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 48));
    capGeo.rotateX(Math.PI / 2);
    const cap = new THREE.Mesh(capGeo, navy);
    cap.position.z = 0.6;
    wheel.add(cap);

    // Fixed pointer at the top. Its pivot is the top of the cone, so a peg knock swings the tip.
    const pointer = new THREE.Group();
    pointer.position.set(0, WHEEL_R + 0.26 + 0.95, 0.5);
    scene.add(pointer);
    const coneGeo = geo(new THREE.ConeGeometry(0.42, 0.95, 32));
    coneGeo.rotateZ(Math.PI); // tip points down at the wheel
    const cone = new THREE.Mesh(coneGeo, pointerMat);
    cone.position.y = -0.475;
    pointer.add(cone);

    // Keep the whole wheel in view on wide, tall and phone-sized screens
    function resize() {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return; // hidden: nothing to size yet
      const aspect = w / h;
      camera.aspect = aspect;
      const fitDistance = 6.2 / (Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2)) * aspect);
      camera.position.z = Math.max(19.5, fitDistance);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false); // CSS sizes the canvas to fill the host
      renderer.render(scene, camera);
    }

    // Animation state
    const timer = new THREE.Timer();
    timer.connect(document);
    let mode = 'idle';            // idle | spin | stop
    let angle = 0;                // wheel rotation in radians
    let speed = 0;                // rad/s while spinning
    let stopFrom = 0;
    let stopTo = 0;
    let stopStart = 0;
    let stopDur = 1;
    let kick = 0;                 // pointer knock, decays back to 0
    let lastSlice = 0;
    let looping = false;
    let finish = null;

    function frame() {
      timer.update();
      const dt = Math.min(timer.getDelta(), 0.05); // ignore long gaps, e.g. a hidden tab
      const cap = reduced ? MAX_SPEED_REDUCED : MAX_SPEED;

      if (mode === 'spin') {
        speed = Math.min(cap, speed + ACCEL * dt);
        angle += speed * dt;
      } else if (mode === 'stop') {
        const t = clamp((performance.now() - stopStart) / (stopDur * 1000), 0, 1);
        angle = stopFrom + (stopTo - stopFrom) * easeOutCubic(t);
        if (t >= 1) {
          mode = 'idle';
          const done = finish;
          finish = null;
          if (done) done();
        }
      }

      // Peg knock: each time a slice passes the pointer, the pointer flicks
      const slice = Math.floor(angle / SLICE);
      if (slice !== lastSlice) {
        lastSlice = slice;
        if (mode !== 'idle') kick = reduced ? 0.12 : 0.32;
      }
      kick *= Math.exp(-KICK_DECAY * dt);
      pointer.rotation.z = -kick;
      wheel.rotation.z = angle % (Math.PI * 2);

      renderer.render(scene, camera);

      // Stop the loop once the wheel is still and the pointer has settled
      if (mode === 'idle' && Math.abs(kick) < 0.002) stopLoop();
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

    // Wheel starts turning and keeps going until stop() is called
    function start() {
      resize();
      mode = 'spin';
      speed = 0;
      kick = 0;
      lastSlice = Math.floor(angle / SLICE);
      startLoop();
    }

    // Slow down and land on a random slice. Resolves when the wheel is still.
    function stop() {
      if (mode !== 'spin') return Promise.resolve();
      const turns = reduced ? 1 : 2;
      const landing = randomFraction() * Math.PI * 2;
      const toLanding = ((landing - angle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      stopFrom = angle;
      stopTo = angle + turns * Math.PI * 2 + toLanding;
      // Easing starts at 3 x distance / duration. Choosing the duration this way makes the
      // slow-down begin at the current spin speed, so there is no jump.
      stopDur = clamp((3 * (stopTo - stopFrom)) / Math.max(speed, 1), 2.5, 6);
      stopStart = performance.now();
      mode = 'stop';
      startLoop();
      return new Promise((resolve) => { finish = resolve; });
    }

    // Keep the canvas sized to its box, including when the overlay goes full screen
    const observer = new ResizeObserver(() => resize());
    observer.observe(host);

    function dispose() {
      stopLoop();
      observer.disconnect();
      timer.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    }

    return { start, stop, dispose };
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
        console.error('Fortune wheel could not start', err);
        return false;
      }
    },
    stop() {
      return engine ? engine.stop() : Promise.resolve();
    },
    reveal(text) {
      caption.textContent = text;
      caption.classList.add('show');
    },
    reset() {
      caption.textContent = '';
      caption.classList.remove('show');
    },
    dispose() {
      if (engine) { engine.dispose(); engine = null; }
    }
  };
}
