// Escena 3D decorativa del encabezado del panel administrativo.
// Fuente: se compila con `npm run build:3d` a vendor/admin-3d.js (el sitio se publica sin build).
import {
  ACESFilmicToneMapping, AmbientLight, BufferGeometry, Clock, Color, DirectionalLight, Float32BufferAttribute,
  Group, IcosahedronGeometry, Mesh, MeshPhysicalMaterial, OctahedronGeometry, PerspectiveCamera, PMREMGenerator,
  PointLight, Points, PointsMaterial, Scene, SphereGeometry, SRGBColorSpace, TorusGeometry, TorusKnotGeometry,
  WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const BRAND = { gold: 0xf5b942, sky: 0x2495a7, blue: 0x176b87, mint: 0xc5efa8, white: 0xf4f8fb };

function supportsWebGL() {
  try {
    const canvas = document.createElement('canvas');
    return !!(window.WebGL2RenderingContext && canvas.getContext('webgl2'));
  } catch { return false; }
}

function material(color, extra = {}) {
  return new MeshPhysicalMaterial({ color, roughness: 0.28, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.12, ...extra });
}

function buildScene(scene) {
  const world = new Group();
  scene.add(world);

  // Pieza central: icosaedro facetado dorado con un anillo que lo orbita.
  const core = new Mesh(new IcosahedronGeometry(1.05, 0), material(BRAND.gold, { metalness: 0.65, roughness: 0.22, flatShading: true }));
  const ring = new Mesh(new TorusGeometry(1.75, 0.045, 24, 160), material(BRAND.mint, { metalness: 0.8, roughness: 0.18 }));
  ring.rotation.set(1.15, 0.2, 0.35);
  const ring2 = new Mesh(new TorusGeometry(2.15, 0.02, 16, 160), material(BRAND.white, { metalness: 0.9, roughness: 0.25, transparent: true, opacity: 0.55 }));
  ring2.rotation.set(1.5, -0.5, 0);
  world.add(core, ring, ring2);

  // Figuras satélite con su propio movimiento.
  const satellites = [
    { mesh: new Mesh(new TorusKnotGeometry(0.34, 0.11, 160, 24), material(BRAND.sky, { metalness: 0.45 })), pos: [-2.55, 0.95, -0.6], speed: 0.9 },
    { mesh: new Mesh(new RoundedBoxGeometry(0.72, 0.72, 0.72, 6, 0.14), material(BRAND.white, { roughness: 0.18, metalness: 0.05 })), pos: [2.6, 1.0, -0.3], speed: 0.6 },
    { mesh: new Mesh(new SphereGeometry(0.42, 48, 48), material(BRAND.blue, { metalness: 0.55, roughness: 0.15 })), pos: [2.15, -1.25, 0.5], speed: 0.75 },
    { mesh: new Mesh(new OctahedronGeometry(0.38, 0), material(BRAND.gold, { metalness: 0.7, flatShading: true })), pos: [-2.1, -1.2, 0.35], speed: 1.1 },
    { mesh: new Mesh(new SphereGeometry(0.16, 32, 32), material(BRAND.mint, { metalness: 0.3 })), pos: [-0.9, 1.75, 0.8], speed: 1.4 },
    { mesh: new Mesh(new RoundedBoxGeometry(0.3, 0.3, 0.3, 4, 0.07), material(BRAND.sky, { metalness: 0.5 })), pos: [0.95, -1.8, 0.9], speed: 1.25 },
  ];
  satellites.forEach((item, index) => {
    item.mesh.position.set(...item.pos);
    item.base = item.pos[1];
    item.phase = index * 1.3;
    world.add(item.mesh);
  });

  // Polvo de partículas para dar profundidad.
  const count = 220;
  const positions = [];
  for (let i = 0; i < count; i += 1) {
    const r = 2.4 + Math.random() * 3.2;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    positions.push(r * Math.sin(phi) * Math.cos(theta), r * Math.sin(phi) * Math.sin(theta) * 0.6, r * Math.cos(phi) - 1.5);
  }
  const dustGeometry = new BufferGeometry();
  dustGeometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  const dust = new Points(dustGeometry, new PointsMaterial({ color: 0xcfe9f0, size: 0.03, transparent: true, opacity: 0.7, depthWrite: false }));
  world.add(dust);

  return { world, core, ring, ring2, satellites, dust };
}

function mount(canvas) {
  const host = canvas.parentElement;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch { canvas.remove(); return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  const camera = new PerspectiveCamera(38, 1, 0.1, 50);
  camera.position.set(0, 0, 7.4);

  scene.add(new AmbientLight(0xffffff, 0.35));
  const key = new DirectionalLight(0xffffff, 2.2); key.position.set(3, 4, 5); scene.add(key);
  const rim = new PointLight(new Color(BRAND.sky), 30, 20); rim.position.set(-4, -2, 2); scene.add(rim);
  const warm = new PointLight(new Color(BRAND.gold), 18, 15); warm.position.set(3, -3, 3); scene.add(warm);

  const parts = buildScene(scene);
  const clock = new Clock();
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  let visible = true;
  let frame = 0;

  function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // En pantallas angostas se aleja la cámara para que las figuras quepan.
    camera.position.z = width / height < 1.2 ? 10.5 : 7.4;
    camera.updateProjectionMatrix();
  }

  function draw() {
    const t = clock.getElapsedTime();
    const { world, core, ring, ring2, satellites, dust } = parts;
    pointer.x += (pointer.tx - pointer.x) * 0.05;
    pointer.y += (pointer.ty - pointer.y) * 0.05;
    world.rotation.y = pointer.x * 0.35 + Math.sin(t * 0.15) * 0.12;
    world.rotation.x = pointer.y * 0.22;
    core.rotation.set(t * 0.25, t * 0.35, 0);
    ring.rotation.z = 0.35 + t * 0.2;
    ring2.rotation.z = -t * 0.12;
    satellites.forEach((item) => {
      item.mesh.position.y = item.base + Math.sin(t * item.speed + item.phase) * 0.18;
      item.mesh.rotation.x = t * item.speed * 0.6;
      item.mesh.rotation.y = t * item.speed * 0.8;
    });
    dust.rotation.y = t * 0.02;
    renderer.render(scene, camera);
  }

  function loop() {
    frame = 0;
    if (!visible || document.hidden || reduceMotion.matches) return;
    draw();
    frame = requestAnimationFrame(loop);
  }
  function start() { if (!frame) frame = requestAnimationFrame(loop); }

  new ResizeObserver(() => { resize(); if (reduceMotion.matches || !visible) draw(); }).observe(canvas);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) start(); }).observe(host);
  document.addEventListener('visibilitychange', start);
  reduceMotion.addEventListener('change', () => { draw(); start(); });
  host.addEventListener('pointermove', (event) => {
    const rect = host.getBoundingClientRect();
    pointer.tx = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    pointer.ty = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
  });
  host.addEventListener('pointerleave', () => { pointer.tx = 0; pointer.ty = 0; });
  canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); cancelAnimationFrame(frame); canvas.hidden = true; });

  resize();
  draw();
  canvas.classList.add('is-ready');
  start();
}

const canvas = document.querySelector('[data-admin-3d]');
if (canvas && supportsWebGL()) mount(canvas);
else canvas?.remove();
