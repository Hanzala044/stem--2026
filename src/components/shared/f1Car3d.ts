import * as THREE from 'three';

export interface LiverySpec3D {
  color: number;
  hex: string;
  accent: number;
  symbol: string;
  name: string;
}

export const CAR_LIVERIES_3D: LiverySpec3D[] = [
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

export interface F1CarMeshBundle {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  wheels: THREE.Group[];
  shieldMesh: THREE.Mesh;
  nitroGroup: THREE.Group;
  freezeMesh: THREE.Mesh;
  glitchGroup: THREE.Group;
  livery: LiverySpec3D;
}

/**
 * Builds the exact 3D Formula 1 car model used in the Projector Grand Prix.
 */
export function buildF1CarModel(liveryIndex: number, castShadow = true): F1CarMeshBundle {
  const idx =
    ((liveryIndex % CAR_LIVERIES_3D.length) + CAR_LIVERIES_3D.length) % CAR_LIVERIES_3D.length;
  const liv = CAR_LIVERIES_3D[idx];

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const tireGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.58, 16);
  tireGeo.rotateZ(Math.PI / 2);
  const rearTireGeo = new THREE.CylinderGeometry(0.76, 0.76, 0.72, 16);
  rearTireGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.88, metalness: 0.05 });
  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.45, metalness: 0.5 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x020617, roughness: 0.08, metalness: 0.95 });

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

  const floor = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.16, 4.9), carbonMat);
  floor.position.set(0, 0.38, 0);
  floor.castShadow = castShadow;
  bodyPivot.add(floor);

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.62, 3.2), primaryMat);
  chassis.position.set(0, 0.76, -0.35);
  chassis.castShadow = castShadow;
  bodyPivot.add(chassis);

  const noseGeo = new THREE.CylinderGeometry(0.24, 0.56, 2.2, 6);
  noseGeo.rotateX(Math.PI / 2);
  const nose = new THREE.Mesh(noseGeo, primaryMat);
  nose.scale.set(1.15, 0.55, 1);
  nose.position.set(0, 0.66, 2.15);
  nose.castShadow = castShadow;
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
    pod.castShadow = castShadow;
    bodyPivot.add(pod);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.13, 2.1), accentMat);
    stripe.position.set(sx, 0.82, -0.35);
    bodyPivot.add(stripe);
  });

  const airbox = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.52, 1.6), primaryMat);
  airbox.position.set(0, 1.24, -0.95);
  airbox.castShadow = castShadow;
  bodyPivot.add(airbox);

  const frontWing = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.13, 0.72), accentMat);
  frontWing.position.set(0, 0.36, 2.82);
  frontWing.castShadow = castShadow;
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

  const rwMain = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.16, 0.62), carbonMat);
  rwMain.position.set(0, 1.62, -2.32);
  rwMain.castShadow = castShadow;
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

  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.28, 1.1), carbonMat);
  cockpit.position.set(0, 1.02, 0.15);
  bodyPivot.add(cockpit);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 12), primaryMat);
  helmet.position.set(0, 1.28, 0.02);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.31, 12, 10), visorMat);
  visor.scale.set(1.06, 0.48, 0.9);
  visor.position.set(0, 1.3, 0.14);
  bodyPivot.add(helmet, visor);

  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.055, 8, 16, Math.PI), carbonMat);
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
    const tire = new THREE.Mesh(isRear ? rearTireGeo : tireGeo, tireMat);
    tire.castShadow = castShadow;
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

  return {
    root,
    bodyPivot,
    wheels,
    shieldMesh,
    nitroGroup,
    freezeMesh,
    glitchGroup,
    livery: liv,
  };
}
