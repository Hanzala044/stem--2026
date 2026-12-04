import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  Flame,
  Info,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { soundEngine } from '../../lib/soundEngine';
import { formatSeatCode, getLivery } from '../../lib/liveries';
import type {
  PlayerPuzzle,
  RivalSummary,
  SubmitAnswerResponse,
  TeamPublic,
} from '../../types/game';

// ============================================================================
// TYPES & PLANETARY CONSTANTS
// ============================================================================
export type PlanetId = 'moon' | 'earth' | 'mars' | 'jupiter';

export interface MesaObstacle {
  x: number;
  width: number;
  height: number;
}

export interface PlanetConfig {
  id: PlanetId;
  name: string;
  gravity: number;
  subtitle: string;
  challenge: string;
  color: string;
  padX: number;
  padRadius: number;
  defaultAngle: number;
  defaultPower: number;
  obstacles: MesaObstacle[];
  description: string;
}

export interface DiagnosticQuestion {
  planet: PlanetId | 'any';
  q: string;
  options: string[];
  correct: number;
  explanation: string;
}

interface LandingRecord {
  planet_id: PlanetId;
  angle: number;
  power: number;
  retries: number;
  quiz_bonus: boolean;
  deviation_m: number;
  mission_score: number;
  accuracy_pts: number;
  attempt_penalty: number;
  quiz_pts: number;
}

export interface StageGravityRushProps {
  puzzle: PlayerPuzzle;
  team: TeamPublic;
  rivals: RivalSummary[];
  clockFormatted: string;
  vaultFragmentCount?: number;
  starLapRemainingSec?: number;
  muted?: boolean;
  onToggleMute?: () => void;
  hasShield?: boolean;
  onOpenGlitchModal?: () => void;
  submitting: boolean;
  onSubmit: (answer: Record<string, unknown>) => Promise<SubmitAnswerResponse | null>;
}

const BASE_W = 1280;
const LAUNCH_X = 145;
const LANDER_FOOT_OFFSET = 26;
const MIN_V0 = 18;
const MAX_V0 = 168;
const GRAVITY_STAGE_DURATION_SEC = 300;
const PLANET_ORDER: PlanetId[] = ['moon', 'earth', 'mars', 'jupiter'];

const PLANET_CATALOG: Record<PlanetId, PlanetConfig> = {
  moon: {
    id: 'moon',
    name: 'Moon',
    gravity: 1.62,
    subtitle: 'Lunar Mare Tranquillitatis',
    challenge: 'Low gravity • Extended ballistic arc',
    color: '#cbd5e1',
    padX: 1020,
    padRadius: 56,
    defaultAngle: 32,
    defaultPower: 30,
    obstacles: [],
    description:
      'Airless vacuum with 1.62 m/s² surface gravity. Minimal thrust carries the lander across vast cratered plains.',
  },
  earth: {
    id: 'earth',
    name: 'Earth',
    gravity: 9.81,
    subtitle: 'Terran Alpine Range',
    challenge: 'Standard gravity • Calibration sector',
    color: '#38bdf8',
    padX: 990,
    padRadius: 58,
    defaultAngle: 34,
    defaultPower: 42,
    obstacles: [],
    description:
      '1G reference environment (9.81 m/s²). Maximum downrange distance occurs at a 45° pitch vector.',
  },
  mars: {
    id: 'mars',
    name: 'Mars',
    gravity: 3.71,
    subtitle: 'Valles Marineris Outcrop',
    challenge: 'Canyon mesas • High-arc clearance',
    color: '#f97316',
    padX: 1030,
    padRadius: 54,
    defaultAngle: 40,
    defaultPower: 48,
    obstacles: [
      { x: 485, width: 82, height: 155 },
      { x: 695, width: 64, height: 112 },
    ],
    description:
      '3.71 m/s² gravity beneath a dusty iron-oxide sky. Steep sedimentary rock spires require a high lofted trajectory.',
  },
  jupiter: {
    id: 'jupiter',
    name: 'Jupiter',
    gravity: 24.79,
    subtitle: 'Jovian Upper Cloud Deck',
    challenge: '2.53G gravity • High-thrust burn',
    color: '#f59e0b',
    padX: 830,
    padRadius: 56,
    defaultAngle: 35,
    defaultPower: 60,
    obstacles: [],
    description:
      'Crushing 24.79 m/s² pull above turbulent ammonia storm bands. Requires near-maximum engine burn to reach the floating platform.',
  },
};

// Production PUC / STEM Ballistics & Orbital Mechanics Diagnostic Bank
const PRODUCTION_QUIZ_BANK: DiagnosticQuestion[] = [
  {
    planet: 'earth',
    q: 'Neglecting atmospheric drag, which launch angle maximizes horizontal range on level terrain?',
    options: ['30°', '45°', '60°', '75°'],
    correct: 1,
    explanation: 'In Range R = (v₀²·sin 2θ)/g, sin(2θ) peaks at 1 when 2θ = 90°, giving θ = 45°.',
  },
  {
    planet: 'earth',
    q: 'Two probes are fired at the same speed v₀ at 30° and 60° on Earth. How do their horizontal ranges compare?',
    options: ['30° goes farther', '60° goes farther', 'Both achieve the exact same range', '60° doubles the range'],
    correct: 2,
    explanation: 'Complementary angles (θ and 90° − θ) produce identical horizontal range since sin(2·30°) = sin(2·60°).',
  },
  {
    planet: 'moon',
    q: 'Why does the lander remain airborne ~6× longer on the Moon than on Earth for the same launch velocity?',
    options: ['Higher atmospheric drag', 'Lower gravitational acceleration (1.62 m/s²)', 'Stronger magnetic field', 'Lower lander inertia'],
    correct: 1,
    explanation: 'Flight time T = (2·v₀·sinθ)/g is inversely proportional to g. Moon’s 1.62 m/s² is ~1/6th of Earth’s.',
  },
  {
    planet: 'moon',
    q: 'On the airless Moon, a probe launches at 36 m/s at 45°. Roughly what is its maximum horizontal range (g ≈ 1.62 m/s²)?',
    options: ['200 m', '400 m', '800 m', '1,600 m'],
    correct: 2,
    explanation: 'R = (36² · sin 90°) / 1.62 = 1296 / 1.62 = 800 m.',
  },
  {
    planet: 'mars',
    q: 'What is the approximate surface gravitational acceleration (g) on Mars?',
    options: ['1.62 m/s²', '3.71 m/s²', '9.81 m/s²', '24.79 m/s²'],
    correct: 1,
    explanation: 'Mars has a surface gravity of ~3.71 m/s², roughly 38% of Earth’s gravitational pull.',
  },
  {
    planet: 'mars',
    q: 'To clear a tall canyon mesa mid-flight while landing at the same pad distance, how should you adjust your launch?',
    options: ['Decrease angle below 45°', 'Increase pitch angle above 45° & tune thrust', 'Keep pitch at 15°', 'Reduce thrust to minimum'],
    correct: 1,
    explanation: 'A lofted trajectory (θ > 45°) raises the apex height H = (v₀²·sin²θ)/(2g) to clear obstacles.',
  },
  {
    planet: 'jupiter',
    q: 'How does Jupiter’s 24.79 m/s² gravity affect horizontal range compared to Earth at identical thrust?',
    options: ['Range increases 2.5×', 'Range stays identical', 'Range drops to ~39.5% of Earth’s', 'Lander achieves orbit'],
    correct: 2,
    explanation: 'Because R ∝ 1/g, Jupiter’s 2.53× stronger gravity reduces horizontal range to 9.81/24.79 ≈ 39.5%.',
  },
  {
    planet: 'jupiter',
    q: 'If Jupiter’s g is ~24.8 m/s² and Earth’s g is 9.81 m/s², how much kinetic energy is needed to reach the same apex height H?',
    options: ['Same energy', 'About 2.5× more energy', 'Half the energy', '10× more energy'],
    correct: 1,
    explanation: 'Potential energy at apex is m·g·H, which scales linearly with g (~24.8 / 9.81 ≈ 2.53×).',
  },
  {
    planet: 'any',
    q: 'During ideal ballistic flight, which velocity component remains constant throughout the trajectory?',
    options: ['Vertical velocity (vᵧ)', 'Horizontal velocity (vₓ)', 'Total speed (v)', 'Vertical acceleration'],
    correct: 1,
    explanation: 'Gravity acts strictly vertically downward, so horizontal acceleration aₓ = 0 and vₓ = v₀·cosθ stays constant.',
  },
  {
    planet: 'any',
    q: 'At the highest point (apex) of a parabolic trajectory, what is the lander’s vertical velocity (vᵧ)?',
    options: ['Equal to v₀', 'Maximum', '0 m/s', 'Equal to −g'],
    correct: 2,
    explanation: 'At the apex, upward vertical motion momentarily halts before descent begins, so vᵧ = 0 m/s.',
  },
  {
    planet: 'any',
    q: 'Doubling initial launch speed (v₀) while keeping pitch angle and gravity fixed changes horizontal range by:',
    options: ['2×', '4×', '0.5×', 'No change'],
    correct: 1,
    explanation: 'Since R = (v₀²·sin 2θ)/g, range scales with the square of v₀ (2² = 4×).',
  },
  {
    planet: 'any',
    q: 'For a projectile returning to the same elevation, total flight time T equals:',
    options: ['(v₀·cosθ) / g', '(2·v₀·sinθ) / g', '(v₀²·sin 2θ) / g', 'v₀ / (2g)'],
    correct: 1,
    explanation: 'Time to apex is (v₀·sinθ)/g; symmetric descent doubles it to T = (2·v₀·sinθ)/g.',
  },
  {
    planet: 'any',
    q: 'What is the acceleration vector of a spacecraft at the exact apex of a ballistic arc?',
    options: ['0 m/s²', 'g downward', 'v₀·cosθ horizontal', 'g upward'],
    correct: 1,
    explanation: 'Even when vᵧ = 0 at the apex, gravity continuously accelerates the spacecraft downward at g.',
  },
  {
    planet: 'any',
    q: 'Which expression gives the maximum altitude H reached by a lander launched at speed v₀ and angle θ?',
    options: ['(v₀²·sin²θ) / (2g)', '(v₀·sinθ) / g', '(v₀²·cos²θ) / g', '(2·v₀²·sinθ) / g'],
    correct: 0,
    explanation: 'Using vᵧ² = v₀ᵧ² − 2gH with vᵧ = 0 at apex yields H = (v₀²·sin²θ)/(2g).',
  },
];

function powerToVelocity(powerPercent: number): number {
  const ratio = (powerPercent - 10) / 90;
  return MIN_V0 + ratio * (MAX_V0 - MIN_V0);
}

function parseMissions(payload: Record<string, unknown>): {
  missions: PlanetConfig[];
  worlds: PlanetConfig[];
  quizBank: DiagnosticQuestion[];
} {
  const rawMissions = payload.missions as Array<Record<string, unknown>> | undefined;
  let missions: PlanetConfig[] = [];

  if (Array.isArray(rawMissions) && rawMissions.length > 0) {
    missions = rawMissions.map((m) => {
      const pid = String(m.planet_id ?? 'earth') as PlanetId;
      const base = PLANET_CATALOG[pid] ?? PLANET_CATALOG.earth;
      return {
        ...base,
        padX: Number(m.pad_x ?? base.padX),
        padRadius: Number(m.pad_radius ?? base.padRadius),
        obstacles: Array.isArray(m.obstacles)
          ? (m.obstacles as MesaObstacle[])
          : base.obstacles,
      };
    });
  } else {
    missions = [PLANET_CATALOG.earth, PLANET_CATALOG.mars];
  }

  // Expose all 4 worlds in the Navigation Computer, preserving mission pad & obstacle overrides
  const missionByPlanet = new Map<PlanetId, PlanetConfig>();
  missions.forEach((m) => {
    if (!missionByPlanet.has(m.id)) missionByPlanet.set(m.id, m);
  });
  const worlds = PLANET_ORDER.map((pid) => missionByPlanet.get(pid) ?? PLANET_CATALOG[pid]);

  const rawQuestions = payload.diagnostic_questions as DiagnosticQuestion[] | undefined;
  const quizBank =
    Array.isArray(rawQuestions) && rawQuestions.length > 0
      ? rawQuestions
      : PRODUCTION_QUIZ_BANK;

  return { missions, worlds, quizBank };
}

