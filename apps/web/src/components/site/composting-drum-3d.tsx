"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/**
 * MCH-01 — rotary composter, modelled only from the supplied footage and photo.
 *
 * The machine is one large horizontal cylinder that turns on a steel stand.
 * A trapdoor on the left end opens for loading hair and for emptying soil.
 * The green gear motor sits at the opposite end. The control box is on the
 * left side but faces the viewer, with green START and red STOP pushbuttons,
 * a contactor, terminal strip, wiring diagram and a plain metal rain hood.
 *
 * No chain drive, discharge box, curing module or sensor probes are modelled.
 */

export type CompostingDrum3DProps = {
  height?: number | string;
  className?: string;
  embed?: boolean;
  onPart?: (id: PartId) => void;
  onReady?: () => void;
};

export type DrumMode = "assembled" | "cutaway" | "parts" | "flow";
export type DrumCamera = "overview" | "drum" | "drive" | "top" | "flight";
export type PartId = "drum" | "door" | "drive" | "cabinet";

export type DrumApi = {
  setMode: (name: string) => boolean;
  focusPart: (id: string) => boolean;
  setCamera: (name: string) => boolean;
  play: () => boolean;
  pause: () => boolean;
};

declare global {
  interface Window {
    __drum?: DrumApi;
    __drumDebug?: { getState: () => Record<string, unknown> };
  }
}

type SceneOptions = {
  embedded: boolean;
  onPart?: (id: PartId) => void;
  onReady?: () => void;
};

type PartDef = {
  id: PartId;
  name: string;
  meta: string;
  desc: string;
  group: THREE.Group;
  base: THREE.Vector3;
  label: HTMLDivElement;
  anchor: THREE.Vector3;
};

type Vec3 = [number, number, number];

const TAU = Math.PI * 2;
const LIME = 0xd9f26b;

export default function CompostingDrum3D({
  height = "100%",
  className,
  embed = false,
  onPart,
  onReady,
}: CompostingDrum3DProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const handlers = useRef({ onPart, onReady });

  useEffect(() => {
    handlers.current = { onPart, onReady };
  }, [onPart, onReady]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let dispose: (() => void) | undefined;
    let cancelled = false;

    document.fonts.ready.then(() => {
      if (cancelled) return;
      dispose = initDrumScene(root, getComputedStyle(root).fontFamily, {
        embedded: embed,
        onPart: (id) => handlers.current.onPart?.(id),
        onReady: () => handlers.current.onReady?.(),
      });
    });

    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [embed]);

  return (
    <div
      ref={rootRef}
      className={["h2h-drum", embed && "embed", className].filter(Boolean).join(" ")}
      style={{ height }}
    >
      <style dangerouslySetInnerHTML={{ __html: STYLES }} />
      <div
        id="scene"
        role="img"
        aria-label="Interactive 3D model of the Hair2Harvest rotary composter: one large turning cylinder on a steel stand, with a trapdoor on the left end and a front-facing control box with START and STOP buttons."
      />
      <div className="vignette" />
      <header className="topbar debug-ui">
        <div className="identity">
          <div className="mark">
            <svg width="17" height="17" viewBox="0 0 20 20" fill="none">
              <circle cx="10" cy="10" r="6.5" stroke="currentColor" strokeWidth="1.5" />
              <path d="M10 3.5v13M3.5 10h13" stroke="currentColor" strokeWidth="1.1" />
            </svg>
          </div>
          <div>
            <strong>MCH-01 · Rotary composter</strong>
            <small>Direct drive · Nova Proper</small>
          </div>
        </div>
        <div className="status" id="status">
          <i />
          <span id="status-text">Drum rotating</span>
          <span>10 RPM</span>
        </div>
      </header>
      <div className="scene-heading debug-ui">
        Hair in · compost out <span className="index">NOVA PROPER · QCU</span>
      </div>
      <div className="coordinates debug-ui">MCH-01 — NOVA PROPER LINE</div>
      <div id="journey" className="debug-ui">
        <div className="journey-icon">
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
            <path d="M3 5h10v6H3zM6 2v3m4-3v3M5 11v3m6-3v3" stroke="currentColor" strokeLinejoin="round" />
          </svg>
        </div>
        <div>
          <strong id="journey-title">Load</strong>
          <small id="journey-detail">Open the trapdoor and add hair</small>
        </div>
        <div className="track">
          <i id="journey-progress" />
        </div>
      </div>
      <div id="labels" />
      <div id="tooltip" role="tooltip">
        <strong />
        <p />
      </div>
      <div className="controls debug-ui">
        <nav className="mode-bar" aria-label="Diagram mode">
          <button data-mode="assembled" aria-pressed="true">Assembled</button>
          <button data-mode="cutaway" aria-pressed="false">Cutaway</button>
          <button data-mode="parts" aria-pressed="false">Assemblies</button>
          <button data-mode="flow" aria-pressed="false">One batch</button>
        </nav>
        <nav className="camera-row" aria-label="Camera">
          <span className="caption">VIEW</span>
          <button data-camera="overview" aria-pressed="true">Overview</button>
          <button data-camera="drum" aria-pressed="false">Drum</button>
          <button data-camera="drive" aria-pressed="false">Drive</button>
          <button data-camera="top" aria-pressed="false">Top</button>
          <button data-camera="flight" aria-pressed="false">Flight</button>
          <span className="divider" />
          <button id="play" aria-label="Pause the animation" aria-pressed="false">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
              <rect x="2" y="1" width="2.5" height="10" rx=".5" />
              <rect x="7.5" y="1" width="2.5" height="10" rx=".5" />
            </svg>
          </button>
        </nav>
      </div>
      <footer className="footer">
        <a className="wordmark" href="/system" target="_blank" rel="noopener">
          hair2harvest.ph · <span>system spec</span>
        </a>
        <span className="footer-center debug-ui">LOCAL START / STOP HARDWARE</span>
        <span className="hint debug-ui">Rotate. Zoom. Inspect a part.</span>
      </footer>
      <div id="loading">
        <i />
        <span>Starting the drum</span>
      </div>
      <div id="error" role="alert">
        <strong>The 3D model could not start</strong>
        <p>Check that WebGL is turned on in your browser.</p>
        <button onClick={() => location.reload()}>Try again</button>
      </div>
    </div>
  );
}

