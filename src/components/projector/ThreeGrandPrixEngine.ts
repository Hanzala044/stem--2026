import * as THREE from 'three';
import type { RaceEvent, TeamPublic } from '../../types/game';

export type CameraMode = 'auto' | 'chase' | 'hero' | 'overview' | 'orbit';

export interface LiverySpec {
  color: number;
  hex: string;
  accent: number;
  symbol: string;
  name: string;
}

export const CAR_LIVERIES: LiverySpec[] = [
  { color: 0xf8fafc, hex: '#F8FAFC', accent: 0x06b6d4, symbol: '</>', name: 'Syntax Racers' },
  { color: 0xef1a2d, hex: '#EF1A2D', accent: 0x38bdf8, symbol: '{}',  name: 'Byte Brigade' },
  { color: 0xff9f00, hex: '#FF9F00', accent: 0x0f172a, symbol: '[]',  name: 'Logic Legends' },
  { color: 0x6366f1, hex: '#6366F1', accent: 0xfacc15, symbol: '=>',  name: 'Cipher Duo' },
  { color: 0x10b981, hex: '#10B981', accent: 0xffffff, symbol: '++',  name: 'Turbo Nodes' },
  { color: 0xec4899, hex: '#EC4899', accent: 0xfef08a, symbol: '!=',  name: 'Binary Bandits' },
  { color: 0x0ea5e9, hex: '#0EA5E9', accent: 0xffffff, symbol: '&&',  name: 'Apex Coders' },
  { color: 0xeab308, hex: '#EAB308', accent: 0x111827, symbol: '//',  name: 'Pixel Drift' },
  { color: 0x8b5cf6, hex: '#8B5CF6', accent: 0x38bdf8, symbol: '||',  name: 'Stack Breakers' },
  { color: 0xf97316, hex: '#F97316', accent: 0xffffff, symbol: '**',  name: 'Kernel Kings' },
  { color: 0x14b8a6, hex: '#14B8A6', accent: 0x0f172a, symbol: '::',  name: 'Glitch Riders' },
  { color: 0xe11d48, hex: '#E11D48', accent: 0xfde047, symbol: '??',  name: 'Vector Vipers' },
  { color: 0x3b82f6, hex: '#3B82F6', accent: 0xf97316, symbol: '01',  name: 'Quantum Pit' },
  { color: 0x22c55e, hex: '#22C55E', accent: 0x052e16, symbol: '<>',  name: 'Cache Chasers' },
  { color: 0xa855f7, hex: '#A855F7', accent: 0xffffff, symbol: 'fn',  name: 'Loop Lancers' },
  { color: 0x06b6d4, hex: '#06B6D4', accent: 0xef4444, symbol: 'if',  name: 'Packet Flyers' },
  { color: 0xd97706, hex: '#D97706', accent: 0xffffff, symbol: '->',  name: 'Array Aces' },
  { color: 0xf43f5e, hex: '#F43F5E', accent: 0x1e293b, symbol: '%%',  name: 'Boolean Blitz' },
  { color: 0x84cc16, hex: '#84CC16', accent: 0x0f172a, symbol: '##',  name: 'Matrix Runners' },
  { color: 0x2563eb, hex: '#2563EB', accent: 0xfef08a, symbol: '$$',  name: 'Vault Sparks' },
];

export interface CarHudSnapshot {
  id: number;
  teamId: string | null;
  code: string;
  name: string;
  symbol: string;
  colorHex: string;
  score: number;
  vault: number;
  rank: number;
  shield: boolean;
  isNitro: boolean;
  isFrozen: boolean;
  freezeType: 'RED_SHELL' | 'BREAKDOWN' | null;
  isGlitch: boolean;
  finished: boolean;
}

export interface BannerPayload {
  kicker: string;
  title: string;
  sub: string;
  icon: string;
  gradientClass: string;
}

export interface EngineCallbacks {
  onHudTick: (snapshot: {
    cars: CarHudSnapshot[];
    raceRemainingSec: number;
    starLapActive: boolean;
    vault1Winner: string | null;
    vault2Winner: string | null;
    vault3Winner: string | null;
  }) => void;
  onBanner: (payload: BannerPayload) => void;
  onFeed: (icon: string, htmlText: string) => void;
  onPodium?: (top3: CarHudSnapshot[]) => void;
}

// ============================================================================
// SYNTHESIZED OFFLINE ARCADE SOUND ENGINE (Web Audio API)
// ============================================================================
export class BroadcastAudio {
  private ctx: AudioContext | null = null;
  public muted = false;

  init(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  tone(
    freq: number,
    dur = 0.14,
    type: OscillatorType = 'triangle',
    vol = 0.12,
    delay = 0,
    slideTo: number | null = null
  ) {
    const ctx = this.init();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  beep(go = false) {
    this.tone(go ? 987.77 : 440, go ? 0.45 : 0.16, 'square', 0.12, 0, go ? 1174 : null);
  }

  vaultUnlock() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
      this.tone(f, 0.2, 'triangle', 0.14, i * 0.085)
    );
  }

  redShellLaunch() {
    this.tone(720, 0.28, 'sawtooth', 0.1, 0, 380);
    this.tone(540, 0.24, 'sawtooth', 0.08, 0.18, 280);
  }

  impact() {
    this.tone(180, 0.3, 'sawtooth', 0.16, 0, 48);
  }

  shieldDeflect() {
    this.tone(920, 0.1, 'sine', 0.15, 0);
    this.tone(1480, 0.26, 'sine', 0.14, 0.06);
  }

  nitro() {
    this.tone(260, 0.35, 'sawtooth', 0.1, 0, 960);
  }

  glitch() {
    [680, 310, 820, 240, 910].forEach((f, i) =>
      this.tone(f, 0.06, 'square', 0.08, i * 0.055)
    );
  }

  breakdown() {
    this.tone(240, 0.16, 'sawtooth', 0.12, 0, 120);
    this.tone(160, 0.28, 'sawtooth', 0.14, 0.14, 70);
  }

  starLap() {
    [587, 659, 784, 880, 1174, 1318].forEach((f, i) =>
      this.tone(f, 0.15, 'triangle', 0.12, i * 0.07)
    );
  }

  fireworkPop() {
    this.tone(360 + Math.random() * 440, 0.18, 'triangle', 0.07, 0, 90);
  }
}

// ============================================================================
// PROCEDURAL CANVAS TEXTURES (ZERO EXTERNAL IMAGES — 100% SELF-CONTAINED)
// ============================================================================
function createAsphaltTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#252a34';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 9500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const shade = 26 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgb(${shade},${shade + 3},${shade + 8})`;
    ctx.fillRect(x, y, 2, 2);
  }

  const grooves = [96, 200, 312, 416];
  grooves.forEach((gx) => {
    const grad = ctx.createLinearGradient(gx - 35, 0, gx + 35, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, 'rgba(10,12,18,0.28)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(gx - 35, 0, 70, 512);
  });

  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fillRect(10, 0, 10, 512);
  ctx.fillRect(492, 0, 10, 512);

  ctx.fillStyle = 'rgba(255,255,255,0.38)';
  for (let y = 0; y < 512; y += 64) {
    ctx.fillRect(253, y + 10, 6, 30);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 34);
  tex.anisotropy = 8;
  return tex;
}

function createKerbTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#e11d48';
  ctx.fillRect(0, 0, 64, 128);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 128, 64, 128);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(0, 0, 6, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 56);
  return tex;
}

function createBarrierTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#0284c7');
  grad.addColorStop(0.75, '#0369a1');
  grad.addColorStop(1, '#0c4a6e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 128);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 8, 512, 16);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  for (let x = -64; x < 580; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 128);
    ctx.lineTo(x + 28, 128);
    ctx.lineTo(x + 62, 34);
    ctx.lineTo(x + 34, 34);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = 'bold 34px "Chakra Petch", sans-serif';
  ctx.fillText('CODE HEIST  •  DS LAB  •  ', 26, 88);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(28, 1);
  return tex;
}

function createCheckeredTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const sq = 16;
  for (let y = 0; y < 64; y += sq) {
    for (let x = 0; x < 256; x += sq) {
      ctx.fillStyle = (x / sq + y / sq) % 2 === 0 ? '#ffffff' : '#0f172a';
      ctx.fillRect(x, y, sq, sq);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createMysteryBoxTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 256, 256);
  g.addColorStop(0, '#fde047');
  g.addColorStop(0.5, '#f59e0b');
  g.addColorStop(1, '#d97706');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#fffbeb';
  ctx.lineWidth = 18;
  ctx.strokeRect(12, 12, 232, 232);

  ctx.fillStyle = '#78350f';
  [
    [32, 32],
    [224, 32],
    [32, 224],
    [224, 224],
  ].forEach(([rx, ry]) => {
    ctx.beginPath();
    ctx.arc(rx, ry, 9, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 10;
  ctx.font = 'bold 165px "Russo One", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeText('?', 128, 140);
  ctx.fillText('?', 128, 140);
  return new THREE.CanvasTexture(c);
}

function createPolkaDotTexture(baseColor: string, dotColor: string) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = dotColor;
  const spots: [number, number, number][] = [
    [45, 50, 24],
    [140, 42, 20],
    [215, 78, 22],
    [85, 130, 26],
    [190, 155, 24],
    [38, 195, 22],
    [135, 215, 24],
    [228, 220, 18],
  ];
  spots.forEach(([x, y, r]) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  });
  return new THREE.CanvasTexture(c);
}

function createNoseDecalTexture(symbol: string, bgHex: string, fgHex: string) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = bgHex;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(18, 56, 220, 144, 28);
  } else {
    ctx.rect(18, 56, 220, 144);
  }
  ctx.fill();
  ctx.fillStyle = fgHex;
  ctx.font = '800 96px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(symbol, 128, 132);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

function createVaultSignTexture(title: string, subtitle: string, accentHex: string) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 220;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0b1324';
  ctx.fillRect(0, 0, 1024, 220);

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 1024, 18);
  ctx.fillRect(0, 202, 1024, 18);

  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(24 + i * 26, 28, 14, 164);
    ctx.fillRect(986 - i * 26, 28, 14, 164);
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 74px "Russo One", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 512, 92);

  ctx.fillStyle = accentHex;
  ctx.font = 'bold 38px "Chakra Petch", sans-serif';
  ctx.fillText(subtitle, 512, 162);

  return new THREE.CanvasTexture(c);
}

function createSkyTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.0, '#0b5ed7');
  g.addColorStop(0.32, '#2297f3');
  g.addColorStop(0.54, '#7dd3fc');
  g.addColorStop(0.68, '#fef3c7');
  g.addColorStop(0.82, '#86efac');
  g.addColorStop(1.0, '#16a34a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  return new THREE.CanvasTexture(c);
}

interface InternalCar {
  id: number;
  teamId: string | null;
  code: string;
  name: string;
  symbol: string;
  colorHex: string;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  wheels: THREE.Group[];
  shieldMesh: THREE.Mesh;
  nitroGroup: THREE.Group;
  freezeMesh: THREE.Mesh;
  glitchGroup: THREE.Group;
  laneOffset: number;
  score: number;
  displayScore: number;
  vault: number;
  speedSkill: number;
  shield: boolean;
  nitroUntil: number;
  freezeUntil: number;
  freezeType: 'RED_SHELL' | 'BREAKDOWN' | null;
  glitchUntil: number;
  spinAnim: number;
  smokeTimer: number;
  finished: boolean;
  rank: number;
  labelEl: HTMLDivElement | null;
}

interface TrackFrame {
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  normal: THREE.Vector3;
}

