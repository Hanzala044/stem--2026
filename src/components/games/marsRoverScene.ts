import * as THREE from 'three';
import {
  ALL_LUNAR_SPAWNS,
  LUNAR_ARENA_LIMIT,
  marsMission,
  roverConditions,
  type RemoteRoverPose,
  type RoverState,
} from '../../lib/marsRover';
import { getLivery } from '../../lib/liveries';

export interface RoverDrawOptions {
  overhead: boolean;
  orbitingMenu: boolean;
  steerInput: number;
  dt: number;
  camYawOffset: number;
  camPitch: number;
  claimedMask: number;
  remoteRovers: readonly RemoteRoverPose[];
}

export function getLunarTerrainHeight(x: number, z: number) {
  const r = Math.hypot(x, z);
  let h =
    Math.sin(x * 0.021) * Math.cos(z * 0.023) * 1.9 +
    Math.sin(x * 0.055 + z * 0.049) * 0.65 +
    Math.cos(x * 0.12 - z * 0.11) * 0.22;

  // Flatten center Return Hub & perimeter spawn ring slightly for clean landings
  const hubFlatten = Math.min(1, Math.max(0, (r - 22) / 28));
  const spawnRingDist = Math.abs(r - 275);
  const spawnFlatten = Math.min(1, Math.max(0, (spawnRingDist - 8) / 18));
  h *= (0.2 + 0.8 * hubFlatten) * (0.3 + 0.7 * spawnFlatten);

  // Central Permanently Shadowed Polar Crater bowl (r < 95m)
  if (r < 95 && r > 22) {
    const t = Math.sin(((r - 22) / 73) * Math.PI);
    h -= t * 3.8;
  }

  // Enclosing Lunar Crater Rim Mountains outside the 335m arena
  if (r > LUNAR_ARENA_LIMIT + 6) {
    const wall = r - (LUNAR_ARENA_LIMIT + 6);
    const strata = 0.85 + 0.3 * Math.sin(x * 0.04) * Math.cos(z * 0.04);
    const rawWall = Math.min(54, Math.pow(wall * 0.24, 1.48) * 4.8 * strata);
    h += Math.floor(rawWall / 4) * 3.1 + (rawWall % 4) * 0.75;
  }

  // Realistic Impact Craters with Raised Ejecta Rims
  for (const c of marsMission.craters) {
    const d = Math.hypot(x - c.x, z - c.z);
    if (d < c.r * 1.4) {
      const n = d / c.r;
      if (n < 0.84) {
        h -= Math.cos((n / 0.84) * Math.PI * 0.5) * 5.8;
      } else {
        const rim = Math.sin(((n - 0.84) / 0.56) * Math.PI);
        h += rim * 1.9;
      }
    }
  }
  return h;
}

function createLunarRegolithTextures() {
  const size = 512;
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = size;
  diffCanvas.height = size;
  const dctx = diffCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  // Base charcoal-silver lunar mare regolith
  dctx.fillStyle = '#6c7380';
  dctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  let seed = 481516;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Subtle mare dust mottling
  for (let i = 0; i < 240; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const pr = 10 + rand() * 28;
    const light = rand() > 0.5;
    dctx.fillStyle = light ? 'rgba(165, 174, 189, 0.08)' : 'rgba(48, 53, 62, 0.1)';
    dctx.beginPath();
    dctx.arc(px, py, pr, 0, Math.PI * 2);
    dctx.fill();
  }

  // Micro-craters with shadowed bowls and sunlit rims
  for (let i = 0; i < 85; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const cr = 3 + rand() * 9;
    dctx.fillStyle = 'rgba(42, 46, 54, 0.42)';
    dctx.beginPath();
    dctx.arc(cx, cy, cr, 0, Math.PI * 2);
    dctx.fill();
    dctx.strokeStyle = 'rgba(205, 213, 225, 0.25)';
    dctx.lineWidth = 1.2;
    dctx.beginPath();
    dctx.arc(cx, cy, cr + 0.8, 0, Math.PI * 2);
    dctx.stroke();

    bctx.fillStyle = 'rgba(30, 30, 30, 0.55)';
    bctx.beginPath();
    bctx.arc(cx, cy, cr, 0, Math.PI * 2);
    bctx.fill();
  }

  // Thousands of fine lunar basalt grit & pebbles
  for (let i = 0; i < 4600; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const pr = 0.6 + rand() * 2.1;
    const dark = rand() > 0.48;
    dctx.fillStyle = dark ? 'rgba(38, 42, 50, 0.45)' : 'rgba(200, 208, 220, 0.34)';
    dctx.beginPath();
    dctx.arc(px, py, pr, 0, Math.PI * 2);
    dctx.fill();

    bctx.fillStyle = dark ? 'rgba(40, 40, 40, 0.5)' : 'rgba(225, 225, 225, 0.5)';
    bctx.beginPath();
    bctx.arc(px, py, pr, 0, Math.PI * 2);
    bctx.fill();
  }

  const map = new THREE.CanvasTexture(diffCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(44, 44);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(44, 44);

  return { map, bumpMap };
}

function createEarthTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  const ocean = g.createLinearGradient(0, 0, 0, 256);
  ocean.addColorStop(0, '#075985');
  ocean.addColorStop(0.5, '#0284c7');
  ocean.addColorStop(1, '#0369a1');
  g.fillStyle = ocean;
  g.fillRect(0, 0, 512, 256);

  // Continents
  g.fillStyle = '#22c55e';
  const blobs: Array<[number, number, number, number, number]> = [
    [130, 105, 42, 26, 0.2],
    [170, 145, 28, 36, -0.3],
    [290, 95, 58, 30, 0.1],
    [340, 145, 34, 24, 0.4],
    [435, 165, 28, 18, -0.2],
  ];
  blobs.forEach(([x, y, rx, ry, rot]) => {
    g.beginPath();
    g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
    g.fill();
  });

  // Swirling clouds
  g.fillStyle = 'rgba(255, 255, 255, 0.48)';
  for (let i = 0; i < 24; i++) {
    g.beginPath();
    g.ellipse(((i * 97) % 512), 25 + ((i * 41) % 205), 32 + (i % 4) * 14, 7 + (i % 3) * 4, 0.15, 0, Math.PI * 2);
    g.fill();
  }
  return new THREE.CanvasTexture(c);
}

function createSolarCellTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#091e4a';
  g.fillRect(0, 0, 256, 512);
  g.strokeStyle = '#38bdf8';
  g.lineWidth = 2;
  for (let x = 0; x <= 256; x += 32) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, 512);
    g.stroke();
  }
  for (let y = 0; y <= 512; y += 32) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(256, y);
    g.stroke();
  }
  g.strokeStyle = 'rgba(255, 209, 102, 0.55)';
  g.lineWidth = 1.5;
  for (let x = 16; x < 256; x += 32) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, 512);
    g.stroke();
  }
  return new THREE.CanvasTexture(c);
}

function createGoldFoilTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#d97706';
  g.fillRect(0, 0, 128, 128);
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 180; i++) {
    g.fillStyle = i % 2 === 0 ? 'rgba(254, 240, 138, 0.35)' : 'rgba(146, 64, 14, 0.35)';
    g.beginPath();
    g.moveTo(rand() * 128, rand() * 128);
    g.lineTo(rand() * 128, rand() * 128);
    g.lineTo(rand() * 128, rand() * 128);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createCallsignSprite(label: string, accentColor: string) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(8, 14, 28, 0.88)';
  g.beginPath();
  g.roundRect(6, 8, 244, 48, 14);
  g.fill();
  g.strokeStyle = accentColor;
  g.lineWidth = 3;
  g.stroke();

  g.fillStyle = '#f8fafc';
  g.font = '700 23px Orbitron, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label.slice(0, 16), 128, 33);

  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(8.5, 2.1, 1);
  return { sprite, tex };
}

