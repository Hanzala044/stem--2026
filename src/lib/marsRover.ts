export const ROVER_TICKS_PER_SECOND = 20;
export const ROVER_MISSION_SECONDS = 300;
export const ROVER_STEP_MS = 1000 / ROVER_TICKS_PER_SECOND;
export const LUNAR_ARENA_LIMIT = 335;
export const LUNAR_SPAWN_RADIUS = 275;
export const TOTAL_LUNAR_SAMPLES = 20;

export const roverControl = {
  drive: 1,
  reverse: 2,
  left: 4,
  right: 8,
  solarLeft: 16,
  solarRight: 32,
  scan: 64,
  drill: 128,
  brake: 256,
} as const;

export type RoverControl = keyof typeof roverControl;
export type RoverRun = [mask: number, ticks: number][];
export type RoverPoint = { x: number; z: number };
export type RoverZone = RoverPoint & { r: number };

export interface LunarSampleSite extends RoverPoint {
  id: string;
  name: string;
  mineral: string;
  rarity: 'Common' | 'Rare' | 'Ultra';
  low: number;
  high: number;
}

export interface RemoteRoverPose {
  teamId: string;
  seatNo: number;
  teamName: string;
  liveryIndex: number;
  x: number;
  z: number;
  heading: number;
  speed: number;
  panel: number;
  collectedCount: number;
  updatedAt: number;
}

export function getLunarSpawnForSeat(seatNo: number): { x: number; z: number; heading: number; padNo: number } {
  const safeSeat = Math.max(1, Math.min(20, Math.round(seatNo || 1)));
  // Bijective golden-stride permutation (gcd(7, 20) = 1) spreads small batches around all 360 deg
  const slot = ((safeSeat - 1) * 7) % 20;
  const theta = (slot / 20) * Math.PI * 2;
  const x = Math.round(Math.cos(theta) * LUNAR_SPAWN_RADIUS);
  const z = Math.round(Math.sin(theta) * LUNAR_SPAWN_RADIUS);
  const heading = wrapRoverAngle(theta + Math.PI);
  return { x, z, heading, padNo: safeSeat };
}

export const ALL_LUNAR_SPAWNS = Array.from({ length: 20 }, (_, i) => getLunarSpawnForSeat(i + 1));