export class ThreeGrandPrixEngine {
  private container!: HTMLElement;
  private labelsLayer!: HTMLElement;
  private callbacks: EngineCallbacks;
  public audio = new BroadcastAudio();

  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private renderer!: THREE.WebGLRenderer;
  private trackCurve!: THREE.CatmullRomCurve3;
  private trackSamples: TrackFrame[] = [];
  private readonly TRACK_WIDTH = 16.5;

  private cars: InternalCar[] = [];
  private clouds: THREE.Group[] = [];
  private piranhaPlants: {
    group: THREE.Group;
    pivot: THREE.Group;
    upperJaw: THREE.Group;
    lowerJaw: THREE.Group;
    phase: number;
    tPos: number;
  }[] = [];
  private mysteryBoxes: { mesh: THREE.Mesh; baseY: number; phase: number }[] = [];
  private ferrisWheelGroup: THREE.Group | null = null;
  private castleFlags: THREE.Mesh[] = [];
  private activeProjectiles: {
    mesh: THREE.Group;
    attacker: InternalCar;
    target: InternalCar;
    startPos: THREE.Vector3;
    progress: number;
    duration: number;
    liveMode?: boolean;
  }[] = [];
  private activeParticles: {
    mesh: THREE.Mesh;
    vel: THREE.Vector3;
    life: number;
    maxLife: number;
    gravity: number;
  }[] = [];
  private vaultGateLights: THREE.MeshBasicMaterial[] = [];
  private leadCrown: THREE.Group | null = null;