export function createMarsRoverScene(
  canvas: HTMLCanvasElement,
  ownSeatNo = 1,
  ownLiveryIndex = 0
) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene();
  const vacuumFogColor = new THREE.Color(0x04070e);
  const shadowFogColor = new THREE.Color(0x020307);
  const fog = new THREE.FogExp2(vacuumFogColor.getHex(), 0.0012);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(58, 1, 0.2, 950);
  const textures: THREE.Texture[] = [];

  // Deep-Space Vacuum Sky Dome with Crisp Starfield
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 1024;
  skyCanvas.height = 512;
  const sctx = skyCanvas.getContext('2d')!;
  const skyGrad = sctx.createLinearGradient(0, 0, 0, 512);
  skyGrad.addColorStop(0.0, '#010206');
  skyGrad.addColorStop(0.5, '#04070f');
  skyGrad.addColorStop(1.0, '#0a0f1c');
  sctx.fillStyle = skyGrad;
  sctx.fillRect(0, 0, 1024, 512);

  let starSeed = 7717;
  const sRand = () => {
    starSeed = (starSeed * 16807) % 2147483647;
    return (starSeed - 1) / 2147483646;
  };
  for (let i = 0; i < 1400; i++) {
    const sx = sRand() * 1024;
    const sy = sRand() * 340;
    const r = sRand() > 0.9 ? 1.45 : sRand() > 0.5 ? 0.9 : 0.55;
    const alpha = 0.45 + sRand() * 0.55;
    sctx.fillStyle = i % 11 === 0 ? `rgba(186, 230, 253, ${alpha})` : `rgba(248, 250, 252, ${alpha})`;
    sctx.beginPath();
    sctx.arc(sx, sy, r, 0, Math.PI * 2);
    sctx.fill();
  }
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  textures.push(skyTex);
  scene.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(850, 32, 24),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
    )
  );

  // Hanging Earthrise above the Lunar Horizon
  const earthTex = createEarthTexture();
  textures.push(earthTex);
  const earthGroup = new THREE.Group();
  earthGroup.position.set(-280, 185, -460);
  const earthMesh = new THREE.Mesh(
    new THREE.SphereGeometry(48, 36, 28),
    new THREE.MeshStandardMaterial({
      map: earthTex,
      roughness: 0.72,
      metalness: 0.05,
      emissive: 0x082f49,
      emissiveIntensity: 0.35,
      fog: false,
    })
  );
  const earthAtmo = new THREE.Mesh(
    new THREE.SphereGeometry(51.5, 32, 24),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.16,
      side: THREE.BackSide,
      fog: false,
    })
  );
  earthGroup.add(earthMesh, earthAtmo);
  scene.add(earthGroup);

  // Harsh Vacuum Sunlight + Cool Earthshine Fill
  scene.add(new THREE.HemisphereLight(0x93c5fd, 0x111827, 0.48));
  const sunLight = new THREE.DirectionalLight(0xfff9eb, 2.1);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 260;
  const dCam = 75;
  sunLight.shadow.camera.left = -dCam;
  sunLight.shadow.camera.right = dCam;
  sunLight.shadow.camera.top = dCam;
  sunLight.shadow.camera.bottom = -dCam;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const sunOrb = new THREE.Mesh(
    new THREE.SphereGeometry(16, 20, 20),
    new THREE.MeshBasicMaterial({ color: 0xfffbeb, fog: false })
  );
  scene.add(sunOrb);

  // High-Resolution Bumped & Vertex-Colored Lunar Regolith Surface (820m x 820m)
  const regolithTex = createLunarRegolithTextures();
  textures.push(regolithTex.map, regolithTex.bumpMap);
  {
    const geo = new THREE.PlaneGeometry(820, 820, 220, 220);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors: number[] = [];
    const cMare = new THREE.Color(0x707887);
    const cHighland = new THREE.Color(0xa2aab8);
    const cShadow = new THREE.Color(0x282d38);
    const cRim = new THREE.Color(0x949ba8);
    const tmpColor = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      const vy = getLunarTerrainHeight(vx, vz);
      pos.setY(i, vy);

      const rad = Math.hypot(vx, vz);
      const n = Math.sin(vx * 0.07) * Math.cos(vz * 0.07) * 0.5 + 0.5;
      if (rad < 92 && rad > 22) {
        tmpColor.copy(cShadow).lerp(cMare, Math.max(0, (rad - 68) / 24));
      } else if (vy > 4.5) {
        tmpColor.copy(cRim).lerp(cHighland, Math.min(1, (vy - 4.5) / 18));
      } else {
        tmpColor.copy(cMare).lerp(cHighland, n * 0.38);
      }
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const terrain = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        map: regolithTex.map,
        bumpMap: regolithTex.bumpMap,
        bumpScale: 0.45,
        vertexColors: true,
        roughness: 0.94,
        metalness: 0.04,
      })
    );
    terrain.receiveShadow = true;
    scene.add(terrain);
  }

  // Textures for Rover & Pads
  const solarCellTex = createSolarCellTexture();
  const goldFoilTex = createGoldFoilTexture();
  textures.push(solarCellTex, goldFoilTex);

  const titaniumMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.78, roughness: 0.32 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.72, roughness: 0.42 });
  const whiteCeramicMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.15, roughness: 0.35 });
  const goldFoilMat = new THREE.MeshStandardMaterial({ map: goldFoilTex, metalness: 0.85, roughness: 0.28 });

  // 20 Distinct Perimeter Descent Spawn Pads (1 for each Team/Seat)
  ALL_LUNAR_SPAWNS.forEach((sp) => {
    const isOwnPad = sp.padNo === ownSeatNo;
    const grp = new THREE.Group();
    grp.position.set(sp.x, getLunarTerrainHeight(sp.x, sp.z) + 0.15, sp.z);
    const padBase = new THREE.Mesh(
      new THREE.CylinderGeometry(5.6, 6.4, 0.45, 8),
      isOwnPad ? goldFoilMat : darkMetalMat
    );
    padBase.receiveShadow = true;
    grp.add(padBase);

    const padRing = new THREE.Mesh(
      new THREE.TorusGeometry(6.2, 0.16, 8, 24),
      new THREE.MeshBasicMaterial({
        color: isOwnPad ? 0x00e5ff : 0x64748b,
        transparent: true,
        opacity: isOwnPad ? 0.85 : 0.35,
      })
    );
    padRing.rotation.x = Math.PI / 2;
    padRing.position.y = 0.28;
    grp.add(padRing);
    scene.add(grp);
  });

  // Central Artemis Sample Return Hub (0, 0)
  {
    const hub = new THREE.Group();
    hub.position.set(marsMission.goal.x, getLunarTerrainHeight(marsMission.goal.x, marsMission.goal.z), marsMission.goal.z);

    const apron = new THREE.Mesh(
      new THREE.CylinderGeometry(18, 19.5, 0.65, 32),
      darkMetalMat
    );
    apron.receiveShadow = true;
    hub.add(apron);

    const hubRing = new THREE.Mesh(
      new THREE.TorusGeometry(17.4, 0.34, 10, 48),
      new THREE.MeshBasicMaterial({ color: 0x34d399 })
    );
    hubRing.rotation.x = Math.PI / 2;
    hubRing.position.y = 0.42;
    hub.add(hubRing);

    const habitat = new THREE.Mesh(
      new THREE.SphereGeometry(7.2, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.25,
        metalness: 0.4,
        emissive: 0x064e3b,
        emissiveIntensity: 0.3,
      })
    );
    habitat.position.set(0, 0.3, -4);
    habitat.castShadow = true;
    hub.add(habitat);

    const labPod = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.8, 6.2, 12), goldFoilMat);
    labPod.position.set(6.5, 3.2, 2);
    labPod.castShadow = true;
    hub.add(labPod);

    const hubBeacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 1.4, 85, 14, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.22, side: THREE.DoubleSide })
    );
    hubBeacon.position.y = 42;
    hub.add(hubBeacon);

    const hubLight = new THREE.PointLight(0x34d399, 2.4, 48);
    hubLight.position.set(0, 10, 0);
    hub.add(hubLight);
    scene.add(hub);
  }

  // 4 Solar Recharge Outposts
  for (const sz of marsMission.outposts) {
    const g = new THREE.Group();
    g.position.set(sz.x, getLunarTerrainHeight(sz.x, sz.z) + 0.18, sz.z);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(sz.r, 0.26, 10, 36),
      new THREE.MeshBasicMaterial({ color: 0xffd166 })
    );
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(sz.r * 0.65, sz.r * 0.92, 36, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffd166,
        transparent: true,
        opacity: 0.13,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beam.position.y = 18;
    g.add(beam);
    scene.add(g);
  }

  // 20 HIDDEN Lunar Samples (invisible at range — emerge within 22m or during LIDAR pulse!)
  const samples = marsMission.samples.map((s, idx) => {
    const grp = new THREE.Group();
    grp.position.set(s.x, getLunarTerrainHeight(s.x, s.z), s.z);

    // Subtle regolith mound always present (blends naturally into Moon)
    const mound = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.15, 0),
      new THREE.MeshStandardMaterial({ color: 0x646b78, roughness: 0.96, flatShading: true })
    );
    mound.scale.set(1.2, 0.42, 1.1);
    mound.position.y = 0.18;
    grp.add(mound);

    const crystalGroup = new THREE.Group();
    const colorHex = s.rarity === 'Ultra' ? 0xfbbf24 : s.rarity === 'Rare' ? 0x38bdf8 : 0x34d399;
    const cMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 1.15,
      roughness: 0.15,
      metalness: 0.25,
      transparent: true,
      opacity: 0,
    });
    const shard1 = new THREE.Mesh(new THREE.ConeGeometry(0.95, 3.2, 5), cMat);
    shard1.position.y = 1.6;
    const shard2 = new THREE.Mesh(new THREE.ConeGeometry(0.68, 2.2, 5), cMat);
    shard2.position.set(0.85, 1.1, 0.32);
    shard2.rotation.z = -0.35;
    crystalGroup.add(shard1, shard2);
    grp.add(crystalGroup);

    const rangeMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0 });
    const rangeRing = new THREE.Mesh(new THREE.TorusGeometry(13.5, 0.22, 8, 42), rangeMat);
    rangeRing.rotation.x = Math.PI / 2;
    rangeRing.position.y = 0.28;
    grp.add(rangeRing);

    scene.add(grp);
    return {
      id: idx + 1,
      x: s.x,
      z: s.z,
      group: grp,
      crystalGroup,
      cMat,
      rangeMat,
      revealBoost: 0,
    };
  });

  // Lunar Basalt Boulders + Rim Rocks (with LIDAR wireframe glow)
  interface TrackedRock {
    x: number;
    z: number;
    wire: THREE.LineSegments;
    glowTimer: number;
  }
  const trackedRocks: TrackedRock[] = [];
  {
    const rockMatBase = new THREE.MeshStandardMaterial({
      map: regolithTex.map,
      bumpMap: regolithTex.bumpMap,
      bumpScale: 0.35,
      color: 0x5c6370,
      roughness: 0.94,
      flatShading: true,
    });
    const wireMatBase = new THREE.LineBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0 });

    marsMission.rocks.forEach((rock, idx) => {
      const rad = rock.r * 0.72;
      const geo = new THREE.DodecahedronGeometry(rad, 1);
      geo.scale(1.1, 0.72, 0.95);
      const mesh = new THREE.Mesh(geo, rockMatBase);
      mesh.position.set(rock.x, getLunarTerrainHeight(rock.x, rock.z) + rad * 0.34, rock.z);
      mesh.rotation.set(idx * 0.3, idx * 1.1, idx * 0.15);
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      const wireMat = wireMatBase.clone();
      const wire = new THREE.LineSegments(new THREE.WireframeGeometry(geo), wireMat);
      mesh.add(wire);
      scene.add(mesh);
      trackedRocks.push({ x: rock.x, z: rock.z, wire, glowTimer: 0 });
    });

    // Scenic lunar boulders around the outer crater rim (> 345m)
    for (let i = 0; i < 84; i++) {
      const ang = (i / 84) * Math.PI * 2;
      const radDist = 352 + (i % 5) * 10;
      const rx = Math.cos(ang) * radDist;
      const rz = Math.sin(ang) * radDist;
      const rad = 3.2 + (i % 6) * 1.6;
      const geo = new THREE.DodecahedronGeometry(rad, 0);
      geo.scale(1.2, 0.75, 0.95);
      const mesh = new THREE.Mesh(geo, rockMatBase);
      mesh.position.set(rx, getLunarTerrainHeight(rx, rz) + rad * 0.35, rz);
      mesh.rotation.set(i * 0.2, i * 0.85, 0);
      scene.add(mesh);
    }
  }

  // LIDAR rings, extraction bursts & lunar regolith dust puffs
  const lidarRings: Array<{ x: number; z: number; radius: number; maxRadius: number; mesh: THREE.Mesh }> = [];
  const burstParticles: Array<{ mesh: THREE.Mesh; vx: number; vy: number; vz: number; life: number }> = [];
  const tireDust: Array<{ mesh: THREE.Mesh; life: number }> = [];
  const burstGeo = new THREE.OctahedronGeometry(0.35, 0);
  const tireDustGeo = new THREE.DodecahedronGeometry(0.35, 0);

  function spawnBurst(x: number, y: number, z: number, colorHex: number, count: number) {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(burstGeo, mat);
      m.position.set(x, y, z);
      scene.add(m);
      const a = Math.random() * Math.PI * 2;
      const spd = 4 + Math.random() * 11;
      burstParticles.push({
        mesh: m,
        vx: Math.cos(a) * spd,
        vy: 5 + Math.random() * 8,
        vz: Math.sin(a) * spd,
        life: 0.75 + Math.random() * 0.45,
      });
    }
  }

  function spawnTireDust(x: number, y: number, z: number) {
    const m = new THREE.Mesh(
      tireDustGeo,
      new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.36 })
    );
    m.position.set(x + (Math.random() - 0.5) * 2.2, y + 0.3, z + (Math.random() - 0.5) * 2.2);
    scene.add(m);
    tireDust.push({ mesh: m, life: 0.55 });
  }

  // Shared 3D Lunar Rover Builder (supports Own Rover + Multiplayer Rival Rovers!)
  const tireGeo = new THREE.CylinderGeometry(0.64, 0.64, 0.52, 18);
  tireGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.55, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const cleatGeo = new THREE.BoxGeometry(0.54, 0.06, 0.08);
  const panelMat = new THREE.MeshStandardMaterial({
    map: solarCellTex,
    roughness: 0.22,
    metalness: 0.65,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.28,
  });

  function buildRoverRig(liveryIndex: number, isOwn: boolean) {
    const livery = getLivery(liveryIndex);
    const accentMat = new THREE.MeshStandardMaterial({
      color: livery.primary,
      metalness: 0.35,
      roughness: 0.38,
    });

    const root = new THREE.Group();
    const chassisPivot = new THREE.Group();
    const model = new THREE.Group();
    model.rotation.y = Math.PI / 2;
    chassisPivot.add(model);
    root.add(chassisPivot);

    for (const side of [-1, 1]) {
      const sx = side * 1.42;
      const rocker = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 2.2), titaniumMat);
      rocker.position.set(sx, 1.15, 0.55);
      rocker.rotation.x = 0.24;
      model.add(rocker);

      const bogie = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.14, 1.65), titaniumMat);
      bogie.position.set(sx, 0.88, -0.82);
      bogie.rotation.x = -0.1;
      model.add(bogie);

      const diffMount = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.35, 10), darkMetalMat);
      diffMount.rotation.z = Math.PI / 2;
      diffMount.position.set(side * 1.25, 1.42, 0.1);
      model.add(diffMount);
    }

    const wheels: THREE.Group[] = [];
    const frontWheels: THREE.Group[] = [];
    const rearWheels: THREE.Group[] = [];
    const wheelConfigs: Array<[number, number, number, 'FRONT' | 'MID' | 'REAR']> = [
      [-1.68, 0.64, 1.58, 'FRONT'],
      [1.68, 0.64, 1.58, 'FRONT'],
      [-1.68, 0.64, -0.05, 'MID'],
      [1.68, 0.64, -0.05, 'MID'],
      [-1.68, 0.64, -1.62, 'REAR'],
      [1.68, 0.64, -1.62, 'REAR'],
    ];
    for (const [wx, wy, wz, posType] of wheelConfigs) {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(wx, wy, wz);
      const wheelSpin = new THREE.Group();
      const tire = new THREE.Mesh(tireGeo, darkMetalMat);
      tire.castShadow = isOwn;
      const hub = new THREE.Mesh(hubGeo, accentMat);
      wheelSpin.add(tire, hub);
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
        const cleat = new THREE.Mesh(cleatGeo, titaniumMat);
        cleat.position.set(0, Math.cos(a) * 0.64, Math.sin(a) * 0.64);
        cleat.rotation.x = -a;
        wheelSpin.add(cleat);
      }
      steerPivot.add(wheelSpin);
      model.add(steerPivot);
      wheels.push(wheelSpin);
      if (posType === 'FRONT') frontWheels.push(steerPivot);
      if (posType === 'REAR') rearWheels.push(steerPivot);
    }

    const lowerBelly = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.55, 3.35), darkMetalMat);
    lowerBelly.position.set(0, 1.15, 0);
    lowerBelly.castShadow = isOwn;
    model.add(lowerBelly);

    const goldCore = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.68, 3.15), goldFoilMat);
    goldCore.position.set(0, 1.56, -0.04);
    goldCore.castShadow = isOwn;
    model.add(goldCore);

    const topDeck = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.24, 3.45), whiteCeramicMat);
    topDeck.position.set(0, 1.98, 0);
    topDeck.castShadow = isOwn;
    model.add(topDeck);

    // Team Livery Stripe on Deck
    const liveryStripe = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.1, 0.95), accentMat);
    liveryStripe.position.set(0, 2.09, -0.95);
    model.add(liveryStripe);

    const hazBar = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.26, 0.24), darkMetalMat);
    hazBar.position.set(0, 1.62, 1.72);
    model.add(hazBar);

    const visorGlow = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.12, 0.08),
      new THREE.MeshBasicMaterial({ color: isOwn ? 0x00e5ff : livery.primary })
    );
    visorGlow.position.set(0, 1.62, 1.84);
    model.add(visorGlow);

    // Rear MMRTG Nuclear Power Source
    const rtgGroup = new THREE.Group();
    rtgGroup.position.set(0, 1.85, -1.95);
    rtgGroup.rotation.x = -0.45;
    const rtgCore = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 1.35, 10), whiteCeramicMat);
    rtgGroup.add(rtgCore);
    for (let f = 0; f < 4; f++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.05, 0.05), goldFoilMat);
      fin.rotation.y = (f * Math.PI) / 2;
      rtgGroup.add(fin);
    }
    model.add(rtgGroup);

    // Mastcam-Z
    const mastNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.35, 8), whiteCeramicMat);
    mastNeck.position.set(-0.68, 2.65, 1.05);
    model.add(mastNeck);

    const mastHead = new THREE.Group();
    mastHead.position.set(-0.68, 3.38, 1.05);
    model.add(mastHead);
    mastHead.add(new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.36, 0.45), whiteCeramicMat));
    const superLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.1, 12),
      new THREE.MeshBasicMaterial({ color: 0x00e5ff })
    );
    superLens.rotation.x = Math.PI / 2;
    superLens.position.set(0, 0.05, 0.24);
    mastHead.add(superLens);

    // Solar Array Wings
    const solarPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.55, 10), titaniumMat);
    solarPedestal.position.set(0, 2.35, -0.45);
    model.add(solarPedestal);

    const solarPivot = new THREE.Group();
    solarPivot.position.set(0, 2.72, -0.45);
    model.add(solarPivot);

    const wingGeo = new THREE.BoxGeometry(1.75, 0.08, 1.55);
    const wingL = new THREE.Mesh(wingGeo, panelMat);
    wingL.position.set(-1.12, 0.15, 0);
    wingL.rotation.set(0.34, 0, 0.14);
    const wingR = new THREE.Mesh(wingGeo, panelMat);
    wingR.position.set(1.12, 0.15, 0);
    wingR.rotation.set(0.34, 0, -0.14);
    solarPivot.add(wingL, wingR);

    let frameMatL: THREE.MeshStandardMaterial | null = null;
    let frameMatR: THREE.MeshStandardMaterial | null = null;
    let sunBeamMat: THREE.MeshBasicMaterial | null = null;
    const armShoulder = new THREE.Group();
    const drillTurret = new THREE.Group();

    if (isOwn) {
      const headLight = new THREE.SpotLight(0xe0f2fe, 2.8, 62, Math.PI / 4.5, 0.45, 1.1);
      headLight.position.set(0, 1.85, 1.8);
      headLight.target.position.set(0, 0.4, 18);
      model.add(headLight);
      model.add(headLight.target);

      frameMatL = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 0.75 });
      frameMatR = frameMatL.clone();
      const frameGeo = new THREE.BoxGeometry(1.86, 0.05, 1.66);
      const solarFrameL = new THREE.Mesh(frameGeo, frameMatL);
      solarFrameL.position.set(-1.12, 0.12, 0);
      solarFrameL.rotation.set(0.34, 0, 0.14);
      const solarFrameR = new THREE.Mesh(frameGeo, frameMatR);
      solarFrameR.position.set(1.12, 0.12, 0);
      solarFrameR.rotation.set(0.34, 0, -0.14);

      const pointerCone = new THREE.Mesh(
        new THREE.ConeGeometry(0.22, 0.6, 10),
        new THREE.MeshBasicMaterial({ color: 0xffd166 })
      );
      pointerCone.rotation.x = Math.PI / 2;
      pointerCone.position.set(0, 0.35, 1.15);

      const sunBeamGeo = new THREE.CylinderGeometry(0.06, 0.32, 6.5, 10, 1, true);
      sunBeamGeo.rotateX(Math.PI / 2);
      sunBeamMat = new THREE.MeshBasicMaterial({
        color: 0xffd166,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const solarSunBeam = new THREE.Mesh(sunBeamGeo, sunBeamMat);
      solarSunBeam.position.set(0, 0.45, 4.4);
      solarPivot.add(solarFrameL, solarFrameR, pointerCone, solarSunBeam);

      // 5-DOF Robotic Drill Arm
      armShoulder.position.set(0.65, 1.98, 1.65);
      model.add(armShoulder);
      const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 1.45), whiteCeramicMat);
      upperArm.position.set(0, 0.18, 0.72);
      upperArm.rotation.x = -0.22;
      armShoulder.add(upperArm);

      const armElbow = new THREE.Group();
      armElbow.position.set(0, 0.34, 1.42);
      armShoulder.add(armElbow);
      const foreArm = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 1.25), titaniumMat);
      foreArm.position.set(0, -0.1, 0.62);
      foreArm.rotation.x = 0.28;
      armElbow.add(foreArm);

      drillTurret.position.set(0, -0.28, 1.28);
      armElbow.add(drillTurret);
      drillTurret.add(new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.32, 12), accentMat));
      const drillBit = new THREE.Mesh(
        new THREE.ConeGeometry(0.11, 0.55, 8),
        new THREE.MeshBasicMaterial({ color: 0x00e5ff })
      );
      drillBit.rotation.x = Math.PI;
      drillBit.position.y = -0.36;
      drillTurret.add(drillBit);
    }

    scene.add(root);
    return {
      root,
      chassisPivot,
      wheels,
      frontWheels,
      rearWheels,
      mastHead,
      solarPivot,
      frameMatL,
      frameMatR,
      sunBeamMat,
      armShoulder,
      drillTurret,
    };
  }

  const ownRig = buildRoverRig(ownLiveryIndex, true);
  const laserLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
    new THREE.LineBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.95 })
  );
  laserLine.visible = false;
  scene.add(laserLine);

  // Pool of Multiplayer Rival Rovers
  interface RemoteRigEntry {
    rig: ReturnType<typeof buildRoverRig>;
    sprite: THREE.Sprite;
    spriteTex: THREE.CanvasTexture;
    wheelRot: number;
    x: number;
    z: number;
    heading: number;
    panel: number;
    liveryIndex: number;
  }
  const remoteRigs = new Map<string, RemoteRigEntry>();

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);

  let firstCam = true;
  let menuTime = 0;
  let prevX = ownRig.root.position.x;
  let prevZ = ownRig.root.position.z;
  let wheelRot = 0;
  let dustTimer = 0;
  let lastScanTick = -1;
  let lastEventTick = -1;
  let lastCollectedMask = 0;
  let smoothedLookY = 0;
  const desiredCam = new THREE.Vector3();
  const lookVec = new THREE.Vector3();
  const tmpTarget = new THREE.Vector3();
  const tmpStart = new THREE.Vector3();

  function draw(r: RoverState, opts: RoverDrawOptions) {
    const dt = Math.min(0.05, Math.max(0.001, opts.dt));
    const timeSec = performance.now() * 0.001;
    const h = getLunarTerrainHeight(r.x, r.z);
    const conditions = roverConditions(r);

    if (firstCam) {
      prevX = r.x;
      prevZ = r.z;
      smoothedLookY = h + 2.15;
    }

    // Event reactions (LIDAR ring, extraction bursts, impact dust)
    if (r.scanUntil > 0 && r.scanUntil !== lastScanTick && conditions.scanActive) {
      lastScanTick = r.scanUntil;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(2.5, 0.32, 8, 56),
        new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.95 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(r.x, h + 0.9, r.z);
      scene.add(ring);
      lidarRings.push({ x: r.x, z: r.z, radius: 2.5, maxRadius: 85, mesh: ring });
    }
    const totalUnavailable = r.collected | opts.claimedMask;
    if (r.collected !== lastCollectedMask) {
      for (let i = 0; i < samples.length; i++) {
        if ((r.collected & (1 << i)) && !(lastCollectedMask & (1 << i))) {
          const site = samples[i];
          spawnBurst(site.x, getLunarTerrainHeight(site.x, site.z) + 2.2, site.z, 0x00e5ff, 26);
        }
      }
      lastCollectedMask = r.collected;
    }
    if (r.ticks !== lastEventTick) {
      lastEventTick = r.ticks;
      if (r.event === 'impact') {
        spawnBurst(r.x + Math.cos(r.heading) * 2.5, h + 1.2, r.z + Math.sin(r.heading) * 2.5, 0x94a3b8, 8);
      }
    }

    // Sunlight & Earth rotation
    const sunDirX = Math.cos(r.sun);
    const sunDirZ = Math.sin(r.sun);
    sunOrb.position.set(r.x + sunDirX * 380, 118, r.z + sunDirZ * 380);
    sunLight.position.set(r.x + sunDirX * 95, 42, r.z + sunDirZ * 95);
    sunLight.target.position.set(r.x, h, r.z);
    earthMesh.rotation.y += dt * 0.018;

    // Shadow Crater Depth Fog (clear vacuum outside, dark shadow crater inside r < 95m)
    const distShadow = Math.hypot(r.x, r.z);
    const shadowFactor = Math.max(0, Math.min(1, 1 - (distShadow - 65) / 38));
    const lidarClear = lidarRings.length > 0 ? 0.3 : 1.0;
    const targetFog = 0.0012 + shadowFactor * 0.017 * lidarClear;
    fog.density += (targetFog - fog.density) * Math.min(1, dt * 3.5);
    fog.color.lerpColors(vacuumFogColor, shadowFogColor, shadowFactor);

    // Hidden Sample visibility (ONLY emerges within 22m proximity OR when swept by LIDAR!)
    samples.forEach((s, index) => {
      const taken = Boolean(totalUnavailable & (1 << index));
      s.group.visible = !taken;
      if (taken) return;
      if (s.revealBoost > 0) s.revealBoost = Math.max(0, s.revealBoost - dt);
      const d = Math.hypot(r.x - s.x, r.z - s.z);
      const proxReveal = d < 22 ? Math.max(0, Math.min(1, (22 - d) / 7)) : 0;
      const reveal = Math.max(proxReveal, Math.min(1, s.revealBoost));
      s.crystalGroup.visible = reveal > 0.02;
      s.cMat.opacity = reveal;
      s.rangeMat.opacity = d < 22 ? 0.65 : reveal * 0.38;
      s.rangeMat.color.setHex(d < 14 ? 0x34d399 : 0x00e5ff);
      if (s.crystalGroup.visible) {
        s.crystalGroup.rotation.y = timeSec * 1.25 + s.id;
        s.crystalGroup.position.y = Math.sin(timeSec * 2.6 + s.id) * 0.25;
      }
    });

    // Expanding LIDAR sonar rings (illuminates boulders AND reveals nearby hidden samples briefly!)
    for (let i = lidarRings.length - 1; i >= 0; i--) {
      const w = lidarRings[i];
      w.radius += 52 * dt;
      const scale = w.radius / 2.5;
      w.mesh.scale.set(scale, scale, 1);
      (w.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - w.radius / w.maxRadius);
      for (const rock of trackedRocks) {
        const d = Math.hypot(rock.x - w.x, rock.z - w.z);
        if (Math.abs(d - w.radius) < 6.5) rock.glowTimer = 3.5;
      }
      for (const s of samples) {
        const d = Math.hypot(s.x - w.x, s.z - w.z);
        if (Math.abs(d - w.radius) < 6.5) s.revealBoost = 4.0;
      }
      if (w.radius >= w.maxRadius) {
        scene.remove(w.mesh);
        w.mesh.geometry.dispose();
        (w.mesh.material as THREE.Material).dispose();
        lidarRings.splice(i, 1);
      }
    }
    for (const rock of trackedRocks) {
      if (rock.glowTimer > 0) {
        rock.glowTimer = Math.max(0, rock.glowTimer - dt);
        (rock.wire.material as THREE.LineBasicMaterial).opacity = Math.min(0.9, rock.glowTimer * 0.45);
      }
    }

    // Tire lunar dust & crystal bursts
    if (!opts.orbitingMenu && Math.abs(r.speed) > 6) {
      dustTimer += dt;
      if (dustTimer > 0.08) {
        dustTimer = 0;
        const bx = r.x - Math.cos(r.heading) * 2.1;
        const bz = r.z - Math.sin(r.heading) * 2.1;
        spawnTireDust(bx, getLunarTerrainHeight(bx, bz), bz);
      }
    }
    for (let i = burstParticles.length - 1; i >= 0; i--) {
      const b = burstParticles[i];
      b.life -= dt;
      b.vy -= 9 * dt; // Lunar low gravity!
      b.mesh.position.x += b.vx * dt;
      b.mesh.position.y += b.vy * dt;
      b.mesh.position.z += b.vz * dt;
      b.mesh.scale.setScalar(Math.max(0.01, b.life));
      if (b.life <= 0) {
        scene.remove(b.mesh);
        burstParticles.splice(i, 1);
      }
    }
    for (let i = tireDust.length - 1; i >= 0; i--) {
      const d = tireDust[i];
      d.life -= dt;
      d.mesh.position.y += 0.7 * dt;
      d.mesh.scale.setScalar(1 + (0.55 - d.life) * 2.0);
      (d.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, d.life * 0.5);
      if (d.life <= 0) {
        scene.remove(d.mesh);
        (d.mesh.material as THREE.Material).dispose();
        tireDust.splice(i, 1);
      }
    }

    // Update Own Rover
    ownRig.root.position.set(r.x, h, r.z);
    ownRig.root.rotation.y = -r.heading;

    const fwdX = Math.cos(r.heading);
    const fwdZ = Math.sin(r.heading);
    const rightX = -Math.sin(r.heading);
    const rightZ = Math.cos(r.heading);
    const hFront = getLunarTerrainHeight(r.x + fwdX * 1.8, r.z + fwdZ * 1.8);
    const hBack = getLunarTerrainHeight(r.x - fwdX * 1.8, r.z - fwdZ * 1.8);
    const hRight = getLunarTerrainHeight(r.x + rightX * 1.5, r.z + rightZ * 1.5);
    const hLeft = getLunarTerrainHeight(r.x - rightX * 1.5, r.z - rightZ * 1.5);

    const targetPitch = Math.atan2(hBack - hFront, 3.6);
    const targetRoll = Math.atan2(hRight - hLeft, 3.0);
    const tiltFactor = 1 - Math.exp(-9 * dt);
    ownRig.chassisPivot.rotation.z += (-targetPitch - ownRig.chassisPivot.rotation.z) * tiltFactor;
    ownRig.chassisPivot.rotation.x += (-targetRoll - ownRig.chassisPivot.rotation.x) * tiltFactor;

    const disp = Math.hypot(r.x - prevX, r.z - prevZ);
    if (disp < 8) wheelRot += disp * (r.speed < 0 ? -1 : 1) * 1.4;
    prevX = r.x;
    prevZ = r.z;
    for (const w of ownRig.wheels) w.rotation.x = wheelRot;

    const steerFactor = 1 - Math.exp(-12 * dt);
    for (const fw of ownRig.frontWheels) {
      fw.rotation.y += (opts.steerInput * 0.42 - fw.rotation.y) * steerFactor;
    }
    for (const rw of ownRig.rearWheels) {
      rw.rotation.y += (-opts.steerInput * 0.25 - rw.rotation.y) * steerFactor;
    }

    ownRig.solarPivot.rotation.y = r.heading - r.panel;
    const isAligned = Math.abs(conditions.sunDelta) <= 0.45;
    const frameHex = isAligned ? 0x34d399 : 0xf59e0b;
    ownRig.frameMatL?.color.setHex(frameHex);
    ownRig.frameMatL?.emissive.setHex(frameHex);
    ownRig.frameMatR?.color.setHex(frameHex);
    ownRig.frameMatR?.emissive.setHex(frameHex);
    if (ownRig.sunBeamMat) {
      ownRig.sunBeamMat.color.setHex(isAligned ? 0x34d399 : 0xffd166);
      ownRig.sunBeamMat.opacity = isAligned ? 0.45 : 0.22;
    }

    const activeSite = r.sample >= 0 ? samples[r.sample] : null;
    if (activeSite && !(totalUnavailable & (1 << r.sample))) {
      tmpTarget.set(activeSite.x, getLunarTerrainHeight(activeSite.x, activeSite.z) + 1.5, activeSite.z);
      ownRig.mastHead.lookAt(tmpTarget);
      ownRig.armShoulder.lookAt(tmpTarget);
      if (r.drillTicks > 0) {
        ownRig.drillTurret.rotation.y += dt * 18;
        tmpStart.set(0, -0.35, 0);
        ownRig.drillTurret.localToWorld(tmpStart);
        const posAttr = laserLine.geometry.attributes.position as THREE.BufferAttribute;
        posAttr.setXYZ(0, tmpStart.x, tmpStart.y, tmpStart.z);
        posAttr.setXYZ(1, tmpTarget.x, tmpTarget.y, tmpTarget.z);
        posAttr.needsUpdate = true;
        laserLine.visible = true;
      } else {
        laserLine.visible = false;
      }
    } else {
      ownRig.mastHead.rotation.set(0, opts.steerInput * 0.35, 0);
      ownRig.armShoulder.rotation.set(0.35, 0, 0);
      laserLine.visible = false;
    }

    // Update Multiplayer Rival Rovers
    const seenIds = new Set<string>();
    const remoteLerp = 1 - Math.exp(-10 * dt);
    for (const pose of opts.remoteRovers) {
      seenIds.add(pose.teamId);
      let entry = remoteRigs.get(pose.teamId);
      if (!entry) {
        const rig = buildRoverRig(pose.liveryIndex, false);
        const livery = getLivery(pose.liveryIndex);
        const { sprite, tex } = createCallsignSprite(
          `C${String(pose.seatNo).padStart(2, '0')} ${pose.teamName}`,
          livery.primary
        );
        sprite.position.set(0, 5.1, 0);
        rig.root.add(sprite);
        rig.root.position.set(pose.x, getLunarTerrainHeight(pose.x, pose.z), pose.z);
        rig.root.rotation.y = -pose.heading;
        entry = {
          rig,
          sprite,
          spriteTex: tex,
          wheelRot: 0,
          x: pose.x,
          z: pose.z,
          heading: pose.heading,
          panel: pose.panel,
          liveryIndex: pose.liveryIndex,
        };
        remoteRigs.set(pose.teamId, entry);
      }

      entry.rig.root.visible = true;
      const prevRx = entry.x;
      const prevRz = entry.z;
      entry.x += (pose.x - entry.x) * remoteLerp;
      entry.z += (pose.z - entry.z) * remoteLerp;
      let dh = pose.heading - entry.heading;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      entry.heading += dh * remoteLerp;

      const ry = getLunarTerrainHeight(entry.x, entry.z);
      entry.rig.root.position.set(entry.x, ry, entry.z);
      entry.rig.root.rotation.y = -entry.heading;
      const panelDelta = Math.atan2(Math.sin(pose.panel - entry.panel), Math.cos(pose.panel - entry.panel));
      entry.panel += panelDelta * remoteLerp;
      entry.rig.solarPivot.rotation.y = entry.heading - entry.panel;

      const rDisp = Math.hypot(entry.x - prevRx, entry.z - prevRz);
      entry.wheelRot += rDisp * (pose.speed < 0 ? -1 : 1) * 1.4;
      for (const w of entry.rig.wheels) w.rotation.x = entry.wheelRot;
    }

    for (const [id, entry] of remoteRigs.entries()) {
      if (!seenIds.has(id)) {
        entry.rig.root.visible = false;
      }
    }

    // Smooth Frame-Rate-Independent Camera Follow
    if (opts.orbitingMenu) {
      menuTime += dt;
      const orbitA = menuTime * 0.22;
      camera.position.set(
        r.x + Math.cos(orbitA) * 18,
        h + 7.2 + Math.sin(menuTime * 0.4) * 1.4,
        r.z + Math.sin(orbitA) * 18
      );
      camera.lookAt(r.x + 2, h + 2.1, r.z);
      smoothedLookY = h + 2.15;
      firstCam = true;
    } else {
      const dist = opts.overhead ? 34 : 16.5;
      const pitch = opts.overhead ? Math.max(0.58, opts.camPitch) : opts.camPitch;
      const yaw = r.heading + opts.camYawOffset;
      const horiz = Math.cos(pitch) * dist;
      const vert = Math.sin(pitch) * dist + 2.7;

      const desiredX = r.x - Math.cos(yaw) * horiz;
      const desiredZ = r.z - Math.sin(yaw) * horiz;
      const groundAtCam = getLunarTerrainHeight(desiredX, desiredZ);
      const desiredY = Math.max(groundAtCam + 2.5, h + vert);
      desiredCam.set(desiredX, desiredY, desiredZ);

      const camFollow = 1 - Math.exp(-8.5 * dt);
      if (firstCam || camera.position.distanceToSquared(desiredCam) > 16000) {
        camera.position.copy(desiredCam);
        smoothedLookY = h + 2.15;
        firstCam = false;
      } else {
        camera.position.lerp(desiredCam, camFollow);
        smoothedLookY += (h + 2.15 - smoothedLookY) * (1 - Math.exp(-7.5 * dt));
      }
      lookVec.set(r.x + Math.cos(r.heading) * 7.2, smoothedLookY, r.z + Math.sin(r.heading) * 7.2);
      camera.lookAt(lookVec);
    }

    renderer.render(scene, camera);
  }

  return {
    draw,
    dispose() {
      observer.disconnect();
      const materials = new Set<THREE.Material>();
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        mesh.geometry?.dispose();
        if (mesh.material) {
          for (const item of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
            materials.add(item);
          }
        }
      });
      materials.forEach((item) => item.dispose());
      textures.forEach((t) => t.dispose());
      remoteRigs.forEach((entry) => entry.spriteTex.dispose());
      renderer.dispose();
    },
  };
}