export const marsMission = {
  samples: [
    { id: 'L01', name: 'Ilmenite Core', mineral: 'Titanium-Iron Oxide', rarity: 'Common', x: -165, z: -135, low: 40, high: 70 },
    { id: 'L02', name: 'Helium-3 Regolith', mineral: 'Solar Isotope', rarity: 'Ultra', x: -95, z: -195, low: 44, high: 70 },
    { id: 'L03', name: 'Anorthosite Shard', mineral: 'Highland Crust', rarity: 'Common', x: 25, z: -215, low: 38, high: 68 },
    { id: 'L04', name: 'KREEP Impact Glass', mineral: 'Rare Earth Melt', rarity: 'Rare', x: 145, z: -175, low: 42, high: 70 },
    { id: 'L05', name: 'Basalt Vesicle', mineral: 'Mare Lava Rock', rarity: 'Common', x: 210, z: -85, low: 40, high: 70 },
    { id: 'L06', name: 'Pyroxene Crystal', mineral: 'Silicate Vein', rarity: 'Common', x: 225, z: 35, low: 38, high: 68 },
    { id: 'L07', name: 'Olivine Mantle Core', mineral: 'Deep Regolith', rarity: 'Rare', x: 175, z: 145, low: 42, high: 70 },
    { id: 'L08', name: 'Helium-3 Pocket', mineral: 'Solar Isotope', rarity: 'Ultra', x: 75, z: 215, low: 45, high: 71 },
    { id: 'L09', name: 'Troctolite Node', mineral: 'Highland Mineral', rarity: 'Rare', x: -55, z: 220, low: 40, high: 68 },
    { id: 'L10', name: 'Regolith Breccia', mineral: 'Shocked Stone', rarity: 'Common', x: -170, z: 160, low: 38, high: 68 },
    { id: 'L11', name: 'Spinel Grain', mineral: 'Pink Aluminide', rarity: 'Rare', x: -225, z: 55, low: 42, high: 70 },
    { id: 'L12', name: 'Plagioclase Vein', mineral: 'Calcium Feldspar', rarity: 'Common', x: -215, z: -55, low: 38, high: 68 },
    { id: 'L13', name: 'Polar Water Ice', mineral: 'Shadow Crater Ice', rarity: 'Ultra', x: -52, z: -52, low: 45, high: 71 },
    { id: 'L14', name: 'Cryo Ice Core', mineral: 'Shadow Crater Ice', rarity: 'Ultra', x: 58, z: -48, low: 44, high: 70 },
    { id: 'L15', name: 'Shadow Sulfide', mineral: 'Basalt Deposit', rarity: 'Rare', x: 64, z: 54, low: 42, high: 70 },
    { id: 'L16', name: 'Frost Regolith', mineral: 'Subsurface Ice', rarity: 'Ultra', x: -58, z: 60, low: 44, high: 70 },
    { id: 'L17', name: 'Armalcolite Ore', mineral: 'Apollo Mineral', rarity: 'Rare', x: -120, z: 105, low: 40, high: 68 },
    { id: 'L18', name: 'Tranquillityite', mineral: 'Zircon Silicate', rarity: 'Rare', x: 125, z: 102, low: 40, high: 68 },
    { id: 'L19', name: 'Pyroclastic Bead', mineral: 'Volcanic Glass', rarity: 'Common', x: 118, z: -108, low: 38, high: 68 },
    { id: 'L20', name: 'Meteoritic Iron', mineral: 'Nickel-Iron Core', rarity: 'Rare', x: -115, z: -102, low: 42, high: 70 },
  ] as LunarSampleSite[],
  outposts: [
    { x: -155, z: 0, r: 16 },
    { x: 155, z: 0, r: 16 },
    { x: 0, z: -155, r: 16 },
    { x: 0, z: 155, r: 16 },
  ] as RoverZone[],
  craters: [
    { x: -195, z: -100, r: 20 },
    { x: -135, z: -165, r: 22 },
    { x: -35, z: -190, r: 19 },
    { x: 95, z: -185, r: 21 },
    { x: 190, z: -130, r: 22 },
    { x: 200, z: -20, r: 18 },
    { x: 195, z: 95, r: 21 },
    { x: 120, z: 180, r: 20 },
    { x: 10, z: 195, r: 19 },
    { x: -110, z: 185, r: 22 },
    { x: -195, z: 105, r: 20 },
    { x: -195, z: -5, r: 18 },
    { x: -85, z: 0, r: 16 },
    { x: 85, z: 0, r: 16 },
  ] as RoverZone[],
  rocks: [
    { x: -125, z: -65, r: 5 },
    { x: -75, z: -125, r: 6 },
    { x: 0, z: -98, r: 5 },
    { x: 82, z: -120, r: 6 },
    { x: 132, z: -58, r: 5 },
    { x: 135, z: 52, r: 6 },
    { x: 78, z: 128, r: 5 },
    { x: -15, z: 108, r: 6 },
    { x: -82, z: 132, r: 5 },
    { x: -132, z: 58, r: 6 },
    { x: -28, z: -74, r: 5 },
    { x: 35, z: -70, r: 5 },
    { x: 38, z: 72, r: 5 },
    { x: -34, z: 76, r: 5 },
    { x: -150, z: -185, r: 6 },
    { x: 160, z: -145, r: 6 },
    { x: 155, z: 165, r: 6 },
    { x: -148, z: 182, r: 6 },
  ] as RoverZone[],
  rough: [
    { x: -120, z: -120, r: 42 },
    { x: 120, z: -120, r: 42 },
    { x: 120, z: 120, r: 42 },
    { x: -120, z: 120, r: 42 },
  ] as RoverZone[],
  storm: { x: 0, z: 0, r: 95 } as RoverZone, // Permanently Shadowed Polar Crater Basin
  goal: { x: 0, z: 0, r: 20 } as RoverZone,   // Central Artemis Extraction & Return Hub
  // Kept for backwards compatibility with any callers checking route/checkpoints
  route: [] as RoverPoint[],
  checkpoints: [] as RoverPoint[],
};

export const roverSectors = [
  { name: 'Outer Mare Rim', end: 340 },
  { name: 'Regolith Plains', end: 210 },
  { name: 'Shadow Crater', end: 95 },
  { name: 'Artemis Hub', end: 24 },
];