  private particleGeo = new THREE.SphereGeometry(0.38, 8, 8);
  private sharedTireGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.58, 16);
  private sharedRearTireGeo = new THREE.CylinderGeometry(0.76, 0.76, 0.72, 16);
  private sharedTireMat = new THREE.MeshStandardMaterial({
    color: 0x161920,
    roughness: 0.88,
    metalness: 0.05,
  });
  private sharedCarbonMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.45,
    metalness: 0.5,
  });
  private sharedVisorMat = new THREE.MeshStandardMaterial({
    color: 0x020617,
    roughness: 0.08,
    metalness: 0.95,
  });

  // Camera
  public cameraMode: CameraMode = 'auto';
  private camPosCurrent = new THREE.Vector3(-82, 16, 86);
  private camLookCurrent = new THREE.Vector3(-40, 3, 55);
  private autoCamTimer = 0;
  private autoCamSubMode = 0;
  private orbitAngles = { theta: 0.55, phi: 0.92, radius: 135 };
  private orbitTarget = new THREE.Vector3(6, 4, -8);
  private isDragging = false;
  private lastPointer = { x: 0, y: 0 };

  // Simulation / Live State
  public isLiveMode = false;
  public simRunning = true;
  public showCarLabels = true;
  private raceRemainingSec = 36 * 60;
  private starLapRemaining = 0;
  private liveStarLapActive = false;
  private vault1FirstTeam: string | null = null;
  private vault2FirstTeam: string | null = null;
  private vault3FirstTeam: string | null = null;
  private autoEventCooldown = 4.5;
  private uiSyncAccumulator = 0;
  private clock = new THREE.Clock();
  private rafId = 0;
  private destroyed = false;

  // Cleanup handlers
  private cleanupListeners: (() => void)[] = [];

  constructor(callbacks: EngineCallbacks) {
    this.callbacks = callbacks;
    this.sharedTireGeo.rotateZ(Math.PI / 2);
    this.sharedRearTireGeo.rotateZ(Math.PI / 2);
  }

  public init(container: HTMLElement, labelsLayer: HTMLElement, isLiveMode = false) {
    this.container = container;
    this.labelsLayer = labelsLayer;
    this.isLiveMode = isLiveMode;
    this.container.innerHTML = '';
    this.labelsLayer.innerHTML = '';

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x93d5ff, 130, 380);

    this.camera = new THREE.PerspectiveCamera(
      48,
      window.innerWidth / window.innerHeight,
      0.5,
      600
    );

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.container.appendChild(this.renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xbae6fd, 0x3f8f3f, 0.85);
    this.scene.add(hemi);

    const sunLight = new THREE.DirectionalLight(0xfff5db, 1.38);
    sunLight.position.set(110, 130, -90);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 20;
    sunLight.shadow.camera.far = 380;
    const d = 145;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    this.scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.38);
    rimLight.position.set(-90, 55, 110);
    this.scene.add(rimLight);

    this.buildSkyAndClouds();
    this.buildTrackAndTerrain();
    this.buildGrandCastle();
    this.buildFerrisWheel();
    this.buildGrandstand();
    this.buildGiantMushroomsAndPipes();
    this.buildVaultGates();

    const piranhaSpots: [number, number][] = [
      [0.12, -1],
      [0.2, 1],
      [0.36, -1],
      [0.48, 1],
      [0.57, -1],
      [0.74, 1],
      [0.84, -1],
      [0.91, 1],
    ];
    piranhaSpots.forEach(([t, side]) => this.buildPiranhaPlant(t, side));

    if (!this.isLiveMode) {
      for (let i = 0; i < 20; i++) {
        this.cars.push(this.createF1Car(i));
      }
      this.callbacks.onFeed(
        '🏁',
        '<strong>CODE HEIST GRAND PRIX</strong> — 20 F1 Cars on Track!'
      );
    } else {
      this.callbacks.onFeed(
        '🏁',
        '<strong>CODE HEIST GRAND PRIX</strong> — Live Telemetry Connected'
      );
    }
    this.leadCrown = this.createLeadCrown();
    this.leadCrown.visible = this.cars.length > 0;
    this.createFloatingCarLabels();

    this.emitHudSnapshot(0);
    this.setupCameraInteraction();

    const onResize = () => {
      if (this.destroyed) return;
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', onResize);
    this.cleanupListeners.push(() => window.removeEventListener('resize', onResize));

    this.animate();
  }

  public destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.rafId);
    this.cleanupListeners.forEach((fn) => fn());
    this.cleanupListeners = [];
    this.renderer?.dispose();
    if (this.container) this.container.innerHTML = '';
    if (this.labelsLayer) this.labelsLayer.innerHTML = '';
  }

  // ==========================================================================
  // LIVE SUPABASE SYNCHRONIZATION
  // ==========================================================================
  public syncLiveTeams(
    teams: TeamPublic[],
    options: {
      isLive: boolean;
      isStarLap: boolean;
      vault1Winner: string | null;
      vault2Winner: string | null;
      vault3Winner: string | null;
    }
  ) {
    this.isLiveMode = options.isLive;
    this.liveStarLapActive = options.isStarLap;
    if (options.vault1Winner) this.vault1FirstTeam = options.vault1Winner;
    if (options.vault2Winner) this.vault2FirstTeam = options.vault2Winner;
    if (options.vault3Winner) this.vault3FirstTeam = options.vault3Winner;

    if (!options.isLive) return;

    const nowSec = this.clock.elapsedTime;
    const nowMs = Date.now();

    const sortedTeams = [...teams].sort((a, b) => a.seat_no - b.seat_no);
    const activeIds = new Set(sortedTeams.map((t) => t.id));

    // Remove cars that are no longer in the active teams list
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const car = this.cars[i];
      if (!car.teamId || !activeIds.has(car.teamId)) {
        this.scene.remove(car.root);
        car.labelEl?.remove();
        this.cars.splice(i, 1);
      }
    }

    // Add or update each live team
    const existingByTeamId = new Map<string, InternalCar>();
    this.cars.forEach((c) => {
      if (c.teamId) existingByTeamId.set(c.teamId, c);
    });

    sortedTeams.forEach((t, gridIdx) => {
      let c = existingByTeamId.get(t.id);
      const wasExisting = Boolean(c);
      if (!c) {
        const liveryIdx =
          ((t.livery_index ?? t.seat_no - 1) % CAR_LIVERIES.length + CAR_LIVERIES.length) %
          CAR_LIVERIES.length;
        c = this.createF1Car(liveryIdx);
        c.id = gridIdx;
        c.teamId = t.id;
        c.score = t.score;
        c.displayScore = t.score;
        const laneOffsets = [-5.4, -1.8, 1.8, 5.4];
        c.laneOffset = laneOffsets[gridIdx % 4];
        this.cars.push(c);

        // Create floating label for this newly added car
        const div = document.createElement('div');
        div.className = 'car-tag';
        div.innerHTML = `
          <div class="flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-950/85 border border-white/25 shadow-lg">
            <span class="w-2 h-2 rounded-full shrink-0" style="background:${c.colorHex}"></span>
            <span class="car-tag-code font-mono-code text-[10px] font-extrabold text-white"></span>
            <span class="car-tag-fx text-[11px] leading-none"></span>
          </div>`;
        this.labelsLayer.appendChild(div);
        c.labelEl = div;
      }

      const scoreIncreased = wasExisting && t.score > c.score;
      c.id = gridIdx;
      c.code = `T${String(t.seat_no).padStart(2, '0')}`;
      c.name = t.team_name;
      c.score = t.score;
      c.vault = t.current_vault;
      c.shield = t.current_vault < t.shield_until_vault;
      c.nitroUntil = t.nitro_active
        ? Math.max(c.nitroUntil, nowSec + 2.5)
        : scoreIncreased
        ? Math.max(c.nitroUntil, nowSec + 2.0)
        : c.nitroUntil > nowSec
        ? c.nitroUntil
        : 0;

      if (scoreIncreased) {
        this.spawnParticles(
          c.root.position.clone().add(new THREE.Vector3(0, 1.4, 0)),
          0xfacc15,
          14,
          9,
          4
        );
      }

      if (t.frozen_until) {
        const remSec = (new Date(t.frozen_until).getTime() - nowMs) / 1000;
        if (remSec > 0) {
          c.freezeUntil = nowSec + remSec;
          c.freezeType = t.freeze_reason ?? 'BREAKDOWN';
        } else {
          c.freezeUntil = 0;
        }
      } else {
        c.freezeUntil = 0;
      }

      if (t.glitch_until) {
        const remGlitch = (new Date(t.glitch_until).getTime() - nowMs) / 1000;
        c.glitchUntil = remGlitch > 0 ? nowSec + remGlitch : 0;
      } else {
        c.glitchUntil = 0;
      }

      c.finished = t.status === 'FINISHED';
    });

    this.emitHudSnapshot(nowSec);
  }

  public triggerLiveEventEffect(ev: RaceEvent) {
    const now = this.clock.elapsedTime;
    const actor = this.cars.find((c) => c.teamId === ev.actor_team_id);
    const target = this.cars.find((c) => c.teamId === ev.target_team_id);

    switch (ev.event_type) {
      case 'SEAT_JOINED':
        this.audio.beep(false);
        this.callbacks.onFeed('🏎️', ev.message);
        break;
      case 'LIGHTS_OUT':
        this.audio.beep(true);
        this.cars.forEach((c) => {
          c.nitroUntil = now + 1.8;
        });
        this.callbacks.onFeed('🚦', `<strong>LIGHTS OUT!</strong> ${ev.message}`);
        break;
      case 'VAULT_UNLOCK':
        this.audio.vaultUnlock();
        this.callbacks.onBanner({
          kicker: 'VAULT BREACHED',
          title: ev.message.toUpperCase(),
          sub: 'Earned Glitch Card + Energy Shield',
          icon: '🔓',
          gradientClass: 'from-emerald-500 via-teal-600 to-cyan-600',
        });
        this.callbacks.onFeed('🔓', ev.message);
        break;
      case 'RED_SHELL':
        if (actor && target) {
          this.launchRedShell(actor, target, true);
        } else {
          this.audio.redShellLaunch();
        }
        if (target) {
          target.spinAnim = 1.0;
        }
        this.callbacks.onBanner({
          kicker: 'DIRECT RED SHELL HIT!',
          title: ev.message.toUpperCase(),
          sub: '10-second EMP Freeze on target PC',
          icon: '🐢',
          gradientClass: 'from-rose-600 via-red-600 to-pink-700',
        });
        this.callbacks.onFeed('🐢', ev.message);
        break;
      case 'CODE_GLITCH':
        this.audio.glitch();
        if (target) {
          this.spawnParticles(
            target.root.position.clone().add(new THREE.Vector3(0, 1.8, 0)),
            0xe879f9,
            18,
            9,
            5
          );
        }
        this.callbacks.onBanner({
          kicker: 'SCREEN SABOTAGE!',
          title: ev.message.toUpperCase(),
          sub: 'Target screen flipped 180° for 15 seconds!',
          icon: '🌀',
          gradientClass: 'from-fuchsia-600 via-purple-600 to-indigo-700',
        });
        this.callbacks.onFeed('🌀', ev.message);
        break;
      case 'SHIELD_BLOCK':
        this.audio.shieldDeflect();
        if (target) {
          this.spawnParticles(
            target.root.position.clone().add(new THREE.Vector3(0, 1.5, 0)),
            0x38bdf8,
            20,
            10,
            5
          );
        }
        this.callbacks.onBanner({
          kicker: 'SHIELD DEFLECTED!',
          title: ev.message.toUpperCase(),
          sub: 'Vault Shield absorbed the attack!',
          icon: '🛡️',
          gradientClass: 'from-sky-500 via-cyan-600 to-blue-700',
        });
        this.callbacks.onFeed('🛡️', ev.message);
        break;
      case 'NITRO':
        this.audio.nitro();
        if (actor) {
          this.spawnParticles(
            actor.root.position.clone().add(new THREE.Vector3(0, 1, 0)),
            0x00d4ff,
            18,
            10,
            4
          );
        }
        this.callbacks.onBanner({
          kicker: 'DRS TURBO BOOST!',
          title: ev.message.toUpperCase(),
          sub: '+50% Bonus Points on next puzzle solve',
          icon: '🔥',
          gradientClass: 'from-cyan-500 via-blue-600 to-indigo-600',
        });
        this.callbacks.onFeed('🔥', ev.message);
        break;
      case 'BREAKDOWN':
        this.audio.breakdown();
        if (actor) {
          actor.spinAnim = 1.0;
          this.spawnParticles(
            actor.root.position.clone().add(new THREE.Vector3(0, 1.2, 0)),
            0xf97316,
            16,
            8,
            5
          );
        }
        this.callbacks.onFeed('💥', ev.message);
        break;
      case 'STAR_LAP':
        this.audio.starLap();
        this.callbacks.onBanner({
          kicker: 'MID-RACE EVENT!',
          title: '★ STAR LAP ACTIVATED ★',
          sub: 'All correct answers worth 1.5x points across all 20 PCs!',
          icon: '⭐',
          gradientClass: 'from-amber-400 via-yellow-500 to-orange-500',
        });
        this.callbacks.onFeed('⭐', ev.message);
        break;
      case 'RACE_FINISH':
        this.launchCastleFireworks(12);
        this.audio.vaultUnlock();
        this.callbacks.onBanner({
          kicker: 'CHECKERED FLAG!',
          title: ev.message.toUpperCase(),
          sub: 'Grand Prix Castle Finisher!',
          icon: '🏆',
          gradientClass: 'from-rose-600 via-amber-500 to-yellow-500',
        });
        this.callbacks.onFeed('🏆', ev.message);
        break;
      case 'ANNOUNCEMENT': {
        const meta = (ev.meta ?? {}) as Record<string, unknown>;
        const isStageClear = Boolean(meta.puzzle_type || meta.stage_clear);
        this.audio.beep(true);
        if (actor) {
          actor.nitroUntil = Math.max(actor.nitroUntil, now + 2.2);
          this.spawnParticles(
            actor.root.position.clone().add(new THREE.Vector3(0, 1.5, 0)),
            0xfacc15,
            20,
            10,
            5
          );
          this.spawnParticles(
            actor.root.position.clone().add(new THREE.Vector3(0, 1.1, 0)),
            0x38bdf8,
            14,
            8,
            4
          );
        }
        if (isStageClear) {
          const ptsLabel = typeof meta.points === 'number' ? `+${meta.points} PTS • ` : '';
          const totalLabel =
            typeof meta.score === 'number'
              ? `${meta.score} PTS Total`
              : 'Advancing on the Grand Prix Circuit';
          this.callbacks.onBanner({
            kicker: 'STAGE CLEARED!',
            title: ev.message.toUpperCase(),
            sub: `${ptsLabel}${totalLabel}`,
            icon: '🏁',
            gradientClass: 'from-amber-500 via-rose-500 to-indigo-600',
          });
        }
        this.callbacks.onFeed('🏁', ev.message);
        break;
      }
      default:
        this.callbacks.onFeed('📢', ev.message);
        break;
    }
  }

  // ==========================================================================
  // DEMO TRIGGERS (INTERACTIVE DIRECTOR DOCK)
  // ==========================================================================
  public getSortedCars() {
    return [...this.cars].sort((a, b) => b.score - a.score || a.id - b.id);
  }

  public getCarSnapshots(): CarHudSnapshot[] {
    const now = this.clock.elapsedTime;
    return this.getSortedCars().map((c, idx) => ({
      id: c.id,
      teamId: c.teamId,
      code: c.code,
      name: c.name,
      symbol: c.symbol,
      colorHex: c.colorHex,
      score: c.score,
      vault: c.vault,
      rank: idx + 1,
      shield: c.shield,
      isNitro: c.nitroUntil > now,
      isFrozen: c.freezeUntil > now,
      freezeType: c.freezeType,
      isGlitch: c.glitchUntil > now,
      finished: c.finished,
    }));
  }

  public triggerDemoRedShell() {
    const sorted = this.getSortedCars();
    const attacker = sorted[1 + Math.floor(Math.random() * 4)];
    const target = sorted[0];
    this.launchRedShell(attacker, target, false);
    this.callbacks.onFeed(
      '🐢',
      `<strong>${attacker.name}</strong> launched a <strong>Red Shell</strong> at <strong>${target.name}</strong>!`
    );
  }

  public triggerDemoGlitch() {
    const sorted = this.getSortedCars();
    const attacker = sorted[2 + Math.floor(Math.random() * 4)];
    const target = sorted[0];
    const now = this.clock.elapsedTime;
    if (target.shield) {
      target.shield = false;
      this.audio.shieldDeflect();
      this.spawnParticles(
        target.root.position.clone().add(new THREE.Vector3(0, 1.5, 0)),
        0x38bdf8,
        20,
        10,
        5
      );
      this.callbacks.onBanner({
        kicker: 'SHIELD ABSORBED!',
        title: `${target.name.toUpperCase()} BLOCKED CODE GLITCH!`,
        sub: `Shield shattered deflecting ${attacker.name}`,
        icon: '🛡️',
        gradientClass: 'from-sky-600 via-cyan-600 to-blue-700',
      });
      this.callbacks.onFeed(
        '🛡️',
        `<strong>${target.name}</strong> deflected <strong>${attacker.name}</strong>'s Code Glitch!`
      );
    } else {
      target.glitchUntil = now + 10;
      this.audio.glitch();
      this.spawnParticles(
        target.root.position.clone().add(new THREE.Vector3(0, 1.8, 0)),
        0xe879f9,
        18,
        9,
        5
      );
      this.callbacks.onBanner({
        kicker: 'SCREEN SABOTAGE!',
        title: `${target.name.toUpperCase()} HIT BY CODE GLITCH!`,
        sub: `Their screen flipped 180° by ${attacker.name} (15s)`,
        icon: '🌀',
        gradientClass: 'from-fuchsia-600 via-purple-600 to-indigo-700',
      });
      this.callbacks.onFeed(
        '🌀',
        `<strong>${attacker.name}</strong> flipped <strong>${target.name}</strong>'s screen upside-down!`
      );
    }
  }

  public triggerDemoNitro() {
    const sorted = this.getSortedCars();
    const car = sorted[Math.floor(Math.random() * 4)];
    car.nitroUntil = this.clock.elapsedTime + 6.5;
    car.score = Math.min(1000, car.score + 42);
    this.audio.nitro();
    this.spawnParticles(
      car.root.position.clone().add(new THREE.Vector3(0, 1, 0)),
      0x00d4ff,
      18,
      10,
      4
    );
    this.callbacks.onBanner({
      kicker: 'DRS TURBO BOOST!',
      title: `${car.name.toUpperCase()} ENGAGED NITRO!`,
      sub: '+50% Bonus Points on next puzzle solve',
      icon: '🔥',
      gradientClass: 'from-cyan-500 via-blue-600 to-indigo-600',
    });
    this.callbacks.onFeed(
      '🔥',
      `<strong>${car.name}</strong> fired <strong>DRS Nitro Boost</strong> (+42 pts)!`
    );
  }

  public triggerDemoBreakdown() {
    const sorted = this.getSortedCars();
    const car = sorted[Math.floor(Math.random() * 6)];
    car.freezeUntil = this.clock.elapsedTime + 6.5;
    car.freezeType = 'BREAKDOWN';
    car.spinAnim = 1.0;
    this.audio.breakdown();
    this.spawnParticles(
      car.root.position.clone().add(new THREE.Vector3(0, 1.2, 0)),
      0xf97316,
      16,
      8,
      5
    );
    this.callbacks.onBanner({
      kicker: '10-SECOND BREAKDOWN!',
      title: `${car.name.toUpperCase()} ENGINE OVERHEAT!`,
      sub: 'Wrong answer triggered a Piranha Pit-Stop Lockout',
      icon: '💥',
      gradientClass: 'from-orange-600 via-amber-600 to-red-600',
    });
    this.callbacks.onFeed(
      '💥',
      `<strong>${car.name}</strong> suffered a <strong>10s Engine Breakdown</strong>!`
    );
  }

  public triggerDemoShield() {
    const sorted = this.getSortedCars();
    const car = sorted.find((c) => !c.shield) || sorted[0];
    car.shield = true;
    this.audio.shieldDeflect();
    this.callbacks.onBanner({
      kicker: 'VAULT SHIELD ACTIVE!',
      title: `${car.name.toUpperCase()} PROTECTED!`,
      sub: 'Next Red Shell or Code Glitch will be deflected',
      icon: '🛡️',
      gradientClass: 'from-sky-500 via-cyan-500 to-teal-600',
    });
    this.callbacks.onFeed(
      '🛡️',
      `<strong>${car.name}</strong> activated an energy <strong>Shield</strong>!`
    );
  }

  public triggerDemoStarLap() {
    this.starLapRemaining = 14;
    this.audio.starLap();
    this.callbacks.onBanner({
      kicker: 'MID-RACE EVENT!',
      title: '★ STAR LAP ACTIVATED ★',
      sub: 'All correct answers worth 1.5x points across all 20 PCs!',
      icon: '⭐',
      gradientClass: 'from-amber-400 via-yellow-500 to-orange-500',
    });
    this.callbacks.onFeed(
      '⭐',
      '<strong>STAR LAP LIVE!</strong> 1.5x points boosted across the entire DS Lab!'
    );
  }

  public triggerDemoPodium() {
    this.launchCastleFireworks(10);
    this.audio.vaultUnlock();
    this.callbacks.onPodium?.(this.getCarSnapshots().slice(0, 3));
  }

  public launchLaunchBoost() {
    const now = this.clock.elapsedTime;
    this.cars.forEach((c) => {
      c.nitroUntil = now + 1.8;
    });
  }

  public resetRaceDemo(keepClock = false) {
    this.vault1FirstTeam = null;
    this.vault2FirstTeam = null;
    this.vault3FirstTeam = null;
    if (!keepClock) this.raceRemainingSec = 36 * 60;
    this.cars.forEach((c, idx) => {
      c.score = 12 + (idx % 5) * 3;
      c.displayScore = c.score;
      c.vault = 1;
      c.shield = false;
      c.nitroUntil = 0;
      c.freezeUntil = 0;
      c.glitchUntil = 0;
      c.finished = false;
    });
  }

  // ==========================================================================
  // 3D WORLD BUILDERS
  // ==========================================================================
  private getTrackFrame(t: number): TrackFrame {
    const ct = Math.max(0.0001, Math.min(0.9999, t));
    const pos = this.trackCurve.getPointAt(ct);
    const tangent = this.trackCurve.getTangentAt(ct).normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
    const normal = new THREE.Vector3().crossVectors(right, tangent).normalize();
    return { pos, tangent, right, normal };
  }

  private buildTrackAndTerrain() {
    const controlPoints = [
      new THREE.Vector3(-102, 0.4, 72),
      new THREE.Vector3(-56, 0.9, 64),
      new THREE.Vector3(-14, 2.2, 34),
      new THREE.Vector3(24, 3.4, 42),
      new THREE.Vector3(66, 2.8, 12),
      new THREE.Vector3(72, 2.4, -30),
      new THREE.Vector3(34, 2.0, -56),
      new THREE.Vector3(-14, 2.0, -82),
      new THREE.Vector3(-42, 2.0, -96),
    ];
    this.trackCurve = new THREE.CatmullRomCurve3(controlPoints, false, 'catmullrom', 0.48);

    const SEGMENTS = 260;
    this.trackSamples = [];
    for (let i = 0; i <= SEGMENTS; i++) {
      this.trackSamples.push(this.getTrackFrame(i / SEGMENTS));
    }

    const makeRibbon = (
      offsetLeft: number,
      offsetRight: number,
      yOffset: number,
      material: THREE.Material,
      repeatV = 1
    ) => {
      const positions: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      for (let i = 0; i <= SEGMENTS; i++) {
        const { pos, right } = this.trackSamples[i];
        const pL = pos.clone().addScaledVector(right, offsetLeft);
        const pR = pos.clone().addScaledVector(right, offsetRight);
        pL.y += yOffset;
        pR.y += yOffset;
        positions.push(pL.x, pL.y, pL.z, pR.x, pR.y, pR.z);
        const v = (i / SEGMENTS) * repeatV;
        uvs.push(0, v, 1, v);
        if (i < SEGMENTS) {
          const b = i * 2;
          indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, material);
      mesh.receiveShadow = true;
      return mesh;
    };

    const makeWall = (lateralOffset: number, height: number, material: THREE.Material) => {
      const positions: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      for (let i = 0; i <= SEGMENTS; i++) {
        const { pos, right } = this.trackSamples[i];
        const base = pos.clone().addScaledVector(right, lateralOffset);
        positions.push(base.x, base.y - 0.5, base.z);
        positions.push(base.x, base.y + height, base.z);
        const u = i / SEGMENTS;
        uvs.push(u, 0, u, 1);
        if (i < SEGMENTS) {
          const b = i * 2;
          indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };

    const halfW = this.TRACK_WIDTH / 2;

    const asphaltMat = new THREE.MeshStandardMaterial({
      map: createAsphaltTexture(),
      roughness: 0.72,
      metalness: 0.08,
    });
    this.scene.add(makeRibbon(-halfW, halfW, 0.02, asphaltMat, 1));

    const kerbMat = new THREE.MeshStandardMaterial({
      map: createKerbTexture(),
      roughness: 0.5,
    });
    this.scene.add(makeRibbon(-halfW - 1.35, -halfW + 0.05, 0.08, kerbMat, 1));
    this.scene.add(makeRibbon(halfW - 0.05, halfW + 1.35, 0.08, kerbMat, 1));

    const barrierMat = new THREE.MeshStandardMaterial({
      map: createBarrierTexture(),
      roughness: 0.35,
      metalness: 0.2,
      side: THREE.DoubleSide,
    });
    this.scene.add(makeWall(-halfW - 1.55, 1.55, barrierMat));
    this.scene.add(makeWall(halfW + 1.55, 1.55, barrierMat));

    const apronMat = new THREE.MeshStandardMaterial({ color: 0x2ea043, roughness: 0.9 });
    this.scene.add(makeRibbon(-halfW - 6.5, halfW + 6.5, -0.35, apronMat, 1));

    const checkerMat = new THREE.MeshStandardMaterial({
      map: createCheckeredTexture(),
      roughness: 0.45,
    });
    [0.085, 0.955].forEach((tPos) => {
      const f = this.getTrackFrame(tPos);
      const strip = new THREE.Mesh(
        new THREE.PlaneGeometry(this.TRACK_WIDTH - 0.4, 3.0),
        checkerMat
      );
      strip.rotation.x = -Math.PI / 2;
      const holder = new THREE.Group();
      holder.position.copy(f.pos).add(new THREE.Vector3(0, 0.09, 0));
      holder.rotation.y = Math.atan2(f.tangent.x, f.tangent.z);
      holder.add(strip);
      this.scene.add(holder);
    });

    const terrainGeo = new THREE.PlaneGeometry(620, 620, 110, 110);
    terrainGeo.rotateX(-Math.PI / 2);
    const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
    const colors: number[] = [];
    const cLow = new THREE.Color(0x2fb344);
    const cMid = new THREE.Color(0x4ade80);
    const cHigh = new THREE.Color(0x84cc16);

    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);

      let minDist = Infinity;
      let nearestY = 0;
      for (let s = 0; s < this.trackSamples.length; s += 3) {
        const sp = this.trackSamples[s].pos;
        const dx = vx - sp.x;
        const dz = vz - sp.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < minDist) {
          minDist = d2;
          nearestY = sp.y;
        }
      }
      const dist = Math.sqrt(minDist);

      let h =
        Math.sin(vx * 0.022) * Math.cos(vz * 0.022) * 11 +
        Math.sin(vx * 0.045 + 1.2) * 4.5 +
        Math.cos(vz * 0.038 - 0.6) * 4.5;
      if (dist > 70) h += Math.min(26, (dist - 70) * 0.16);

      const blend = Math.max(0, Math.min(1, (dist - 15) / 20));
      const finalY = (nearestY - 0.55) * (1 - blend) + Math.max(-0.8, h) * blend;
      posAttr.setY(i, finalY);

      const col = cLow.clone().lerp(cMid, Math.min(1, Math.max(0, (finalY + 1) / 10)));
      if (finalY > 10) col.lerp(cHigh, Math.min(1, (finalY - 10) / 16));
      colors.push(col.r, col.g, col.b);
    }
    terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    terrainGeo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
    });
    const terrain = new THREE.Mesh(terrainGeo, terrainMat);
    terrain.receiveShadow = true;
    this.scene.add(terrain);
  }

  private buildSkyAndClouds() {
    const skyGeo = new THREE.SphereGeometry(390, 32, 24);
    const skyMat = new THREE.MeshBasicMaterial({
      map: createSkyTexture(),
      side: THREE.BackSide,
    });
    this.scene.add(new THREE.Mesh(skyGeo, skyMat));

    const sunGroup = new THREE.Group();
    sunGroup.position.set(140, 145, -180);
    const sunCore = new THREE.Mesh(
      new THREE.SphereGeometry(16, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0xfffbeb })
    );
    const sunHalo = new THREE.Mesh(
      new THREE.SphereGeometry(28, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.25 })
    );
    sunGroup.add(sunCore, sunHalo);
    this.scene.add(sunGroup);

    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.85,
      emissive: 0xe0f2fe,
      emissiveIntensity: 0.2,
    });
    for (let i = 0; i < 18; i++) {
      const cg = new THREE.Group();
      const puffs = 3 + (i % 3);
      for (let p = 0; p < puffs; p++) {
        const r = 6 + Math.random() * 5;
        const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 12), cloudMat);
        puff.position.set(
          (p - puffs / 2) * 7,
          Math.random() * 2.5,
          (Math.random() - 0.5) * 4
        );
        puff.scale.y = 0.65;
        cg.add(puff);
      }
      const ang = (i / 18) * Math.PI * 2;
      const rad = 140 + Math.random() * 120;
      cg.position.set(Math.cos(ang) * rad, 65 + Math.random() * 38, Math.sin(ang) * rad);
      cg.userData = { angle: ang, radius: rad, speed: 0.004 + Math.random() * 0.004 };
      this.scene.add(cg);
      this.clouds.push(cg);
    }
  }

  private buildGrandCastle() {
    const f = this.getTrackFrame(0.995);
    const castle = new THREE.Group();
    castle.position.copy(f.pos).addScaledVector(f.tangent, 26);
    castle.position.y = f.pos.y - 0.4;
    castle.rotation.y = Math.atan2(-f.tangent.x, -f.tangent.z);

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xfef3e2, roughness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      roughness: 0.4,
      metalness: 0.25,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0xe11d48,
      roughness: 0.38,
      metalness: 0.15,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.22,
      metalness: 0.75,
    });
    const darkGateMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.6,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.25,
    });

    const base = new THREE.Mesh(new THREE.BoxGeometry(36, 3, 28), stoneMat);
    base.position.y = 1.5;
    base.receiveShadow = true;
    castle.add(base);

    const keep = new THREE.Mesh(new THREE.BoxGeometry(24, 15, 18), stoneMat);
    keep.position.set(0, 10.5, 0);
    keep.castShadow = true;
    keep.receiveShadow = true;
    castle.add(keep);

    const gateArch = new THREE.Mesh(
      new THREE.CylinderGeometry(4.5, 4.5, 2.2, 20, 1, false, 0, Math.PI),
      darkGateMat
    );
    gateArch.rotation.z = Math.PI / 2;
    gateArch.rotation.y = Math.PI / 2;
    gateArch.position.set(0, 8.2, 8.8);
    const gateBody = new THREE.Mesh(new THREE.BoxGeometry(9, 5.4, 2.2), darkGateMat);
    gateBody.position.set(0, 5.5, 8.8);
    const gateFrame = new THREE.Mesh(new THREE.BoxGeometry(10.5, 1.2, 2.6), trimMat);
    gateFrame.position.set(0, 13.3, 8.8);
    castle.add(gateArch, gateBody, gateFrame);

    const emblem = new THREE.Mesh(new THREE.CircleGeometry(2.6, 20), goldMat);
    emblem.position.set(0, 15.6, 9.2);
    castle.add(emblem);

    const addTurret = (x: number, z: number, radius: number, height: number, roofH: number) => {
      const tg = new THREE.Group();
      tg.position.set(x, 3, z);

      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius * 1.06, height, 18),
        stoneMat
      );
      cyl.position.y = height / 2;
      cyl.castShadow = true;
      tg.add(cyl);

      const ring = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 1.15, radius * 1.15, 1.2, 18),
        trimMat
      );
      ring.position.y = height;
      tg.add(ring);

      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(radius * 1.25, roofH, 18),
        roofMat
      );
      roof.position.y = height + roofH / 2 + 0.5;
      roof.castShadow = true;
      tg.add(roof);

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 4.5, 8), goldMat);
      pole.position.y = height + roofH + 2.2;
      tg.add(pole);

      const flag = new THREE.Mesh(
        new THREE.PlaneGeometry(3.4, 1.8),
        new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          side: THREE.DoubleSide,
          emissive: 0xd97706,
          emissiveIntensity: 0.25,
        })
      );
      flag.position.set(1.7, height + roofH + 3.4, 0);
      tg.add(flag);
      this.castleFlags.push(flag);

      castle.add(tg);
    };

    addTurret(-13, 9, 3.6, 17, 8.5);
    addTurret(13, 9, 3.6, 17, 8.5);
    addTurret(-13, -9, 3.8, 20, 9.5);
    addTurret(13, -9, 3.8, 20, 9.5);
    addTurret(0, -1, 5.2, 27, 13.5);

    this.scene.add(castle);
  }

  private buildFerrisWheel() {
    const fw = new THREE.Group();
    fw.position.set(-68, 4, -22);
    fw.rotation.y = 0.55;

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.35,
      metalness: 0.55,
    });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 });
    const legGeo = new THREE.CylinderGeometry(0.65, 1.1, 34, 10);

    [
      [-8, -3, 0.24],
      [8, -3, -0.24],
      [-8, 3, 0.24],
      [8, 3, -0.24],
    ].forEach(([x, z, rotZ]) => {
      const leg = new THREE.Mesh(legGeo, steelMat);
      leg.position.set(x, 15, z);
      leg.rotation.z = rotZ;
      fw.add(leg);
    });

    const wheel = new THREE.Group();
    wheel.position.set(0, 31, 0);

    const ringGeo = new THREE.TorusGeometry(20, 0.55, 10, 48);
    const r1 = new THREE.Mesh(ringGeo, steelMat);
    r1.position.z = 1.6;
    const r2 = new THREE.Mesh(ringGeo, steelMat);
    r2.position.z = -1.6;
    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(13, 0.35, 8, 36), redMat);
    wheel.add(r1, r2, innerRing);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 4.5, 16), redMat);
    hub.rotation.x = Math.PI / 2;
    wheel.add(hub);

    const gondolaColors = [0xff2e4c, 0x00a8ff, 0xfacc15, 0x10b981, 0xa855f7, 0xf97316];
    const spokeCount = 14;
    for (let i = 0; i < spokeCount; i++) {
      const a = (i / spokeCount) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 40, 6), steelMat);
      spoke.rotation.z = a;
      wheel.add(spoke);

      const cab = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 2.8, 3.0),
        new THREE.MeshStandardMaterial({
          color: gondolaColors[i % gondolaColors.length],
          roughness: 0.35,
        })
      );
      cab.position.set(Math.cos(a) * 20, Math.sin(a) * 20, 0);
      wheel.add(cab);
    }

    fw.add(wheel);
    this.ferrisWheelGroup = wheel;
    this.scene.add(fw);
  }

  private buildGrandstand() {
    const f = this.getTrackFrame(0.11);
    const gs = new THREE.Group();
    // Place front of grandstand outside the left barrier (-9.8) and face +Z toward the track (+f.right)
    gs.position.copy(f.pos).addScaledVector(f.right, -16.5);
    gs.position.y = f.pos.y - 0.5;
    gs.rotation.y = Math.atan2(f.tangent.x, f.tangent.z) - Math.PI / 2;

    const concMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.35,
      metalness: 0.4,
    });
    const crowdColors = [0xef4444, 0x38bdf8, 0xfacc15, 0x22c55e, 0xf472b6, 0xffffff];

    for (let tier = 0; tier < 6; tier++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(44, 1.5, 2.4), concMat);
      step.position.set(0, 1.2 + tier * 1.45, -tier * 2.1);
      step.castShadow = true;
      step.receiveShadow = true;
      gs.add(step);

      for (let s = -19; s <= 19; s += 2.2) {
        const fan = new THREE.Mesh(
          new THREE.BoxGeometry(0.9, 1.15, 0.9),
          new THREE.MeshStandardMaterial({
            color: crowdColors[Math.floor(Math.random() * crowdColors.length)],
          })
        );
        fan.position.set(s, 2.45 + tier * 1.45, -tier * 2.1);
        gs.add(fan);
      }
    }

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(46, 0.8, 16), roofMat);
    canopy.position.set(0, 14.5, -5.5);
    canopy.rotation.x = 0.14;
    canopy.castShadow = true;
    gs.add(canopy);

    [-20, -7, 7, 20].forEach((px) => {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 14, 8), concMat);
      col.position.set(px, 7.5, -12.2);
      gs.add(col);
    });

    this.scene.add(gs);
  }

  private buildPiranhaPlant(tPos: number, side: number) {
    const f = this.getTrackFrame(tPos);
    const group = new THREE.Group();
    group.position.copy(f.pos).addScaledVector(f.right, side * (this.TRACK_WIDTH / 2 + 3.9));
    group.position.y = f.pos.y - 0.5;
    const lookDir = f.right.clone().multiplyScalar(-side);
    group.rotation.y = Math.atan2(lookDir.x, lookDir.z);

    const pipeMat = new THREE.MeshStandardMaterial({
      color: 0x16a34a,
      roughness: 0.25,
      metalness: 0.25,
    });
    const pipeBody = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 3.6, 18), pipeMat);
    pipeBody.position.y = 1.8;
    pipeBody.castShadow = true;
    const pipeRim = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.15, 1.0, 18), pipeMat);
    pipeRim.position.y = 3.7;
    pipeRim.castShadow = true;
    const pipeHole = new THREE.Mesh(
      new THREE.CylinderGeometry(1.45, 1.45, 0.3, 16),
      new THREE.MeshBasicMaterial({ color: 0x052e16 })
    );
    pipeHole.position.y = 4.15;
    group.add(pipeBody, pipeRim, pipeHole);

    const plantPivot = new THREE.Group();
    plantPivot.position.y = 4.0;

    const stemMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.55 });
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 4.2, 10), stemMat);
    stem.position.y = 2.0;
    stem.castShadow = true;
    plantPivot.add(stem);

    [-1, 1].forEach((ls) => {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(1.1, 10, 8), stemMat);
      leaf.scale.set(1.3, 0.22, 0.7);
      leaf.position.set(ls * 1.1, 1.8, 0);
      leaf.rotation.z = ls * 0.45;
      plantPivot.add(leaf);
    });

    const headMat = new THREE.MeshStandardMaterial({
      map: createPolkaDotTexture('#dc2626', '#ffffff'),
      roughness: 0.35,
    });
    const lipMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
    const mouthInsideMat = new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      side: THREE.DoubleSide,
    });

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 4.3, 0.3);

    const upperJaw = new THREE.Group();
    const upperDome = new THREE.Mesh(
      new THREE.SphereGeometry(2.05, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.52),
      headMat
    );
    upperDome.rotation.x = Math.PI * 0.15;
    upperDome.castShadow = true;
    const upperLip = new THREE.Mesh(new THREE.TorusGeometry(1.98, 0.28, 8, 22), lipMat);
    upperLip.rotation.x = Math.PI / 2 + Math.PI * 0.15;
    upperJaw.add(upperDome, upperLip);

    const toothGeo = new THREE.ConeGeometry(0.24, 0.72, 6);
    for (let k = -2; k <= 2; k++) {
      const tooth = new THREE.Mesh(toothGeo, lipMat);
      tooth.position.set(k * 0.65, -0.25, 1.55 - Math.abs(k) * 0.22);
      tooth.rotation.x = Math.PI;
      upperJaw.add(tooth);
    }

    const lowerJaw = new THREE.Group();
    const lowerDome = new THREE.Mesh(
      new THREE.SphereGeometry(2.0, 18, 14, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.52),
      headMat
    );
    lowerDome.rotation.x = -Math.PI * 0.15;
    const lowerLip = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.28, 8, 22), lipMat);
    lowerLip.rotation.x = Math.PI / 2 - Math.PI * 0.15;
    const tongue = new THREE.Mesh(new THREE.SphereGeometry(1.25, 12, 10), mouthInsideMat);
    tongue.scale.set(1, 0.4, 1);
    lowerJaw.add(lowerDome, lowerLip, tongue);

    headGroup.add(upperJaw, lowerJaw);
    plantPivot.add(headGroup);
    group.add(plantPivot);

    this.scene.add(group);
    this.piranhaPlants.push({
      group,
      pivot: plantPivot,
      upperJaw,
      lowerJaw,
      phase: Math.random() * Math.PI * 2,
      tPos,
    });
  }

  private buildGiantMushroomsAndPipes() {
    const stalkMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.7 });
    const redCapMat = new THREE.MeshStandardMaterial({
      map: createPolkaDotTexture('#ef4444', '#ffffff'),
      roughness: 0.35,
    });
    const cyanCapMat = new THREE.MeshStandardMaterial({
      map: createPolkaDotTexture('#0ea5e9', '#ffffff'),
      roughness: 0.35,
    });
    const greenPipeMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      roughness: 0.28,
      metalness: 0.2,
    });

    const mushroomLocations: [number, number, number, number, boolean][] = [
      [-75, 2, -62, 1.3, true],
      [-58, 3, -78, 1.7, true],
      [45, 5, -92, 1.6, false],
      [86, 4, -55, 1.4, true],
      [98, 5, 26, 1.8, false],
      [42, 4, 72, 1.5, true],
      [-28, 3, 92, 1.3, false],
      [10, 3, -18, 1.25, true],
      [30, 3, -12, 0.95, false],
    ];

    mushroomLocations.forEach(([x, y, z, sc, isRed]) => {
      const mg = new THREE.Group();
      mg.position.set(x, y, z);
      mg.scale.setScalar(sc);

      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.8, 7.5, 14), stalkMat);
      stalk.position.y = 3.5;
      stalk.castShadow = true;
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(5.6, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
        isRed ? redCapMat : cyanCapMat
      );
      cap.position.y = 6.2;
      cap.castShadow = true;
      mg.add(stalk, cap);
      this.scene.add(mg);
    });

    [
      [-62, 5, -66, 11],
      [68, 4, -76, 13],
      [88, 5, -8, 10],
    ].forEach(([x, y, z, h]) => {
      const pg = new THREE.Group();
      pg.position.set(x, y, z);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, h, 18), greenPipeMat);
      body.position.y = h / 2;
      body.castShadow = true;
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(3.85, 3.85, 2.2, 18), greenPipeMat);
      rim.position.y = h;
      pg.add(body, rim);
      this.scene.add(pg);
    });
  }

  private buildVaultGates() {
    const gates = [
      {
        t: 0.28,
        title: 'VAULT 1 • EASY',
        sub: 'IGNITION TRACK • 250 PTS',
        color: 0x10b981,
        hex: '#10B981',
      },
      {
        t: 0.62,
        title: 'VAULT 2 • MEDIUM',
        sub: 'CYBER CIRCUIT • 600 PTS',
        color: 0xf59e0b,
        hex: '#F59E0B',
      },
      {
        t: 0.955,
        title: 'FINAL CASTLE VAULT',
        sub: 'HARD • 1000 PTS FINISH',
        color: 0xff2e4c,
        hex: '#FF2E4C',
      },
    ];

    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.35,
      metalness: 0.65,
    });
    const boxTex = createMysteryBoxTexture();
    const boxMat = new THREE.MeshStandardMaterial({
      map: boxTex,
      roughness: 0.25,
      metalness: 0.35,
      emissive: 0xd97706,
      emissiveIntensity: 0.28,
    });

    gates.forEach((g, idx) => {
      const f = this.getTrackFrame(g.t);
      const arch = new THREE.Group();
      arch.position.copy(f.pos);
      arch.rotation.y = Math.atan2(f.tangent.x, f.tangent.z);

      const span = this.TRACK_WIDTH / 2 + 2.4;
      const h = 11.2;

      [-span, span].forEach((px) => {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(1.6, h, 2.2), pillarMat);
        pil.position.set(px, h / 2, 0);
        pil.castShadow = true;
        arch.add(pil);

        const stripMat = new THREE.MeshBasicMaterial({ color: g.color });
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.45, h - 1, 2.35), stripMat);
        strip.position.set(px + (px > 0 ? -0.65 : 0.65), h / 2, 0);
        arch.add(strip);
        this.vaultGateLights.push(stripMat);
      });

      const signTex = createVaultSignTexture(g.title, g.sub, g.hex);
      const signMesh = new THREE.Mesh(new THREE.BoxGeometry(span * 2 + 2.4, 3.2, 1.4), [
        pillarMat,
        pillarMat,
        pillarMat,
        pillarMat,
        new THREE.MeshBasicMaterial({ map: signTex }),
        new THREE.MeshBasicMaterial({ map: signTex }),
      ]);
      signMesh.position.set(0, h + 0.5, 0);
      signMesh.castShadow = true;
      arch.add(signMesh);

      if (idx < 2) {
        [-4.8, 0, 4.8].forEach((bx, bi) => {
          const mBox = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.75, 1.75), boxMat);
          mBox.position.set(bx, 3.4, 0);
          arch.add(mBox);
          this.mysteryBoxes.push({ mesh: mBox, baseY: 3.4, phase: idx * 2 + bi * 1.3 });
        });
      }

      this.scene.add(arch);
    });
  }

  private createF1Car(index: number): InternalCar {
    const liv = CAR_LIVERIES[index];
    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();
    root.add(bodyPivot);

    const primaryMat = new THREE.MeshStandardMaterial({
      color: liv.color,
      roughness: 0.24,
      metalness: 0.42,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: liv.accent,
      roughness: 0.28,
      metalness: 0.45,
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: liv.accent,
      emissive: liv.accent,
      emissiveIntensity: 0.35,
      roughness: 0.3,
    });

    const floor = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.16, 4.9), this.sharedCarbonMat);
    floor.position.set(0, 0.38, 0);
    floor.castShadow = true;
    bodyPivot.add(floor);

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.62, 3.2), primaryMat);
    chassis.position.set(0, 0.76, -0.35);
    chassis.castShadow = true;
    bodyPivot.add(chassis);

    const noseGeo = new THREE.CylinderGeometry(0.24, 0.56, 2.2, 6);
    noseGeo.rotateX(Math.PI / 2);
    const nose = new THREE.Mesh(noseGeo, primaryMat);
    nose.scale.set(1.15, 0.55, 1);
    nose.position.set(0, 0.66, 2.15);
    nose.castShadow = true;
    bodyPivot.add(nose);

    const decalBg = liv.color === 0xf8fafc ? '#0f172a' : '#ffffff';
    const decalFg = liv.color === 0xf8fafc ? '#38bdf8' : '#0f172a';
    const decalPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.76, 0.52),
      new THREE.MeshBasicMaterial({
        map: createNoseDecalTexture(liv.symbol, decalBg, decalFg),
        transparent: true,
      })
    );
    decalPlane.rotation.x = -Math.PI / 2 + 0.12;
    decalPlane.position.set(0, 0.94, 1.92);
    bodyPivot.add(decalPlane);

    [-0.86, 0.86].forEach((sx) => {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.52, 2.25), primaryMat);
      pod.position.set(sx, 0.72, -0.35);
      pod.castShadow = true;
      bodyPivot.add(pod);

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.13, 2.1), accentMat);
      stripe.position.set(sx, 0.82, -0.35);
      bodyPivot.add(stripe);
    });

    const airbox = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.52, 1.6), primaryMat);
    airbox.position.set(0, 1.24, -0.95);
    airbox.castShadow = true;
    bodyPivot.add(airbox);

    const frontWing = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.13, 0.72), accentMat);
    frontWing.position.set(0, 0.36, 2.82);
    frontWing.castShadow = true;
    bodyPivot.add(frontWing);

    [-1.32, 1.32].forEach((ex) => {
      const ep = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.44, 0.82), primaryMat);
      ep.position.set(ex, 0.5, 2.8);
      bodyPivot.add(ep);
    });

    const ledMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    [-0.78, 0.78].forEach((lx) => {
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.12), ledMat);
      led.position.set(lx, 0.44, 3.16);
      bodyPivot.add(led);
    });

    const rwMain = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.16, 0.62), this.sharedCarbonMat);
    rwMain.position.set(0, 1.62, -2.32);
    rwMain.castShadow = true;
    const rwFlap = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.22, 0.18), accentMat);
    rwFlap.position.set(0, 1.8, -2.52);
    rwFlap.rotation.x = -0.35;
    bodyPivot.add(rwMain, rwFlap);

    [-1.06, 1.06].forEach((rx) => {
      const rep = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.05, 0.85), primaryMat);
      rep.position.set(rx, 1.38, -2.35);
      bodyPivot.add(rep);
    });

    const tailLight = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.24, 0.12),
      new THREE.MeshBasicMaterial({ color: 0xff1e38 })
    );
    tailLight.position.set(0, 0.68, -2.52);
    bodyPivot.add(tailLight);

    const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.28, 1.1), this.sharedCarbonMat);
    cockpit.position.set(0, 1.02, 0.15);
    bodyPivot.add(cockpit);

    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 12), primaryMat);
    helmet.position.set(0, 1.28, 0.02);
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.31, 12, 10), this.sharedVisorMat);
    visor.scale.set(1.06, 0.48, 0.9);
    visor.position.set(0, 1.3, 0.14);
    bodyPivot.add(helmet, visor);

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.48, 0.055, 8, 16, Math.PI),
      this.sharedCarbonMat
    );
    halo.rotation.x = Math.PI / 2 - 0.12;
    halo.position.set(0, 1.32, 0.18);
    bodyPivot.add(halo);

    const wheels: THREE.Group[] = [];
    const wheelSpecs: [number, number, number, boolean][] = [
      [-1.32, 0.68, 1.85, false],
      [1.32, 0.68, 1.85, false],
      [-1.38, 0.76, -1.65, true],
      [1.38, 0.76, -1.65, true],
    ];
    wheelSpecs.forEach(([wx, wy, wz, isRear]) => {
      const wg = new THREE.Group();
      wg.position.set(wx, wy, wz);
      const tire = new THREE.Mesh(
        isRear ? this.sharedRearTireGeo : this.sharedTireGeo,
        this.sharedTireMat
      );
      tire.castShadow = true;
      wg.add(tire);

      const rimRing = new THREE.Mesh(
        new THREE.TorusGeometry(isRear ? 0.42 : 0.36, 0.06, 8, 16),
        rimMat
      );
      rimRing.rotation.y = Math.PI / 2;
      rimRing.position.x = wx > 0 ? (isRear ? 0.37 : 0.3) : -(isRear ? 0.37 : 0.3);
      wg.add(rimRing);

      bodyPivot.add(wg);
      wheels.push(wg);
    });

    const shieldMesh = new THREE.Mesh(
      new THREE.SphereGeometry(2.85, 22, 16),
      new THREE.MeshPhongMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.28,
        shininess: 120,
        side: THREE.DoubleSide,
      })
    );
    shieldMesh.position.set(0, 1.15, 0.15);
    shieldMesh.visible = false;
    root.add(shieldMesh);

    const nitroGroup = new THREE.Group();
    const outerFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.46, 2.8, 10),
      new THREE.MeshBasicMaterial({ color: 0x00d4ff, transparent: true, opacity: 0.8 })
    );
    outerFlame.rotation.x = -Math.PI / 2;
    outerFlame.position.set(0, 0.68, -3.9);
    const innerFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 1.8, 10),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 })
    );
    innerFlame.rotation.x = -Math.PI / 2;
    innerFlame.position.set(0, 0.68, -3.4);
    nitroGroup.add(outerFlame, innerFlame);
    nitroGroup.visible = false;
    bodyPivot.add(nitroGroup);

    const freezeMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(2.55, 0),
      new THREE.MeshPhongMaterial({
        color: 0x7dd3fc,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.38,
        transparent: true,
        opacity: 0.42,
        shininess: 140,
        flatShading: true,
      })
    );
    freezeMesh.scale.set(0.95, 0.78, 1.35);
    freezeMesh.position.set(0, 1.15, 0.1);
    freezeMesh.visible = false;
    root.add(freezeMesh);

    const glitchGroup = new THREE.Group();
    const glitchMat = new THREE.MeshBasicMaterial({ color: 0xe879f9, wireframe: true });
    for (let g = 0; g < 6; g++) {
      const gc = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.65, 0.65), glitchMat);
      const a = (g / 6) * Math.PI * 2;
      gc.position.set(Math.cos(a) * 2.4, 1.4 + (g % 2) * 0.6, Math.sin(a) * 2.4);
      glitchGroup.add(gc);
    }
    glitchGroup.visible = false;
    root.add(glitchGroup);

    this.scene.add(root);

    const laneOffsets = [-5.4, -1.8, 1.8, 5.4];
    const baseScore = 40 + Math.floor(Math.random() * 145);

    return {
      id: index,
      teamId: null,
      code: `T${String(index + 1).padStart(2, '0')}`,
      name: liv.name,
      symbol: liv.symbol,
      colorHex: liv.hex,
      root,
      bodyPivot,
      wheels,
      shieldMesh,
      nitroGroup,
      freezeMesh,
      glitchGroup,
      laneOffset: laneOffsets[index % 4] + (Math.random() - 0.5) * 0.6,
      score: baseScore,
      displayScore: baseScore,
      vault: 1,
      speedSkill: 0.78 + Math.random() * 0.48,
      shield: index === 0,
      nitroUntil: 0,
      freezeUntil: 0,
      freezeType: null,
      glitchUntil: 0,
      spinAnim: 0,
      smokeTimer: 0,
      finished: false,
      rank: index + 1,
      labelEl: null,
    };
  }

  private createLeadCrown(): THREE.Group {
    const cg = new THREE.Group();
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.4,
      roughness: 0.2,
      metalness: 0.85,
    });
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.55, 0.45, 12, 1, true),
      goldMat
    );
    cg.add(band);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.55, 6), goldMat);
      spike.position.set(Math.cos(a) * 0.58, 0.45, Math.sin(a) * 0.58);
      cg.add(spike);
    }
    this.scene.add(cg);
    return cg;
  }

  private spawnParticles(
    pos: THREE.Vector3,
    colorHex: number,
    count = 14,
    speed = 8,
    rise = 4,
    life = 0.9,
    scale = 1.0
  ) {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.95,
    });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.particleGeo, mat.clone());
      m.position.copy(pos);
      m.scale.setScalar(scale * (0.6 + Math.random() * 0.7));
      const a = Math.random() * Math.PI * 2;
      const spd = (0.3 + Math.random() * 0.7) * speed;
      const vel = new THREE.Vector3(
        Math.cos(a) * spd,
        rise * (0.4 + Math.random() * 0.9),
        Math.sin(a) * spd
      );
      this.scene.add(m);
      this.activeParticles.push({
        mesh: m,
        vel,
        life,
        maxLife: life,
        gravity: colorHex === 0x334155 ? -2.2 : 12,
      });
    }
  }

  private launchRedShell(attacker: InternalCar, target: InternalCar, liveMode = false) {
    this.audio.redShellLaunch();

    const shell = new THREE.Group();
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.6),
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0x991b1b,
        emissiveIntensity: 0.45,
        roughness: 0.2,
      })
    );
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.92, 0.22, 8, 18),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })
    );
    rim.rotation.x = Math.PI / 2;
    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(1.3, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.26 })
    );
    shell.add(dome, rim, glow);

    const startPos = attacker.root.position.clone().add(new THREE.Vector3(0, 1.8, 0));
    shell.position.copy(startPos);
    this.scene.add(shell);

    this.activeProjectiles.push({
      mesh: shell,
      attacker,
      target,
      startPos,
      progress: 0,
      duration: 1.15,
      liveMode,
    });
  }

  public launchCastleFireworks(bursts = 8) {
    const f = this.getTrackFrame(0.99);
    const castleCenter = f.pos.clone().addScaledVector(f.tangent, 22);
    const fwColors = [0xff2e4c, 0x00d4ff, 0xfacc15, 0x10b981, 0xe879f9, 0xff9f00];
    for (let b = 0; b < bursts; b++) {
      setTimeout(() => {
        if (this.destroyed) return;
        this.audio.fireworkPop();
        const origin = castleCenter.clone().add(
          new THREE.Vector3(
            (Math.random() - 0.5) * 44,
            24 + Math.random() * 20,
            (Math.random() - 0.5) * 32
          )
        );
        this.spawnParticles(origin, fwColors[b % fwColors.length], 24, 15, 8, 1.35, 1.35);
      }, b * 240);
    }
  }

  private createFloatingCarLabels() {
    this.labelsLayer.innerHTML = '';
    this.cars.forEach((c) => {
      const div = document.createElement('div');
      div.className = 'car-tag';
      div.innerHTML = `
        <div class="flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-950/85 border border-white/25 shadow-lg">
          <span class="w-2 h-2 rounded-full shrink-0" style="background:${c.colorHex}"></span>
          <span class="car-tag-code font-mono-code text-[10px] font-extrabold text-white">${c.code}</span>
          <span class="car-tag-fx text-[11px] leading-none"></span>
        </div>`;
      this.labelsLayer.appendChild(div);
      c.labelEl = div;
    });
  }

  private updateProjectedCarLabels(now: number) {
    if (!this.showCarLabels) {
      this.labelsLayer.style.display = 'none';
      return;
    }
    this.labelsLayer.style.display = 'block';
    const w = window.innerWidth;
    const h = window.innerHeight;
    const tmp = new THREE.Vector3();

    this.cars.forEach((c) => {
      if (!c.labelEl) return;
      tmp.copy(c.root.position);
      tmp.y += 3.1;
      tmp.project(this.camera);

      if (tmp.z > 1) {
        c.labelEl.style.opacity = '0';
        return;
      }
      const sx = (tmp.x * 0.5 + 0.5) * w;
      const sy = (-tmp.y * 0.5 + 0.5) * h;

      const dist = this.camera.position.distanceTo(c.root.position);
      const scale = Math.max(0.68, Math.min(1.12, 65 / Math.max(25, dist)));
      const codeSpan = c.labelEl.querySelector('.car-tag-code');
      if (codeSpan) codeSpan.textContent = c.code;
      const fxSpan = c.labelEl.querySelector('.car-tag-fx');
      if (fxSpan) {
        let fx = '';
        if (c.rank === 1) fx += '👑';
        if (c.shield) fx += '🛡️';
        if (c.freezeUntil > now) fx += c.freezeType === 'RED_SHELL' ? '❄️' : '💥';
        if (c.glitchUntil > now) fx += '🌀';
        if (c.nitroUntil > now) fx += '🔥';
        fxSpan.textContent = fx;
      }

      c.labelEl.style.left = `${sx}px`;
      c.labelEl.style.top = `${sy}px`;
      c.labelEl.style.transform = `translate(-50%, -100%) scale(${scale.toFixed(2)})`;
      c.labelEl.style.opacity = dist > 230 ? '0.45' : '1';
    });
  }

  private setupCameraInteraction() {
    const el = this.container;
    const onDown = (x: number, y: number) => {
      this.isDragging = true;
      this.lastPointer = { x, y };
      if (this.cameraMode !== 'orbit') {
        this.cameraMode = 'orbit';
      }
    };
    const onMove = (x: number, y: number) => {
      if (!this.isDragging) return;
      const dx = x - this.lastPointer.x;
      const dy = y - this.lastPointer.y;
      this.lastPointer = { x, y };
      this.orbitAngles.theta -= dx * 0.0055;
      this.orbitAngles.phi = Math.max(0.22, Math.min(1.42, this.orbitAngles.phi - dy * 0.005));
    };
    const onUp = () => {
      this.isDragging = false;
    };

    const onMouseDown = (e: MouseEvent) => onDown(e.clientX, e.clientY);
    const onMouseMove = (e: MouseEvent) => onMove(e.clientX, e.clientY);
    const onWheel = (e: WheelEvent) => {
      if (this.cameraMode !== 'orbit') this.cameraMode = 'orbit';
      this.orbitAngles.radius = Math.max(
        24,
        Math.min(240, this.orbitAngles.radius + e.deltaY * 0.08)
      );
    };
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) onDown(e.touches[0].clientX, e.touches[0].clientY);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 1) onMove(e.touches[0].clientX, e.touches[0].clientY);
    };

    el.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onUp);
    el.addEventListener('wheel', onWheel, { passive: true });
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: true });
    el.addEventListener('touchend', onUp, { passive: true });

    this.cleanupListeners.push(() => {
      el.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onUp);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onUp);
    });
  }

  private updateCamera(dt: number, now: number) {
    const sorted = this.getSortedCars();
    const leader = sorted[0];
    const leadT = leader
      ? Math.min(0.96, 0.078 + (leader.displayScore / 1000) * 0.882)
      : 0.078;
    const leadFrame = this.getTrackFrame(leadT);

    const desiredPos = new THREE.Vector3();
    const desiredLook = new THREE.Vector3();

    let effectiveMode: CameraMode = this.cameraMode;
    if (this.cameraMode === 'auto') {
      this.autoCamTimer += dt;
      if (this.autoCamTimer > 9.5) {
        this.autoCamTimer = 0;
        this.autoCamSubMode = (this.autoCamSubMode + 1) % 3;
      }
      effectiveMode = (['hero', 'chase', 'overview'] as CameraMode[])[this.autoCamSubMode];
    }

    if (effectiveMode === 'chase') {
      desiredPos
        .copy(leadFrame.pos)
        .addScaledVector(leadFrame.tangent, -24)
        .addScaledVector(leadFrame.right, Math.sin(now * 0.35) * 8)
        .add(new THREE.Vector3(0, 12.5, 0));
      desiredLook
        .copy(leadFrame.pos)
        .addScaledVector(leadFrame.tangent, 18)
        .add(new THREE.Vector3(0, 2.0, 0));
    } else if (effectiveMode === 'hero') {
      const aheadFrame = this.getTrackFrame(Math.min(0.98, leadT + 0.065));
      desiredPos
        .copy(aheadFrame.pos)
        .addScaledVector(aheadFrame.right, 6.5)
        .add(new THREE.Vector3(0, 5.2, 0));
      desiredLook.copy(leadFrame.pos).add(new THREE.Vector3(0, 1.8, 0));
    } else if (effectiveMode === 'overview') {
      const angle = now * 0.08 + 0.35;
      desiredPos.set(Math.cos(angle) * 142, 74, Math.sin(angle) * 136);
      desiredLook.set(-4, 4, -12);
    } else {
      const { theta, phi, radius } = this.orbitAngles;
      desiredPos.set(
        this.orbitTarget.x + radius * Math.sin(phi) * Math.sin(theta),
        this.orbitTarget.y + radius * Math.cos(phi),
        this.orbitTarget.z + radius * Math.sin(phi) * Math.cos(theta)
      );
      desiredLook.copy(this.orbitTarget);
    }

    const smooth = effectiveMode === 'orbit' ? 0.14 : Math.min(1, dt * 2.4);
    this.camPosCurrent.lerp(desiredPos, smooth);
    this.camLookCurrent.lerp(desiredLook, smooth);
    this.camera.position.copy(this.camPosCurrent);
    this.camera.lookAt(this.camLookCurrent);
  }

  private emitHudSnapshot(now: number) {
    const sorted = this.getSortedCars();
    sorted.forEach((c, idx) => (c.rank = idx + 1));

    this.callbacks.onHudTick({
      cars: sorted.map((c) => ({
        id: c.id,
        teamId: c.teamId,
        code: c.code,
        name: c.name,
        symbol: c.symbol,
        colorHex: c.colorHex,
        score: c.score,
        vault: c.vault,
        rank: c.rank,
        shield: c.shield,
        isNitro: c.nitroUntil > now,
        isFrozen: c.freezeUntil > now,
        freezeType: c.freezeType,
        isGlitch: c.glitchUntil > now,
        finished: c.finished,
      })),
      raceRemainingSec: this.raceRemainingSec,
      starLapActive: this.starLapRemaining > 0 || this.liveStarLapActive,
      vault1Winner: this.vault1FirstTeam,
      vault2Winner: this.vault2FirstTeam,
      vault3Winner: this.vault3FirstTeam,
    });
  }

  private animate = () => {
    if (this.destroyed) return;
    this.rafId = requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, this.clock.getDelta());
    const now = this.clock.elapsedTime;

    if (this.ferrisWheelGroup) this.ferrisWheelGroup.rotation.z += dt * 0.18;

    this.piranhaPlants.forEach((p) => {
      const chomp = Math.abs(Math.sin(now * 3.8 + p.phase));
      p.upperJaw.rotation.x = -0.15 - chomp * 0.42;
      p.lowerJaw.rotation.x = 0.15 + chomp * 0.42;
      p.pivot.rotation.z = Math.sin(now * 1.9 + p.phase) * 0.14;
      p.pivot.rotation.x = Math.sin(now * 2.6 + p.phase) * 0.12;
    });

    this.mysteryBoxes.forEach((b) => {
      b.mesh.rotation.y += dt * 1.8;
      b.mesh.rotation.x = Math.sin(now * 2 + b.phase) * 0.2;
      b.mesh.position.y = b.baseY + Math.sin(now * 3.2 + b.phase) * 0.42;
    });

    this.castleFlags.forEach((fl, idx) => {
      fl.rotation.y = Math.sin(now * 4.5 + idx) * 0.35;
    });

    this.clouds.forEach((c) => {
      c.userData.angle += dt * c.userData.speed;
      c.position.x = Math.cos(c.userData.angle) * c.userData.radius;
      c.position.z = Math.sin(c.userData.angle) * c.userData.radius;
    });

    if (this.starLapRemaining > 0 || this.liveStarLapActive) {
      if (this.starLapRemaining > 0) {
        this.starLapRemaining = Math.max(0, this.starLapRemaining - dt);
      }
      const hue = (now * 0.45) % 1;
      this.vaultGateLights.forEach((mat) => mat.color.setHSL(hue, 0.95, 0.55));
      if (this.starLapRemaining === 0 && !this.liveStarLapActive) {
        [0x10b981, 0x10b981, 0xf59e0b, 0xf59e0b, 0xff2e4c, 0xff2e4c].forEach((hex, idx) => {
          if (this.vaultGateLights[idx]) this.vaultGateLights[idx].color.setHex(hex);
        });
      }
    }

    // Demo auto-simulation only runs when NOT in live Supabase mode
    if (!this.isLiveMode && this.simRunning) {
      this.raceRemainingSec = Math.max(0, this.raceRemainingSec - dt);
      const starMult = this.starLapRemaining > 0 ? 1.5 : 1.0;

      this.cars.forEach((c) => {
        const isFrozen = c.freezeUntil > now;
        const isNitro = c.nitroUntil > now;

        if (!isFrozen && !c.finished) {
          const pace =
            (6.2 + Math.sin(now * 0.9 + c.id * 1.7) * 2.8) *
            c.speedSkill *
            (isNitro ? 1.85 : 1.0) *
            starMult;
          c.score = Math.min(1000, c.score + pace * dt);
        }

        if (c.score >= 250 && c.vault < 2) {
          c.vault = 2;
          if (!this.vault1FirstTeam) {
            this.vault1FirstTeam = c.name;
            c.shield = true;
            this.audio.vaultUnlock();
            this.callbacks.onBanner({
              kicker: 'FIRST TO UNLOCK VAULT 1!',
              title: `${c.name.toUpperCase()} BREACHED EASY VAULT!`,
              sub: 'Awarded Glitch Card + Energy Shield until Vault 2',
              icon: '🔓',
              gradientClass: 'from-emerald-500 via-teal-600 to-cyan-600',
            });
            this.callbacks.onFeed(
              '🔓',
              `<strong>${c.name}</strong> unlocked <strong>Vault 1 FIRST</strong> (+Glitch Card & Shield)!`
            );
          }
        }
        if (c.score >= 600 && c.vault < 3) {
          c.vault = 3;
          if (!this.vault2FirstTeam) {
            this.vault2FirstTeam = c.name;
            c.shield = true;
            this.audio.vaultUnlock();
            this.callbacks.onBanner({
              kicker: 'FIRST TO UNLOCK VAULT 2!',
              title: `${c.name.toUpperCase()} ENTERING CASTLE SECTOR!`,
              sub: 'Awarded Glitch Card + Final Energy Shield!',
              icon: '🔑',
              gradientClass: 'from-amber-500 via-orange-500 to-rose-600',
            });
            this.callbacks.onFeed(
              '🔑',
              `<strong>${c.name}</strong> unlocked <strong>Vault 2 FIRST</strong> (+Glitch Card & Shield)!`
            );
          }
        }
        if (c.score >= 1000 && !c.finished) {
          c.finished = true;
          c.vault = 4;
          if (!this.vault3FirstTeam) {
            this.vault3FirstTeam = c.name;
            this.launchCastleFireworks(12);
            this.audio.vaultUnlock();
            this.callbacks.onBanner({
              kicker: 'CHECKERED FLAG!',
              title: `${c.name.toUpperCase()} CONQUERED THE CASTLE!`,
              sub: 'Batch 01 Grand Prix Champion — 1000 PTS!',
              icon: '🏆',
              gradientClass: 'from-rose-600 via-amber-500 to-yellow-500',
            });
            this.callbacks.onFeed(
              '🏆',
              `<strong>${c.name}</strong> crossed the <strong>Castle Finish Line FIRST!</strong>`
            );
          }
        }
      });

      this.autoEventCooldown -= dt;
      if (this.autoEventCooldown <= 0 && !this.vault3FirstTeam) {
        this.autoEventCooldown = 7.0 + Math.random() * 4.0;
        const roll = Math.random();
        if (roll < 0.34) this.triggerDemoRedShell();
        else if (roll < 0.6) this.triggerDemoNitro();
        else if (roll < 0.82) this.triggerDemoBreakdown();
        else this.triggerDemoGlitch();
      }
    }

    const leader = this.getSortedCars()[0];

    // Compute target track (t, lateral) for each car, then resolve any longitudinal overlap
    const carCoords = this.cars.map((c, idx) => {
      c.displayScore += (c.score - c.displayScore) * Math.min(1, dt * 4.5);

      const row = Math.floor(idx / 4);
      const col = idx % 4;
      const gridOffsetT = -(row * 0.018 + (col % 2) * 0.004);
      const gridBlend = Math.max(0, 1 - c.displayScore / 40);
      const t = Math.max(
        0.004,
        Math.min(
          0.96,
          0.078 + Math.min(1, c.displayScore / 1000) * 0.882 + gridOffsetT * gridBlend
        )
      );
      const weave = c.displayScore > 5 ? Math.sin(now * 1.1 + c.id * 2.1) * 0.45 : 0;
      const lateral = Math.max(-6.4, Math.min(6.4, c.laneOffset + weave));
      return { car: c, t, lateral };
    });

    // Separate cars that are in the same lane and too close longitudinally (car length ~5 units => ~0.016 in t)
    for (let i = 0; i < carCoords.length; i++) {
      for (let j = i + 1; j < carCoords.length; j++) {
        const a = carCoords[i];
        const b = carCoords[j];
        if (Math.abs(a.lateral - b.lateral) < 2.9 && Math.abs(a.t - b.t) < 0.017) {
          if (a.t >= b.t) {
            b.t = Math.max(0.004, a.t - 0.017);
          } else {
            a.t = Math.max(0.004, b.t - 0.017);
          }
        }
      }
    }

    carCoords.forEach(({ car: c, t, lateral }) => {
      const frame = this.getTrackFrame(t);
      c.root.position.copy(frame.pos).addScaledVector(frame.right, lateral);
      c.root.position.y += 0.04;

      const lookAtPos = c.root.position.clone().add(frame.tangent);
      c.root.lookAt(lookAtPos);

      const isFrozen = c.freezeUntil > now;
      const isGlitch = c.glitchUntil > now;
      const isNitro = c.nitroUntil > now;

      const wheelSpeed = isFrozen ? 0 : isNitro ? 24 : 13;
      c.wheels.forEach((w) => (w.rotation.x += dt * wheelSpeed));

      if (c.spinAnim > 0) {
        c.spinAnim = Math.max(0, c.spinAnim - dt * 1.15);
        c.bodyPivot.rotation.y = c.spinAnim * Math.PI * 4;
      } else {
        c.bodyPivot.rotation.y = 0;
      }

      c.bodyPivot.position.y = isFrozen
        ? Math.sin(now * 38) * 0.06
        : Math.sin(now * 14 + c.id) * 0.02;

      c.shieldMesh.visible = c.shield;
      if (c.shield) {
        c.shieldMesh.rotation.y += dt * 1.2;
        c.shieldMesh.scale.setScalar(1 + Math.sin(now * 5) * 0.03);
      }

      c.nitroGroup.visible = isNitro;
      if (isNitro) {
        c.nitroGroup.scale.set(1, 1, 0.85 + Math.random() * 0.55);
      }

      c.freezeMesh.visible = isFrozen && c.freezeType === 'RED_SHELL';
      if (c.freezeMesh.visible) {
        c.freezeMesh.rotation.y += dt * 0.8;
      }

      c.glitchGroup.visible = isGlitch;
      if (c.glitchGroup.visible) {
        c.glitchGroup.rotation.y += dt * 4.5;
        c.glitchGroup.rotation.z = Math.sin(now * 12) * 0.35;
      }

      if (isFrozen && c.freezeType === 'BREAKDOWN') {
        c.smokeTimer -= dt;
        if (c.smokeTimer <= 0) {
          c.smokeTimer = 0.14;
          this.spawnParticles(
            c.root.position.clone().add(new THREE.Vector3(0, 1.2, 0.5)),
            0x334155,
            2,
            1.8,
            3.2,
            0.85,
            1.25
          );
        }
      }
    });

    if (this.leadCrown) {
      this.leadCrown.visible = Boolean(leader && leader.score > 0);
      if (leader && this.leadCrown.visible) {
        this.leadCrown.position
          .copy(leader.root.position)
          .add(new THREE.Vector3(0, 2.55 + Math.sin(now * 5) * 0.18, 0));
        this.leadCrown.rotation.y += dt * 2.2;
      }
    }

    for (let i = this.activeProjectiles.length - 1; i >= 0; i--) {
      const p = this.activeProjectiles[i];
      p.progress += dt / p.duration;
      const targetPos = p.target.root.position.clone().add(new THREE.Vector3(0, 1.2, 0));

      if (p.progress >= 1) {
        this.scene.remove(p.mesh);
        this.activeProjectiles.splice(i, 1);

        if (!p.liveMode) {
          if (p.target.shield) {
            p.target.shield = false;
            this.audio.shieldDeflect();
            this.spawnParticles(targetPos, 0x38bdf8, 22, 12, 6, 0.9, 1.1);
            this.callbacks.onBanner({
              kicker: 'SHIELD DEFLECTED!',
              title: `${p.target.name.toUpperCase()} BLOCKED RED SHELL!`,
              sub: `${p.attacker.name}'s attack shattered against the Vault Shield!`,
              icon: '🛡️',
              gradientClass: 'from-sky-500 via-cyan-600 to-blue-700',
            });
            this.callbacks.onFeed(
              '🛡️',
              `<strong>${p.target.name}</strong>'s Shield deflected <strong>${p.attacker.name}</strong>'s Red Shell!`
            );
          } else {
            p.target.freezeUntil = now + 7.5;
            p.target.freezeType = 'RED_SHELL';
            p.target.spinAnim = 1.0;
            this.audio.impact();
            this.spawnParticles(targetPos, 0xff2e4c, 24, 13, 7, 1.0, 1.15);
            this.spawnParticles(targetPos, 0x7dd3fc, 14, 9, 6, 0.9, 1.0);
            this.callbacks.onBanner({
              kicker: 'DIRECT RED SHELL HIT!',
              title: `${p.target.name.toUpperCase()} FROZEN FOR 10s!`,
              sub: `Precision EMP strike by ${p.attacker.name}!`,
              icon: '❄️',
              gradientClass: 'from-rose-600 via-red-600 to-pink-700',
            });
            this.callbacks.onFeed(
              '❄️',
              `<strong>${p.target.name}</strong> was <strong>FROZEN</strong> by <strong>${p.attacker.name}</strong>'s Red Shell!`
            );
          }
        } else {
          this.audio.impact();
          this.spawnParticles(targetPos, 0xff2e4c, 24, 13, 7, 1.0, 1.15);
        }
      } else {
        p.mesh.position.lerpVectors(p.startPos, targetPos, p.progress);
        p.mesh.position.y += Math.sin(p.progress * Math.PI) * 9.5;
        p.mesh.rotation.y += dt * 16;
        if (Math.random() < 0.55) {
          this.spawnParticles(p.mesh.position.clone(), 0xff453a, 1, 1.5, 0.8, 0.32, 0.65);
        }
      }
    }

    for (let i = this.activeParticles.length - 1; i >= 0; i--) {
      const pt = this.activeParticles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.scene.remove(pt.mesh);
        (pt.mesh.material as THREE.Material).dispose();
        this.activeParticles.splice(i, 1);
      } else {
        pt.vel.y -= pt.gravity * dt;
        pt.mesh.position.addScaledVector(pt.vel, dt);
        (pt.mesh.material as THREE.MeshBasicMaterial).opacity = pt.life / pt.maxLife;
      }
    }

    this.updateCamera(dt, now);
    this.renderer.render(this.scene, this.camera);
    this.updateProjectedCarLabels(now);

    this.uiSyncAccumulator += dt;
    if (this.uiSyncAccumulator >= 0.25) {
      this.uiSyncAccumulator = 0;
      this.emitHudSnapshot(now);
    }
  };
}