function initDrumScene(
  root: HTMLElement,
  fontFamily: string,
  options: SceneOptions,
): () => void {
  const cleanups: Array<() => void> = [];
  const listen = (target: EventTarget, type: string, handler: (event: never) => void) => {
    const fn = handler as unknown as EventListener;
    target.addEventListener(type, fn);
    cleanups.push(() => target.removeEventListener(type, fn));
  };
  function $<T extends HTMLElement = HTMLElement>(id: string): T {
    const el = root.querySelector<T>(`#${id}`);
    if (!el) throw new Error(`Scene markup is missing #${id}`);
    return el;
  }
  function showError(message?: string) {
    $("loading").classList.add("done");
    $("error").style.display = "block";
    if (message) $("error").querySelector("p")!.textContent = message;
  }

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
  } catch {
    showError("WebGL could not start on this device.");
    return () => {};
  }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  $("scene").appendChild(renderer.domElement);
  cleanups.push(() => renderer.domElement.remove());

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0f130b);
  scene.fog = new THREE.Fog(0x0f130b, 34, 78);

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 200);
  camera.position.set(11, 8, 17);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.enablePan = false;
  controls.minDistance = 8;
  controls.maxDistance = 58;
  controls.target.set(0, 3.3, 0);
  cleanups.push(() => controls.dispose());

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  cleanups.push(() => envRT.dispose());
  cleanups.push(() => pmrem.dispose());

  scene.add(new THREE.HemisphereLight(0xe8f0d8, 0x1a1f12, 1.25));
  const key = new THREE.DirectionalLight(0xffffff, 2.1);
  key.position.set(7, 12, 10);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 45;
  key.shadow.camera.left = -12;
  key.shadow.camera.right = 12;
  key.shadow.camera.top = 12;
  key.shadow.camera.bottom = -12;
  scene.add(key);
  const rim = new THREE.PointLight(LIME, 16, 26, 2);
  rim.position.set(-5, 6, -8);
  scene.add(rim);

  const mat = (color: number, metalness = 0.1, roughness = 0.5, extra: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
  const M = {
    drum: mat(0xe8e6d9, 0.32, 0.56),
    drumEdge: mat(0xb9b7a8, 0.6, 0.38),
    steel: mat(0x31373c, 0.78, 0.34),
    dark: mat(0x151a1e, 0.4, 0.45),
    chrome: mat(0xc3cad0, 0.9, 0.2),
    green: mat(0x82b84c, 0.18, 0.42),
    rust: mat(0xa4482c, 0.24, 0.7),
    ivory: mat(0xe0ded4, 0.2, 0.62),
    lime: mat(LIME, 0.25, 0.35, { emissive: LIME, emissiveIntensity: 0.8 }),
    glass: mat(0x9fc7d8, 0.15, 0.18, { transparent: true, opacity: 0.42, depthWrite: false }),
    compost: mat(0x3a2d1e, 0.02, 0.98),
    compostLight: mat(0x58452e, 0.02, 0.98),
  };

  const geometries = new Map<string, THREE.BufferGeometry>();
  const boxGeo = (w: number, h: number, d: number, r = 0.03) => {
    const k = `b${w},${h},${d},${r}`;
    if (!geometries.has(k)) {
      geometries.set(k, r ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 3, h / 3, d / 3)) : new THREE.BoxGeometry(w, h, d));
    }
    return geometries.get(k)!;
  };
  function box(parent: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, r = 0.03) {
    const o = new THREE.Mesh(boxGeo(w, h, d, r), m);
    o.position.set(x, y, z);
    o.castShadow = true;
    o.receiveShadow = true;
    parent.add(o);
    return o;
  }
  function cyl(parent: THREE.Object3D, rt: number, rb: number, h: number, x: number, y: number, z: number, m: THREE.Material, seg = 24, axis: "x" | "y" | "z" = "y") {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
    o.position.set(x, y, z);
    if (axis === "x") o.rotation.z = Math.PI / 2;
    if (axis === "z") o.rotation.x = Math.PI / 2;
    o.castShadow = true;
    parent.add(o);
    return o;
  }
  function ring(parent: THREE.Object3D, radius: number, tube: number, x: number, y: number, z: number, m: THREE.Material, axis: "x" | "y" | "z" = "x") {
    const o = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, 40), m);
    o.position.set(x, y, z);
    if (axis === "x") o.rotation.y = Math.PI / 2;
    if (axis === "y") o.rotation.x = Math.PI / 2;
    o.castShadow = true;
    parent.add(o);
    return o;
  }
  function ball(parent: THREE.Object3D, radius: number, x: number, y: number, z: number, m: THREE.Material) {
    const o = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 8), m);
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  }
  function tube(parent: THREE.Object3D, pts: Vec3[], radius: number, m: THREE.Material) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, "catmullrom", 0.2);
    const o = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(24, pts.length * 8), radius, 8), m);
    o.castShadow = true;
    parent.add(o);
    return o;
  }
  function latheX(parent: THREE.Object3D, profile: Array<[number, number]>, m: THREE.Material, segments = 48) {
    const pts = profile.map(([axial, radius]) => new THREE.Vector2(radius, axial));
    const o = new THREE.Mesh(new THREE.LatheGeometry(pts, segments), m);
    o.rotation.z = -Math.PI / 2;
    o.castShadow = true;
    o.receiveShadow = true;
    parent.add(o);
    return o;
  }
  function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d")!;
    draw(ctx, w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return { texture: t, ctx, canvas: c };
  }
  function print(ctx: CanvasRenderingContext2D, txt: string, x: number, y: number, size = 20, color = "#f4f1ea", weight = 500) {
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px ${fontFamily}`;
    ctx.fillText(txt, x, y);
  }
  function screen(parent: THREE.Object3D, w: number, h: number, x: number, y: number, z: number, tex: THREE.Texture) {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  }

  const machine = new THREE.Group();
  scene.add(machine);

  // ------------------------------------------------------------ steel stand
  const DRUM_Y = 4.5;
  const DRUM_R = 2.9;
  const DRUM_L = 6.0;
  const FRAME_Z = 1.75;   // stand is much smaller than the drum
  const FRAME_X = 2.35;
  const RAIL_Y = DRUM_Y - 0.22;
  const FLOOR_Y = 0.18;
  const TUBE = 0.26;

  const stand = new THREE.Group();
  machine.add(stand);
  for (const y of [FLOOR_Y, RAIL_Y]) {
    for (const z of [-FRAME_Z, FRAME_Z]) {
      box(stand,FRAME_X * 2, TUBE, TUBE, 0, y, z, M.steel, 0.015);
    }
  }
  for (const x of [-FRAME_X, 0, FRAME_X]) {
    box(stand,TUBE, TUBE, FRAME_Z * 2, x, FLOOR_Y, 0, M.steel, 0.015);
    box(stand,TUBE, TUBE, FRAME_Z * 1.05, x, RAIL_Y, 0, M.steel, 0.015);
    for (const z of [-FRAME_Z, FRAME_Z]) {
      const topZ = z * 0.52;
      const bottomZ = z * 1.3;
      const h = RAIL_Y - FLOOR_Y;
      const dz = bottomZ - topZ;
      const len = Math.hypot(h, dz);
      const leg = box(stand,TUBE, len, TUBE, x, (FLOOR_Y + RAIL_Y) / 2, (topZ + bottomZ) / 2, M.steel, 0.015);
      leg.rotation.x = -Math.atan2(dz, h);
      const brace = box(stand,TUBE, len * 0.62, TUBE, x, FLOOR_Y + h * 0.42, (topZ + bottomZ) / 2, M.steel, 0.012);
      brace.rotation.x = Math.atan2(dz, h) * 0.5;
    }
  }
  for (const x of [-1.75, 1.75]) {
    box(stand,0.82, 0.12, 0.95, x, RAIL_Y + 0.06, 0, M.steel, 0.025);
    box(stand,0.66, 0.36, 0.66, x, RAIL_Y + 0.3, 0, M.ivory, 0.1);
    cyl(stand,0.24, 0.24, 0.7, x, RAIL_Y + 0.4, 0, M.dark, 20, "x");
  }

  const badgeTex = canvasTexture(420, 92, (c, w, h) => {
    c.fillStyle = "#1b1f22";
    c.fillRect(0, 0, w, h);
    print(c, "DA BSWM", 22, 60, 38, "#e8e6d9", 700);
    print(c, "HAIR TO COMPOST", 205, 58, 19, "#9cae91", 500);
  });
  screen(stand,2.5, 0.55, 0.4, RAIL_Y + 0.28, FRAME_Z + 0.05, badgeTex.texture);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(48, 32),
    new THREE.ShadowMaterial({ opacity: 0.26 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.02;
  floor.receiveShadow = true;
  scene.add(floor);

  // -------------------------------------------------- the rotating cylinder
  const drumGroup = new THREE.Group();
  drumGroup.position.set(0, DRUM_Y, 0);
  machine.add(drumGroup);

  const shellMat = M.drum.clone() as THREE.MeshStandardMaterial;
  shellMat.transparent = true;
  shellMat.opacity = 1;
  const cutPlaneY = new THREE.Plane(new THREE.Vector3(0, -1, 0), 20);
  const cutPlaneZ = new THREE.Plane(new THREE.Vector3(0, 0, -1), 20);
  shellMat.clippingPlanes = [cutPlaneY, cutPlaneZ];
  shellMat.clipIntersection = true;

  const shell = latheX(
    drumGroup,
    [
      [-DRUM_L / 2, 0.2], [-DRUM_L / 2 + 0.2, 0.9], [-DRUM_L / 2 + 0.55, 1.7],
      [-DRUM_L / 2 + 1.0, 2.4], [-DRUM_L / 2 + 1.55, DRUM_R],
      [DRUM_L / 2 - 1.55, DRUM_R], [DRUM_L / 2 - 1.0, 2.4],
      [DRUM_L / 2 - 0.55, 1.7], [DRUM_L / 2 - 0.2, 0.9], [DRUM_L / 2, 0.2],
    ],
    shellMat,
    56,
  );
  shell.name = "drum-shell";

  for (const x of [-DRUM_L / 2 + 0.9, -DRUM_L / 2 + 1.5, DRUM_L / 2 - 1.5, DRUM_L / 2 - 0.9]) {
    const r = Math.abs(x) > DRUM_L / 2 - 1.1 ? DRUM_R * 0.9 : DRUM_R;
    ring(drumGroup, r + 0.02, 0.06, x, 0, 0, M.drumEdge, "x");
  }

  // loose soil mound, kept well inside the straight part of the shell
  const bed = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), M.compost);
  bed.scale.set((DRUM_L - 3.5) / 2, 0.72, DRUM_R * 0.68);
  bed.position.y = -1.52;
  bed.receiveShadow = true;
  drumGroup.add(bed);

  const clumpGeo = new THREE.IcosahedronGeometry(0.16, 0);
  const soilDummy = new THREE.Object3D();
  for (const [material, count, seed] of [
    [M.compost, 70, 0],
    [M.compostLight, 46, 37],
  ] as const) {
    const clumps = new THREE.InstancedMesh(clumpGeo, material, count);
    for (let i = 0; i < count; i++) {
      const k = i + seed;
      const a = ((k * 9301 + 49297) % 233280) / 233280;
      const b = ((k * 4523 + 1237) % 65536) / 65536;
      const c = ((k * 7919 + 104729) % 131072) / 131072;
      soilDummy.position.set(
        (b - 0.5) * (DRUM_L - 3.9),
        -1.18 + a * 0.68,
        (c - 0.5) * (DRUM_R * 1.22),
      );
      soilDummy.rotation.set(a * TAU, b * TAU, c * TAU);
      soilDummy.scale.setScalar(0.4 + a * 0.85);
      soilDummy.updateMatrix();
      clumps.setMatrixAt(i, soilDummy.matrix);
    }
    clumps.instanceMatrix.needsUpdate = true;
    drumGroup.add(clumps);
  }

  // ------------------------------------------------------- left-end trapdoor
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-DRUM_L / 2 + 0.55, -0.42, 0.34);
  drumGroup.add(doorPivot);
  const doorPlate = new THREE.Group();
  doorPlate.position.y = -0.58;
  doorPivot.add(doorPlate);
  cyl(doorPlate, 0.62, 0.62, 0.1, 0, 0, 0, M.dark, 36, "x");
  ring(doorPlate, 0.56, 0.045, 0.07, 0, 0, M.chrome, "x");
  const grate = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.028, 0.028, 0.02, 6), M.chrome, 37);
  const dummy = new THREE.Object3D();
  let gi = 0;
  for (let row = -3; row <= 3; row++) {
    for (let col = -3; col <= 3; col++) {
      const y = row * 0.17;
      const z = col * 0.17;
      if (y * y + z * z > 0.45 * 0.45 || gi >= 37) continue;
      dummy.position.set(0.09, y, z);
      dummy.rotation.set(0, 0, Math.PI / 2);
      dummy.updateMatrix();
      grate.setMatrixAt(gi++, dummy.matrix);
    }
  }
  grate.count = gi;
  grate.instanceMatrix.needsUpdate = true;
  doorPlate.add(grate);
  cyl(doorPivot, 0.07, 0.07, 1.3, 0, 0, 0, M.chrome, 12, "z");
  const doorCard = canvasTexture(300, 180, (c, w, h) => {
    c.fillStyle = "#f4f1ea";
    c.fillRect(0, 0, w, h);
    c.strokeStyle = "#47552a";
    c.lineWidth = 6;
    c.strokeRect(8, 8, w - 16, h - 16);
    print(c, "OPEN", 24, 60, 30, "#242a12", 700);
    print(c, "LOAD / EMPTY", 24, 100, 17, "#47552a", 600);
    c.fillStyle = "#d9f26b";
    c.fillRect(24, 130, 130, 10);
  });
  const doorScreen = screen(doorPivot, 0.55, 0.33, 0.12, 0.36, 0, doorCard.texture);
  doorScreen.rotation.y = Math.PI / 2;

  // -------------------------------------------- green direct-drive motor
  const driveGroup = new THREE.Group();
  machine.add(driveGroup);
  const DRIVE_X = DRUM_L / 2 + 0.42;
  for (const z of [-0.6, 0.6]) {
    box(driveGroup, 1.7, 0.12, 0.16, DRIVE_X + 0.7, RAIL_Y + 0.06, z, M.steel, 0.02);
    box(driveGroup, 0.14, DRUM_Y - RAIL_Y + 0.35, 0.14, DRIVE_X + 1.35, (DRUM_Y + RAIL_Y) / 2, z, M.steel, 0.015);
  }
  box(driveGroup, 1.6, 0.1, 1.4, DRIVE_X + 0.75, DRUM_Y - 0.68, 0, M.steel, 0.02);
  cyl(driveGroup, 0.55, 0.55, 0.4, DRIVE_X + 0.25, DRUM_Y, 0, M.green, 28, "x");
  cyl(driveGroup, 0.45, 0.45, 1.0, DRIVE_X + 0.9, DRUM_Y, 0, M.green, 24, "x");
  box(driveGroup, 0.1, 0.92, 0.92, DRIVE_X + 1.42, DRUM_Y, 0, M.dark, 0.03);
  for (let i = 0; i < 7; i++) {
    box(driveGroup, 0.05, 0.86, 0.86, DRIVE_X + 0.55 + i * 0.12, DRUM_Y, 0, M.green, 0.008);
  }
  ring(driveGroup, 0.57, 0.05, DRIVE_X + 0.05, DRUM_Y, 0, M.dark, "x");
  const motorSpin = new THREE.Group();
  motorSpin.position.set(DRIVE_X, DRUM_Y, 0);
  driveGroup.add(motorSpin);
  cyl(motorSpin, 0.21, 0.21, 0.3, 0, 0, 0, M.chrome, 20, "x");
  cyl(motorSpin, 0.28, 0.28, 0.09, 0.14, 0, 0, M.dark, 20, "x");

  // -------------------------------------- control box: left side, facing front
  const cabinet = new THREE.Group();
  cabinet.position.set(-FRAME_X - 1.7, 0, 2.1);   // its own foundation, apart from the drum stand
  machine.add(cabinet);
  // separate low steel plinth under the control box
  box(cabinet, 2.05, 0.16, 1.8, 0, 0.08, 0, M.steel, 0.02);
  box(cabinet, 1.75, 2.55, 1.5, 0, 1.46, 0, M.ivory, 0.1);
  box(cabinet, 1.9, 0.14, 1.62, 0, 2.8, 0, M.steel, 0.05);

  // plain metal rain hood — no bottle, no red trim
  const hood = box(cabinet, 2.05, 0.12, 1.85, 0, 3.02, 0, M.steel, 0.02);
  hood.rotation.x = -0.14;
  box(cabinet, 0.08, 0.34, 1.85, -1.0, 2.86, 0, M.steel, 0.01);
  box(cabinet, 0.08, 0.34, 1.85, 1.0, 2.86, 0, M.steel, 0.01);

  box(cabinet, 0.62, 0.75, 0.26, -0.38, 1.72, 0.38, M.dark, 0.03);
  box(cabinet, 0.5, 0.5, 0.04, -0.38, 1.72, 0.53, M.steel, 0.02);
  for (const z of [-0.16, 0, 0.16]) {
    box(cabinet, 0.34, 0.08, 0.07, 0.5, 1.6 + z, 0.4, M.ivory, 0.01);
  }
  tube(cabinet, [[-0.38, 2.06, 0.55], [-0.15, 2.28, 0.57], [0.5, 2.05, 0.5], [0.5, 1.62, 0.45]], 0.025, M.chrome);
  tube(cabinet, [[-0.38, 1.38, 0.55], [-0.1, 1.12, 0.58], [0.5, 1.46, 0.5], [0.5, 1.55, 0.45]], 0.025, M.chrome);
  const wiringTex = canvasTexture(420, 300, (c, w, h) => {
    c.fillStyle = "#f4f1ea";
    c.fillRect(0, 0, w, h);
    print(c, "MCH-01 WIRING", 18, 34, 22, "#242a12", 650);
    print(c, "START · STOP", 18, 62, 13, "#6b7350", 500);
    c.strokeStyle = "#47552a";
    c.lineWidth = 3;
    c.strokeRect(28, 86, 110, 46);
    c.strokeRect(170, 86, 110, 46);
    c.strokeRect(312, 86, 80, 46);
    print(c, "START", 48, 116, 16, "#242a12", 600);
    print(c, "STOP", 194, 116, 16, "#242a12", 600);
    print(c, "CONTACTOR", 316, 116, 12, "#242a12", 600);
    c.beginPath();
    c.moveTo(83, 132); c.lineTo(83, 190); c.lineTo(225, 190); c.lineTo(225, 132);
    c.moveTo(352, 132); c.lineTo(352, 190); c.lineTo(225, 190);
    c.stroke();
    print(c, "12 V PSU · MOTOR DRIVER", 28, 238, 15, "#47552a", 600);
  });
  screen(cabinet, 1.05, 0.75, 0.02, 0.92, -0.68, wiringTex.texture);

  const door = new THREE.Group();
  door.position.set(-0.87, 1.42, 0.76);
  door.rotation.y = -1.12;
  cabinet.add(door);
  box(door, 1.74, 2.55, 0.09, 0.87, 0, 0, M.ivory, 0.08);
  box(door, 1.58, 2.39, 0.02, 0.87, 0, 0.055, M.drumEdge, 0.03);
  cyl(door, 0.14, 0.14, 0.1, 0.48, 0.42, 0.12, M.green, 20, "z");
  cyl(door, 0.14, 0.14, 0.1, 1.26, 0.42, 0.12, M.rust, 20, "z");
  ring(door, 0.19, 0.025, 0.48, 0.42, 0.13, M.chrome, "z");
  ring(door, 0.19, 0.025, 1.26, 0.42, 0.13, M.chrome, "z");
  const buttonTex = canvasTexture(512, 120, (c, w, h) => {
    c.fillStyle = "#e0ded4";
    c.fillRect(0, 0, w, h);
    print(c, "START", 48, 74, 30, "#242a12", 700);
    print(c, "STOP", 332, 74, 30, "#242a12", 700);
  });
  screen(door, 1.58, 0.37, 0.87, -0.08, 0.07, buttonTex.texture);

  // ----------------------------------------------------------------- parts
  const partDefs: Array<Omit<PartDef, "base" | "label" | "anchor">> = [
    {
      id: "drum", name: "Rotary drum", meta: "Large cylinder · turns slowly",
      desc: "The whole drum rotates on the steel stand. Hair goes in and finished soil comes out through the trapdoor.",
      group: drumGroup,
    },
    {
      id: "door", name: "Trapdoor", meta: "Left end · load / empty",
      desc: "Open the trapdoor to add hair and dry leaves, or to remove finished compost.",
      group: doorPivot,
    },
    {
      id: "drive", name: "Gear motor", meta: "Green · direct drive",
      desc: "The motor turns the drum directly from the opposite end. No chain is used.",
      group: driveGroup,
    },
    {
      id: "cabinet", name: "Control box", meta: "Green START · red STOP",
      desc: "Local START and STOP buttons, contactor and wiring diagram. The box sits on the left side but faces front.",
      group: cabinet,
    },
  ];
  const anchors: Record<PartId, Vec3> = {
    drum: [-0.9, DRUM_Y + DRUM_R, 0],
    door: [-DRUM_L / 2 + 0.6, DRUM_Y - 0.5, 0.5],
    drive: [DRIVE_X + 0.5, DRUM_Y + 0.4, 0],
    cabinet: [-FRAME_X - 1.7, 3.0, 2.4],
  };
  const spreadTargets: Record<PartId, Vec3> = {
    drum: [0, 0.45, 0],
    door: [-0.6, -0.15, 0.7],
    drive: [1.0, 0, 0],
    cabinet: [-0.8, 0, 0.5],
  };
  const parts: PartDef[] = partDefs.map((def) => {
    const label = document.createElement("div");
    label.className = "part-label";
    label.innerHTML = `<div class="stem"></div><div class="label-card"><div class="label-title">${def.name}</div><div class="label-meta">${def.meta}</div></div>`;
    $("labels").appendChild(label);
    cleanups.push(() => label.remove());
    def.group.traverse((o) => { o.userData.part = def.id; });
    return { ...def, base: def.group.position.clone(), label, anchor: new THREE.Vector3(...anchors[def.id]) };
  });

  // ------------------------------------------------------------- interaction
  let mode: DrumMode = "assembled";
  let cameraMode: DrumCamera = "overview";
  let playing = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let simTime = 0;
  let spread = 0;
  let cutAmount = 0;
  let selected: PartId = "drum";
  let hovered: PartId | null = null;
  let visible = true;
  let contextLost = false;
  let lastDraw = -1;
  let cameraAnimating = true;
  let flightTime = 0;
  let sized = false;
  let readySent = false;
  let baseDistance = 26;

  const viewDirection = new THREE.Vector3(9.5, 7.2, 16).normalize();
  const desiredPosition = new THREE.Vector3();
  const desiredTarget = new THREE.Vector3(0, 3.3, 0);

  function layoutCamera() {
    if (!root.clientWidth || !root.clientHeight) return;
    const first = !sized;
    sized = true;
    renderer.setSize(root.clientWidth, root.clientHeight);
    camera.aspect = root.clientWidth / root.clientHeight;
    const mobile = root.clientWidth <= 900;
    camera.setViewOffset(
      root.clientWidth, root.clientHeight,
      mobile || !options.embedded ? 0 : -root.clientWidth * 0.2,
      mobile || options.embedded ? 0 : root.clientHeight * 0.02,
      root.clientWidth, root.clientHeight,
    );
    const aspect = camera.aspect;
    const availableWidth = mobile ? 0.9 : Math.min(0.6, aspect > 2 ? 0.55 : 0.6);
    const hFit = 19.0 / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * aspect * availableWidth);
    const vFit = 14.5 / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (options.embedded ? 0.85 : 0.78));
    baseDistance = Math.max(hFit, vFit) * (options.embedded ? (mobile ? 0.9 : 0.7) : mobile ? 0.82 : 0.76);
    controls.maxDistance = Math.max(58, baseDistance * 1.6);
    camera.updateProjectionMatrix();
    setCameraGoal();
    cameraAnimating = true;
    if (first) {
      camera.position.copy(desiredPosition);
      controls.target.copy(desiredTarget);
      controls.update();
      cameraAnimating = false;
    }
  }

  function setCameraGoal() {
    const expand = mode === "parts" ? 1.16 : 1;
    if (cameraMode === "drum") {
      desiredTarget.set(0, DRUM_Y, 0);
      desiredPosition.copy(desiredTarget).addScaledVector(viewDirection, root.clientWidth <= 900 ? 9 : 12);
    } else if (cameraMode === "drive") {
      desiredTarget.set(DRIVE_X + 0.2, DRUM_Y, 0);
      desiredPosition.copy(desiredTarget).addScaledVector(viewDirection, root.clientWidth <= 900 ? 8 : 10);
    } else {
      desiredTarget.set(0, 3.3, 0);
      const distance = baseDistance * expand;
      if (cameraMode === "top") {
        desiredPosition.set(0.01, distance * 0.95, 0.9).add(desiredTarget);
      } else {
        desiredPosition.copy(viewDirection).multiplyScalar(distance).add(desiredTarget);
      }
    }
  }

  function syncButtons() {
    root.querySelectorAll<HTMLElement>("[data-mode]").forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
    root.querySelectorAll<HTMLElement>("[data-camera]").forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.camera === cameraMode)));
    $("journey").classList.toggle("visible", mode === "flow");
  }

  const modeAliases: Record<string, DrumMode> = {
    Assembled: "assembled", Cutaway: "cutaway", Assemblies: "parts", "One batch": "flow",
    assembled: "assembled", cutaway: "cutaway", parts: "parts", flow: "flow",
  };
  const cameraAliases: Record<string, DrumCamera> = {
    Overview: "overview", Drum: "drum", Drive: "drive", Top: "top", Flight: "flight",
    overview: "overview", drum: "drum", drive: "drive", motor: "drive", top: "top", flight: "flight",
  };

  function setMode(name: string) {
    if (!Object.hasOwn(modeAliases, name)) return false;
    mode = modeAliases[name];
    if (mode === "flow") {
      simTime = 0;
      lastDraw = -1;
      play();
      cameraMode = "overview";
    }
    setCameraGoal();
    cameraAnimating = true;
    syncButtons();
    return true;
  }
  function focusPart(id: string) {
    const part = parts.find((p) => p.id === id);
    if (!part) return false;
    selected = id as PartId;
    if (mode === "flow") mode = "assembled";
    cameraMode = id === "drive" || id === "cabinet" ? "drive" : "drum";
    setCameraGoal();
    cameraAnimating = true;
    syncButtons();
    return true;
  }
  function setCamera(name: string) {
    if (!Object.hasOwn(cameraAliases, name)) return false;
    cameraMode = cameraAliases[name];
    if (mode === "flow") mode = "assembled";
    flightTime = 0;
    setCameraGoal();
    cameraAnimating = true;
    syncButtons();
    return true;
  }
  function play() {
    playing = true;
    syncPlayback();
    return true;
  }
  function pause() {
    playing = false;
    syncPlayback();
    return true;
  }
  function syncPlayback() {
    const b = $("play");
    b.setAttribute("aria-label", playing ? "Pause the animation" : "Resume the animation");
    b.setAttribute("aria-pressed", String(!playing));
  }
  syncPlayback();
  syncButtons();

  root.querySelectorAll<HTMLElement>("[data-mode]").forEach((b) =>
    listen(b, "click", () => setMode(b.dataset.mode ?? "")));
  root.querySelectorAll<HTMLElement>("[data-camera]").forEach((b) =>
    listen(b, "click", () => setCamera(b.dataset.camera ?? "")));
  listen($("play"), "click", () => (playing ? pause() : play()));

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const tooltip = $("tooltip");
  const pickTargets: THREE.Object3D[] = [];
  parts.forEach((p) => p.group.traverse((o) => { if (o instanceof THREE.Mesh) pickTargets.push(o); }));
  function pick(event: PointerEvent): PartDef | null {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(pickTargets, false);
    if (!hits.length) return null;
    const id = hits[0].object.userData.part as PartId | undefined;
    return parts.find((p) => p.id === id) ?? null;
  }
  listen(renderer.domElement, "pointermove", (event: PointerEvent) => {
    const part = pick(event);
    hovered = part?.id ?? null;
    if (part) {
      const rect = renderer.domElement.getBoundingClientRect();
      tooltip.style.display = "block";
      tooltip.style.left = `${event.clientX - rect.left + 14}px`;
      tooltip.style.top = `${event.clientY - rect.top + 14}px`;
      tooltip.querySelector("strong")!.textContent = part.name;
      tooltip.querySelector("p")!.textContent = part.meta;
    } else {
      tooltip.style.display = "none";
    }
  });
  listen(renderer.domElement, "pointerleave", () => { tooltip.style.display = "none"; hovered = null; });
  listen(renderer.domElement, "click", (event: PointerEvent) => {
    const part = pick(event);
    if (part) {
      focusPart(part.id);
      options.onPart?.(part.id);
    }
  });

  const resizeObserver = new ResizeObserver(layoutCamera);
  resizeObserver.observe(root);
  cleanups.push(() => resizeObserver.disconnect());
  const visibilityObserver = new IntersectionObserver((entries) => { visible = entries[0]?.isIntersecting ?? true; });
  visibilityObserver.observe(root);
  cleanups.push(() => visibilityObserver.disconnect());
  listen(renderer.domElement, "webglcontextlost", (() => { contextLost = true; }) as never);
  listen(renderer.domElement, "webglcontextrestored", (() => { contextLost = false; }) as never);

  const api: DrumApi = { setMode, focusPart, setCamera, play, pause };
  window.__drum = api;
  cleanups.push(() => { if (window.__drum === api) delete window.__drum; });
  Object.defineProperty(window, "__drumDebug", {
    configurable: true,
    value: { getState: () => ({ mode, cameraMode, playing, selected, hovered, time: simTime }) },
  });
  cleanups.push(() => { delete window.__drumDebug; });

  const journeySteps: Array<[string, string]> = [
    ["Load", "Open the trapdoor and add hair"],
    ["Rotate", "The drum turns slowly"],
    ["Empty", "Open the trapdoor and remove soil"],
  ];
  let prevJourney = -1;

  const clock = new THREE.Clock();
  let raf = 0;
  function tick() {
    raf = requestAnimationFrame(tick);
    if (!visible || contextLost) return;
    const delta = Math.min(clock.getDelta(), 0.05);
    if (playing) simTime += delta;
    const t = simTime;
    const smooth = 1 - Math.pow(0.001, delta);
    const phase = (t / 18) % 1;

    spread = THREE.MathUtils.lerp(spread, mode === "parts" ? 1 : 0, smooth);
    cutAmount = THREE.MathUtils.lerp(cutAmount, mode === "cutaway" ? 1 : 0, smooth);
    cutPlaneY.constant = 20 - cutAmount * (20 - (DRUM_Y + 0.05));
    cutPlaneZ.constant = 20 - cutAmount * (20 - 0.2);
    shellMat.opacity = 1 - cutAmount * 0.55;

    parts.forEach((p) => {
      const target = spreadTargets[p.id];
      p.group.position.set(
        p.base.x + target[0] * spread,
        p.base.y + target[1] * spread,
        p.base.z + target[2] * spread,
      );
    });

    const turn = t * 0.42;
    drumGroup.rotation.x = turn;
    motorSpin.rotation.x = turn;
    doorPivot.rotation.z = THREE.MathUtils.lerp(
      doorPivot.rotation.z,
      mode === "flow" && phase < 0.32 ? -0.85 : 0,
      smooth,
    );

    lastDraw = t;

    if (mode === "flow") {
      const step = Math.min(2, Math.floor(phase * 3));
      if (step !== prevJourney) {
        $("journey-title").textContent = journeySteps[step][0];
        $("journey-detail").textContent = journeySteps[step][1];
        prevJourney = step;
      }
      $("journey-progress").style.width = phase * 100 + "%";
    } else if (cameraMode === "flight" && playing) {
      const a = flightTime * 0.12;
      flightTime += delta;
      desiredTarget.set(0, 2.8, 0);
      desiredPosition
        .set(Math.sin(a + 0.55) * baseDistance * 0.82, baseDistance * 0.48, Math.cos(a + 0.55) * baseDistance * 0.82)
        .add(desiredTarget);
      cameraAnimating = true;
    }

    if (cameraAnimating) {
      camera.position.lerp(desiredPosition, smooth);
      controls.target.lerp(desiredTarget, smooth);
      if (camera.position.distanceTo(desiredPosition) < 0.02) cameraAnimating = false;
    }
    controls.update();

    parts.forEach((p) => {
      const v = p.anchor.clone();
      v.y += (p.id === "drum" ? DRUM_R + 0.45 : p.id === "cabinet" ? 2.8 : p.id === "drive" ? 0.5 : 0.6);
      v.applyMatrix4(p.group.matrixWorld);
      v.project(camera);
      const x = (v.x * 0.5 + 0.5) * root.clientWidth;
      const y = (-v.y * 0.5 + 0.5) * root.clientHeight;
      p.label.style.transform = `translate(${x}px, ${y}px)`;
      p.label.style.opacity = v.z > 1 || v.z < -1 ? "0" : p.id === selected || p.id === hovered ? "1" : "0.55";
    });

    renderer.render(scene, camera);
    if (!readySent) {
      readySent = true;
      $("loading").classList.add("done");
      options.onReady?.();
    }
  }
  layoutCamera();
  tick();

  return () => {
    cancelAnimationFrame(raf);
    for (const fn of cleanups.reverse()) fn();
    controls.dispose();
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        const m = o.material;
        if (Array.isArray(m)) m.forEach((x) => x.dispose());
        else m.dispose();
      }
    });
    envRT.dispose();
    renderer.dispose();
  };
}

const STYLES = String.raw`
.h2h-drum{position:relative;width:100%;overflow:hidden;background:#0f130b;color:#f4f1ea;font-family:var(--font-sans,"Poppins",sans-serif)}
.h2h-drum #scene{position:absolute;inset:0}
.h2h-drum canvas{display:block;width:100%;height:100%;touch-action:none}
.h2h-drum .vignette{position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at 50% 40%,transparent 45%,rgba(5,8,3,.55) 100%)}
.h2h-drum .debug-ui{position:absolute;z-index:3}
.h2h-drum .topbar{top:0;left:0;right:0;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px;background:linear-gradient(180deg,rgba(9,12,5,.88),transparent)}
.h2h-drum .identity{display:flex;align-items:center;gap:10px}
.h2h-drum .mark{display:grid;place-items:center;width:30px;height:30px;border:1px solid rgba(217,242,107,.45);border-radius:3px;color:#d9f26b}
.h2h-drum .identity strong{display:block;font-size:.8125rem;letter-spacing:.02em}
.h2h-drum .identity small{display:block;font-size:.625rem;color:rgba(244,241,234,.55);text-transform:uppercase;letter-spacing:.14em}
.h2h-drum .status{display:flex;align-items:center;gap:8px;font-size:.625rem;text-transform:uppercase;letter-spacing:.16em;color:rgba(244,241,234,.66)}
.h2h-drum .status i{width:6px;height:6px;border-radius:50%;background:#d9f26b;box-shadow:0 0 10px #d9f26b}
.h2h-drum .scene-heading{top:64px;left:18px;font-family:var(--font-display,"Montserrat",sans-serif);font-size:clamp(1rem,2.2vw,1.6rem);font-weight:600}
.h2h-drum .scene-heading .index{margin-left:10px;font-family:var(--font-sans,"Poppins",sans-serif);font-size:.56rem;letter-spacing:.18em;color:rgba(217,242,107,.75)}
.h2h-drum .coordinates{left:18px;bottom:96px;font-size:.5625rem;letter-spacing:.2em;color:rgba(244,241,234,.38)}
.h2h-drum #journey{left:18px;bottom:132px;display:none;align-items:center;gap:10px;width:min(320px,72%);padding:10px 12px;border:1px solid rgba(217,242,107,.24);border-radius:3px;background:rgba(15,19,11,.88)}
.h2h-drum #journey.visible{display:flex}
.h2h-drum .journey-icon{color:#d9f26b}
.h2h-drum #journey strong{display:block;font-size:.75rem}
.h2h-drum #journey small{display:block;font-size:.625rem;color:rgba(244,241,234,.55)}
.h2h-drum .track{position:absolute;left:12px;right:12px;bottom:6px;height:2px;background:rgba(244,241,234,.14)}
.h2h-drum .track i{display:block;height:100%;background:#d9f26b;transition:width .2s linear}
.h2h-drum .controls{left:0;right:0;bottom:0;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:10px 18px;background:linear-gradient(0deg,rgba(9,12,5,.92),transparent)}
.h2h-drum .mode-bar,.h2h-drum .camera-row{display:flex;align-items:center;gap:5px}
.h2h-drum button{border:1px solid rgba(244,241,234,.18);background:rgba(244,241,234,.05);color:rgba(244,241,234,.72);border-radius:3px;padding:6px 10px;font-size:.625rem;letter-spacing:.08em;text-transform:uppercase;cursor:pointer;transition:all .18s}
.h2h-drum button:hover{border-color:rgba(217,242,107,.55);color:#d9f26b}
.h2h-drum button[aria-pressed="true"]{border-color:#d9f26b;color:#0f130b;background:#d9f26b}
.h2h-drum .caption{font-size:.56rem;letter-spacing:.2em;color:rgba(244,241,234,.35)}
.h2h-drum .divider{width:1px;height:16px;background:rgba(244,241,234,.18);margin:0 4px}
.h2h-drum #play{display:grid;place-items:center;width:28px;height:28px;padding:0}
.h2h-drum .footer{position:absolute;z-index:3;left:18px;right:18px;bottom:58px;display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:.56rem;letter-spacing:.16em;text-transform:uppercase;color:rgba(244,241,234,.42)}
.h2h-drum .wordmark{color:rgba(244,241,234,.7);text-decoration:none}
.h2h-drum .wordmark span{color:#d9f26b}
.h2h-drum .hint{display:flex;align-items:center;gap:6px}
.h2h-drum #labels{position:absolute;inset:0;pointer-events:none;z-index:2}
.h2h-drum .part-label{position:absolute;top:0;left:0;transform:translate(-999px,-999px);transition:opacity .2s}
.h2h-drum .part-label .stem{position:absolute;left:-1px;top:-1px;width:14px;height:14px;border-left:1px solid rgba(217,242,107,.7);border-top:1px solid rgba(217,242,107,.7)}
.h2h-drum .label-card{margin:8px 0 0 10px;padding:6px 9px;border:1px solid rgba(217,242,107,.28);border-radius:3px;background:rgba(15,19,11,.9);white-space:nowrap}
.h2h-drum .label-title{font-size:.6875rem;font-weight:600}
.h2h-drum .label-meta{font-size:.5625rem;letter-spacing:.08em;text-transform:uppercase;color:rgba(217,242,107,.75)}
.h2h-drum #tooltip{position:absolute;z-index:5;display:none;max-width:210px;padding:8px 10px;border:1px solid rgba(217,242,107,.3);border-radius:3px;background:rgba(15,19,11,.94);pointer-events:none}
.h2h-drum #tooltip strong{display:block;font-size:.75rem}
.h2h-drum #tooltip p{margin:2px 0 0;font-size:.625rem;color:rgba(244,241,234,.6)}
.h2h-drum #loading{position:absolute;inset:0;z-index:6;display:flex;align-items:center;justify-content:center;gap:10px;background:#0f130b;font-size:.625rem;letter-spacing:.18em;text-transform:uppercase;color:rgba(244,241,234,.5);transition:opacity .5s}
.h2h-drum #loading.done{opacity:0;pointer-events:none}
.h2h-drum #loading i{width:14px;height:14px;border:1px solid rgba(217,242,107,.3);border-top-color:#d9f26b;border-radius:50%;animation:h2h-spin .8s linear infinite}
.h2h-drum #error{position:absolute;inset:0;z-index:7;display:none;place-content:center;text-align:center;padding:24px;background:#0f130b}
.h2h-drum #error strong{font-size:1rem}
.h2h-drum #error p{font-size:.75rem;color:rgba(244,241,234,.6)}
.h2h-drum #error button{margin:12px auto 0}
@keyframes h2h-spin{to{transform:rotate(360deg)}}
@media(max-width:700px){
  .h2h-drum .scene-heading{top:58px;font-size:1rem}
  .h2h-drum .controls{padding:8px 10px}
  .h2h-drum .footer{bottom:78px;left:10px;right:10px}
  .h2h-drum .footer-center{display:none}
  .h2h-drum .camera-row .caption{display:none}
}
`;