export type RoverState = RoverPoint & {
  seatNo: number;
  heading: number;
  speed: number;
  battery: number;
  panel: number;
  sun: number;
  ticks: number;
  collected: number; // 20-bit bitmask of samples extracted by THIS team
  checkpoints: number;
  sample: number;
  drillTicks: number;
  drillGauge: number;
  scanUntil: number;
  nextScan: number;
  lastInput: number;
  impactUntil: number;
  status: 'driving' | 'arrived' | 'depleted' | 'expired';
  event: 'none' | 'scan' | 'impact' | 'extraction' | 'slip' | 'checkpoint';
};

export function createRover(seatNo = 1): RoverState {
  const spawn = getLunarSpawnForSeat(seatNo);
  return {
    seatNo: spawn.padNo,
    x: spawn.x,
    z: spawn.z,
    heading: spawn.heading,
    speed: 0,
    battery: 100,
    panel: -0.35,
    sun: -0.35,
    ticks: 0,
    collected: 0,
    checkpoints: 0,
    sample: -1,
    drillTicks: 0,
    drillGauge: 0,
    scanUntil: 0,
    nextScan: 0,
    lastInput: 0,
    impactUntil: 0,
    status: 'driving',
    event: 'none',
  };
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const near = (a: RoverPoint, b: RoverPoint, r: number) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2 <= r * r;
const inZones = (point: RoverPoint, zones: RoverZone[]) => zones.some((zone) => near(point, zone, zone.r));
const quantize = (n: number) => Math.floor(n * 10000 + 0.5) / 10000;

export function wrapRoverAngle(angle: number) {
  let a = angle;
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

export function roverConditions(rover: RoverState) {
  const radius = Math.hypot(rover.x, rover.z);
  const sector = radius <= 24 ? 3 : radius <= 95 ? 2 : radius <= 210 ? 1 : 0;
  return {
    sector,
    radius,
    storm: near(rover, marsMission.storm, marsMission.storm.r),
    charging: inZones(rover, marsMission.outposts) || near(rover, marsMission.goal, marsMission.goal.r),
    atHub: near(rover, marsMission.goal, marsMission.goal.r),
    sunDelta: wrapRoverAngle(rover.sun - rover.panel),
    scanActive: rover.ticks < rover.scanUntil,
  };
}

export function countRoverFlags(mask: number) {
  let n = mask >>> 0;
  let count = 0;
  while (n > 0) {
    count += n & 1;
    n >>>= 1;
  }
  return count;
}

/**
 * Points scale directly with how many hidden lunar samples the team collected.
 * 0 samples = 0 pts (must extract at least 1 core).
 * 1 sample = ~16 pts, 5 samples = ~40 pts, 10+ samples = up to 75 pts max.
 */
export function roverScore(rover: RoverState) {
  const cores = countRoverFlags(rover.collected);
  if (cores <= 0) return 0;
  const batteryBonus = Math.floor(rover.battery / 25);
  return Math.min(75, 10 + cores * 6 + batteryBonus);
}

/**
 * Find nearest uncollected & unclaimed hidden sample for radar / proximity telemetry.
 */
export function findNearestHiddenSample(
  rover: RoverState,
  claimedMask = 0
): { index: number; site: LunarSampleSite; dist: number; bearing: number } | null {
  const takenMask = rover.collected | claimedMask;
  let best: { index: number; site: LunarSampleSite; dist: number; bearing: number } | null = null;
  for (let i = 0; i < marsMission.samples.length; i++) {
    if (takenMask & (1 << i)) continue;
    const site = marsMission.samples[i];
    const dist = Math.hypot(site.x - rover.x, site.z - rover.z);
    if (!best || dist < best.dist) {
      best = {
        index: i,
        site,
        dist,
        bearing: Math.atan2(site.z - rover.z, site.x - rover.x),
      };
    }
  }
  return best;
}

// Keep this fixed-step model in sync with internal_simulate_mars_rover in migration 011.
export function stepRover(r: RoverState, input: number, claimedByOthersMask = 0) {
  if (r.status !== 'driving') return;
  r.ticks++;
  r.event = 'none';
  if (r.ticks >= ROVER_MISSION_SECONDS * ROVER_TICKS_PER_SECOND) {
    r.status = countRoverFlags(r.collected) > 0 ? 'arrived' : 'expired';
    return;
  }

  const has = (control: RoverControl) => Boolean(input & roverControl[control]);
  const shadowBasin = near(r, marsMission.storm, marsMission.storm.r);
  const rough = inZones(r, marsMission.rough);
  const maxSpeed = rough ? 22 : 32;
  const throttle = Number(has('drive')) - Number(has('reverse'));
  const target = has('brake') ? 0 : maxSpeed * (throttle < 0 ? -0.58 : throttle);
  const acceleration = has('brake') ? 4.2 : 1.9;
  r.speed = quantize(r.speed + clamp(target - r.speed, -acceleration, acceleration));

  const steer = Number(has('right')) - Number(has('left'));
  r.heading = quantize(
    wrapRoverAngle(r.heading + steer * (rough ? 0.08 : 0.098) * (r.speed < -1 ? -1 : 1))
  );

  const nextX = r.x + (Math.cos(r.heading) * r.speed) / 20;
  const nextZ = r.z + (Math.sin(r.heading) * r.speed) / 20;
  const distFromCenter = Math.hypot(nextX, nextZ);
  const clamped =
    distFromCenter > LUNAR_ARENA_LIMIT
      ? {
          x: (nextX / distFromCenter) * LUNAR_ARENA_LIMIT,
          z: (nextZ / distFromCenter) * LUNAR_ARENA_LIMIT,
        }
      : { x: nextX, z: nextZ };

  const hitsTerrain = inZones(clamped, marsMission.craters) || inZones(clamped, marsMission.rocks);
  if (hitsTerrain) {
    if (Math.abs(r.speed) > 8 && r.ticks >= r.impactUntil) {
      r.battery -= 1.5;
      r.impactUntil = r.ticks + 14;
      r.event = 'impact';
    }
    r.speed = 0;
  } else {
    r.x = quantize(clamped.x);
    r.z = quantize(clamped.z);
  }

  // Sun drift & solar tracking
  r.sun = quantize(wrapRoverAngle(r.sun + 0.0014));
  r.panel = quantize(
    wrapRoverAngle(r.panel + (Number(has('solarRight')) - Number(has('solarLeft'))) * 0.095)
  );
  const alignment = Math.abs(wrapRoverAngle(r.sun - r.panel));
  const outpost =
    inZones(r, marsMission.outposts) || near(r, marsMission.goal, marsMission.goal.r);
  const solar =
    alignment <= 0.45 ? (outpost ? 13 : shadowBasin ? 1.2 : 4.5) * Math.cos(alignment) : 0;
  r.battery += (solar - 0.34 - (Math.abs(r.speed) / 32) * (rough ? 2.9 : 1.8)) / 20;

  // LIDAR / Subsurface Pulse
  if (has('scan') && !(r.lastInput & roverControl.scan) && r.ticks >= r.nextScan && r.battery >= 2.5) {
    r.scanUntil = r.ticks + 100; // 5s sonar ping reveal
    r.nextScan = r.ticks + 110; // 5.5s cooldown
    r.battery -= 1.0;
    r.event = 'scan';
  }

  // Hidden Sample Drilling (only extractable if parked within 14m and not claimed by rivals)
  const unavailableMask = r.collected | claimedByOthersMask;
  const sample =
    Math.abs(r.speed) <= 1.5
      ? marsMission.samples.findIndex(
          (site, index) => !(unavailableMask & (1 << index)) && near(r, site, 14)
        )
      : -1;

  if (sample !== r.sample || sample === -1) {
    r.drillTicks = 0;
    r.drillGauge = 0;
  }
  r.sample = sample;

  if (sample >= 0 && has('drill')) {
    r.drillTicks++;
    const cycle = (r.drillTicks * 5) % 200;
    r.drillGauge = cycle <= 100 ? cycle : 200 - cycle;
  } else if (sample >= 0 && r.drillTicks > 0) {
    const site = marsMission.samples[sample];
    if (r.drillGauge >= site.low && r.drillGauge <= site.high) {
      r.collected |= 1 << sample;
      r.battery += 6;
      r.sample = -1;
      r.event = 'extraction';
    } else {
      r.battery -= 1.2;
      r.event = 'slip';
    }
    r.drillTicks = 0;
    r.drillGauge = 0;
  }

  r.lastInput = input;
  r.battery = quantize(clamp(r.battery, 0, 100));
  if (r.battery <= 0) r.status = 'depleted';
}
