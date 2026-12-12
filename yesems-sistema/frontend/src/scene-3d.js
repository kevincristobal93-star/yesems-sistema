// Escenas 3D decorativas: encabezado del panel admin (data-scene-3d="admin") y portada de cursos
// (data-scene-3d="docencia"). Fuente: se compila con `npm run build:3d` a vendor/scene-3d.js y ese
// archivo se commitea (Render no ejecuta este build).
import {
  ACESFilmicToneMapping, AmbientLight, BufferGeometry, Clock, Color, DirectionalLight, Float32BufferAttribute,
  Group, IcosahedronGeometry, Mesh, MeshPhysicalMaterial, OctahedronGeometry, PerspectiveCamera, PMREMGenerator,
  PointLight, Points, PointsMaterial, Scene, SphereGeometry, SRGBColorSpace, TorusGeometry, TorusKnotGeometry,
  WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const BRAND = { gold: 0xf5b942, sky: 0x2495a7, blue: 0x176b87, mint: 0xc5efa8, white: 0xf4f8fb, lime: 0xc4eea0, yellow: 0xf5d75c, teal: 0x12504d };

// Cada variante define la pieza central, sus anillos y las figuras satélite.
const PRESETS = {
  admin: {
    camera: 7.4,
    core: { size: 1.05, pos: [0, 0, 0], color: BRAND.gold },
    ring: { radius: 1.75, color: BRAND.mint },
    orbit: { radius: 2.15, pos: [0, 0, 0] },
    satellites: [
      ['knot', BRAND.sky, [-2.55, 0.95, -0.6], 0.9],
      ['box', BRAND.white, [2.6, 1.0, -0.3], 0.6],
      ['sphere', BRAND.blue, [2.15, -1.25, 0.5], 0.75],
      ['octa', BRAND.gold, [-2.1, -1.2, 0.35], 1.1],
      ['dot', BRAND.mint, [-0.9, 1.75, 0.8], 1.4],
      ['cube', BRAND.sky, [0.95, -1.8, 0.9], 1.25],
    ],
  },
  // Las figuras rodean la tarjeta «2027», que queda al centro del lienzo y tapa lo que está detrás.
  docencia: {
    camera: 12,
    narrowCamera: 12,
    core: { size: 0.55, pos: [-3.05, 2.35, 0], color: BRAND.yellow },
    ring: { radius: 0.9, color: BRAND.lime },
    orbit: { radius: 3.7, pos: [0, 0, -1.5] },
    satellites: [
      ['knot', BRAND.lime, [-3.15, -0.3, 0.3], 0.9],
      ['box', BRAND.white, [2.65, 3.75, -0.3], 0.6],
      ['sphere', BRAND.sky, [2.75, -2.2, 0.4], 0.75],
      ['octa', BRAND.yellow, [-2.75, -3.05, 0.5], 1.1],
      ['dot', BRAND.lime, [0.4, 4.2, 0.6], 1.4],
      ['cube', BRAND.sky, [-1.7, -4.0, 0.8], 1.25],
    ],
    // En celular el lienzo es una franja ancha arriba de la tarjeta: las figuras se agrupan.
    wide: {
      camera: 7.6,
      coreScale: 1.9,
      orbitScale: 0.58,
      core: [0, 0, 0],
      orbit: [0, 0, 0],
      satellites: [[-2.55, 0.95, -0.6], [2.6, 1.0, -0.3], [2.15, -1.25, 0.5], [-2.1, -1.2, 0.35], [-0.9, 1.75, 0.8], [0.95, -1.8, 0.9]],
    },
  },
};

const SHAPES = {
  knot: (color) => new Mesh(new TorusKnotGeometry(0.34, 0.11, 160, 24), material(color, { metalness: 0.45 })),
  box: (color) => new Mesh(new RoundedBoxGeometry(0.72, 0.72, 0.72, 6, 0.14), material(color, { roughness: 0.18, metalness: 0.05 })),
  sphere: (color) => new Mesh(new SphereGeometry(0.42, 48, 48), material(color, { metalness: 0.55, roughness: 0.15 })),
  octa: (color) => new Mesh(new OctahedronGeometry(0.38, 0), material(color, { metalness: 0.7, flatShading: true })),
  dot: (color) => new Mesh(new SphereGeometry(0.16, 32, 32), material(color, { metalness: 0.3 })),
  cube: (color) => new Mesh(new RoundedBoxGeometry(0.3, 0.3, 0.3, 4, 0.07), material(color, { metalness: 0.5 })),
};

function supportsWebGL() {
  try {
    const canvas = document.createElement('canvas');
    return !!(window.WebGL2RenderingContext && canvas.getContext('webgl2'));
  } catch { return false; }
}

function material(color, extra = {}) {
  return new MeshPhysicalMaterial({ color, roughness: 0.28, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.12, ...extra });
}

function buildScene(scene, preset) {
  const world = new Group();
  scene.add(world);

  // Pieza central: icosaedro facetado con un anillo que lo orbita, y una órbita grande.
  const core = new Mesh(new IcosahedronGeometry(preset.core.size, 0), material(preset.core.color, { metalness: 0.65, roughness: 0.22, flatShading: true }));
  core.position.set(...preset.core.pos);
  const ring = new Mesh(new TorusGeometry(preset.ring.radius, 0.045, 24, 160), material(preset.ring.color, { metalness: 0.8, roughness: 0.18 }));
  ring.position.set(...preset.core.pos);
  ring.rotation.set(1.15, 0.2, 0.35);
  const ring2 = new Mesh(new TorusGeometry(preset.orbit.radius, 0.02, 16, 160), material(BRAND.white, { metalness: 0.9, roughness: 0.25, transparent: true, opacity: 0.55 }));
  ring2.position.set(...preset.orbit.pos);
  ring2.rotation.set(1.5, -0.5, 0);
  world.add(core, ring, ring2);

  // Figuras satélite con su propio movimiento.
  const satellites = preset.satellites.map(([shape, color, pos, speed], index) => {
    const mesh = SHAPES[shape](color);
    mesh.position.set(...pos);
    world.add(mesh);
    return { mesh, base: pos[1], phase: index * 1.3, speed };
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
  const preset = PRESETS[canvas.getAttribute('data-scene-3d')] || PRESETS.admin;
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
  camera.position.set(0, 0, preset.camera);

  scene.add(new AmbientLight(0xffffff, 0.35));
  const key = new DirectionalLight(0xffffff, 2.2); key.position.set(3, 4, 5); scene.add(key);
  const rim = new PointLight(new Color(BRAND.sky), 30, 20); rim.position.set(-4, -2, 2); scene.add(rim);
  const warm = new PointLight(new Color(BRAND.gold), 18, 15); warm.position.set(3, -3, 3); scene.add(warm);

  const parts = buildScene(scene, preset);
  const clock = new Clock();
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  let visible = true;
  let frame = 0;

  // Cambia entre la distribución principal y la de franja ancha (celular) sin recrear la escena.
  function applyLayout(wide) {
    const { core, ring, ring2, satellites } = parts;
    const layout = wide || { camera: preset.camera, coreScale: 1, orbitScale: 1, core: preset.core.pos, orbit: preset.orbit.pos, satellites: preset.satellites.map((item) => item[2]) };
    camera.position.z = layout.camera;
    core.position.set(...layout.core);
    ring.position.set(...layout.core);
    core.scale.setScalar(layout.coreScale);
    ring.scale.setScalar(layout.coreScale);
    ring2.position.set(...layout.orbit);
    ring2.scale.setScalar(layout.orbitScale);
    satellites.forEach((item, index) => {
      const [x, y, z] = layout.satellites[index];
      item.mesh.position.set(x, y, z);
      item.base = y;
    });
  }

  function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    const aspect = width / height;
    camera.aspect = aspect;
    if (preset.wide) applyLayout(aspect >= 1.2 ? preset.wide : null);
    // En pantallas angostas se aleja la cámara para que las figuras quepan.
    else camera.position.z = aspect < 1.2 ? preset.camera * 1.42 : preset.camera;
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

const canvases = document.querySelectorAll('[data-scene-3d]');
if (supportsWebGL()) canvases.forEach(mount);
else canvases.forEach((canvas) => canvas.remove());