// ============================================================================
// MAIN FULL-SCREEN GRAVITY RUSH COMPONENT
// ============================================================================
export const StageGravityRush: React.FC<StageGravityRushProps> = ({
  puzzle,
  team,
  rivals,
  clockFormatted,
  vaultFragmentCount,
  starLapRemainingSec = 0,
  muted = false,
  onToggleMute,
  hasShield = false,
  onOpenGlitchModal,
  submitting,
  onSubmit,
}) => {
  const payloadKey = JSON.stringify(puzzle.public_payload ?? {});
  const { missions, worlds, quizBank } = useMemo(
    () => parseMissions(puzzle.public_payload),
    [puzzle.question_id, payloadKey]
  );

  const initialPlanet = missions[0] ?? worlds[1];
  const [selectedPlanetId, setSelectedPlanetId] = useState<PlanetId>(initialPlanet.id);
  const currentPlanet = useMemo(
    () => worlds.find((w) => w.id === selectedPlanetId) ?? initialPlanet,
    [worlds, selectedPlanetId, initialPlanet]
  );

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [telemetryRejected, setTelemetryRejected] = useState(false);
  const submitInFlight = useRef(false);

  const [screen, setScreen] = useState<'title' | 'setup' | 'flying' | 'quiz' | 'touchdown'>('title');
  const [showPlanetModal, setShowPlanetModal] = useState(false);
  const [stageSecondsLeft, setStageSecondsLeft] = useState(GRAVITY_STAGE_DURATION_SEC);
  const [stageTimerActive, setStageTimerActive] = useState(false);
  const [angle, setAngle] = useState<number>(currentPlanet.defaultAngle);
  const [power, setPower] = useState<number>(currentPlanet.defaultPower);
  const [attemptsByPlanet, setAttemptsByPlanet] = useState<Partial<Record<PlanetId, number>>>({});
  const [quizBonusByPlanet, setQuizBonusByPlanet] = useState<Partial<Record<PlanetId, boolean>>>({});
  const [landingsByPlanet, setLandingsByPlanet] = useState<Partial<Record<PlanetId, LandingRecord>>>({});
  const [lastLanding, setLastLanding] = useState<LandingRecord | null>(null);
  const [liveHud, setLiveHud] = useState({ alt: '0.0 m', dist: '0.0 m', speed: '0.0 m/s', met: '0.0 s' });

  // UI Modals
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Diagnostic Quiz Modal State
  const [activeQuiz, setActiveQuiz] = useState<DiagnosticQuestion | null>(null);
  const [quizSelectedIdx, setQuizSelectedIdx] = useState<number | null>(null);
  const [quizTimedOut, setQuizTimedOut] = useState(false);
  const [quizSecondsLeft, setQuizSecondsLeft] = useState(15);
  const usedQuizIndicesRef = useRef<number[]>([]);

  const attemptsThisPlanet = attemptsByPlanet[currentPlanet.id] ?? 0;
  const quizBonusEarned = Boolean(quizBonusByPlanet[currentPlanet.id]);

  // Physics & Canvas Refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const angleRef = useRef(angle);
  angleRef.current = angle;
  const powerRef = useRef(power);
  powerRef.current = power;
  const planetRef = useRef(currentPlanet);
  planetRef.current = currentPlanet;
  const attemptsRef = useRef(attemptsThisPlanet);
  attemptsRef.current = attemptsThisPlanet;
  const quizBonusRef = useRef(quizBonusEarned);
  quizBonusRef.current = quizBonusEarned;
  const isDraggingAimRef = useRef(false);

  const simRef = useRef({
    viewW: BASE_W,
    viewH: 720,
    groundY: 585,
    camY: 0,
    camZoom: 1,
    shakeTime: 0,
    shakeIntensity: 0,
    rcsPuffTimer: 0,
    probe: {
      x: LAUNCH_X,
      y: 585 - LANDER_FOOT_OFFSET,
      vx: 0,
      vy: 0,
      rotation: -currentPlanet.defaultAngle * (Math.PI / 180) * 0.25,
      legCompression: 0,
      t: 0,
      trail: [] as Array<{ x: number; y: number }>,
    },
    particles: [] as Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      life: number;
      maxLife: number;
      size: number;
      color: string;
    }>,
    stars: Array.from({ length: 140 }, (_, i) => ({
      x: (i * 223) % BASE_W,
      y: (i * 97) % 520,
      r: i % 4 === 0 ? 1.6 : 0.9,
      phase: i * 0.65,
    })),
    ambientMotes: Array.from({ length: 38 }, (_, i) => ({
      x: (i * 173) % BASE_W,
      y: 120 + ((i * 71) % 420),
      size: 1.2 + (i % 3) * 0.8,
      speed: 12 + (i % 5) * 7,
    })),
  });

  // Mission completion status
  const requiredClearedCount = useMemo(
    () => missions.filter((m) => Boolean(landingsByPlanet[m.id])).length,
    [missions, landingsByPlanet]
  );
  const allMissionsCleared = requiredClearedCount >= missions.length;
  const nextPendingMission = useMemo(
    () => missions.find((m) => !landingsByPlanet[m.id]) ?? null,
    [missions, landingsByPlanet]
  );

  // Live Leaderboard sorted list
  const leaderboard = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        seat_no: number;
        team_name: string;
        livery_index: number;
        score: number;
        current_vault: number;
        isSelf: boolean;
        shielded: boolean;
        frozen: boolean;
      }
    >();
    rivals.forEach((r) => {
      map.set(r.id, {
        id: r.id,
        seat_no: r.seat_no,
        team_name: r.team_name,
        livery_index: r.livery_index,
        score: r.score,
        current_vault: r.current_vault,
        isSelf: r.id === team.id,
        shielded: r.shielded,
        frozen: r.frozen,
      });
    });
    map.set(team.id, {
      id: team.id,
      seat_no: team.seat_no,
      team_name: team.team_name,
      livery_index: team.livery_index,
      score: team.score,
      current_vault: team.current_vault,
      isSelf: true,
      shielded: team.current_vault < team.shield_until_vault,
      frozen: Boolean(team.frozen_until && new Date(team.frozen_until).getTime() > Date.now()),
    });
    return Array.from(map.values()).sort((a, b) => b.score - a.score || a.seat_no - b.seat_no);
  }, [rivals, team]);

  const myRank = useMemo(() => {
    const idx = leaderboard.findIndex((e) => e.isSelf);
    return idx >= 0 ? idx + 1 : 1;
  }, [leaderboard]);

  // Reset probe cleanly
  const resetProbeToPad = useCallback((planet: PlanetConfig, resetAnglePower = false, targetScreen: 'title' | 'setup' = 'setup') => {
    const s = simRef.current;
    if (resetAnglePower) {
      setAngle(planet.defaultAngle);
      setPower(planet.defaultPower);
      angleRef.current = planet.defaultAngle;
      powerRef.current = planet.defaultPower;
    }
    screenRef.current = targetScreen;
    setScreen(targetScreen);
    s.probe.x = LAUNCH_X;
    s.probe.y = s.groundY - LANDER_FOOT_OFFSET;
    s.probe.vx = 0;
    s.probe.vy = 0;
    s.probe.rotation = -angleRef.current * (Math.PI / 180) * 0.25;
    s.probe.legCompression = 0;
    s.probe.t = 0;
    s.probe.trail = [];
    s.particles = [];
    s.camY = 0;
    s.camZoom = 1;
  }, []);

  const selectPlanet = useCallback(
    (planetId: PlanetId, closeModal = false) => {
      const target = worlds.find((w) => w.id === planetId) ?? worlds[0];
      setSelectedPlanetId(target.id);
      planetRef.current = target;
      setLastLanding(null);
      resetProbeToPad(target, true, 'setup');
      if (closeModal) setShowPlanetModal(false);
    },
    [worlds, resetProbeToPad]
  );

  useEffect(() => {
    const first = missions[0] ?? worlds[1];
    setSelectedPlanetId(first.id);
    setAttemptsByPlanet({});
    setQuizBonusByPlanet({});
    setLandingsByPlanet({});
    setLastLanding(null);
    setShowPlanetModal(false);
    setStageSecondsLeft(GRAVITY_STAGE_DURATION_SEC);
    setStageTimerActive(false);
    usedQuizIndicesRef.current = [];
    resetProbeToPad(first, true, 'title');
  }, [puzzle.question_id, missions, worlds, resetProbeToPad]);

  useEffect(() => {
    if (!stageTimerActive || stageSecondsLeft <= 0 || allMissionsCleared) return;
    const id = window.setTimeout(() => setStageSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [stageTimerActive, stageSecondsLeft, allMissionsCleared]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  const spawnParticles = (
    x: number,
    y: number,
    count: number,
    color: string,
    speedScale = 1,
    horizontalBias = false
  ) => {
    const s = simRef.current;
    for (let i = 0; i < count; i++) {
      const ang = horizontalBias
        ? Math.random() < 0.5
          ? Math.PI + (Math.random() - 0.5) * 0.6
          : (Math.random() - 0.5) * 0.6
        : Math.random() * Math.PI * 2;
      const spd = (25 + Math.random() * 115) * speedScale;
      s.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (horizontalBias ? 18 : 25),
        life: 0.4 + Math.random() * 0.55,
        maxLife: 0.95,
        size: 2 + Math.random() * 4,
        color,
      });
    }
  };

  const launchProbe = useCallback(() => {
    if (screenRef.current !== 'setup' || submitting || showPlanetModal || (stageTimerActive && stageSecondsLeft <= 0)) {
      return;
    }
    soundEngine.playGameCue('lander-launch');
    const v0 = powerToVelocity(powerRef.current);
    const rad = (angleRef.current * Math.PI) / 180;
    const s = simRef.current;

    screenRef.current = 'flying';
    setScreen('flying');
    s.probe.x = LAUNCH_X;
    s.probe.y = s.groundY - LANDER_FOOT_OFFSET;
    s.probe.vx = v0 * Math.cos(rad);
    s.probe.vy = -v0 * Math.sin(rad);
    s.probe.t = 0;
    s.probe.trail = [{ x: s.probe.x, y: s.probe.y }];
    spawnParticles(LAUNCH_X, s.groundY - 4, 24, '#e2e8f0', 0.9, true);
  }, [submitting, showPlanetModal, stageTimerActive, stageSecondsLeft]);

  const openQuickQuiz = useCallback(() => {
    const p = planetRef.current;
    screenRef.current = 'quiz';
    setScreen('quiz');
    setQuizSelectedIdx(null);
    setQuizTimedOut(false);

    let pool = quizBank.filter(
      (item, idx) => item.planet === p.id && !usedQuizIndicesRef.current.includes(idx)
    );
    if (pool.length === 0) {
      pool = quizBank.filter((_, idx) => !usedQuizIndicesRef.current.includes(idx));
    }
    if (pool.length === 0) {
      usedQuizIndicesRef.current = [];
      pool = quizBank;
    }

    const chosen = pool[Math.floor(Math.random() * pool.length)];
    const realIdx = quizBank.indexOf(chosen);
    if (realIdx >= 0) usedQuizIndicesRef.current.push(realIdx);
    setActiveQuiz(chosen);
    setQuizSecondsLeft(15);
  }, [quizBank]);

  useEffect(() => {
    if (screen !== 'quiz' || quizSelectedIdx !== null || quizTimedOut) return;
    if (quizSecondsLeft === 0) {
      setQuizTimedOut(true);
      soundEngine.playGameCue('reject');
      return;
    }
    const id = window.setTimeout(() => setQuizSecondsLeft((seconds) => seconds - 1), 1000);
    return () => window.clearTimeout(id);
  }, [screen, quizSelectedIdx, quizTimedOut, quizSecondsLeft]);

  const handleQuizOption = (idx: number) => {
    if (!activeQuiz || quizSelectedIdx !== null || quizTimedOut) return;
    setQuizSelectedIdx(idx);
    if (idx === activeQuiz.correct) {
      soundEngine.playGameCue('lander-diagnostic');
      const pid = planetRef.current.id;
      setQuizBonusByPlanet((prev) => ({ ...prev, [pid]: true }));
    } else {
      soundEngine.playGameCue('reject');
    }
  };

  const handleMiss = useCallback(() => {
    const s = simRef.current;
    const pid = planetRef.current.id;
    soundEngine.playGameCue('lander-miss');
    s.shakeTime = 0.35;
    s.shakeIntensity = 8;
    spawnParticles(s.probe.x, Math.min(s.probe.y + 10, s.groundY - 4), 38, '#f97316', 1.35);
    spawnParticles(s.probe.x, Math.min(s.probe.y + 10, s.groundY - 4), 22, '#94a3b8', 0.95);
    setAttemptsByPlanet((prev) => ({ ...prev, [pid]: (prev[pid] ?? 0) + 1 }));
    openQuickQuiz();
  }, [openQuickQuiz]);

  const handleLandingSuccess = useCallback((distFromCenter: number, padRadius: number) => {
    const p = planetRef.current;
    const s = simRef.current;
    soundEngine.playGameCue('lander-touchdown');
    spawnParticles(s.probe.x, s.groundY - 4, 28, '#e2e8f0', 1.1, true);
    spawnParticles(s.probe.x, s.groundY - 12, 18, '#38bdf8', 0.85, false);

    const accuracyRatio = Math.max(0, 1 - distFromCenter / padRadius);
    const accuracyPts = Math.round(22 + accuracyRatio * 18);
    const attemptPenalty = Math.min(12, attemptsRef.current * 4);
    const quizPts = quizBonusRef.current ? 10 : 0;
    const missionScore = Math.max(15, Math.min(50, accuracyPts + quizPts - attemptPenalty));

    const record: LandingRecord = {
      planet_id: p.id,
      angle: angleRef.current,
      power: powerRef.current,
      retries: attemptsRef.current,
      quiz_bonus: quizBonusRef.current,
      deviation_m: Number(distFromCenter.toFixed(1)),
      mission_score: missionScore,
      accuracy_pts: accuracyPts,
      attempt_penalty: attemptPenalty,
      quiz_pts: quizPts,
    };

    setLastLanding(record);
    setLandingsByPlanet((prev) => {
      const existing = prev[p.id];
      if (!existing || record.mission_score >= existing.mission_score) {
        return { ...prev, [p.id]: record };
      }
      return prev;
    });
    screenRef.current = 'touchdown';
    setScreen('touchdown');
  }, []);

  const handleAdvanceOrSubmit = async () => {
    if (submitting || submitInFlight.current) return;

    if (!allMissionsCleared) {
      soundEngine.playGameCue('control');
      const nextTarget =
        nextPendingMission ??
        worlds[(worlds.findIndex((w) => w.id === currentPlanet.id) + 1) % worlds.length];
      selectPlanet(nextTarget.id, true);
      return;
    }

    const orderedLandings = missions
      .map((m) => landingsByPlanet[m.id])
      .filter((r): r is LandingRecord => Boolean(r));

    if (orderedLandings.length < missions.length) return;

    submitInFlight.current = true;
    setSubmitError(null);
    try {
      const result = await onSubmit({
        landings: orderedLandings.map(({ planet_id, angle: a, power: pw, retries, quiz_bonus }) => ({
          planet_id,
          angle: a,
          power: pw,
          retries,
          quiz_bonus,
        })),
        mission_points: orderedLandings.reduce((total, landing) => total + landing.mission_score, 0),
      });
      if (!result?.ok || !result.is_correct) {
        soundEngine.playGameCue('reject');
        setSubmitError(result?.feedback ?? result?.error ?? 'Could not save the score. Try submitting again.');
        setTelemetryRejected(Boolean(result?.ok && !result.is_correct));
      }
    } finally {
      submitInFlight.current = false;
    }
  };

  const adjustAngle = useCallback((val: number) => {
    const clamped = Math.max(10, Math.min(85, Math.round(val)));
    setAngle(clamped);
    angleRef.current = clamped;
    simRef.current.probe.rotation = -clamped * (Math.PI / 180) * 0.25;
    simRef.current.rcsPuffTimer = 0.14;
  }, []);

  const adjustPower = useCallback((val: number) => {
    const clamped = Math.max(10, Math.min(100, Math.round(val)));
    setPower(clamped);
    powerRef.current = clamped;
    simRef.current.rcsPuffTimer = 0.14;
  }, []);

  // Keyboard shortcuts (including 1-4 planet switching & ESC)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (showPlanetModal) {
          setShowPlanetModal(false);
          if (screenRef.current === 'title') {
            screenRef.current = 'setup';
            setScreen('setup');
          }
          return;
        }
        if (showHelp) {
          setShowHelp(false);
          return;
        }
        if (showLeaderboard) {
          setShowLeaderboard(false);
          return;
        }
      }

      if (screenRef.current === 'quiz' || screenRef.current === 'title' || screenRef.current === 'touchdown' || showHelp) {
        return;
      }

      if (e.target instanceof HTMLElement && e.target.closest('button, input, select, textarea, a')) {
        return;
      }

      if (['Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(e.code)) {
        const idx = Number(e.code.replace('Digit', '')) - 1;
        const pid = PLANET_ORDER[idx];
        if (pid && screenRef.current !== 'flying') {
          soundEngine.playGameCue('control');
          selectPlanet(pid, true);
        }
        return;
      }

      if (showPlanetModal) return;

      if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        if (screenRef.current === 'setup') adjustAngle(angleRef.current + 1);
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        if (screenRef.current === 'setup') adjustAngle(angleRef.current - 1);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        if (screenRef.current === 'setup') adjustPower(powerRef.current + 1);
      } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        if (screenRef.current === 'setup') adjustPower(powerRef.current - 1);
      } else if (e.code === 'Space' || e.code === 'Enter') {
        if (screenRef.current === 'setup') {
          e.preventDefault();
          launchProbe();
        }
      } else if (e.code === 'KeyR') {
        resetProbeToPad(planetRef.current, false, 'setup');
      } else if (e.code === 'KeyF') {
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [adjustAngle, adjustPower, launchProbe, resetProbeToPad, selectPlanet, showHelp, showLeaderboard, showPlanetModal, toggleFullscreen]);

  // ============================================================================
  // 60 FPS CANVAS RENDERING & BALLISTIC PHYSICS LOOP (MATCHING REFERENCE)
  // ============================================================================
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const updateMetrics = () => {
      const dpr = window.devicePixelRatio || 1;
      const cw = canvas.clientWidth || window.innerWidth;
      const ch = canvas.clientHeight || window.innerHeight;
      canvas.width = Math.floor(cw * dpr);
      canvas.height = Math.floor(ch * dpr);
      const s = simRef.current;
      s.viewW = BASE_W;
      s.viewH = Math.max(580, BASE_W * (ch / cw));
      const bottomReserve = cw < 640 ? 155 : 122;
      s.groundY = s.viewH - bottomReserve;
      if (screenRef.current !== 'flying') {
        s.probe.y = s.groundY - LANDER_FOOT_OFFSET;
      }
    };
    updateMetrics();
    window.addEventListener('resize', updateMetrics);

    let rafId = 0;
    let lastTs = performance.now();
    let hudSyncCounter = 0;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastTs) / 1000 || 0.016);
      lastTs = now;
      const timeSec = now * 0.001;
      const s = simRef.current;
      const p = planetRef.current;

      // Update Particles & Motes
      for (let i = s.particles.length - 1; i >= 0; i--) {
        const pt = s.particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 40 * dt;
        pt.life -= dt;
        if (pt.life <= 0) s.particles.splice(i, 1);
      }
      s.ambientMotes.forEach((m) => {
        m.x += m.speed * dt;
        if (m.x > BASE_W + 20) m.x = -20;
      });
      if (s.shakeTime > 0) s.shakeTime = Math.max(0, s.shakeTime - dt);
      if (s.rcsPuffTimer > 0) s.rcsPuffTimer = Math.max(0, s.rcsPuffTimer - dt);
      if (s.probe.legCompression > 0) s.probe.legCompression = Math.max(0, s.probe.legCompression - dt * 14);

      // Update Flight Physics
      if (screenRef.current === 'flying') {
        const simDt = dt * 2.25;
        const v0 = powerToVelocity(powerRef.current);
        const rad = (angleRef.current * Math.PI) / 180;
        const vx = v0 * Math.cos(rad);
        const vy0 = -v0 * Math.sin(rad);
        const touchdownTime = (-2 * vy0) / p.gravity;
        const previousX = s.probe.x;
        s.probe.t = Math.min(touchdownTime, s.probe.t + simDt);

        s.probe.x = LAUNCH_X + vx * s.probe.t;
        s.probe.y = s.groundY - LANDER_FOOT_OFFSET + vy0 * s.probe.t + 0.5 * p.gravity * s.probe.t * s.probe.t;
        s.probe.vx = vx;
        s.probe.vy = vy0 + p.gravity * s.probe.t;

        const targetCamY = s.probe.y < 140 ? Math.min(240, (140 - s.probe.y) * 0.72) : 0;
        s.camY += (targetCamY - s.camY) * Math.min(1, dt * 4.5);
        s.probe.rotation = Math.atan2(s.probe.vy, s.probe.vx) * 0.42;

        const lastTrail = s.probe.trail[s.probe.trail.length - 1];
        if (!lastTrail || Math.hypot(s.probe.x - lastTrail.x, s.probe.y - lastTrail.y) > 16) {
          s.probe.trail.push({ x: s.probe.x, y: s.probe.y });
        }

        if (s.probe.vy < 18 && Math.random() < 0.85) {
          const nozzleX = s.probe.x - Math.sin(s.probe.rotation) * 16;
          const nozzleY = s.probe.y + Math.cos(s.probe.rotation) * 16;
          s.particles.push({
            x: nozzleX + (Math.random() - 0.5) * 4,
            y: nozzleY,
            vx: -s.probe.vx * 0.22 + (Math.random() - 0.5) * 24,
            vy: 60 + Math.random() * 55,
            life: 0.32,
            maxLife: 0.32,
            size: 3.5,
            color: Math.random() < 0.4 ? '#fde047' : '#fb923c',
          });
        }

        hudSyncCounter++;
        if (hudSyncCounter % 3 === 0) {
          const altitude = Math.max(0, s.groundY - LANDER_FOOT_OFFSET - s.probe.y);
          const distance = Math.max(0, s.probe.x - LAUNCH_X);
          const speed = Math.hypot(s.probe.vx, s.probe.vy);
          setLiveHud({
            alt: `${altitude.toFixed(1)} m`,
            dist: `${distance.toFixed(1)} m`,
            speed: `${speed.toFixed(1)} m/s`,
            met: `${s.probe.t.toFixed(1)} s`,
          });
        }

        const hitObstacle = p.obstacles.some((obstacle) => {
          const halfWidth = obstacle.width * 0.44 + 14;
          const entryX = Math.max(previousX, obstacle.x - halfWidth);
          const exitX = Math.min(s.probe.x, obstacle.x + halfWidth);
          if (entryX >= exitX) return false;
          return [entryX, exitX].some((x) => {
            const t = (x - LAUNCH_X) / vx;
            const altitude = -vy0 * t - 0.5 * p.gravity * t * t;
            return altitude < obstacle.height - (LANDER_FOOT_OFFSET - 18);
          });
        });

        if (hitObstacle || s.probe.x > BASE_W + 50 || s.probe.x < -50) {
          handleMiss();
        } else if (s.probe.t >= touchdownTime) {
          s.probe.y = s.groundY - LANDER_FOOT_OFFSET;
          s.probe.rotation = 0;
          s.probe.legCompression = 5.5;
          const distFromPadCenter = Math.abs(s.probe.x - p.padX);
          if (distFromPadCenter <= p.padRadius) {
            handleLandingSuccess(distFromPadCenter, p.padRadius);
          } else {
            handleMiss();
          }
        }
      } else {
        s.camY += (0 - s.camY) * Math.min(1, dt * 5);
        s.camZoom += (1 - s.camZoom) * Math.min(1, dt * 5);
      }

      // Render Scene
      const dpr = window.devicePixelRatio || 1;
      const cw = canvas.width / dpr;
      const scale = cw / s.viewW;
      const W = s.viewW;
      const H = s.viewH;
      const GY = s.groundY;

      ctx.save();
      ctx.scale(dpr, dpr);

      let shakeX = 0;
      let shakeY = 0;
      if (s.shakeTime > 0) {
        shakeX = (Math.random() - 0.5) * s.shakeIntensity * 2;
        shakeY = (Math.random() - 0.5) * s.shakeIntensity * 2;
      }

      ctx.translate(shakeX, s.camY * scale + shakeY);
      ctx.scale(scale * s.camZoom, scale * s.camZoom);

      // 1. Full-Bleed Planetary Sky, Horizon & Crust
      if (p.id === 'moon') {
        const sky = ctx.createLinearGradient(0, -400, 0, GY);
        sky.addColorStop(0, '#020408');
        sky.addColorStop(0.7, '#080c16');
        sky.addColorStop(1, '#141b29');
        ctx.fillStyle = sky;
        ctx.fillRect(0, -400, W, H + 400);

        s.stars.forEach((st) => {
          const twinkle = 0.55 + 0.45 * Math.sin(timeSec * 1.6 + st.phase);
          ctx.fillStyle = `rgba(248, 250, 252, ${twinkle})`;
          ctx.beginPath();
          ctx.arc(st.x, st.y - 80, st.r, 0, Math.PI * 2);
          ctx.fill();
        });

        // Earthrise with Rayleigh atmospheric limb, continents, clouds, and terminator shadow
        const ex = 930;
        const ey = 145;
        const er = 58;
        const atmoHalo = ctx.createRadialGradient(ex, ey, er * 0.92, ex, ey, er * 1.45);
        atmoHalo.addColorStop(0, 'rgba(56, 189, 248, 0.45)');
        atmoHalo.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = atmoHalo;
        ctx.beginPath();
        ctx.arc(ex, ey, er * 1.45, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.beginPath();
        ctx.arc(ex, ey, er, 0, Math.PI * 2);
        ctx.clip();

        const oceanGrad = ctx.createRadialGradient(ex - 20, ey - 20, 6, ex, ey, er * 1.1);
        oceanGrad.addColorStop(0, '#38bdf8');
        oceanGrad.addColorStop(0.55, '#0369a1');
        oceanGrad.addColorStop(1, '#082f49');
        ctx.fillStyle = oceanGrad;
        ctx.fillRect(ex - er, ey - er, er * 2, er * 2);

        ctx.fillStyle = 'rgba(34, 197, 94, 0.5)';
        ctx.beginPath();
        ctx.ellipse(ex - 14, ey - 10, 22, 12, 0.35, 0, Math.PI * 2);
        ctx.ellipse(ex + 16, ey + 14, 18, 10, -0.25, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(ex - 10, ey - 5, 34, 0.2, 1.8);
        ctx.stroke();

        const shadowGrad = ctx.createLinearGradient(ex - er, ey - er, ex + er, ey + er);
        shadowGrad.addColorStop(0, 'rgba(0,0,0,0)');
        shadowGrad.addColorStop(0.62, 'rgba(2, 6, 23, 0.2)');
        shadowGrad.addColorStop(1, 'rgba(2, 6, 23, 0.92)');
        ctx.fillStyle = shadowGrad;
        ctx.fillRect(ex - er, ey - er, er * 2, er * 2);
        ctx.restore();

        // Distant sunlit lunar massif ridge
        ctx.fillStyle = '#1e2636';
        ctx.beginPath();
        ctx.moveTo(0, GY);
        ctx.lineTo(0, GY - 115);
        ctx.lineTo(140, GY - 148);
        ctx.lineTo(290, GY - 98);
        ctx.lineTo(490, GY - 172);
        ctx.lineTo(680, GY - 110);
        ctx.lineTo(890, GY - 160);
        ctx.lineTo(1110, GY - 105);
        ctx.lineTo(W, GY - 135);
        ctx.lineTo(W, GY);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(203, 213, 225, 0.25)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        const reg = ctx.createLinearGradient(0, GY, 0, H);
        reg.addColorStop(0, '#64748b');
        reg.addColorStop(0.18, '#334155');
        reg.addColorStop(1, '#0f172a');
        ctx.fillStyle = reg;
        ctx.fillRect(0, GY, W, H - GY);
      } else if (p.id === 'earth') {
        const sky = ctx.createLinearGradient(0, -400, 0, GY);
        sky.addColorStop(0, '#072448');
        sky.addColorStop(0.45, '#0284c7');
        sky.addColorStop(0.85, '#7dd3fc');
        sky.addColorStop(1, '#bae6fd');
        ctx.fillStyle = sky;
        ctx.fillRect(0, -400, W, H + 400);

        const sun = ctx.createRadialGradient(210, 95, 8, 210, 95, 220);
        sun.addColorStop(0, 'rgba(255, 253, 235, 0.95)');
        sun.addColorStop(0.2, 'rgba(254, 240, 138, 0.32)');
        sun.addColorStop(1, 'rgba(254, 240, 138, 0)');
        ctx.fillStyle = sun;
        ctx.beginPath();
        ctx.arc(210, 95, 220, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
        for (let c = 0; c < 5; c++) {
          const cx = ((c * 290 + timeSec * 9) % (W + 260)) - 130;
          const cy = 95 + (c % 3) * 48;
          ctx.beginPath();
          ctx.ellipse(cx, cy, 65, 14, 0, 0, Math.PI * 2);
          ctx.ellipse(cx + 35, cy - 7, 45, 16, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = '#0369a1';
        ctx.beginPath();
        ctx.moveTo(0, GY);
        ctx.lineTo(0, GY - 140);
        ctx.lineTo(190, GY - 235);
        ctx.lineTo(390, GY - 130);
        ctx.lineTo(630, GY - 255);
        ctx.lineTo(860, GY - 145);
        ctx.lineTo(1090, GY - 215);
        ctx.lineTo(W, GY - 160);
        ctx.lineTo(W, GY);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
        ctx.beginPath();
        ctx.moveTo(190, GY - 235);
        ctx.lineTo(152, GY - 196);
        ctx.lineTo(182, GY - 204);
        ctx.lineTo(224, GY - 198);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(630, GY - 255);
        ctx.lineTo(584, GY - 208);
        ctx.lineTo(622, GY - 218);
        ctx.lineTo(672, GY - 210);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#0f5132';
        ctx.beginPath();
        ctx.moveTo(0, GY);
        ctx.quadraticCurveTo(280, GY - 95, 580, GY - 38);
        ctx.quadraticCurveTo(910, GY - 92, W, GY - 45);
        ctx.lineTo(W, GY);
        ctx.closePath();
        ctx.fill();

        // Horizon mist band
        const mist = ctx.createLinearGradient(0, GY - 45, 0, GY);
        mist.addColorStop(0, 'rgba(186, 230, 253, 0)');
        mist.addColorStop(1, 'rgba(186, 230, 253, 0.35)');
        ctx.fillStyle = mist;
        ctx.fillRect(0, GY - 45, W, 45);

        const eg = ctx.createLinearGradient(0, GY, 0, H);
        eg.addColorStop(0, '#166534');
        eg.addColorStop(0.15, '#14532d');
        eg.addColorStop(1, '#091e14');
        ctx.fillStyle = eg;
        ctx.fillRect(0, GY, W, H - GY);
      } else if (p.id === 'mars') {
        const sky = ctx.createLinearGradient(0, -400, 0, GY);
        sky.addColorStop(0, '#180704');
        sky.addColorStop(0.45, '#5c1d0c');
        sky.addColorStop(0.85, '#b45309');
        sky.addColorStop(1, '#d97706');
        ctx.fillStyle = sky;
        ctx.fillRect(0, -400, W, H + 400);

        const ms = ctx.createRadialGradient(890, 130, 6, 890, 130, 140);
        ms.addColorStop(0, 'rgba(224, 242, 254, 0.92)');
        ms.addColorStop(0.28, 'rgba(253, 230, 138, 0.35)');
        ms.addColorStop(1, 'rgba(217, 119, 6, 0)');
        ctx.fillStyle = ms;
        ctx.beginPath();
        ctx.arc(890, 130, 140, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#7c2d12';
        ctx.beginPath();
        ctx.moveTo(0, GY);
        ctx.lineTo(0, GY - 95);
        ctx.lineTo(110, GY - 95);
        ctx.lineTo(145, GY - 165);
        ctx.lineTo(310, GY - 165);
        ctx.lineTo(355, GY - 85);
        ctx.lineTo(740, GY - 85);
        ctx.lineTo(790, GY - 180);
        ctx.lineTo(950, GY - 180);
        ctx.lineTo(1005, GY - 90);
        ctx.lineTo(W, GY - 90);
        ctx.lineTo(W, GY);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = 'rgba(253, 186, 116, 0.28)';
        s.ambientMotes.forEach((m) => {
          ctx.beginPath();
          ctx.ellipse(m.x, m.y, m.size * 2.2, m.size * 0.7, 0, 0, Math.PI * 2);
          ctx.fill();
        });

        const mg = ctx.createLinearGradient(0, GY, 0, H);
        mg.addColorStop(0, '#b45309');
        mg.addColorStop(0.16, '#7c2d12');
        mg.addColorStop(1, '#290d05');
        ctx.fillStyle = mg;
        ctx.fillRect(0, GY, W, H - GY);
      } else {
        const sky = ctx.createLinearGradient(0, -400, 0, GY);
        sky.addColorStop(0, '#160903');
        sky.addColorStop(0.45, '#451a03');
        sky.addColorStop(0.85, '#92400e');
        sky.addColorStop(1, '#b45309');
        ctx.fillStyle = sky;
        ctx.fillRect(0, -400, W, H + 400);

        [
          { y: 40, h: 46, c: 'rgba(254, 243, 199, 0.12)' },
          { y: 115, h: 62, c: 'rgba(180, 83, 9, 0.28)' },
          { y: 205, h: 52, c: 'rgba(251, 191, 36, 0.16)' },
          { y: 285, h: 68, c: 'rgba(124, 45, 18, 0.32)' },
          { y: 380, h: 58, c: 'rgba(253, 230, 138, 0.14)' },
        ].forEach((b, idx) => {
          const shift = Math.sin(timeSec * 0.55 + idx * 1.4) * 18;
          ctx.fillStyle = b.c;
          ctx.fillRect(0, b.y + shift, W, b.h);
        });

        const grs = ctx.createRadialGradient(910, 235, 15, 910, 235, 135);
        grs.addColorStop(0, 'rgba(185, 28, 28, 0.62)');
        grs.addColorStop(0.55, 'rgba(217, 119, 6, 0.28)');
        grs.addColorStop(1, 'rgba(217, 119, 6, 0)');
        ctx.fillStyle = grs;
        ctx.beginPath();
        ctx.ellipse(910, 235, 150, 74, -0.05, 0, Math.PI * 2);
        ctx.fill();

        const jg = ctx.createLinearGradient(0, GY, 0, H);
        jg.addColorStop(0, '#d97706');
        jg.addColorStop(0.18, '#78350f');
        jg.addColorStop(1, '#1c0a02');
        ctx.fillStyle = jg;
        ctx.fillRect(0, GY, W, H - GY);
      }

      // Surface Horizon Rim & Depressions
      ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.fillRect(0, GY, W, 2);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      [245, 390, 560, 735, 1140].forEach((cx, i) => {
        const rx = 24 + (i % 3) * 11;
        ctx.beginPath();
        ctx.ellipse(cx, GY + 24 + (i % 2) * 16, rx, 6, 0, 0, Math.PI * 2);
        ctx.fill();
      });

      // Mars Jagged Sedimentary Rock Mesas
      p.obstacles.forEach((obs) => {
        const left = obs.x - obs.width * 0.5;
        const right = obs.x + obs.width * 0.5;
        const top = GY - obs.height;
        const mesaGrad = ctx.createLinearGradient(left, top, right, GY);
        mesaGrad.addColorStop(0, '#c2410c');
        mesaGrad.addColorStop(0.48, '#7c2d12');
        mesaGrad.addColorStop(1, '#290d05');
        ctx.fillStyle = mesaGrad;
        ctx.beginPath();
        ctx.moveTo(left - 12, GY);
        ctx.lineTo(left + 6, top + 28);
        ctx.lineTo(obs.x - 10, top);
        ctx.lineTo(obs.x + 12, top + 8);
        ctx.lineTo(right - 8, top + 34);
        ctx.lineTo(right + 14, GY);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = 'rgba(253, 186, 116, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(left - 12, GY);
        ctx.lineTo(left + 6, top + 28);
        ctx.lineTo(obs.x - 10, top);
        ctx.stroke();
      });

      // 2. Launch Pad & Precision Recovery Platform
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(LAUNCH_X - 48, GY - 5, 96, 9);
      ctx.fillStyle = '#475569';
      ctx.fillRect(LAUNCH_X - 38, GY - 8, 76, 3);

      const pulse = 0.65 + 0.35 * Math.sin(timeSec * 4.0);
      const beam = ctx.createLinearGradient(p.padX, GY - 110, p.padX, GY);
      beam.addColorStop(0, 'rgba(56, 189, 248, 0)');
      beam.addColorStop(1, `rgba(56, 189, 248, ${0.14 * pulse})`);
      ctx.fillStyle = beam;
      ctx.fillRect(p.padX - p.padRadius * 0.85, GY - 110, p.padRadius * 1.7, 110);

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(p.padX - p.padRadius - 8, GY - 6, (p.padRadius + 8) * 2, 11, 3);
      ctx.fill();
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(p.padX - p.padRadius - 4, GY - 5, 10, 4);
      ctx.fillRect(p.padX + p.padRadius - 6, GY - 5, 10, 4);

      ctx.strokeStyle = `rgba(56, 189, 248, ${0.85 * pulse})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(p.padX - p.padRadius + 10, GY - 6);
      ctx.lineTo(p.padX + p.padRadius - 10, GY - 6);
      ctx.stroke();

      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(p.padX, GY - 6, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`RECOVERY PAD • ${Math.round(p.padX - LAUNCH_X)}M`, p.padX, GY + 22);

      // 3. Ballistic Aim Reticle (Setup / Title)
      if (screenRef.current === 'setup' || screenRef.current === 'title') {
        const v0 = powerToVelocity(powerRef.current);
        const rad = (angleRef.current * Math.PI) / 180;
        const vx = v0 * Math.cos(rad);
        const vy0 = -v0 * Math.sin(rad);
        const totalFlightT = (2 * v0 * Math.sin(rad)) / p.gravity;
        const previewT = Math.min(totalFlightT * 0.42, 4.6);

        ctx.save();
        const nodes = 16;
        for (let i = 1; i <= nodes; i++) {
          const frac = i / nodes;
          const t = frac * previewT;
          const px = LAUNCH_X + vx * t;
          const py = GY - LANDER_FOOT_OFFSET + vy0 * t + 0.5 * p.gravity * t * t;
          if (py >= GY) break;
          ctx.fillStyle = `rgba(248, 250, 252, ${(1 - frac * 0.78) * 0.85})`;
          ctx.beginPath();
          ctx.arc(px, py, 2.6 * (1 - frac * 0.3), 0, Math.PI * 2);
          ctx.fill();
        }
        const originY = GY - LANDER_FOOT_OFFSET;
        const vecLen = 48 + (powerRef.current / 100) * 56;
        const endX = LAUNCH_X + Math.cos(rad) * vecLen;
        const endY = originY - Math.sin(rad) * vecLen;
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.8)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.lineDashOffset = -timeSec * 20;
        ctx.beginPath();
        ctx.moveTo(LAUNCH_X, originY);
        ctx.lineTo(endX, endY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(endX, endY, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 4. Flight Trail
      if (s.probe.trail.length > 1) {
        ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
        s.probe.trail.forEach((pt, idx) => {
          if (idx % 2 === 0) {
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        });
      }

      // 5. Exhaust & Surface Dust Particles
      s.particles.forEach((pt) => {
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      // 6. Articulated Deep-Space Descent Lander Spacecraft
      const isThrusting = screenRef.current === 'flying' && s.probe.vy < 22;
      ctx.save();
      ctx.translate(s.probe.x, s.probe.y);
      const distToGround = GY - (s.probe.y + LANDER_FOOT_OFFSET);
      if (isThrusting && distToGround < 130) {
        const glowAlpha = Math.max(0, (1 - distToGround / 130) * 0.45);
        const gg = ctx.createRadialGradient(
          0,
          distToGround + LANDER_FOOT_OFFSET,
          4,
          0,
          distToGround + LANDER_FOOT_OFFSET,
          68
        );
        gg.addColorStop(0, `rgba(251, 191, 36, ${glowAlpha})`);
        gg.addColorStop(1, 'rgba(251, 191, 36, 0)');
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.ellipse(0, distToGround + LANDER_FOOT_OFFSET, 68, 14, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.rotate(s.probe.rotation);

      if (isThrusting) {
        const plumeLen = (24 + (powerRef.current / 100) * 16) * (0.88 + Math.random() * 0.26);
        const outerPlume = ctx.createLinearGradient(0, 12, 0, 12 + plumeLen);
        outerPlume.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
        outerPlume.addColorStop(0.45, 'rgba(249, 115, 22, 0.78)');
        outerPlume.addColorStop(1, 'rgba(220, 38, 38, 0)');
        ctx.fillStyle = outerPlume;
        ctx.beginPath();
        ctx.moveTo(-7, 12);
        ctx.quadraticCurveTo(-11, 12 + plumeLen * 0.5, 0, 12 + plumeLen);
        ctx.quadraticCurveTo(11, 12 + plumeLen * 0.5, 7, 12);
        ctx.closePath();
        ctx.fill();

        const innerPlume = ctx.createLinearGradient(0, 12, 0, 12 + plumeLen * 0.55);
        innerPlume.addColorStop(0, '#ffffff');
        innerPlume.addColorStop(0.6, '#7dd3fc');
        innerPlume.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = innerPlume;
        ctx.beginPath();
        ctx.moveTo(-4, 12);
        ctx.lineTo(0, 12 + plumeLen * 0.55);
        ctx.lineTo(4, 12);
        ctx.closePath();
        ctx.fill();
      }

      const footY = 25 - s.probe.legCompression;
      const spanX = 24 + s.probe.legCompression * 0.6;
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-11, 6);
      ctx.lineTo(-spanX + 4, footY - 5);
      ctx.moveTo(11, 6);
      ctx.lineTo(spanX - 4, footY - 5);
      ctx.stroke();

      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-14, 1);
      ctx.lineTo(-spanX, footY);
      ctx.moveTo(14, 1);
      ctx.lineTo(spanX, footY);
      ctx.moveTo(0, 5);
      ctx.lineTo(0, footY + 1);
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1;
      [-spanX, 0, spanX].forEach((px, idx) => {
        const py = idx === 1 ? footY + 1 : footY;
        ctx.beginPath();
        ctx.ellipse(px, py, 5.5, 2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });

      // Gimbaled Carbon-Carbon Engine Bell
      const bellGrad = ctx.createLinearGradient(-7, 7, 7, 13);
      bellGrad.addColorStop(0, '#1e293b');
      bellGrad.addColorStop(0.5, '#475569');
      bellGrad.addColorStop(1, '#0f172a');
      ctx.fillStyle = bellGrad;
      ctx.beginPath();
      ctx.moveTo(-5, 7);
      ctx.lineTo(5, 7);
      ctx.lineTo(8, 13);
      ctx.lineTo(-8, 13);
      ctx.closePath();
      ctx.fill();

      // Gold Kapton MLI Descent Stage
      const kaptonGrad = ctx.createLinearGradient(-18, -3, 18, 8);
      kaptonGrad.addColorStop(0, '#fef08a');
      kaptonGrad.addColorStop(0.32, '#f59e0b');
      kaptonGrad.addColorStop(0.75, '#b45309');
      kaptonGrad.addColorStop(1, '#78350f');
      ctx.fillStyle = kaptonGrad;
      ctx.beginPath();
      ctx.moveTo(-15, -3);
      ctx.lineTo(15, -3);
      ctx.lineTo(18, 4);
      ctx.lineTo(13, 8);
      ctx.lineTo(-13, 8);
      ctx.lineTo(-18, 4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(254, 249, 195, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-6, -3);
      ctx.lineTo(-7, 8);
      ctx.moveTo(6, -3);
      ctx.lineTo(7, 8);
      ctx.stroke();

      // Composite White Avionics & Sensor Ascent Cabin
      const cabinGrad = ctx.createLinearGradient(-13, -18, 13, -3);
      cabinGrad.addColorStop(0, '#ffffff');
      cabinGrad.addColorStop(0.6, '#cbd5e1');
      cabinGrad.addColorStop(1, '#64748b');
      ctx.fillStyle = cabinGrad;
      ctx.beginPath();
      ctx.moveTo(-9, -18);
      ctx.lineTo(9, -18);
      ctx.lineTo(14, -9);
      ctx.lineTo(13, -3);
      ctx.lineTo(-13, -3);
      ctx.lineTo(-14, -9);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = '#090d16';
      ctx.beginPath();
      ctx.roundRect(-8, -14, 16, 6, 2);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-6, -12.5, 5, 2);

      // Side RCS Thruster Quads
      ctx.fillStyle = '#334155';
      ctx.fillRect(-16, -11, 3, 5);
      ctx.fillRect(13, -11, 3, 5);

      if (s.rcsPuffTimer > 0) {
        ctx.fillStyle = 'rgba(241, 245, 249, 0.7)';
        ctx.beginPath();
        ctx.arc(-19, -8.5, 3, 0, Math.PI * 2);
        ctx.arc(19, -8.5, 3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Dorsal High-Gain Parabolic Dish & Telemetry Strobe
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-4, -18);
      ctx.lineTo(-4, -24);
      ctx.arc(-4, -26, 5.5, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();

      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(5, -18);
      ctx.lineTo(5, -27);
      ctx.stroke();

      const strobeOn = Math.sin(timeSec * 6) > 0.2;
      ctx.fillStyle = strobeOn ? '#ef4444' : '#7f1d1d';
      ctx.beginPath();
      ctx.arc(5, -28, 2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
      ctx.restore();
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updateMetrics);
    };
  }, [handleLandingSuccess, handleMiss]);

  // Direct Drag-to-Aim on Canvas
  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    const s = simRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scale = rect.width / s.viewW;
    return {
      x: (clientX - rect.left) / scale,
      y: ((clientY - rect.top) / scale - s.camY) / s.camZoom,
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (screen !== 'setup' || showPlanetModal) return;
    const pt = screenToWorld(e.clientX, e.clientY);
    const s = simRef.current;
    if (Math.hypot(pt.x - s.probe.x, pt.y - s.probe.y) < 160) {
      isDraggingAimRef.current = true;
    }
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!isDraggingAimRef.current || screenRef.current !== 'setup') return;
      const pt = screenToWorld(e.clientX, e.clientY);
      const s = simRef.current;
      const dx = Math.max(10, pt.x - LAUNCH_X);
      const dy = Math.max(5, s.groundY - LANDER_FOOT_OFFSET - pt.y);
      adjustAngle((Math.atan2(dy, dx) * 180) / Math.PI);
      const dragDist = Math.hypot(dx, dy);
      adjustPower(10 + Math.min(1, Math.max(0, (dragDist - 35) / 220)) * 90);
    };
    const onUp = () => {
      isDraggingAimRef.current = false;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [adjustAngle, adjustPower]);

  const v0Display = powerToVelocity(power).toFixed(1);
  const padDistance = Math.round(currentPlanet.padX - LAUNCH_X);
  const stageTimeFormatted = `${String(Math.floor(stageSecondsLeft / 60)).padStart(2, '0')}:${String(
    stageSecondsLeft % 60
  ).padStart(2, '0')}`;
  const stageExpired = stageTimerActive && stageSecondsLeft === 0 && !allMissionsCleared;
  const timeoutSubmittedRef = useRef(false);

  useEffect(() => {
    if (!stageExpired || clockFormatted === 'Practice' || timeoutSubmittedRef.current) return;
    timeoutSubmittedRef.current = true;
    void onSubmit({ lander_run: { landed: false, timed_out: true }, stage_timeout: true });
  }, [clockFormatted, onSubmit, stageExpired]);

  const restartStageWindow = useCallback(() => {
    const first = missions[0] ?? worlds[1];
    soundEngine.playGameCue('control');
    setAttemptsByPlanet({});
    setQuizBonusByPlanet({});
    setLandingsByPlanet({});
    setLastLanding(null);
    setShowPlanetModal(false);
    setStageSecondsLeft(GRAVITY_STAGE_DURATION_SEC);
    setStageTimerActive(true);
    setSelectedPlanetId(first.id);
    planetRef.current = first;
    resetProbeToPad(first, true, 'setup');
  }, [missions, worlds, resetProbeToPad]);

  return (
    <div
      className={`font-aero-sans relative w-screen h-screen overflow-hidden bg-[#05080f] text-slate-100 select-none ${
        starLapRemainingSec > 0 ? 'star-lap-pulse' : ''
      }`}
    >
      {/* FULL-BLEED INTERACTIVE GAME VIEWPORT */}
      <canvas
        ref={canvasRef}
        onPointerDown={handleCanvasPointerDown}
        className="fixed inset-0 w-full h-full block cursor-crosshair"
      />

      {/* MINIMAL TOP TELEMETRY HUD */}
      <header className="fixed top-0 left-0 right-0 z-20 pointer-events-none px-3 py-2.5 sm:px-5 sm:py-3.5 flex items-center justify-between gap-2">
        {/* Left: Planet Switcher & Telemetry Pill */}
        <div className="flex items-center gap-2 pointer-events-auto min-w-0">
          <button
            type="button"
            onClick={() => {
              soundEngine.playGameCue('control');
              setShowPlanetModal(true);
            }}
            title="Switch Planetary Sector (1-4)"
            className="aero-panel rounded-xl px-3 py-2 flex items-center gap-2.5 hover:border-white/30 transition active:scale-95 cursor-pointer"
          >
            <span
              className="w-3 h-3 rounded-full shrink-0"
              style={{ backgroundColor: currentPlanet.color, boxShadow: `0 0 8px ${currentPlanet.color}` }}
            />
            <div className="text-left">
              <div className="text-[9px] uppercase tracking-widest text-slate-400 font-semibold leading-none">
                Sector
              </div>
              <div className="font-aero-display text-xs sm:text-sm font-bold text-white tracking-wide mt-0.5 whitespace-nowrap">
                {currentPlanet.name.toUpperCase()} &bull; {currentPlanet.gravity} m/s²
              </div>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 ml-0.5 shrink-0" />
          </button>

          {/* Range, Velocity & Required Mission Status Pill */}
          <div className="hidden md:flex aero-panel rounded-xl px-3.5 py-2 items-center gap-3.5 text-xs font-mono-tech">
            <div>
              <span className="text-slate-400">v₀</span>
              <span className="text-slate-100 font-semibold ml-1.5">{v0Display} m/s</span>
            </div>
            <div className="h-3 w-[1px] bg-white/10" />
            <div>
              <span className="text-slate-400">PAD</span>
              <span className="text-amber-300 font-semibold ml-1.5">{padDistance} m</span>
            </div>
            <div className="h-3 w-[1px] bg-white/10" />
            <div>
              <span className="text-slate-400">RETRIES</span>
              <span className="text-slate-200 font-semibold ml-1.5">{attemptsThisPlanet}</span>
            </div>
            <div className="h-3 w-[1px] bg-white/10" />
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">MISSIONS</span>
              <div className="flex items-center gap-1">
                {missions.map((m) => {
                  const done = Boolean(landingsByPlanet[m.id]);
                  const active = m.id === currentPlanet.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        if (screenRef.current !== 'flying') {
                          soundEngine.playGameCue('control');
                          selectPlanet(m.id, true);
                        }
                      }}
                      title={`${m.name} (${done ? 'Cleared' : 'Pending'})`}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold transition cursor-pointer ${
                        done
                          ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-300'
                          : active
                            ? 'bg-sky-500/20 border border-sky-400/50 text-sky-300'
                            : 'bg-white/5 border border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      {m.name.slice(0, 3).toUpperCase()}
                      {done ? ' ✓' : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Race Telemetry, Clock, Score, Standings, Fullscreen, Audio & Guide */}
        <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto">
          {hasShield && (
            <span className="hidden sm:inline-flex aero-panel rounded-xl px-2.5 py-2 items-center gap-1 text-xs font-semibold text-sky-400" title="Shield Active">
              <Shield className="w-3.5 h-3.5" />
            </span>
          )}
          {team.nitro_active && (
            <span className="hidden sm:inline-flex aero-panel rounded-xl px-2.5 py-2 items-center gap-1 text-xs font-semibold text-amber-400" title="DRS Nitro Active">
              <Flame className="w-3.5 h-3.5" />
            </span>
          )}
          {team.pending_glitch_cards > 0 && onOpenGlitchModal && (
            <button
              type="button"
              onClick={onOpenGlitchModal}
              className="rounded-xl bg-amber-400 hover:bg-amber-300 px-2.5 py-2 text-xs font-bold text-slate-950 flex items-center gap-1 cursor-pointer transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Glitch</span>
            </button>
          )}

          {/* Seat, Race Clock & Key Fragment Pill */}
          <div className="hidden xl:flex aero-panel rounded-xl px-3 py-1.5 items-center gap-2 text-xs font-mono-tech">
            <span className="font-bold text-rose-400">{formatSeatCode(team.seat_no)}</span>
            {clockFormatted !== 'Practice' && (
              <>
                <span className="text-white/15">|</span>
                <span className="text-slate-300">Race {clockFormatted}</span>
              </>
            )}
            {vaultFragmentCount !== undefined && (
              <>
                <span className="text-white/15">|</span>
                <span className="text-slate-300">Key {vaultFragmentCount}/5</span>
              </>
            )}
          </div>

          {/* 5-Minute Stage Clock */}
          <div className="aero-panel rounded-xl px-2.5 sm:px-3 py-1.5 flex items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
            <div>
              <div className="text-[9px] uppercase tracking-widest text-slate-400 leading-none">
                {starLapRemainingSec > 0 ? 'Star Lap' : 'Time'}
              </div>
              <div
                className={`font-mono-tech text-xs sm:text-sm font-bold mt-0.5 ${
                  stageSecondsLeft <= 30
                    ? 'text-rose-400'
                    : starLapRemainingSec > 0
                      ? 'text-amber-300'
                      : 'text-slate-100'
                }`}
              >
                {stageTimeFormatted}
              </div>
            </div>
          </div>

          {/* Score + Standings Drawer Toggle */}
          <button
            type="button"
            onClick={() => setShowLeaderboard((v) => !v)}
            title="Live Track Standings"
            className={`aero-panel rounded-xl px-2.5 sm:px-3 py-1.5 flex items-center gap-2 hover:border-white/30 transition cursor-pointer text-left ${
              showLeaderboard ? '!border-sky-400/60' : ''
            }`}
          >
            <div>
              <div className="text-[9px] uppercase tracking-widest text-slate-400 leading-none">
                Score &bull; P{myRank}
              </div>
              <div className="font-mono-tech text-xs sm:text-sm font-bold text-emerald-400 mt-0.5">
                {team.score}
              </div>
            </div>
            <Trophy className="w-3.5 h-3.5 text-amber-300 hidden sm:block" />
          </button>

          {/* Fullscreen Toggle */}
          <button
            type="button"
            onClick={toggleFullscreen}
            title="Toggle Fullscreen (F)"
            className="aero-panel rounded-xl p-2 sm:p-2.5 text-slate-300 hover:text-white hover:border-white/30 transition active:scale-95 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          {/* Audio Toggle */}
          {onToggleMute && (
            <button
              type="button"
              onClick={onToggleMute}
              title="Toggle Audio"
              className="aero-panel rounded-xl p-2 sm:p-2.5 text-slate-300 hover:text-white hover:border-white/30 transition active:scale-95 cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
            </button>
          )}

          {/* Flight Manual */}
          <button
            type="button"
            onClick={() => setShowHelp(true)}
            title="Flight Manual & Equations"
            className="aero-panel rounded-xl p-2 sm:p-2.5 text-slate-300 hover:text-white hover:border-white/30 transition active:scale-95 cursor-pointer"
          >
            <Info className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* FLOATING LIVE STANDINGS POPOVER (DARK AEROSPACE THEME) */}
      {showLeaderboard && (
        <aside className="fixed top-16 right-3 sm:right-5 z-30 w-72 aero-panel rounded-2xl overflow-hidden flex flex-col max-h-[60vh]">
          <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between">
            <span className="font-aero-display text-xs font-bold uppercase tracking-wider text-white">
              Track Standings
            </span>
            <span className="font-mono-tech text-xs font-semibold text-sky-400">
              P{myRank} / {leaderboard.length}
            </span>
          </div>
          <div className="p-2 space-y-1.5 overflow-y-auto">
            {leaderboard.map((entry, idx) => {
              const livery = getLivery(entry.livery_index);
              return (
                <div
                  key={entry.id}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs ${
                    entry.isSelf
                      ? 'bg-sky-500/15 border-sky-400/50 text-white'
                      : 'bg-white/[0.03] border-white/10 text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono-tech text-[11px] font-bold w-6 text-slate-400">
                      P{idx + 1}
                    </span>
                    <div
                      className="w-1.5 h-4 rounded-full shrink-0"
                      style={{ background: livery.primary }}
                    />
                    <span className="font-medium truncate">{entry.team_name}</span>
                  </div>
                  <span className="font-mono-tech font-bold text-emerald-400 tabular-nums">
                    {Math.round(entry.score)}
                  </span>
                </div>
              );
            })}
          </div>
        </aside>
      )}

      {/* BOTTOM MISSION CONTROL DOCK */}
      <footer className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 w-[calc(100%-24px)] max-w-3xl transition-all duration-300">
        {screen === 'flying' ? (
          <div className="aero-panel rounded-2xl px-5 py-3 flex items-center justify-around gap-4 text-xs font-mono-tech">
            <div className="text-center">
              <span className="text-slate-400 block text-[9px] tracking-widest">ALTITUDE</span>
              <span className="text-sky-300 font-bold text-sm">{liveHud.alt}</span>
            </div>
            <div className="h-6 w-[1px] bg-white/10" />
            <div className="text-center">
              <span className="text-slate-400 block text-[9px] tracking-widest">DOWNRANGE</span>
              <span className="text-amber-300 font-bold text-sm">{liveHud.dist}</span>
            </div>
            <div className="h-6 w-[1px] bg-white/10" />
            <div className="text-center">
              <span className="text-slate-400 block text-[9px] tracking-widest">VELOCITY</span>
              <span className="text-emerald-300 font-bold text-sm">{liveHud.speed}</span>
            </div>
            <div className="h-6 w-[1px] bg-white/10" />
            <div className="text-center">
              <span className="text-slate-400 block text-[9px] tracking-widest">MET</span>
              <span className="text-slate-200 font-bold text-sm">{liveHud.met}</span>
            </div>
          </div>
        ) : (
          <div className="aero-panel rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-4 items-center">
              {/* Pitch Angle */}
              <div className="sm:col-span-4">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-slate-300 font-medium flex items-center gap-1.5">
                    Pitch
                    <span className="hidden md:inline-flex gap-0.5">
                      <kbd className="keycap">↑</kbd>
                      <kbd className="keycap">↓</kbd>
                    </span>
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => adjustAngle(angle - 1)}
                      className="w-5 h-5 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-xs flex items-center justify-center active:scale-90 cursor-pointer"
                    >
                      -
                    </button>
                    <span className="font-mono-tech font-bold text-sky-400 w-10 text-right">{angle}°</span>
                    <button
                      type="button"
                      onClick={() => adjustAngle(angle + 1)}
                      className="w-5 h-5 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-xs flex items-center justify-center active:scale-90 cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={10}
                  max={85}
                  step={1}
                  value={angle}
                  onChange={(e) => adjustAngle(Number(e.target.value))}
                  className="aero-slider"
                />
              </div>

              {/* Thruster Power */}
              <div className="sm:col-span-4">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-slate-300 font-medium flex items-center gap-1.5">
                    Thrust
                    <span className="hidden md:inline-flex gap-0.5">
                      <kbd className="keycap">←</kbd>
                      <kbd className="keycap">→</kbd>
                    </span>
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => adjustPower(power - 2)}
                      className="w-5 h-5 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-xs flex items-center justify-center active:scale-90 cursor-pointer"
                    >
                      -
                    </button>
                    <span className="font-mono-tech font-bold text-amber-400 w-10 text-right">{power}%</span>
                    <button
                      type="button"
                      onClick={() => adjustPower(power + 2)}
                      className="w-5 h-5 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-xs flex items-center justify-center active:scale-90 cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={1}
                  value={power}
                  onChange={(e) => adjustPower(Number(e.target.value))}
                  className="aero-slider thrust-slider"
                />
              </div>

              {/* Ignition & Reset */}
              <div className="sm:col-span-4 flex items-center gap-2">
                <button
                  type="button"
                  disabled={screen !== 'setup' || submitting || showPlanetModal || stageExpired}
                  onClick={launchProbe}
                  className="btn-ignition flex-1 py-2.5 px-4 rounded-xl font-aero-display text-xs sm:text-sm font-bold tracking-wider text-white flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>IGNITION</span>
                  <kbd className="keycap !bg-black/35 !border-white/20 !text-white hidden lg:inline-flex">
                    SPACE
                  </kbd>
                </button>
                <button
                  type="button"
                  onClick={() => resetProbeToPad(currentPlanet, false, 'setup')}
                  title="Reset Lander (R)"
                  className="py-2.5 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-300 text-xs font-mono-tech transition active:scale-95 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}
      </footer>

      {/* ===================================================================== */}
      {/* TITLE OVERLAY (TRANSPARENT OVER LIVE PLANETARY WORLD)                 */}
      {/* ===================================================================== */}
      {screen === 'title' && !showPlanetModal && (
        <section className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-slate-950/35 backdrop-blur-[2px]">
          <div className="max-w-xl w-full aero-panel rounded-3xl p-7 sm:p-10 text-center">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/15 text-slate-300 text-[11px] font-mono-tech tracking-widest uppercase mb-4">
              Orbital &amp; Ballistic Landing Simulation
            </div>

            <h1 className="font-aero-display text-4xl sm:text-6xl font-bold tracking-tight text-white">
              GRAVITY RUSH
            </h1>
            <div className="mt-1.5 font-mono-tech text-xs sm:text-sm tracking-[0.35em] text-amber-400 uppercase">
              Land The Probe
            </div>

            <p className="text-slate-300 text-sm sm:text-base max-w-md mx-auto mt-5 leading-relaxed">
              Pilot an autonomous descent lander across{' '}
              <span className="text-white font-medium">Moon, Earth, Mars, and Jupiter</span>.
              Calculate trajectory pitch and thruster burn to touch down cleanly on the recovery pad.
            </p>

            <div className="mt-4 inline-flex flex-wrap items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-black/35 border border-white/10 text-xs text-slate-300">
              <span className="font-mono-tech text-slate-400 uppercase text-[10px] tracking-wider">
                Race Targets:
              </span>
              {missions.map((m, idx) => (
                <span key={m.id} className="inline-flex items-center gap-1.5 font-medium text-white">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: m.color }}
                  />
                  {m.name}
                  {idx < missions.length - 1 ? <span className="text-slate-500 ml-1">/</span> : null}
                </span>
              ))}
            </div>

            <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playGameCue('control');
                  setStageTimerActive(true);
                  setScreen('setup');
                  screenRef.current = 'setup';
                  setShowPlanetModal(true);
                }}
                className="btn-ignition w-full sm:w-auto px-9 py-3.5 rounded-xl font-aero-display text-sm sm:text-base font-bold tracking-wider text-white flex items-center justify-center gap-2.5 cursor-pointer"
              >
                <span>ENTER MISSION CONTROL</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* PLANET SELECTION MODAL                                                */}
      {/* ===================================================================== */}
      {showPlanetModal && (
        <section className="fixed inset-0 z-30 flex items-center justify-center p-3 sm:p-6 bg-slate-950/70 backdrop-blur-md">
          <div className="max-w-4xl w-full aero-panel rounded-3xl p-5 sm:p-7 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <div>
                <span className="text-[11px] font-mono-tech uppercase tracking-widest text-sky-400">
                  Navigation Computer
                </span>
                <h2 className="font-aero-display text-xl sm:text-2xl font-bold text-white tracking-tight">
                  SELECT DESTINATION WORLD
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowPlanetModal(false);
                  if (screen === 'title') {
                    setStageTimerActive(true);
                    setScreen('setup');
                    screenRef.current = 'setup';
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-mono-tech border border-white/15 transition cursor-pointer"
              >
                ESC
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {worlds.map((planet) => {
                const isSelected = planet.id === currentPlanet.id;
                const missionSlot = missions.findIndex((m) => m.id === planet.id);
                const isRequired = missionSlot >= 0;
                const cleared = landingsByPlanet[planet.id];

                return (
                  <button
                    key={planet.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playGameCue('control');
                      selectPlanet(planet.id, false);
                    }}
                    className={`world-card rounded-2xl p-4 text-left flex flex-col justify-between cursor-pointer ${
                      isSelected ? 'selected' : ''
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-3 gap-2">
                        <div
                          className="w-10 h-10 rounded-full border border-white/20 shrink-0"
                          style={{
                            background: `radial-gradient(circle at 30% 30%, #ffffff, ${planet.color} 55%, #090d16 100%)`,
                          }}
                        />
                        {isRequired ? (
                          <span
                            className={`font-mono-tech text-[11px] font-semibold px-2 py-0.5 rounded border ${
                              cleared
                                ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                                : 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                            }`}
                          >
                            {cleared ? `${cleared.mission_score}/50 ✓` : `MISSION ${missionSlot + 1}`}
                          </span>
                        ) : (
                          <span className="font-mono-tech text-[10px] font-semibold px-2 py-0.5 rounded bg-black/40 border border-white/10 text-slate-300">
                            {cleared ? `${cleared.mission_score}/50` : 'PRACTICE'}
                          </span>
                        )}
                      </div>

                      <div className="font-aero-display text-lg font-bold text-white">
                        {planet.name}
                      </div>
                      <div className="font-mono-tech text-xs font-semibold text-sky-400 mt-0.5">
                        g = {planet.gravity} m/s²
                      </div>
                      <div className="mt-2 text-[11px] font-medium px-2 py-0.5 rounded bg-white/5 text-slate-200 border border-white/10 inline-block">
                        {planet.challenge}
                      </div>
                      <p className="text-xs text-slate-400 mt-2.5 leading-relaxed">
                        {planet.description}
                      </p>
                    </div>

                    <div
                      className={`mt-4 pt-2.5 border-t border-white/10 flex items-center justify-between text-[11px] font-mono-tech font-semibold ${
                        isSelected ? 'text-sky-400' : 'text-slate-400'
                      }`}
                    >
                      <span>{isSelected ? 'ACTIVE SECTOR' : 'SELECT SECTOR'}</span>
                      <span>&rarr;</span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
              <span>
                Surface gravity (<span className="font-mono-tech text-slate-200">g</span>) directly governs projectile range and descent speed. Complete the{' '}
                <span className="text-amber-300 font-medium">{missions.map((m) => m.name).join(' & ')}</span> missions to clear this stage.
              </span>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playGameCue('control');
                  setStageTimerActive(true);
                  setShowPlanetModal(false);
                  resetProbeToPad(currentPlanet, false, 'setup');
                }}
                className="btn-ignition px-6 py-2.5 rounded-xl font-aero-display text-xs sm:text-sm font-bold tracking-wider text-white cursor-pointer"
              >
                DEPLOY LANDER
              </button>
            </div>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* QUICK QUIZ MODAL (ON MISS — RETRY & +10 BONUS)                        */}
      {/* ===================================================================== */}
      {screen === 'quiz' && activeQuiz && (
        <section className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto p-4 bg-slate-950/75 backdrop-blur-md">
          <div className="max-w-lg w-full aero-panel rounded-3xl p-5 sm:p-7 border border-white/15 my-auto">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/35 text-rose-300 text-[11px] font-mono-tech font-semibold uppercase">
                  Trajectory Missed
                </span>
                <span className="font-aero-display text-sm font-bold text-white tracking-wide">
                  FLIGHT DIAGNOSTIC
                </span>
              </div>
              <div
                className={`px-3 py-1 rounded-lg bg-black/40 border border-amber-400/40 font-mono-tech text-xs font-bold ${
                  quizSecondsLeft <= 5 ? 'text-rose-400' : 'text-amber-300'
                }`}
              >
                00:{String(quizSecondsLeft).padStart(2, '0')}
              </div>
            </div>

            <p className="text-xs text-slate-400 mb-3">
              Solve this orbital mechanics check to authorize a re-launch and earn{' '}
              <span className="text-emerald-400 font-semibold">+10 Diagnostic Bonus</span> upon landing.
            </p>

            <div className="bg-black/40 border border-white/10 rounded-2xl p-4 mb-4">
              <p className="text-sm sm:text-base font-medium text-white leading-snug">{activeQuiz.q}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-4">
              {activeQuiz.options.map((optText, idx) => {
                const resolved = quizSelectedIdx !== null || quizTimedOut;
                const isCorrect = idx === activeQuiz.correct;
                const isChosen = idx === quizSelectedIdx;
                return (
                  <button
                    key={optText}
                    type="button"
                    disabled={resolved}
                    onClick={() => handleQuizOption(idx)}
                    className={`text-left p-3 rounded-xl border text-xs sm:text-sm font-medium flex items-center gap-2.5 transition ${
                      resolved && isCorrect
                        ? 'bg-emerald-500/20 border-emerald-400 text-white'
                        : resolved && isChosen && !isCorrect
                          ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                          : resolved
                            ? 'bg-black/30 border-white/10 text-slate-400 opacity-45'
                            : 'bg-black/45 hover:bg-white/10 border-white/15 text-slate-200 cursor-pointer'
                    }`}
                  >
                    <span className="w-6 h-6 rounded bg-white/5 border border-white/15 flex items-center justify-center font-mono-tech text-xs font-bold text-sky-400 shrink-0">
                      {['A', 'B', 'C', 'D'][idx]}
                    </span>
                    <span>{optText}</span>
                  </button>
                );
              })}
            </div>

            {(quizSelectedIdx !== null || quizTimedOut) && (
              <>
                <div
                  className={`rounded-xl p-3 text-xs leading-relaxed mb-4 border ${
                    quizSelectedIdx === activeQuiz.correct
                      ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                      : 'bg-rose-950/60 border-rose-500/40 text-rose-200'
                  }`}
                >
                  <strong>
                    {quizSelectedIdx === activeQuiz.correct
                      ? 'Verified (+10 Diagnostic Bonus unlocked)'
                      : quizTimedOut
                        ? 'Diagnostic Timeout:'
                        : 'Incorrect:'}
                  </strong>{' '}
                  {activeQuiz.explanation}
                </div>

                <button
                  type="button"
                  onClick={() => resetProbeToPad(currentPlanet, false, 'setup')}
                  className="w-full py-3 rounded-xl font-aero-display text-xs sm:text-sm font-bold tracking-wider text-white bg-emerald-600 hover:bg-emerald-500 transition cursor-pointer"
                >
                  {quizSelectedIdx === activeQuiz.correct
                    ? 'RE-LAUNCH WITH +10 BONUS'
                    : 'RE-INITIALIZE LAUNCH PAD'}
                </button>
              </>
            )}
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* TOUCHDOWN / SCORING SUMMARY MODAL                                     */}
      {/* ===================================================================== */}
      {screen === 'touchdown' && lastLanding && (
        <section className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto p-4 bg-slate-950/75 backdrop-blur-md">
          <div className="max-w-md w-full aero-panel rounded-3xl p-6 sm:p-7 border border-emerald-400/35 text-center my-auto">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-400 mb-3">
              <Check className="w-6 h-6" />
            </div>
            <div className="text-[11px] font-mono-tech uppercase tracking-widest text-emerald-400">
              Touchdown Confirmed &bull; {requiredClearedCount}/{missions.length} Missions
            </div>
            <h2 className="font-aero-display text-2xl sm:text-3xl font-bold text-white mt-0.5">
              {currentPlanet.name.toUpperCase()} TOUCHDOWN
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Pad center deviation: <span className="text-slate-200 font-mono-tech">{lastLanding.deviation_m} m</span>
            </p>

            <div className="mt-5 bg-black/40 border border-white/10 rounded-2xl p-4 text-left space-y-2.5 text-xs sm:text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-300">
                  Touchdown Precision <span className="text-[11px] text-slate-500">(22–40)</span>
                </span>
                <span className="font-mono-tech font-bold text-sky-300">+{lastLanding.accuracy_pts}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-300">
                  Retry Deduction{' '}
                  <span className="text-[11px] text-slate-500">
                    ({lastLanding.retries} {lastLanding.retries === 1 ? 'retry' : 'retries'})
                  </span>
                </span>
                <span className="font-mono-tech font-bold text-rose-300">
                  {lastLanding.attempt_penalty > 0 ? `-${lastLanding.attempt_penalty}` : '0'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-300">
                  Diagnostic Bonus <span className="text-[11px] text-slate-500">(+10)</span>
                </span>
                <span className="font-mono-tech font-bold text-emerald-300">+{lastLanding.quiz_pts}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-300">Pitch / Thrust Vector</span>
                <span className="font-mono-tech font-semibold text-slate-200">
                  {lastLanding.angle}° / {lastLanding.power}%
                </span>
              </div>
              <div className="pt-2.5 border-t border-white/10 flex items-center justify-between text-base">
                <span className="font-aero-display font-bold text-white">SECTOR SCORE</span>
                <span className="font-aero-display font-bold text-xl text-amber-400">
                  {lastLanding.mission_score} / 50
                </span>
              </div>
            </div>

            {submitError && (
              <p role="alert" className="mt-4 text-xs text-rose-300 bg-rose-950/50 border border-rose-500/35 rounded-xl px-3 py-2">
                {submitError}
              </p>
            )}

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  soundEngine.playGameCue('control');
                  setLastLanding(null);
                  resetProbeToPad(currentPlanet, false, 'setup');
                }}
                className="py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 font-aero-display text-xs font-bold text-slate-200 transition cursor-pointer"
              >
                REPLAY SECTOR
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  if (!telemetryRejected) {
                    void handleAdvanceOrSubmit();
                    return;
                  }
                  setSubmitError(null);
                  setTelemetryRejected(false);
                  setLandingsByPlanet({});
                  setLastLanding(null);
                  selectPlanet(missions[0].id, true);
                }}
                className="btn-ignition py-2.5 px-4 rounded-xl font-aero-display text-xs font-bold text-white cursor-pointer"
              >
                {submitting
                  ? 'SYNCING...'
                  : !allMissionsCleared
                    ? `NEXT: ${(nextPendingMission ?? currentPlanet).name.toUpperCase()}`
                    : telemetryRejected
                      ? 'RESTART MISSIONS'
                      : submitError
                        ? 'RETRY SUBMIT'
                        : 'SUBMIT SCORE'}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* FLIGHT MANUAL & BALLISTICS GUIDE MODAL                                */}
      {/* ===================================================================== */}
      {showHelp && (
        <section className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto p-4 bg-slate-950/75 backdrop-blur-md">
          <div className="max-w-lg w-full aero-panel rounded-3xl p-6 border border-white/15 my-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-aero-display text-lg font-bold text-white">
                FLIGHT MANUAL &amp; KINEMATICS
              </h3>
              <button
                type="button"
                onClick={() => setShowHelp(false)}
                className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-mono-tech cursor-pointer"
              >
                ESC
              </button>
            </div>

            <div className="space-y-3 text-xs sm:text-sm text-slate-300">
              <div className="bg-black/40 p-3.5 rounded-xl border border-white/10">
                <div className="font-semibold text-sky-400 mb-1">Ballistic Trajectory Equations</div>
                <p className="font-mono-tech text-xs text-slate-200 leading-relaxed">
                  x(t) = v₀ &middot; cos(&theta;) &middot; t
                  <br />
                  y(t) = v₀ &middot; sin(&theta;) &middot; t &minus; &frac12; &middot; g &middot; t&sup2;
                  <br />
                  Range R = (v₀&sup2; &middot; sin(2&theta;)) / g
                </p>
              </div>

              <div className="bg-black/40 p-3.5 rounded-xl border border-white/10">
                <div className="font-semibold text-amber-400 mb-1.5">Flight Controls</div>
                <ul className="space-y-1.5 text-xs text-slate-300">
                  <li>
                    <kbd className="keycap">↑</kbd> <kbd className="keycap">↓</kbd> or{' '}
                    <kbd className="keycap">W</kbd> <kbd className="keycap">S</kbd> — Adjust Pitch Angle (10°–85°)
                  </li>
                  <li>
                    <kbd className="keycap">←</kbd> <kbd className="keycap">→</kbd> or{' '}
                    <kbd className="keycap">A</kbd> <kbd className="keycap">D</kbd> — Adjust Thruster Burn (10%–100%)
                  </li>
                  <li>
                    <kbd className="keycap">SPACE</kbd> — Main Engine Ignition &bull;{' '}
                    <kbd className="keycap">R</kbd> — Reset Pad
                  </li>
                  <li>
                    <kbd className="keycap">1</kbd>–<kbd className="keycap">4</kbd> — Switch Planet &bull;{' '}
                    <kbd className="keycap">F</kbd> — Toggle Fullscreen
                  </li>
                  <li>
                    <span className="text-white font-medium">Direct Aim:</span> Click and drag directly from the spacecraft to set pitch and thrust vector.
                  </li>
                </ul>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowHelp(false)}
              className="mt-5 w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 font-aero-display text-xs font-bold text-white transition cursor-pointer"
            >
              RETURN TO FLIGHT DECK
            </button>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* 5-MINUTE STAGE WINDOW EXPIRED MODAL                                   */}
      {/* ===================================================================== */}
      {stageExpired && screen !== 'touchdown' && (
        <section className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="max-w-md w-full aero-panel rounded-3xl p-6 sm:p-7 border border-rose-500/40 text-center my-auto">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-400/35 text-rose-400 mb-3">
              <Clock className="w-6 h-6" />
            </div>
            <div className="text-[11px] font-mono-tech uppercase tracking-widest text-rose-400">
              5:00 Mission Window Elapsed
            </div>
            <h2 className="font-aero-display text-2xl sm:text-3xl font-bold text-white mt-0.5">
              STAGE TIMER EXPIRED
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 mt-2 leading-relaxed">
              {clockFormatted === 'Practice'
                ? `The 5-minute launch window closed with ${requiredClearedCount}/${missions.length} required missions cleared. Restart the 5:00 timer to run another attempt.`
                : `The 5-minute launch window closed with ${requiredClearedCount}/${missions.length} required missions cleared. Advancing to the next game…`}
            </p>
            {clockFormatted === 'Practice' && (
              <button
                type="button"
                onClick={restartStageWindow}
                className="btn-ignition mt-5 w-full py-3 px-4 rounded-xl font-aero-display text-sm font-bold tracking-wider text-white cursor-pointer"
              >
                RESTART 05:00 MISSION WINDOW
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
