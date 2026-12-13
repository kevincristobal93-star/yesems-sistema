// Escena 3D de la portada de cursos: las figuras se anclan a la tarjeta «2027» midiendo su posición
// en pantalla. Hay dos lienzos con la misma cámara: uno detrás de la tarjeta y otro delante, así la
// órbita y algunas figuras pasan por delante de la tarjeta y el resto queda detrás.
import {
  ACESFilmicToneMapping, AmbientLight, BufferGeometry, Clock, Color, DirectionalLight, Float32BufferAttribute,
  Group, IcosahedronGeometry, Mesh, MeshPhysicalMaterial, OctahedronGeometry, PerspectiveCamera, Plane,
  PMREMGenerator, PointLight, Points, PointsMaterial, Scene, SphereGeometry, SRGBColorSpace, TorusGeometry,
  TorusKnotGeometry, Vector3, WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const COLOR = { lime: 0xc4eea0, yellow: 0xf5d75c, sky: 0x2495a7, white: 0xf4f8fb, gold: 0xf5b942 };
const CAMERA_DISTANCE = 14;
const FOV = 32;

// anchor: punto de la tarjeta (-1 = borde izquierdo/superior, 1 = derecho/inferior); offset y size en px
// de pantalla; z en unidades (positivo = hacia la cámara). layer decide si va detrás o delante.
const FIGURES = [
  { shape: 'ico', color: COLOR.yellow, anchor: [-1, -0.72], offset: [-14, 0], size: 58, z: -0.6, layer: 'back', speed: 0.35 },
  { shape: 'halo', color: COLOR.lime, anchor: [-1, -0.72], offset: [-14, 0], size: 92, z: -0.6, layer: 'back', speed: 0.2 },
  { shape: 'knot', color: COLOR.lime, anchor: [-1, 0.32], offset: [-34, 0], size: 40, z: -0.3, layer: 'back', speed: 0.8 },
  { shape: 'box', color: COLOR.white, anchor: [1, -1], offset: [-4, -6], size: 46, z: -0.8, layer: 'back', speed: 0.55 },
  { shape: 'sphere', color: COLOR.sky, anchor: [1, 0.55], offset: [34, 0], size: 30, z: -0.4, layer: 'back', speed: 0.7 },
  { shape: 'octa', color: COLOR.yellow, anchor: [0.3, -1], offset: [0, -34], size: 22, z: -0.2, layer: 'back', speed: 1.0 },
  { shape: 'cube', color: COLOR.sky, anchor: [-1, 1], offset: [6, -8], size: 24, z: 1.2, layer: 'front', speed: 1.2 },
  { shape: 'dot', color: COLOR.lime, anchor: [1, -0.28], offset: [4, 0], size: 13, z: 1.4, layer: 'front', speed: 1.4 },
];

function material(color, extra = {}) {
  return new MeshPhysicalMaterial({ color, roughness: 0.26, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1, ...extra });
}

const GEOMETRY = {
  ico: () => new IcosahedronGeometry(1, 0),
  halo: () => new TorusGeometry(1, 0.05, 20, 140),
  knot: () => new TorusKnotGeometry(0.72, 0.26, 180, 28),
  box: () => new RoundedBoxGeometry(1.6, 1.6, 1.6, 6, 0.32),
  sphere: () => new SphereGeometry(1, 48, 48),
  octa: () => new OctahedronGeometry(1, 0),
  cube: () => new RoundedBoxGeometry(1.6, 1.6, 1.6, 4, 0.3),
  dot: () => new SphereGeometry(1, 32, 32),
};
const MATERIAL_EXTRA = {
  ico: { metalness: 0.7, roughness: 0.2, flatShading: true },
  halo: { metalness: 0.85, roughness: 0.15 },
  box: { metalness: 0.05, roughness: 0.16 },
  octa: { metalness: 0.7, flatShading: true },
};

function createRenderer(canvas) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  renderer.localClippingEnabled = true;
  return renderer;
}

function createScene(renderer) {
  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.add(new AmbientLight(0xffffff, 0.35));
  const key = new DirectionalLight(0xffffff, 2.2); key.position.set(4, 6, 8); scene.add(key);
  const rim = new PointLight(new Color(COLOR.sky), 60, 30); rim.position.set(-6, -3, 4); scene.add(rim);
  const warm = new PointLight(new Color(COLOR.yellow), 30, 25); warm.position.set(5, -4, 5); scene.add(warm);
  return scene;
}

// La órbita que rodea la tarjeta: en el lienzo de atrás se dibuja completa; en el de adelante solo la
// mitad cercana (z > 0), que es la que cruza por delante de la tarjeta.
function createOrbit(front) {
  const group = new Group();
  const ringMaterial = material(COLOR.white, { metalness: 0.9, roughness: 0.2, transparent: true, opacity: 0.75 });
  if (front) ringMaterial.clippingPlanes = [new Plane(new Vector3(0, 0, 1), 0)];
  const ring = new Mesh(new TorusGeometry(1, 0.01, 12, 220), ringMaterial);
  const beads = [
    { mesh: new Mesh(new SphereGeometry(1, 24, 24), material(COLOR.gold, { metalness: 0.6 })), phase: 0, speed: 0.32 },
    { mesh: new Mesh(new SphereGeometry(1, 24, 24), material(COLOR.lime, { metalness: 0.4 })), phase: Math.PI, speed: 0.32 },
  ];
  group.add(ring, ...beads.map((bead) => bead.mesh));
  return { group, ring, beads };
}

export function mountDocencia(section) {
  const backCanvas = section.querySelector('[data-docencia-layer="back"]');
  const frontCanvas = section.querySelector('[data-docencia-layer="front"]');
  const card = section.querySelector('.docencia-pass');
  if (!backCanvas || !frontCanvas || !card) return;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  let layers;
  try {
    layers = { back: { canvas: backCanvas, renderer: createRenderer(backCanvas) }, front: { canvas: frontCanvas, renderer: createRenderer(frontCanvas) } };
  } catch { backCanvas.remove(); frontCanvas.remove(); return; }
  for (const layer of Object.values(layers)) layer.scene = createScene(layer.renderer);

  const camera = new PerspectiveCamera(FOV, 1, 0.1, 60);
  camera.position.set(0, 0, CAMERA_DISTANCE);

  const figures = FIGURES.map((spec, index) => {
    const mesh = new Mesh(GEOMETRY[spec.shape](), material(spec.color, MATERIAL_EXTRA[spec.shape]));
    if (spec.shape === 'halo') mesh.rotation.set(1.2, 0.25, 0.3);
    layers[spec.layer].scene.add(mesh);
    return { ...spec, mesh, phase: index * 1.37, base: new Vector3() };
  });

  const orbits = { back: createOrbit(false), front: createOrbit(true) };
  layers.back.scene.add(orbits.back.group);
  layers.front.scene.add(orbits.front.group);

  // Polvo de estrellas tenue, solo detrás.
  const dustGeometry = new BufferGeometry();
  const dust = new Points(dustGeometry, new PointsMaterial({ color: 0xcfe9f0, size: 0.035, transparent: true, opacity: 0.6, depthWrite: false }));
  layers.back.scene.add(dust);

  const state = { orbit: { rx: 1, ry: 1, cx: 0, cy: 0, bead: 0.1 }, k: 0.01 };
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  const clock = new Clock();
  let visible = true;
  let frame = 0;

  // Mide la tarjeta y coloca cada figura en coordenadas del mundo a la escala de la pantalla.
  function layout() {
    const box = section.getBoundingClientRect();
    const width = box.width; const height = box.height;
    if (!width || !height) return;
    for (const layer of Object.values(layers)) layer.renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    const rect = card.getBoundingClientRect();
    const k = (2 * CAMERA_DISTANCE * Math.tan((FOV / 2) * Math.PI / 180)) / height; // unidades por px en z=0
    const scale = Math.min(1, Math.max(0.62, rect.width / 440));
    const cx = rect.left - box.left + rect.width / 2;
    const cy = rect.top - box.top + rect.height / 2;
    const toWorld = (px, py, z) => {
      const depth = (CAMERA_DISTANCE - z) / CAMERA_DISTANCE;
      return new Vector3((px - width / 2) * k * depth, -(py - height / 2) * k * depth, z);
    };

    for (const fig of figures) {
      const px = cx + fig.anchor[0] * rect.width / 2 + fig.offset[0] * scale;
      const py = cy + fig.anchor[1] * rect.height / 2 + fig.offset[1] * scale;
      fig.base.copy(toWorld(px, py, fig.z));
      fig.mesh.position.copy(fig.base);
      fig.mesh.scale.setScalar(fig.size * scale * k * (CAMERA_DISTANCE - fig.z) / CAMERA_DISTANCE);
    }

    // Órbita: elipse un poco más ancha que la tarjeta; la mitad cercana cruza las esquinas inferiores.
    const center = toWorld(cx, cy, 0);
    const rx = rect.width * 0.8 * k;
    const ry = rect.height * 0.55 * k;
    for (const orbit of Object.values(orbits)) {
      orbit.group.position.copy(center);
      orbit.group.rotation.set(-0.38, 0, -0.1);
      orbit.ring.geometry.dispose();
      orbit.ring.geometry = new TorusGeometry(rx, 1.6 * k, 12, 240);
      orbit.ring.scale.set(1, ry / rx, 1);
      orbit.beads.forEach((bead) => bead.mesh.scale.setScalar(7 * scale * k));
    }
    Object.assign(state.orbit, { rx, ry });

    // Estrellas repartidas por todo el encabezado.
    const positions = [];
    const halfW = (width / 2) * k; const halfH = (height / 2) * k;
    for (let i = 0; i < 260; i += 1) positions.push((Math.random() * 2 - 1) * halfW * 1.1, (Math.random() * 2 - 1) * halfH * 1.1, -2 - Math.random() * 4);
    dustGeometry.setAttribute('position', new Float32BufferAttribute(positions, 3));

    // Muesca del pase alineada con la línea punteada.
    const divider = card.querySelector('.docencia-start');
    if (divider) card.style.setProperty('--notch-y', `${divider.offsetTop}px`);
  }

  const worldPos = new Vector3();
  function draw() {
    const t = clock.getElapsedTime();
    pointer.x += (pointer.tx - pointer.x) * 0.06;
    pointer.y += (pointer.ty - pointer.y) * 0.06;
    camera.position.set(pointer.x * 0.6, -pointer.y * 0.4, CAMERA_DISTANCE);
    camera.lookAt(0, 0, 0);

    for (const fig of figures) {
      fig.mesh.position.y = fig.base.y + Math.sin(t * fig.speed + fig.phase) * fig.mesh.scale.x * 0.18;
      if (fig.shape === 'halo') { fig.mesh.rotation.z = 0.3 + t * 0.25; continue; }
      fig.mesh.rotation.x = t * fig.speed * 0.5 + fig.phase;
      fig.mesh.rotation.y = t * fig.speed * 0.7;
    }

    // Las cuentas recorren la órbita; cada lienzo muestra solo las que están de su lado.
    for (const [name, orbit] of Object.entries(orbits)) {
      orbit.beads.forEach((bead) => {
        const angle = bead.phase + t * bead.speed;
        bead.mesh.position.set(Math.cos(angle) * state.orbit.rx, Math.sin(angle) * state.orbit.ry, 0);
        bead.mesh.getWorldPosition(worldPos);
        bead.mesh.visible = name === 'front' ? worldPos.z >= 0 : worldPos.z < 0;
      });
    }
    dust.rotation.z = t * 0.004;

    // La tarjeta se inclina con el mismo puntero que mueve la cámara.
    card.style.setProperty('--tilt-x', `${(-pointer.y * 5).toFixed(2)}deg`);
    card.style.setProperty('--tilt-y', `${(pointer.x * 7).toFixed(2)}deg`);
    card.style.setProperty('--sheen', `${(50 + pointer.x * 35).toFixed(1)}%`);

    for (const layer of Object.values(layers)) layer.renderer.render(layer.scene, camera);
  }

  function loop() {
    frame = 0;
    if (!visible || document.hidden || reduceMotion.matches) return;
    draw();
    frame = requestAnimationFrame(loop);
  }
  function start() { if (!frame) frame = requestAnimationFrame(loop); }
  function refresh() { layout(); draw(); }

  new ResizeObserver(refresh).observe(section);
  new ResizeObserver(refresh).observe(card);
  document.fonts?.ready.then(refresh);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) start(); }).observe(section);
  document.addEventListener('visibilitychange', start);
  reduceMotion.addEventListener('change', () => { refresh(); start(); });
  section.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    const box = section.getBoundingClientRect();
    pointer.tx = Math.max(-1, Math.min(1, ((event.clientX - box.left) / box.width - 0.5) * 2));
    pointer.ty = Math.max(-1, Math.min(1, ((event.clientY - box.top) / box.height - 0.5) * 2));
  });
  section.addEventListener('pointerleave', () => { pointer.tx = 0; pointer.ty = 0; });
  for (const layer of Object.values(layers)) {
    layer.canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); cancelAnimationFrame(frame); layer.canvas.hidden = true; });
  }

  refresh();
  section.classList.add('has-3d');
  start();
}
