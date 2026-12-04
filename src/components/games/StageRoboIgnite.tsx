import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  CornerUpLeft,
  CornerUpRight,
  Flag,
  Flame,
  MoveUp,
  Gauge,
  Maximize2,
  Minimize2,
  Navigation,
  Route,
  Star,
  Wrench,
  Play,
  Radio,
  RotateCcw,
  Shield,
  Sparkles,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { CHASSIS_SIZE, RoboChassis } from './RoboChassis';
import './StageRoboIgnite.css';
import { soundEngine } from '../../lib/soundEngine';
import { formatSeatCode, getLivery } from '../../lib/liveries';
import type {
  PlayerPuzzle,
  RivalSummary,
  SubmitAnswerResponse,
  TeamPublic,
} from '../../types/game';

// ============================================================================
// TYPES & CONSTANTS
// ============================================================================
type PartId =
  | 'head'
  | 'battery'
  | 'wheels'
  | 'leftArm'
  | 'rightArm'
  | 'leftLeg'
  | 'rightLeg';

type CmdType =
  | 'START'
  | 'POWER_ON'
  | 'MOVE_FORWARD'
  | 'TURN_LEFT'
  | 'TURN_RIGHT'
  | 'JUMP'
  | 'END';

interface GridPos {
  x: number;
  y: number;
}

function gridCoordinate({ x, y }: GridPos) {
  return `${String.fromCharCode(65 + x)}${y + 1}`;
}

interface RampPos extends GridPos {
  dir?: number;
}

interface CircuitConfig {
  title: string;
  subtitle: string;
  cols: number;
  rows: number;
  start: { x: number; y: number; dir: number };
  goal: GridPos;
  stars: GridPos[];
  crates: GridPos[];
  barriers: GridPos[];
  cones: GridPos[];
  ramps: RampPos[];
  guidePath: GridPos[];
  starterProgram: CmdType[];
  optimalBlocks: number;
}

function describeCircuit(circuit: CircuitConfig) {
  const { cols, rows, start, goal, stars, crates, barriers, cones, ramps } = circuit;
  const landmarks = Object.entries({ stars, crates, barriers, cones, ramps })
    .map(([name, cells]) => `${name}: ${cells.map(gridCoordinate).join(', ') || 'none'}.`)
    .join(' ');
  return `${cols} by ${rows} circuit. Start at ${gridCoordinate(start)}, facing ${DIRS[start.dir].label}. Finish at ${gridCoordinate(goal)}. ${landmarks}`;
}

interface BotVisualState {
  x: number;
  y: number;
  z: number;
  dir: number;
  powered: boolean;
  shake: number;
  collectedStars: Set<number>;
}

interface MapParticle {
  gx: number;
  gy: number;
  gz: number;
  vx: number;
  vy: number;
  vz: number;
  color: string;
  life: number;
  size: number;
}

export interface StageRoboIgniteProps {
  puzzle: PlayerPuzzle;
  team: TeamPublic;
  rivals: RivalSummary[];
  clockFormatted: string;
  sharedSecondsLeft?: number;
  vaultFragmentCount?: number;
  starLapRemainingSec?: number;
  latestTicker?: string;
  muted?: boolean;
  onToggleMute?: () => void;
  hasShield?: boolean;
  onOpenGlitchModal?: () => void;
  submitting: boolean;
  onSubmit: (answer: Record<string, unknown>) => Promise<SubmitAnswerResponse | null>;
}

const DIRS = [
  { dx: 1, dy: 0, label: 'East' },
  { dx: 0, dy: 1, label: 'South' },
  { dx: -1, dy: 0, label: 'West' },
  { dx: 0, dy: -1, label: 'North' },
];

const CMD_META = {
  START: { label: 'Start', icon: Play, codeColor: 'text-emerald-300' },
  POWER_ON: { label: 'Power on', icon: Zap, codeColor: 'text-emerald-300' },
  MOVE_FORWARD: { label: 'Move forward', icon: ArrowUp, codeColor: 'text-sky-200' },
  TURN_LEFT: { label: 'Turn left', icon: CornerUpLeft, codeColor: 'text-sky-200' },
  TURN_RIGHT: { label: 'Turn right', icon: CornerUpRight, codeColor: 'text-sky-200' },
  JUMP: { label: 'Jump (2 tiles)', icon: MoveUp, codeColor: 'text-amber-200' },
  END: { label: 'End', icon: Flag, codeColor: 'text-rose-300' },
} satisfies Record<CmdType, { label: string; icon: typeof Play; codeColor: string }>;

const PALETTE_ORDER: CmdType[] = [
  'START',
  'POWER_ON',
  'MOVE_FORWARD',
  'TURN_LEFT',
  'TURN_RIGHT',
  'JUMP',
  'END',
];

const CHASSIS_MOUNTS: Array<{
  id: PartId;
  label: string;
  bounds: [left: number, top: number, width: number, height: number];
  center: [x: number, y: number];
}> = [
  { id: 'head', label: 'Upper mount', bounds: [130, 16, 140, 118], center: [200, 115] },
  { id: 'leftArm', label: 'Left shoulder mount', bounds: [56, 131, 96, 120], center: [124, 160] },
  { id: 'battery', label: 'Center mount', bounds: [153, 146, 94, 92], center: [200, 192] },
  { id: 'rightArm', label: 'Right shoulder mount', bounds: [248, 131, 96, 120], center: [276, 160] },
  { id: 'leftLeg', label: 'Left lower mount', bounds: [131, 243, 68, 74], center: [166, 254] },
  { id: 'rightLeg', label: 'Right lower mount', bounds: [201, 243, 68, 74], center: [234, 254] },
  { id: 'wheels', label: 'Bottom mount', bounds: [116, 314, 168, 78], center: [200, 340] },
];

function chassisPercent(value: number) {
  return `${value / CHASSIS_SIZE * 100}%`;
}

const ROBOT_PARTS: Array<{ id: PartId; label: string; svg: string }> = [
  {
    id: 'head',
    label: 'Head',
    svg: `<svg viewBox="0 0 110 90" class="w-full h-full drop-shadow-[0_4px_10px_rgba(225,29,72,0.28)]">
      <rect x="6" y="34" width="12" height="24" rx="5" fill="#e11d48" stroke="#fda4af" stroke-width="1.5"/>
      <rect x="92" y="34" width="12" height="24" rx="5" fill="#e11d48" stroke="#fda4af" stroke-width="1.5"/>
      <rect x="15" y="14" width="80" height="62" rx="28" fill="#f8fafc" stroke="#94a3b8" stroke-width="2.5"/>
      <path d="M40 14 Q55 10 70 14 L67 24 Q55 21 43 24 Z" fill="#e11d48"/>
      <rect x="24" y="29" width="62" height="36" rx="16" fill="#0f172a" stroke="#38bdf8" stroke-width="2"/>
      <path d="M36 47 Q43 38 50 47" fill="none" stroke="#22d3ee" stroke-width="4.2" stroke-linecap="round"/>
      <path d="M60 47 Q67 38 74 47" fill="none" stroke="#22d3ee" stroke-width="4.2" stroke-linecap="round"/>
      <path d="M49 56 Q55 60 61 56" fill="none" stroke="#38bdf8" stroke-width="2" stroke-linecap="round" opacity="0.8"/>
      <ellipse cx="42" cy="35" rx="10" ry="3" fill="#ffffff" opacity="0.22"/>
    </svg>`,
  },
  {
    id: 'battery',
    label: 'Battery Core',
    svg: `<svg viewBox="0 0 80 76" class="w-full h-full drop-shadow-[0_0_10px_rgba(245,158,11,0.45)]">
      <rect x="20" y="6" width="14" height="8" rx="3" fill="#94a3b8"/>
      <rect x="46" y="6" width="14" height="8" rx="3" fill="#94a3b8"/>
      <rect x="10" y="13" width="60" height="54" rx="11" fill="#0f172a" stroke="#38bdf8" stroke-width="2.5"/>
      <rect x="16" y="19" width="48" height="42" rx="7" fill="#1e293b" stroke="#f59e0b" stroke-width="1.5"/>
      <polygon points="44,23 29,43 39,43 35,57 51,37 41,37" fill="#facc15" stroke="#fef08a" stroke-width="1"/>
      <circle cx="15" cy="18" r="2" fill="#38bdf8"/>
      <circle cx="65" cy="18" r="2" fill="#38bdf8"/>
      <circle cx="15" cy="62" r="2" fill="#38bdf8"/>
      <circle cx="65" cy="62" r="2" fill="#38bdf8"/>
    </svg>`,
  },
  {
    id: 'wheels',
    label: 'Wheels / Base',
    svg: `<svg viewBox="0 0 124 64" class="w-full h-full drop-shadow-[0_4px_10px_rgba(15,23,42,0.3)]">
      <rect x="28" y="20" width="68" height="24" rx="10" fill="#e2e8f0" stroke="#64748b" stroke-width="2"/>
      <rect x="46" y="25" width="32" height="14" rx="5" fill="#0f172a" stroke="#e11d48" stroke-width="1.5"/>
      <circle cx="62" cy="32" r="4" fill="#facc15"/>
      <rect x="6" y="8" width="26" height="48" rx="11" fill="#0f172a" stroke="#38bdf8" stroke-width="2.5"/>
      <ellipse cx="19" cy="32" rx="6" ry="15" fill="#e11d48" stroke="#fda4af" stroke-width="1.5"/>
      <rect x="92" y="8" width="26" height="48" rx="11" fill="#0f172a" stroke="#38bdf8" stroke-width="2.5"/>
      <ellipse cx="105" cy="32" rx="6" ry="15" fill="#e11d48" stroke="#fda4af" stroke-width="1.5"/>
    </svg>`,
  },
  {
    id: 'leftArm',
    label: 'Left Arm',
    svg: `<svg viewBox="0 0 80 100" class="w-full h-full drop-shadow-[0_4px_8px_rgba(0,0,0,0.28)]">
      <circle cx="56" cy="24" r="14" fill="#e11d48" stroke="#fecdd3" stroke-width="1.5"/>
      <circle cx="56" cy="24" r="6" fill="#0f172a"/>
      <path d="M48 28 L26 48 L36 60 L58 40 Z" fill="#f8fafc" stroke="#94a3b8" stroke-width="2"/>
      <circle cx="28" cy="54" r="9" fill="#0f172a" stroke="#38bdf8" stroke-width="2"/>
      <rect x="18" y="58" width="20" height="24" rx="8" fill="#f8fafc" stroke="#94a3b8" stroke-width="2"/>
      <path d="M18 80 Q28 94 38 80" fill="none" stroke="#0284c7" stroke-width="4" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'rightArm',
    label: 'Right Arm',
    svg: `<svg viewBox="0 0 80 100" class="w-full h-full drop-shadow-[0_4px_8px_rgba(0,0,0,0.28)]">
      <circle cx="24" cy="24" r="14" fill="#e11d48" stroke="#fecdd3" stroke-width="1.5"/>
      <circle cx="24" cy="24" r="6" fill="#0f172a"/>
      <path d="M32 28 L54 48 L44 60 L22 40 Z" fill="#f8fafc" stroke="#94a3b8" stroke-width="2"/>
      <circle cx="52" cy="54" r="9" fill="#0f172a" stroke="#38bdf8" stroke-width="2"/>
      <rect x="42" y="58" width="20" height="24" rx="8" fill="#f8fafc" stroke="#94a3b8" stroke-width="2"/>
      <path d="M42 80 Q52 94 62 80" fill="none" stroke="#0284c7" stroke-width="4" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'leftLeg',
    label: 'Left Leg',
    svg: `<svg viewBox="0 0 70 78" class="w-full h-full drop-shadow-[0_4px_8px_rgba(0,0,0,0.28)]">
      <rect x="22" y="6" width="26" height="14" rx="6" fill="#0f172a" stroke="#38bdf8" stroke-width="1.5"/>
      <path d="M18 18 H49 L52 28 L56 58 H14 Z" fill="#f8fafc" stroke="#94a3b8" stroke-width="2"/>
      <rect x="26" y="24" width="18" height="8" rx="3" fill="#e11d48"/>
      <rect x="10" y="56" width="50" height="14" rx="6" fill="#0f172a" stroke="#38bdf8" stroke-width="2"/>
    </svg>`,
  },
  {
    id: 'rightLeg',
    label: 'Right Leg',
    svg: `<svg viewBox="0 0 70 78" class="w-full h-full drop-shadow-[0_4px_8px_rgba(0,0,0,0.28)]">
      <rect x="22" y="6" width="26" height="14" rx="6" fill="#0f172a" stroke="#38bdf8" stroke-width="1.5"/>
      <path d="M21 18 H52 L56 58 H14 L18 28 Z" fill="#f8fafc" stroke="#94a3b8" stroke-width="2"/>
      <rect x="26" y="24" width="18" height="8" rx="3" fill="#e11d48"/>
      <rect x="10" y="56" width="50" height="14" rx="6" fill="#0f172a" stroke="#38bdf8" stroke-width="2"/>
    </svg>`,
  },
];

const DEFAULT_CIRCUIT: CircuitConfig = {
  title: 'GRAND PRIX PIT CIRCUIT',
  subtitle: 'Drive to the Golden Star, turn past the barrier, JUMP the ramp & reach GOAL!',
  cols: 6,
  rows: 5,
  start: { x: 0, y: 3, dir: 0 },
  goal: { x: 5, y: 2 },
  stars: [{ x: 2, y: 3 }],
  crates: [
    { x: 1, y: 2 },
    { x: 4, y: 0 },
    { x: 1, y: 1 },
  ],
  barriers: [
    { x: 2, y: 1 },
    { x: 3, y: 3 },
  ],
  cones: [
    { x: 3, y: 4 },
    { x: 4, y: 3 },
  ],
  ramps: [{ x: 3, y: 2, dir: 0 }],
  guidePath: [
    { x: 0, y: 3 },
    { x: 1, y: 3 },
    { x: 2, y: 3 },
    { x: 2, y: 2 },
    { x: 3, y: 2 },
    { x: 4, y: 2 },
    { x: 5, y: 2 },
  ],
  starterProgram: ['START', 'POWER_ON', 'MOVE_FORWARD'],
  optimalBlocks: 10,
};

function shuffleTrayParts() {
  const copy = [...ROBOT_PARTS];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  // The wider axle has its own compartment at the front of the tray.
  return copy.sort((a, b) => Number(a.id === 'wheels') - Number(b.id === 'wheels'));
}

function parseCircuit(payload: Record<string, unknown>): CircuitConfig {
  const rawStart = payload.start as { x?: number; y?: number; dir?: number } | undefined;
  const rawGoal = payload.goal as GridPos | undefined;
  return {
    title: String(payload.title ?? DEFAULT_CIRCUIT.title),
    subtitle: String(payload.subtitle ?? DEFAULT_CIRCUIT.subtitle),
    cols: Number(payload.cols ?? DEFAULT_CIRCUIT.cols),
    rows: Number(payload.rows ?? DEFAULT_CIRCUIT.rows),
    start: {
      x: Number(rawStart?.x ?? DEFAULT_CIRCUIT.start.x),
      y: Number(rawStart?.y ?? DEFAULT_CIRCUIT.start.y),
      dir: Number(rawStart?.dir ?? DEFAULT_CIRCUIT.start.dir),
    },
    goal: rawGoal ?? DEFAULT_CIRCUIT.goal,
    stars: (payload.stars as GridPos[]) ?? DEFAULT_CIRCUIT.stars,
    crates: (payload.crates as GridPos[]) ?? DEFAULT_CIRCUIT.crates,
    barriers: (payload.barriers as GridPos[]) ?? DEFAULT_CIRCUIT.barriers,
    cones: (payload.cones as GridPos[]) ?? DEFAULT_CIRCUIT.cones,
    ramps: (payload.ramps as RampPos[]) ?? DEFAULT_CIRCUIT.ramps,
    guidePath: (payload.guide_path as GridPos[]) ?? DEFAULT_CIRCUIT.guidePath,
    starterProgram:
      (payload.starter_program as CmdType[]) ?? DEFAULT_CIRCUIT.starterProgram,
    optimalBlocks: Number(payload.optimal_blocks ?? DEFAULT_CIRCUIT.optimalBlocks),
  };
}

const ROBO_STAGE_DURATION_SEC = 300;

// ============================================================================
// MAIN FULL-SCREEN CODE HEIST F1 GRAND PRIX COCKPIT
// ============================================================================
export const StageRoboIgnite: React.FC<StageRoboIgniteProps> = ({
  puzzle,
  team,
  rivals,
  clockFormatted,
  sharedSecondsLeft,
  vaultFragmentCount,
  starLapRemainingSec = 0,
  latestTicker,
  muted = false,
  onToggleMute,
  hasShield = false,
  onOpenGlitchModal,
  submitting,
  onSubmit,
}) => {
  const payloadKey = JSON.stringify(puzzle.public_payload ?? {});
  const circuit = useMemo(() => parseCircuit(puzzle.public_payload), [puzzle.question_id, payloadKey]);

  const [phase, setPhase] = useState<'assembly' | 'arena'>('assembly');
  const [flowStep, setFlowStep] = useState<number>(0);
  const [toast, setToast] = useState<{ msg: string; type: 'info' | 'success' | 'error' | 'warn' } | null>(null);
  const [savedFinish, setSavedFinish] = useState(false);
  const [localSecondsLeft, setStageSecondsLeft] = useState(ROBO_STAGE_DURATION_SEC);
  const stageSecondsLeft = sharedSecondsLeft ?? localSecondsLeft;
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Phase 1: Assembly State
  const [shuffledParts, setShuffledParts] = useState(shuffleTrayParts);
  const [placedParts, setPlacedParts] = useState<Partial<Record<PartId, boolean>>>({});
  const [selectedPartId, setSelectedPartId] = useState<PartId | null>(null);
  const [errorSlotId, setErrorSlotId] = useState<PartId | null>(null);
  const [hoverSlotId, setHoverSlotId] = useState<PartId | null>(null);
  const [powerChecked, setPowerChecked] = useState<boolean>(false);
  const [wrongPlacements, setWrongPlacements] = useState<number>(0);

  const pointerDragPartRef = useRef<PartId | null>(null);
  const dragGhostRef = useRef<HTMLDivElement | null>(null);
  const chassisRef = useRef<HTMLDivElement | null>(null);

  // Phase 2: Programming & Isometric Map State
  const [programBlocks, setProgramBlocks] = useState<CmdType[]>(() => [...circuit.starterProgram]);
  const [showPathGuide, setShowPathGuide] = useState(false);
  const [simSpeed, setSimSpeed] = useState<1 | 2>(1);
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [activeExecLine, setActiveExecLine] = useState<number>(-1);
  const [runStatus, setRunStatus] = useState<{ text: string; tone: 'ready' | 'active' | 'warning' | 'error' }>({
    text: 'Ready on the grid',
    tone: 'ready',
  });
  const [hudFacing, setHudFacing] = useState<string>(DIRS[circuit.start.dir].label);
  const [hudStars, setHudStars] = useState<number>(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const simTokenRef = useRef<number>(0);
  const particlesRef = useRef<MapParticle[]>([]);
  const botVisRef = useRef<BotVisualState>({
    x: circuit.start.x,
    y: circuit.start.y,
    z: 0,
    dir: circuit.start.dir,
    powered: true,
    shake: 0,
    collectedStars: new Set(),
  });

  // Live Leaderboard sorted list (matching ProjectorPage Timing Tower)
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
        status: string;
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
        status: r.status,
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
      status: team.status,
      isSelf: true,
      shielded: team.current_vault < team.shield_until_vault,
      frozen: Boolean(team.frozen_until && new Date(team.frozen_until).getTime() > Date.now()),
    });

    return Array.from(map.values()).sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.seat_no - b.seat_no;
    });
  }, [rivals, team]);

  const myRank = useMemo(() => {
    const idx = leaderboard.findIndex((entry) => entry.isSelf);
    return idx >= 0 ? idx + 1 : 1;
  }, [leaderboard]);

  const showToast = useCallback(
    (msg: string, type: 'info' | 'success' | 'error' | 'warn' = 'info') => {
      setToast({ msg, type });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const timeoutSubmittedRef = useRef(false);

  useEffect(() => {
    if (sharedSecondsLeft !== undefined || savedFinish) return;
    const timer = window.setInterval(() => {
      setStageSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [savedFinish, sharedSecondsLeft]);

  useEffect(() => {
    if (sharedSecondsLeft !== undefined || stageSecondsLeft !== 0 || savedFinish || clockFormatted === 'Practice' || timeoutSubmittedRef.current) return;
    timeoutSubmittedRef.current = true;
    void onSubmit({ bot_run: { completed: false, timed_out: true }, stage_timeout: true });
  }, [clockFormatted, onSubmit, savedFinish, sharedSecondsLeft, stageSecondsLeft]);

  useEffect(() => {
    simTokenRef.current++;
    setPhase('assembly');
    setFlowStep(0);

    setSavedFinish(false);
    setStageSecondsLeft(ROBO_STAGE_DURATION_SEC);
    setShuffledParts(shuffleTrayParts());
    setPlacedParts({});
    setSelectedPartId(null);
    setErrorSlotId(null);
    setPowerChecked(false);
    setWrongPlacements(0);
    setProgramBlocks([...circuit.starterProgram]);
    setShowPathGuide(false);
    setRunStatus({ text: 'Ready on the grid', tone: 'ready' });
    setIsSimulating(false);
    setActiveExecLine(-1);
    botVisRef.current = {
      x: circuit.start.x,
      y: circuit.start.y,
      z: 0,
      dir: circuit.start.dir,
      powered: true,
      shake: 0,
      collectedStars: new Set(),
    };
    setHudFacing(DIRS[circuit.start.dir].label);
    setHudStars(0);
    return () => { simTokenRef.current++; };
  }, [puzzle.question_id, circuit]);

  // ============================================================================
  // PHASE 1: ASSEMBLY LOGIC
  // ============================================================================
  const attemptPlacePart = useCallback(
    (partId: PartId, slotId: PartId) => {
      if (placedParts[slotId]) return;
      if (partId === slotId) {
        soundEngine.playGameCue('robot-fit');
        setPlacedParts((prev) => {
          const next = { ...prev, [partId]: true };
          const count = Object.keys(next).length;
          if (count === 7) {
            showToast('All seven parts fitted. Run the power check.', 'success');
          }
          return next;
        });
        setSelectedPartId(null);

        setFlowStep((s) => Math.max(s, 1));
      } else {
        soundEngine.playGameCue('reject');
        setWrongPlacements((w) => w + 1);
        setErrorSlotId(slotId);
        showToast('That part doesn’t fit here', 'error');
        setTimeout(() => setErrorSlotId(null), 420);
      }
    },
    [placedParts, showToast]
  );

  useEffect(() => {
    const mountAtPointer = (e: PointerEvent) => {
      const mount = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLButtonElement>('[data-robo-mount]');
      return mount && chassisRef.current?.contains(mount) && !mount.disabled
        ? (mount.dataset.roboMount as PartId)
        : null;
    };

    const cancelDrag = () => {
      pointerDragPartRef.current = null;
      if (dragGhostRef.current) dragGhostRef.current.style.display = 'none';
      setHoverSlotId(null);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!pointerDragPartRef.current || !dragGhostRef.current) return;
      dragGhostRef.current.style.left = `${e.clientX}px`;
      dragGhostRef.current.style.top = `${e.clientY}px`;
      setHoverSlotId(mountAtPointer(e));
    };

    const onPointerUp = (e: PointerEvent) => {
      const partId = pointerDragPartRef.current;
      if (!partId) return;
      const mount = mountAtPointer(e);
      cancelDrag();

      if (mount) attemptPlacePart(partId, mount);
    };

    window.addEventListener('pointercancel', cancelDrag);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointercancel', cancelDrag);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [attemptPlacePart]);

  const placedCount = Object.keys(placedParts).length;
  const hasBattery = Boolean(placedParts.battery);
  const chassisCount = placedCount - (hasBattery ? 1 : 0);

  const handleResetAssembly = () => {
    soundEngine.playGameCue('control');
    setPlacedParts({});
    setSelectedPartId(null);
    setErrorSlotId(null);
    setPowerChecked(false);
    setShuffledParts(shuffleTrayParts());
    setFlowStep(0);
    showToast('Assembly reset');
  };

  const handlePowerCheck = () => {
    if (placedCount < 7 || powerChecked) return;
    soundEngine.playGameCue('robot-power');
    setPowerChecked(true);

    setFlowStep((s) => Math.max(s, 2));
    showToast('Power check passed. Deploy to the track.', 'success');
  };

  const handleDeployToArena = () => {
    soundEngine.playGameCue('robot-deploy');
    setPhase('arena');
    setFlowStep((s) => Math.max(s, 3));
    showToast('Robot on the grid. Program a route to the finish.');
  };

  // ============================================================================
  // PHASE 2: PROGRAMMING WORKSPACE LOGIC
  // ============================================================================
  const addCommand = (cmd: CmdType, insertAt: number | null = null) => {
    if (isSimulating || submitting || savedFinish) return;
    if (programBlocks.length >= 24) {
      showToast('Maximum 24 commands reached!', 'warn');
      return;
    }
    soundEngine.playGameCue('control');
    setProgramBlocks((prev) => {
      const next = [...prev];
      if (insertAt !== null && insertAt >= 0 && insertAt <= next.length) {
        next.splice(insertAt, 0, cmd);
      } else {
        next.push(cmd);
      }
      return next;
    });
  };

  const removeCommand = (idx: number) => {
    if (isSimulating || submitting || savedFinish) return;
    soundEngine.playGameCue('control');
    setProgramBlocks((prev) => prev.filter((_, i) => i !== idx));
  };

  const moveCommand = (idx: number, delta: number) => {
    if (isSimulating || submitting || savedFinish) return;
    const target = idx + delta;
    if (target < 0 || target >= programBlocks.length) return;
    soundEngine.playGameCue('control');
    setProgramBlocks((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const clearProgram = () => {
    if (isSimulating || submitting || savedFinish) return;
    soundEngine.playGameCue('control');
    setProgramBlocks([]);
  };

  const resetRobotPosition = (playSfx = true) => {
    simTokenRef.current++;
    setIsSimulating(false);
    setActiveExecLine(-1);
    botVisRef.current = {
      x: circuit.start.x,
      y: circuit.start.y,
      z: 0,
      dir: circuit.start.dir,
      powered: true,
      shake: 0,
      collectedStars: new Set(),
    };
    setHudFacing(DIRS[circuit.start.dir].label);
    setHudStars(0);
    setRunStatus({
      text: 'Ready on the grid',
      tone: 'ready',
    });
    if (playSfx) soundEngine.playGameCue('control');
  };

  // ============================================================================
  // SIMULATION ENGINE
  // ============================================================================
  const isSolidTile = (x: number, y: number) => {
    if (x < 0 || x >= circuit.cols || y < 0 || y >= circuit.rows) return true;
    if (circuit.crates.some((c) => c.x === x && c.y === y)) return true;
    if (circuit.barriers.some((b) => b.x === x && b.y === y)) return true;
    return false;
  };

  const isJumpableHazard = (x: number, y: number) =>
    circuit.cones.some((c) => c.x === x && c.y === y) ||
    circuit.ramps.some((r) => r.x === x && r.y === y);

  const spawnParticles = (gx: number, gy: number, color: string, count = 14) => {
    for (let i = 0; i < count; i++) {
      particlesRef.current.push({
        gx,
        gy,
        gz: 0.45,
        vx: (Math.random() - 0.5) * 2.4,
        vy: (Math.random() - 0.5) * 2.4,
        vz: 1.8 + Math.random() * 2.2,
        color,
        life: 1.0,
        size: 3 + Math.random() * 4,
      });
    }
  };

  const tweenBot = (
    durationMs: number,
    onStep: (t: number, ease: number) => void,
    token: number
  ) =>
    new Promise<boolean>((resolve) => {
      const scaledMs = durationMs / simSpeed;
      const start = performance.now();
      const tick = (now: number) => {
        if (token !== simTokenRef.current) return resolve(false);
        const t = Math.min(1, (now - start) / scaledMs);
        const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        onStep(t, ease);
        if (t < 1) requestAnimationFrame(tick);
        else resolve(true);
      };
      requestAnimationFrame(tick);
    });

  const checkTilePickups = () => {
    const bot = botVisRef.current;
    circuit.stars.forEach((st, idx) => {
      if (st.x === bot.x && st.y === bot.y && !bot.collectedStars.has(idx)) {
        bot.collectedStars.add(idx);
        setHudStars(bot.collectedStars.size);
        soundEngine.playGameCue('robot-star');
        spawnParticles(st.x, st.y, '#facc15', 18);
        showToast('⭐ Golden Star collected! (+Bonus Pts)', 'success');
        setRunStatus({
          text: 'Star collected',
          tone: 'active',
        });
      }
    });
  };

  const triggerCrash = async (message: string, token: number, programError = false) => {
    soundEngine.playGameCue(programError ? 'reject' : 'robot-impact');
    spawnParticles(botVisRef.current.x, botVisRef.current.y, '#e11d48', 18);
    setRunStatus({
      text: 'Robot stopped at an obstacle',
      tone: 'error',
    });
    showToast(`❌ ${message}`, 'error');

    await tweenBot(
      420,
      (t) => {
        botVisRef.current.shake = Math.sin(t * Math.PI * 10) * (1 - t) * 9;
      },
      token
    );
    botVisRef.current.shake = 0;
    setIsSimulating(false);
    setActiveExecLine(-1);
  };

  const runSimulation = async () => {
    if (isSimulating || submitting || savedFinish) return;
    if (programBlocks.length === 0) {
      soundEngine.playGameCue('reject');
      showToast('Add commands first! Begin with START and POWER ON.', 'warn');
      return;
    }

    const token = ++simTokenRef.current;
    if (window.matchMedia('(max-width: 760px)').matches) {
      wrapRef.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
    botVisRef.current = {
      x: circuit.start.x,
      y: circuit.start.y,
      z: 0,
      dir: circuit.start.dir,
      powered: false,
      shake: 0,
      collectedStars: new Set(),
    };
    setHudFacing(DIRS[circuit.start.dir].label);
    setHudStars(0);
    setIsSimulating(true);
    setFlowStep((s) => Math.max(s, 4));
    setRunStatus({
      text: 'Running program',
      tone: 'active',
    });

    let started = false;
    let poweredOn = false;
    let ended = false;
    let reachedGoal = false;

    for (let i = 0; i < programBlocks.length; i++) {
      if (token !== simTokenRef.current) return;
      const cmd = programBlocks[i];
      setActiveExecLine(i);

      if (i === 0 && cmd !== 'START') {
        await triggerCrash('Line 1 must begin with a START block!', token, true);
        return;
      }

      if (cmd === 'START') {
        started = true;
        soundEngine.playGameCue('robot-start');
        await tweenBot(220, () => {}, token);
        continue;
      }

      if (cmd === 'POWER_ON') {
        poweredOn = true;
        botVisRef.current.powered = true;
        soundEngine.playGameCue('robot-start');
        spawnParticles(botVisRef.current.x, botVisRef.current.y, '#38bdf8', 12);
        await tweenBot(300, () => {}, token);
        continue;
      }

      if (cmd === 'END') {
        ended = true;
        soundEngine.playGameCue('control');
        await tweenBot(200, () => {}, token);
        break;
      }

      if (!started || !poweredOn) {
        await triggerCrash(`Line ${i + 1}: Insert POWER ON before moving the robot!`, token, true);
        return;
      }

      const dv = DIRS[botVisRef.current.dir];

      if (cmd === 'TURN_LEFT') {
        soundEngine.playGameCue('robot-turn');
        botVisRef.current.dir = (botVisRef.current.dir + 3) % 4;
        setHudFacing(DIRS[botVisRef.current.dir].label);
        setRunStatus({
          text: 'Turning left',
          tone: 'active',
        });
        await tweenBot(250, () => {}, token);
      } else if (cmd === 'TURN_RIGHT') {
        soundEngine.playGameCue('robot-turn');
        botVisRef.current.dir = (botVisRef.current.dir + 1) % 4;
        setHudFacing(DIRS[botVisRef.current.dir].label);
        setRunStatus({
          text: 'Turning right',
          tone: 'active',
        });
        await tweenBot(250, () => {}, token);
      } else if (cmd === 'MOVE_FORWARD') {
        const sx = botVisRef.current.x;
        const sy = botVisRef.current.y;
        const nx = sx + dv.dx;
        const ny = sy + dv.dy;

        if (isSolidTile(nx, ny) || isJumpableHazard(nx, ny)) {
          const reason = isJumpableHazard(nx, ny)
            ? `Line ${i + 1}: Obstacle ahead! Use JUMP to leap over ramps & cones!`
            : `Line ${i + 1}: Bot crashed into a barrier or track wall!`;
          await triggerCrash(reason, token);
          return;
        }

        soundEngine.playGameCue('robot-drive');
        setRunStatus({
          text: 'Moving forward',
          tone: 'active',
        });
        const ok = await tweenBot(
          340,
          (_, ease) => {
            botVisRef.current.x = sx + (nx - sx) * ease;
            botVisRef.current.y = sy + (ny - sy) * ease;
          },
          token
        );
        if (!ok) return;
        botVisRef.current.x = nx;
        botVisRef.current.y = ny;
        checkTilePickups();
      } else if (cmd === 'JUMP') {
        const sx = botVisRef.current.x;
        const sy = botVisRef.current.y;
        const mx = sx + dv.dx;
        const my = sy + dv.dy;
        const lx = sx + dv.dx * 2;
        const ly = sy + dv.dy * 2;

        if (isSolidTile(mx, my)) {
          await triggerCrash(`Line ${i + 1}: Can't jump over tall crates/roadblocks!`, token);
          return;
        }
        if (isSolidTile(lx, ly) || isJumpableHazard(lx, ly)) {
          await triggerCrash(`Line ${i + 1}: Landing tile is blocked or out of bounds!`, token);
          return;
        }

        soundEngine.playGameCue('robot-jump');
        spawnParticles(sx, sy, '#facc15', 10);
        setRunStatus({
          text: 'Jumping',
          tone: 'active',
        });
        const ok = await tweenBot(
          520,
          (t, ease) => {
            botVisRef.current.x = sx + (lx - sx) * ease;
            botVisRef.current.y = sy + (ly - sy) * ease;
            botVisRef.current.z = Math.sin(t * Math.PI) * 1.45;
          },
          token
        );
        if (!ok) return;
        botVisRef.current.x = lx;
        botVisRef.current.y = ly;
        botVisRef.current.z = 0;
        spawnParticles(lx, ly, '#38bdf8', 10);
        checkTilePickups();
      }

      if (botVisRef.current.x === circuit.goal.x && botVisRef.current.y === circuit.goal.y) {
        reachedGoal = true;
      }
    }

    if (token !== simTokenRef.current) return;
    setActiveExecLine(-1);

    if (reachedGoal && ended) {
      spawnParticles(circuit.goal.x, circuit.goal.y, '#facc15', 28);
      spawnParticles(circuit.goal.x, circuit.goal.y, '#22c55e', 22);
      setFlowStep(5);
      setRunStatus({
        text: 'Finish reached. Saving score…',
        tone: 'ready',
      });

      const res = await onSubmit({
        assembled: powerChecked,
        blocks: programBlocks,
        stars_collected: botVisRef.current.collectedStars.size,
        wrong_placements: wrongPlacements,
      });

      if (token !== simTokenRef.current) return;
      if (!res || !res.ok || res.breakdown || !res.is_correct) {
        soundEngine.playGameCue('reject');
        setRunStatus({
          text: 'Score pending',
          tone: 'error',
        });
        showToast(
          res?.feedback ||
            res?.error ||
            'Could not verify & record score with the race server.',
          'error'
        );
      } else {
        const earnedPts = res.points_delta ?? 0;
        setSavedFinish(true);

        setRunStatus({
          text: `Circuit cleared · +${earnedPts} pts`,
          tone: 'ready',
        });
        showToast(`🏆 Stage Cleared! Earned +${earnedPts} pts!`, 'success');
      }
    } else if (reachedGoal && !ended) {
      soundEngine.playGameCue('reject');
      setRunStatus({
        text: 'Add an End command',
        tone: 'warning',
      });
      showToast('You reached GOAL, but forgot the 🏁 END block at the bottom!', 'warn');
    } else {
      soundEngine.playGameCue('reject');
      setRunStatus({
        text: 'Stopped short of the finish',
        tone: 'error',
      });
      showToast('Program finished before reaching GOAL! Add more commands and re-run.', 'error');
    }
    if (token === simTokenRef.current) setIsSimulating(false);
  };

  // ============================================================================
  // 60 FPS STRAIGHT-ON 2.5D F1 GRAND PRIX CIRCUIT RENDERER (ZERO SLOPE!)
  // ============================================================================
  useEffect(() => {
    if (phase !== 'arena') return;
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = wrap.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      canvas.width = Math.floor(rect.width * dpr);
      canvas.height = Math.floor(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(wrap);

    let rafId = 0;
    let lastNow = performance.now();

    const getBoardMetrics = (w: number, h: number) => {
      const pad = w < 420 ? 22 : 30;
      const cell = Math.floor(Math.min((w - pad * 2) / circuit.cols, (h - pad * 2) / circuit.rows));
      const boardW = cell * circuit.cols;
      const boardH = cell * circuit.rows;
      const ox = Math.floor((w - boardW) / 2);
      const oy = Math.floor((h - boardH) / 2);
      return { cell, boardW, boardH, ox, oy };
    };

    const cellCenter = (
      gx: number,
      gy: number,
      gz: number,
      m: ReturnType<typeof getBoardMetrics>
    ) => ({
      cx: m.ox + (gx + 0.5) * m.cell,
      cy: m.oy + (gy + 0.5) * m.cell - gz * (m.cell * 0.45),
    });

    const drawFrame = (now: number) => {
      rafId = requestAnimationFrame(drawFrame);
      const dt = Math.min(0.05, (now - lastNow) / 1000 || 0.016);
      lastNow = now;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const m = getBoardMetrics(w, h);
      const { cell, boardW, boardH, ox, oy } = m;
      if (cell < 4) return;

      ctx.clearRect(0, 0, w, h);

      // Model circuit set into a shallow steel frame.
      ctx.fillStyle = '#141719';
      ctx.beginPath();
      ctx.roundRect(ox - 6, oy - 5, boardW + 12, boardH + 14, 8);
      ctx.fill();
      ctx.fillStyle = '#4d5557';
      ctx.beginPath();
      ctx.roundRect(ox - 6, oy - 6, boardW + 12, boardH + 12, 8);
      ctx.fill();
      ctx.fillStyle = '#303638';
      ctx.fillRect(ox, oy, boardW, boardH);

      ctx.fillStyle = '#272c2e';
      for (let x = 0; x < circuit.cols; x++) {
        for (let y = 0; y < circuit.rows; y++) {
          if ((x + y) % 2 === 0) ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell);
        }
      }
      ctx.strokeStyle = '#505758';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 1; x < circuit.cols; x++) {
        const line = ox + x * cell + .5;
        ctx.moveTo(line, oy);
        ctx.lineTo(line, oy + boardH);
      }
      for (let y = 1; y < circuit.rows; y++) {
        const line = oy + y * cell + .5;
        ctx.moveTo(ox, line);
        ctx.lineTo(ox + boardW, line);
      }
      ctx.stroke();

      // Coordinate markings stay on the frame so props and route lines remain clear.
      ctx.fillStyle = '#c5cdcb';
      ctx.font = `500 ${w < 420 ? 10 : 12}px monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let x = 0; x < circuit.cols; x++) {
        ctx.fillText(String.fromCharCode(65 + x), ox + (x + .5) * cell, oy - 13);
      }
      for (let y = 0; y < circuit.rows; y++) {
        ctx.fillText(String(y + 1), ox - 13, oy + (y + .5) * cell);
      }

      const startX = ox + circuit.start.x * cell;
      const startY = oy + circuit.start.y * cell;
      ctx.fillStyle = '#2b4540';
      ctx.fillRect(startX + 1, startY + 1, cell - 2, cell - 2);
      ctx.strokeStyle = '#7ba99a';
      ctx.strokeRect(startX + 3.5, startY + 3.5, cell - 7, cell - 7);

      const goalX = ox + circuit.goal.x * cell;
      const goalY = oy + circuit.goal.y * cell;
      ctx.fillStyle = '#dadad1';
      ctx.fillRect(goalX + 1, goalY + 1, cell - 2, cell - 2);
      const checker = (cell - 2) / 6;
      ctx.fillStyle = '#313739';
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 6; col++) {
          if ((row + col) % 2 === 0) {
            ctx.fillRect(goalX + 1 + col * checker, goalY + 1 + row * checker, checker, checker);
          }
        }
      }

      if (showPathGuide && circuit.guidePath.length > 1) {
        ctx.save();
        ctx.strokeStyle = '#ef96a9';
        ctx.lineWidth = Math.max(2, cell * .055);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.setLineDash([cell * .12, cell * .1]);
        ctx.beginPath();
        circuit.guidePath.forEach((point, idx) => {
          const { cx, cy } = cellCenter(point.x, point.y, 0, m);
          if (idx === 0) ctx.moveTo(cx, cy);
          else ctx.lineTo(cx, cy);
        });
        ctx.stroke();
        ctx.restore();
      }

      ctx.font = `600 ${Math.max(9, Math.round(cell * .14))}px system-ui, sans-serif`;
      ctx.fillStyle = '#d6e7e0';
      ctx.fillText('Start', startX + cell / 2, startY + cell * .83);
      ctx.fillStyle = '#292f30';
      ctx.fillText('Finish', goalX + cell / 2, goalY + cell * .74);

      // 5. Render 2.5D Props Row-by-Row (y = 0..rows-1) for Natural Depth Overlap
      const drawAtCell = (gx: number, gy: number) => {
        const tx = ox + gx * cell;
        const ty = oy + gy * cell;
        const cx = tx + cell / 2;
        const cy = ty + cell / 2;

        // A. Tire-Stack / Pit Crate (Solid)
        if (circuit.crates.some((c) => c.x === gx && c.y === gy)) {
          const bw = cell * 0.7;
          const bh = cell * 0.54;
          const bx = cx - bw / 2;
          const by = cy - bh / 2 + cell * 0.04;
          // Shadow
          ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
          ctx.beginPath();
          ctx.roundRect(bx + 3, by + 6, bw, bh, 8);
          ctx.fill();
          // Front 2.5D extrusion
          ctx.fillStyle = '#41494c';
          ctx.beginPath();
          ctx.roundRect(bx, by + cell * .06, bw, bh, 5);
          ctx.fill();
          // Top steel pit crate face
          ctx.fillStyle = '#8d9697';
          ctx.strokeStyle = '#bcc2bf';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.roundRect(bx, by - cell * .045, bw, bh, 5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#606b6d';
          for (const offset of [.2, .44, .68]) {
            ctx.fillRect(bx + bw * .15, by + bh * offset, bw * .7, Math.max(1, bh * .06));
          }
        }

        // B. F1 Red-and-White Chicane Barrier (Solid)
        if (circuit.barriers.some((b) => b.x === gx && b.y === gy)) {
          const bw = cell * 0.78;
          const bh = cell * 0.34;
          const bx = cx - bw / 2;
          const by = cy - bh / 2;
          ctx.fillStyle = 'rgba(2, 6, 23, 0.48)';
          ctx.fillRect(bx + 2, by + bh + 2, bw, 7);
          // Legs
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(bx + 5, by + bh - 2, 6, 9);
          ctx.fillRect(bx + bw - 11, by + bh - 2, 6, 9);
          // Striped board
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(bx, by - 4, bw, bh, 5);
          ctx.clip();
          for (let sx = -bh; sx < bw + bh; sx += 12) {
            ctx.fillStyle = Math.floor((sx + bh) / 12) % 2 === 0 ? '#a92542' : '#eae9df';
            ctx.beginPath();
            ctx.moveTo(bx + sx, by - 4);
            ctx.lineTo(bx + sx + 12, by - 4);
            ctx.lineTo(bx + sx + 6, by + bh);
            ctx.lineTo(bx + sx - 6, by + bh);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(bx, by - 4, bw, bh, 5);
          ctx.stroke();
        }

        // C. Orange Pit Cone (Jumpable)
        if (circuit.cones.some((c) => c.x === gx && c.y === gy)) {
          const r = cell * 0.24;
          const ch = cell * 0.46;
          ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
          ctx.beginPath();
          ctx.ellipse(cx, cy + r * 0.5, r * 1.1, r * 0.55, 0, 0, Math.PI * 2);
          ctx.fill();
          // Base
          ctx.fillStyle = '#ea580c';
          ctx.beginPath();
          ctx.roundRect(cx - r, cy + r * 0.1, r * 2, r * 0.5, 4);
          ctx.fill();
          // Cone
          ctx.beginPath();
          ctx.moveTo(cx - r * 0.72, cy + r * 0.2);
          ctx.lineTo(cx - r * 0.18, cy - ch * 0.7);
          ctx.lineTo(cx + r * 0.18, cy - ch * 0.7);
          ctx.lineTo(cx + r * 0.72, cy + r * 0.2);
          ctx.closePath();
          ctx.fillStyle = '#f97316';
          ctx.fill();
          // White reflective band
          ctx.beginPath();
          ctx.moveTo(cx - r * 0.48, cy - ch * 0.14);
          ctx.lineTo(cx + r * 0.48, cy - ch * 0.14);
          ctx.lineTo(cx + r * 0.36, cy - ch * 0.36);
          ctx.lineTo(cx - r * 0.36, cy - ch * 0.36);
          ctx.closePath();
          ctx.fillStyle = '#ffffff';
          ctx.fill();
        }

        // Low painted ramp and a recessed brass star token.
        if (circuit.ramps.some((ramp) => ramp.x === gx && ramp.y === gy)) {
          const width = cell * .67;
          const height = cell * .45;
          const x = cx - width / 2;
          const y = cy - height / 2;
          ctx.fillStyle = '#5e4526';
          ctx.beginPath();
          ctx.roundRect(x, y + 4, width, height, 4);
          ctx.fill();
          ctx.fillStyle = '#d7ae65';
          ctx.beginPath();
          ctx.roundRect(x, y, width, height, 4);
          ctx.fill();
          ctx.strokeStyle = '#72572d';
          ctx.lineWidth = Math.max(1, cell * .022);
          for (const heightRatio of [.27, .5, .73]) {
            const inset = width * heightRatio * .19;
            ctx.beginPath();
            ctx.moveTo(x + width * .12 + inset, y + height * heightRatio);
            ctx.lineTo(x + width * .88 - inset, y + height * heightRatio);
            ctx.stroke();
          }
        }

        const starIdx = circuit.stars.findIndex((star) => star.x === gx && star.y === gy);
        if (starIdx >= 0 && !botVisRef.current.collectedStars.has(starIdx)) {
          const radius = cell * .22;
          ctx.fillStyle = '#171a1b';
          ctx.beginPath();
          ctx.arc(cx, cy + 3, radius + 1, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#e3bb69';
          ctx.strokeStyle = '#f4dca1';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#623e18';
          ctx.beginPath();
          for (let side = 0; side < 10; side++) {
            const angle = side * Math.PI / 5 - Math.PI / 2;
            const pointRadius = radius * (side % 2 === 0 ? .68 : .31);
            const x = cx + Math.cos(angle) * pointRadius;
            const y = cy + Math.sin(angle) * pointRadius;
            if (side === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.closePath();
          ctx.fill();
        }
      };

      for (let gy = 0; gy < circuit.rows; gy++) {
        for (let gx = 0; gx < circuit.cols; gx++) {
          drawAtCell(gx, gy);
        }
      }

      // 6. Articulated 2.5D F1 Pit-Crew Robot
      const bot = botVisRef.current;
      const groundPos = cellCenter(bot.x, bot.y, 0, m);
      const airPos = cellCenter(bot.x, bot.y, bot.z, m);
      const rx = airPos.cx + bot.shake;
      const ry = airPos.cy;
      const s = cell / 74;

      ctx.save();
      // Ground shadow
      const shadowScale = Math.max(0.45, 1 - bot.z * 0.3);
      ctx.fillStyle = 'rgba(2, 6, 23, 0.52)';
      ctx.beginPath();
      ctx.ellipse(
        groundPos.cx,
        groundPos.cy + 8 * s,
        22 * s * shadowScale,
        12 * s * shadowScale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      const direction = DIRS[bot.dir];
      const pointer = cellCenter(bot.x + direction.dx * .35, bot.y + direction.dy * .35, 0, m);
      ctx.save();
      ctx.translate(pointer.cx, pointer.cy);
      ctx.rotate((bot.dir + 1) * Math.PI / 2);
      ctx.fillStyle = '#f3a4b4';
      ctx.beginPath();
      ctx.moveTo(0, -8 * s);
      ctx.lineTo(-6 * s, 4 * s);
      ctx.lineTo(6 * s, 4 * s);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Jump jet flame when airborne
      if (bot.z > 0.05) {
        ctx.fillStyle = '#facc15';
        ctx.shadowColor = '#f59e0b';
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.moveTo(rx - 8 * s, ry + 4 * s);
        ctx.lineTo(rx, ry + (22 + Math.random() * 8) * s);
        ctx.lineTo(rx + 8 * s, ry + 4 * s);
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      ctx.translate(rx, ry);

      // Tires
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#e11d48';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-22 * s, -6 * s, 9 * s, 16 * s, 4 * s);
      ctx.roundRect(13 * s, -6 * s, 9 * s, 16 * s, 4 * s);
      ctx.fill();
      ctx.stroke();

      // White Armored Torso
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-15 * s, -18 * s, 30 * s, 22 * s, 7 * s);
      ctx.fill();
      ctx.stroke();

      // Chest Core
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-8 * s, -14 * s, 16 * s, 12 * s);
      ctx.fillStyle = bot.powered ? '#facc15' : '#64748b';
      ctx.beginPath();
      ctx.moveTo(2 * s, -13 * s);
      ctx.lineTo(-4 * s, -7 * s);
      ctx.lineTo(0, -7 * s);
      ctx.lineTo(-2 * s, -3 * s);
      ctx.lineTo(4 * s, -9 * s);
      ctx.lineTo(0, -9 * s);
      ctx.closePath();
      ctx.fill();

      // Red Shoulders
      ctx.fillStyle = '#e11d48';
      ctx.beginPath();
      ctx.arc(-17 * s, -12 * s, 4.5 * s, 0, Math.PI * 2);
      ctx.arc(17 * s, -12 * s, 4.5 * s, 0, Math.PI * 2);
      ctx.fill();

      // Helmet + Red Ear Pods
      ctx.fillStyle = '#e11d48';
      ctx.fillRect(-22 * s, -36 * s, 5 * s, 10 * s);
      ctx.fillRect(17 * s, -36 * s, 5 * s, 10 * s);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-18 * s, -44 * s, 36 * s, 25 * s, 11 * s);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e11d48';
      ctx.fillRect(-6 * s, -45 * s, 12 * s, 4 * s);

      // Visor + Eyes oriented toward facing direction
      const visorOffsetX = bot.dir === 0 ? 4 * s : bot.dir === 2 ? -4 * s : 0;
      const visorOffsetY = bot.dir === 1 ? 2 * s : bot.dir === 3 ? -2 * s : 0;
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-13 * s + visorOffsetX * 0.4, -38 * s + visorOffsetY * 0.4, 26 * s, 14 * s, 6 * s);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = bot.powered ? '#22d3ee' : '#e11d48';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(-5 * s + visorOffsetX * 0.8, -30 * s + visorOffsetY * 0.8, 3 * s, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(5 * s + visorOffsetX * 0.8, -30 * s + visorOffsetY * 0.8, 3 * s, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.restore();

      // 7. Spark / Star / Boost Particles
      const parts = particlesRef.current;
      for (let i = parts.length - 1; i >= 0; i--) {
        const pt = parts[i];
        pt.life -= dt * 1.7;
        if (pt.life <= 0) {
          parts.splice(i, 1);
          continue;
        }
        pt.gx += pt.vx * dt;
        pt.gy += pt.vy * dt;
        pt.gz += pt.vz * dt;
        pt.vz -= 5.5 * dt;
        const p = cellCenter(pt.gx, pt.gy, Math.max(0, pt.gz), m);
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life);
        ctx.fillStyle = pt.color;
        ctx.shadowColor = pt.color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(p.cx, p.cy, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [phase, circuit, showPathGuide]);

  // ============================================================================
  // RIGHT SIDEBAR: F1 LIVE TIMING TOWER LEADERBOARD (Matches ProjectorPage!)
  // ============================================================================
  const LeaderboardCard = (
    <div className="robo-panel robo-standings">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="robo-section-title">Timing tower</h2>
        <span className="font-mono text-xs text-slate-500">P{myRank} / {leaderboard.length}</span>
      </div>
      <div className="space-y-1.5">
        {leaderboard.map((entry, idx) => {
          const livery = getLivery(entry.livery_index);
          const rankBadge =
            idx === 0
              ? 'bg-amber-400 text-slate-950'
              : idx === 1
                ? 'bg-slate-300 text-slate-900'
                : idx === 2
                  ? 'bg-orange-400 text-slate-950'
                  : 'bg-slate-200 text-slate-700';

          return (
            <div
              key={entry.id}
              className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-xs transition ${
                entry.isSelf
                  ? 'bg-rose-50 border-rose-500 shadow-sm'
                  : 'bg-white border-slate-200'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className={`w-5 h-5 rounded-md flex items-center justify-center font-mono text-[10px] font-black shrink-0 ${rankBadge}`}
                >
                  {idx + 1}
                </div>
                <div
                  className="w-1.5 h-6 rounded-full shrink-0"
                  style={{ background: livery.primary }}
                />
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 truncate flex items-center gap-1 text-[11px]">
                    <span>{entry.team_name}</span>
                    {entry.isSelf && (
                      <span className="text-[8px] px-1 rounded bg-rose-600 text-white font-extrabold">
                        YOU
                      </span>
                    )}
                  </div>
                  <div className="text-[9px] font-mono text-slate-500">
                    {formatSeatCode(entry.seat_no)} · V{entry.current_vault}
                    {entry.shielded ? ' 🛡️' : ''}
                    {entry.frozen ? ' ❄️' : ''}
                  </div>
                </div>
              </div>
              <div className="font-mono font-black text-emerald-700 text-xs tabular-nums shrink-0">
                {Math.round(entry.score)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  // ============================================================================
  // RENDER FULL-SCREEN CODE HEIST COCKPIT
  // ============================================================================
  return (
    <div
      className={`min-h-screen lg:min-h-dvh w-full robo-cockpit text-slate-900 flex flex-col relative ${
        starLapRemainingSec > 0 ? 'star-lap-pulse' : ''
      }`}
    >
      {/* Top F1 Red-and-White Kerb Border */}
      <div className="robo-kerb h-1.5 w-full shrink-0" aria-hidden="true" />

      {/* Floating Drag Ghost for Assembly */}
      <div
        ref={dragGhostRef}
        className="fixed pointer-events-none z-50 w-24 h-24 -translate-x-1/2 -translate-y-1/2 drop-shadow-lg"
        style={{ display: 'none' }}
      />

      {/* Toast Notification Banner */}
      {toast && (
        <div className="fixed top-18 left-1/2 -translate-x-1/2 z-50 pointer-events-none px-4 w-full max-w-lg flex justify-center">
          <div
            className={`px-4 py-2 rounded-xl border-2 text-xs sm:text-sm font-bold shadow-xl ${
              toast.type === 'success'
                ? 'bg-emerald-50 border-emerald-500 text-emerald-950'
                : toast.type === 'error'
                  ? 'bg-rose-50 border-rose-500 text-rose-950'
                  : toast.type === 'warn'
                    ? 'bg-amber-50 border-amber-500 text-amber-950'
                    : 'bg-white border-slate-900/20 text-slate-900'
            }`}
          >
            {toast.msg}
          </div>
        </div>
      )}

      {/* PIT-WALL TELEMETRY HEADER BAR (Matches PlayerPage.tsx!) */}
      <header className="robo-header">
        {/* Left: Seat, Team & Live Ticker */}
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-mono text-sm font-black text-rose-500 shrink-0">
            {formatSeatCode(team.seat_no)}
          </span>
          <div className="leading-tight min-w-0">
            <div className="font-bold text-sm text-white truncate">{team.team_name}</div>
            <div className="hidden md:flex items-center gap-1.5 text-[11px] text-slate-400 truncate max-w-[270px]">
              <Radio className="w-3 h-3 text-rose-500 shrink-0" />
              <span className="truncate">{latestTicker || 'Anjuman ITM · DS Lab Grand Prix'}</span>
            </div>
          </div>
        </div>

        <div className="robo-title">
          <span>Vault 1 · Game 1{vaultFragmentCount !== undefined && ` · ${vaultFragmentCount}/5 key fragments`}</span>
          <h1><Flag size={22} aria-hidden="true" /> Robo-Ignite <strong>Power-Up</strong></h1>
        </div>

        {/* Right: Buffs, Timer, Score, Rank, Audio, Fullscreen */}
        <div className="flex items-center gap-3">
          {hasShield && (
            <span className="hidden sm:inline-flex items-center gap-1 text-xs font-extrabold text-sky-400">
              <Shield className="w-4 h-4" />
              <span className="hidden md:inline">Shield</span>
            </span>
          )}
          {team.nitro_active && (
            <span className="hidden sm:inline-flex items-center gap-1 text-xs font-extrabold text-amber-400">
              <Flame className="w-4 h-4" />
              <span className="hidden md:inline">Nitro +50%</span>
            </span>
          )}
          {team.pending_glitch_cards > 0 && onOpenGlitchModal && (
            <button
              type="button"
              onClick={onOpenGlitchModal}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-xs font-black text-slate-950 shadow hover:bg-amber-300"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>USE GLITCH</span>
            </button>
          )}

          <div className="text-right">
            <span className="block text-[9px] font-bold text-slate-400">
              {starLapRemainingSec > 0 ? 'Star lap (+25)' : '5:00 Stage'}
            </span>
            <span
              className={`font-mono text-lg font-black tabular-nums ${
                stageSecondsLeft <= 30
                  ? 'text-rose-400'
                  : starLapRemainingSec > 0
                    ? 'text-amber-300'
                    : 'text-white'
              }`}
            >
              {String(Math.floor(stageSecondsLeft / 60)).padStart(2, '0')}:
              {String(stageSecondsLeft % 60).padStart(2, '0')}
            </span>
          </div>

          {clockFormatted !== 'Practice' && (
            <div className="hidden sm:block text-right">
              <span className="block text-[9px] font-bold text-slate-400">Race</span>
              <span className="font-mono text-sm font-black tabular-nums text-slate-300">
                {clockFormatted}
              </span>
            </div>
          )}

          <div className="text-right">
            <span className="block text-[9px] font-bold text-slate-400">Score · #{myRank}</span>
            <span className="font-mono text-lg font-black tabular-nums text-emerald-400">
              {team.score}
            </span>
          </div>

          {onToggleMute && (
            <button
              type="button"
              onClick={onToggleMute}
              title={muted ? 'Unmute audio' : 'Mute audio'}
              className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 hover:bg-slate-800"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="rounded-lg border border-rose-500/60 bg-rose-600 hover:bg-rose-500 p-2 text-white shadow transition"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* FULL-SCREEN MAIN WORKSPACE (3-PANE COCKPIT) */}
      <div className={`robo-workspace robo-workspace--${phase}`}>
        {phase === 'assembly' ? (
          <>
            <section className="robo-panel robo-parts" aria-labelledby="robo-parts-title">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2">
                <h2 id="robo-parts-title" className="robo-section-title">Parts tray</h2>
                <span className="robo-tray-count" role="status">{placedCount} / {ROBOT_PARTS.length} fitted</span>
              </div>

              <div className="robo-tray">
                <p className="robo-tray-instruction">
                  {placedCount === ROBOT_PARTS.length
                    ? 'All parts fitted'
                    : selectedPartId ? 'Choose a mount on the robot' : 'Drag or tap a part'}
                </p>
                <div className="robo-part-grid">
                  {shuffledParts.map((part) => {
                    const fitted = Boolean(placedParts[part.id]);
                    return (
                      <button
                        key={part.id}
                        type="button"
                        disabled={fitted}
                        aria-pressed={selectedPartId === part.id}
                        aria-label={fitted ? `${part.label}, fitted` : part.label}
                        onClick={() => {
                          if (selectedPartId !== part.id) soundEngine.playGameCue('control');
                          setSelectedPartId(part.id);
                        }}
                        onPointerDown={(e) => {
                          if (fitted || !e.isPrimary || e.button !== 0 || e.pointerType === 'touch') return;
                          soundEngine.playGameCue('control');
                          setSelectedPartId(part.id);
                          pointerDragPartRef.current = part.id;
                          if (dragGhostRef.current) {
                            dragGhostRef.current.innerHTML = part.svg;
                            dragGhostRef.current.style.left = `${e.clientX}px`;
                            dragGhostRef.current.style.top = `${e.clientY}px`;
                            dragGhostRef.current.style.display = 'block';
                          }
                        }}
                        className={part.id === 'wheels' ? 'robo-part robo-part--axle' : 'robo-part'}
                      >
                        {fitted ? (
                          <span className="robo-part-art robo-part-fitted" aria-hidden="true">
                            <Check size={16} strokeWidth={1.75} />
                          </span>
                        ) : (
                          <span className="robo-part-art" aria-hidden="true" dangerouslySetInnerHTML={{ __html: part.svg }} />
                        )}
                        <span className="robo-part-label">{part.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="robo-tray-actions">
                  <button type="button" onClick={handleResetAssembly} className="robo-tray-reset">
                    <RotateCcw size={14} strokeWidth={1.75} aria-hidden="true" /> Reset assembly
                  </button>
                </div>
              </div>
            </section>

            <section className="robo-panel robo-main robo-assembly" aria-labelledby="robo-assembly-title">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 id="robo-assembly-title" className="robo-section-title">Assembly bay</h2>
                {powerChecked && <span className="text-xs font-semibold text-emerald-800">Robot ready</span>}
              </div>

              <div className="robo-workbench">
                <div className="robo-chassis" ref={chassisRef}>
                  <RoboChassis powered={powerChecked} />
                  {CHASSIS_MOUNTS.map(({ id, label, bounds: [left, top, width, height], center: [x, y] }) => {
                    const part = ROBOT_PARTS.find((item) => item.id === id)!;
                    const fitted = Boolean(placedParts[id]);
                    return (
                      <button
                        key={id}
                        type="button"
                        data-robo-mount={id}
                        aria-label={fitted ? `${label}, part fitted` : label}
                        disabled={fitted || !selectedPartId}
                        className="robo-mount"
                        data-fitted={fitted || undefined}
                        data-active={hoverSlotId === id || undefined}
                        data-error={errorSlotId === id || undefined}
                        onClick={() => {
                          if (selectedPartId) attemptPlacePart(selectedPartId, id);
                        }}
                        style={{
                          left: chassisPercent(left),
                          top: chassisPercent(top),
                          width: chassisPercent(width),
                          height: chassisPercent(height),
                        }}
                      >
                        <span className="robo-mount-marker" style={{
                          left: `${(x - left) / width * 100}%`,
                          top: `${(y - top) / height * 100}%`,
                        }} aria-hidden="true" />
                        {fitted && (
                          <span className="robo-fitted-part" aria-hidden="true" dangerouslySetInnerHTML={{ __html: part.svg }} />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* RIGHT: 03 Diagnostics + 06 LIVE TELEMETRY LEADERBOARD */}
            <div className="robo-sidebar">
              <div className="robo-panel gap-3">
                <div className="flex items-center gap-2">
                  <h2
                    className="robo-section-title"
                  >
                    Diagnostics
                  </h2>
                </div>

                <div className="space-y-1.5">
                  <div
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs ${
                      chassisCount === 6
                        ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 ${
                        chassisCount === 6
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      {chassisCount === 6 ? '✓' : '○'}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold leading-tight">Chassis Parts</div>
                      <div className="text-[10px] opacity-75">{chassisCount} / 6 locked</div>
                    </div>
                  </div>

                  <div
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs ${
                      hasBattery
                        ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 ${
                        hasBattery
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      {hasBattery ? '✓' : '○'}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold leading-tight">Battery Core</div>
                      <div className="text-[10px] opacity-75">
                        {hasBattery ? '⚡ Core online!' : 'Insert ⚡ Power Core'}
                      </div>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={placedCount < 7 || powerChecked}
                  onClick={handlePowerCheck}
                  className="robo-primary w-full"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  <Zap className="w-4 h-4" />
                  <span>{powerChecked ? 'Power check passed' : 'Run power check'}</span>
                </button>

                {powerChecked && (
                  <button
                    type="button"
                    onClick={handleDeployToArena}
                    className="robo-primary w-full"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    <Flag size={16} aria-hidden="true" />
                    <span>Deploy to track</span>
                  </button>
                )}
              </div>

              {LeaderboardCard}
            </div>
          </>
        ) : (
          <>
            {/* LEFT: 04 COMMAND PROGRAMMING */}
            <div className="robo-panel robo-commands">
              <div className="flex items-center justify-between gap-2 shrink-0">
                <div className="inline-flex items-center gap-2">
                  <h2
                    className="robo-section-title"
                  >
                    Race commands
                  </h2>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 border border-slate-300 text-slate-700">
                    {programBlocks.length}/{circuit.optimalBlocks} OPT
                  </span>
                  <button
                    type="button"
                    onClick={() => setSimSpeed((s) => (s === 1 ? 2 : 1))}
                    aria-label={`Simulation speed ${simSpeed} times`}
                    className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-[11px] font-mono font-bold text-amber-300 flex items-center gap-1"
                  >
                    <Gauge className="w-3 h-3" /> {simSpeed}×
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-12 gap-2.5 flex-1 min-h-0">
                {/* Palette */}
                <div className="col-span-5 flex flex-col gap-1.5 min-h-0 overflow-y-auto pr-0.5">
                  <div className="text-[10px] font-extrabold tracking-wider text-slate-500 uppercase shrink-0">
                    Add commands
                  </div>
                  {PALETTE_ORDER.map((cmd) => {
                    const meta = CMD_META[cmd];
                    return (
                      <button
                        key={cmd}
                        type="button"
                        disabled={isSimulating || submitting || savedFinish}
                        draggable={!isSimulating && !submitting && !savedFinish}
                        onDragStart={(e) => {
                          e.dataTransfer.setData('text/plain', `PALETTE:${cmd}`);
                        }}
                        onClick={() => addCommand(cmd)}
                        className="robo-command-button"
                      >
                        <meta.icon size={16} aria-hidden="true" />
                        <span className="truncate">{meta.label}</span>
                      </button>
                    );
                  })}
                  <div className="mt-auto text-[10px] text-slate-600 leading-snug bg-slate-100 p-2 rounded-lg border border-slate-200">
                    Begin with <strong className="text-emerald-700">START</strong> +{' '}
                    <strong className="text-emerald-700">POWER ON</strong>, end with{' '}
                    <strong className="text-rose-600">END</strong>.
                  </div>
                </div>

                {/* Dark Pit-Terminal Sequence Workspace */}
                <div className="col-span-7 flex flex-col bg-slate-950 border-2 border-slate-800 rounded-xl overflow-hidden min-h-0">
                  <div className="px-2.5 py-1.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between shrink-0">
                    <span className="font-mono text-[10px] font-bold tracking-wider text-slate-300 uppercase">
                      &lt;/&gt; Program
                    </span>
                    <button
                      type="button"
                      onClick={clearProgram}
                      className="text-[10px] font-bold text-rose-400 hover:text-white px-1.5 py-0.5 rounded bg-rose-500/15 hover:bg-rose-600 transition"
                    >
                      CLEAR
                    </button>
                  </div>

                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const data = e.dataTransfer.getData('text/plain');
                      if (data.startsWith('PALETTE:')) {
                        addCommand(data.replace('PALETTE:', '') as CmdType);
                      } else if (data.startsWith('LINE:')) {
                        const fromIdx = Number(data.replace('LINE:', ''));
                        if (!isNaN(fromIdx)) {
                          setProgramBlocks((prev) => {
                            const next = [...prev];
                            const [moved] = next.splice(fromIdx, 1);
                            next.push(moved);
                            return next;
                          });
                        }
                      }
                    }}
                    className="flex-1 min-h-0 p-2 space-y-1 overflow-y-auto cyber-scroll"
                  >
                    {programBlocks.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center text-center p-3 border-2 border-dashed border-slate-700 rounded-xl text-slate-400">
                        <div className="text-[11px] font-bold text-slate-300">
                          Add a command to begin
                        </div>
                      </div>
                    ) : (
                      programBlocks.map((cmd, idx) => {
                        const meta = CMD_META[cmd];
                        const isActive = idx === activeExecLine;
                        return (
                          <div
                            key={`${cmd}-${idx}`}
                            draggable={!isSimulating}
                            onDragStart={(e) => {
                              e.dataTransfer.setData('text/plain', `LINE:${idx}`);
                            }}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              const data = e.dataTransfer.getData('text/plain');
                              if (data.startsWith('PALETTE:')) {
                                addCommand(data.replace('PALETTE:', '') as CmdType, idx);
                              } else if (data.startsWith('LINE:')) {
                                const fromIdx = Number(data.replace('LINE:', ''));
                                if (!isNaN(fromIdx) && fromIdx !== idx) {
                                  setProgramBlocks((prev) => {
                                    const next = [...prev];
                                    const [moved] = next.splice(fromIdx, 1);
                                    const dest = idx > fromIdx ? idx - 1 : idx;
                                    next.splice(dest, 0, moved);
                                    return next;
                                  });
                                }
                              }
                            }}
                            className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border font-mono text-[11px] transition cursor-grab ${
                              isActive
                                ? 'bg-amber-400/20 border-amber-400 shadow-sm'
                                : 'bg-slate-900 border-slate-800 hover:border-slate-600'
                            }`}
                          >
                            <span
                              className={`w-4 text-[10px] font-bold select-none ${
                                isActive ? 'text-amber-300' : 'text-slate-500'
                              }`}
                            >
                              {isActive ? '▶' : idx + 1}
                            </span>
                            <meta.icon size={16} aria-hidden="true" />
                            <span className={`flex-1 font-bold truncate ${meta.codeColor}`}>
                              {meta.label}
                            </span>
                            <div
                              className={`flex items-center gap-0.5 ${
                                isSimulating ? 'opacity-30 pointer-events-none' : ''
                              }`}
                            >
                              <button
                                type="button"
                                aria-label={`Move line ${idx + 1} up`}
                                onClick={() => moveCommand(idx, -1)}
                                className="w-4 h-4 rounded hover:bg-slate-700 text-slate-400 hover:text-white text-[9px]"
                              >
                                ▲
                              </button>
                              <button
                                type="button"
                                aria-label={`Move line ${idx + 1} down`}
                                onClick={() => moveCommand(idx, 1)}
                                className="w-4 h-4 rounded hover:bg-slate-700 text-slate-400 hover:text-white text-[9px]"
                              >
                                ▼
                              </button>
                              <button
                                type="button"
                                aria-label={`Remove line ${idx + 1}`}
                                onClick={() => removeCommand(idx)}
                                className="w-4 h-4 rounded hover:bg-rose-600 text-slate-400 hover:text-white text-[9px]"
                              >
                                ✕
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <div className="p-2 bg-slate-900 border-t border-slate-800 flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isSimulating || submitting || savedFinish}
                      onClick={() => void runSimulation()}
                      className="robo-primary flex-1"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{submitting ? 'Saving score…' : savedFinish ? 'Score saved' : isSimulating ? 'Running…' : 'Run program'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => resetRobotPosition(true)}
                      disabled={isSimulating || submitting || savedFinish}
                      aria-label="Reset robot position"
                      className="py-2 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white text-xs font-bold transition"
                    >
                      ↺
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <section className="robo-panel robo-main robo-track" aria-labelledby="robo-circuit-title">
              <div className="robo-track-heading">
                <div>
                  <h2 id="robo-circuit-title" className="robo-section-title">
                    {circuit.title.replace(/^GAME MAP • /, '').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase())}
                  </h2>
                  <p>{circuit.subtitle}</p>
                </div>
                <div className="robo-track-actions">
                  {circuit.guidePath.length > 1 && (
                    <button
                      type="button"
                      aria-pressed={showPathGuide}
                      onClick={() => setShowPathGuide((visible) => !visible)}
                    >
                      <Route size={15} aria-hidden="true" /> Route guide
                    </button>
                  )}
                  <button type="button" disabled={isSimulating} onClick={() => setPhase('assembly')}>
                    <Wrench size={15} aria-hidden="true" /> Assembly
                  </button>
                </div>
              </div>

              <div className="robo-circuit-frame">
                <div className="robo-circuit-readout">
                  <span><Navigation size={15} aria-hidden="true" /> Heading <strong>{hudFacing}</strong></span>
                  <span><Star size={15} aria-hidden="true" /> Stars <strong>{hudStars} / {circuit.stars.length}</strong></span>
                </div>
                <div ref={wrapRef} className="robo-map" style={{ aspectRatio: `${circuit.cols} / ${circuit.rows}` }}>
                  <canvas
                    ref={canvasRef}
                    role="img"
                    aria-label={describeCircuit(circuit)}
                  />
                </div>
                <div className="robo-circuit-footer">
                  <span>Jump cones and ramps</span>
                  <span className="robo-run-status" data-tone={runStatus.tone} role="status">{runStatus.text}</span>
                </div>
              </div>
            </section>

            {/* RIGHT: Circuit telemetry + 06 LIVE TELEMETRY LEADERBOARD */}
            <div className="robo-sidebar">
              <div className="robo-panel">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] font-extrabold tracking-wider text-rose-600 uppercase">
                    Circuit telemetry
                  </span>
                  <span className="font-mono text-[10px] font-bold text-slate-500">
                    Run {puzzle.attempts + 1}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-center">
                  <div className="p-1.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[9px] font-bold text-slate-500">Max points</div>
                    <div className="font-mono text-sm font-black text-emerald-700">
                      {puzzle.max_points}
                    </div>
                  </div>
                  <div className="p-1.5 rounded-xl bg-amber-50 border border-amber-200">
                    <div className="text-[9px] font-bold text-amber-800">STARS</div>
                    <div className="font-mono text-sm font-black text-amber-600">
                      {hudStars}/{circuit.stars.length}
                    </div>
                  </div>
                  <div className="p-1.5 rounded-xl bg-sky-50 border border-sky-200">
                    <div className="text-[9px] font-bold text-sky-800">BLOCKS</div>
                    <div className="font-mono text-sm font-black text-sky-700">
                      {programBlocks.length}
                    </div>
                  </div>
                </div>
              </div>

              {LeaderboardCard}
            </div>
          </>
        )}
      </div>

      {/* COMPACT BOTTOM CORE Race flow BAR + KERB */}
      <footer className="robo-footer">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 mr-2 shrink-0">
            <span className="text-[11px] font-extrabold tracking-wider uppercase text-slate-800">
              Race flow
            </span>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 flex-1">
            {[
              { label: 'Parts' },
              { label: 'Assembly' },
              { label: 'Grid' },
              { label: 'Program' },
              { label: 'Run' },
              { label: 'Finish' },
            ].map((st, idx) => (
              <div
                key={st.label}
                className={`flex items-center justify-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-extrabold transition ${
                  idx < flowStep
                    ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                    : idx === flowStep
                      ? 'bg-rose-600 border-rose-700 text-white shadow-xs'
                      : 'bg-slate-100 border-slate-200 text-slate-500'
                }`}
              >
                <span className="truncate">{st.label}</span>
              </div>
            ))}
          </div>
        </div>
      </footer>

      <div className="robo-kerb h-1.5 w-full shrink-0" aria-hidden="true" />

      {stageSecondsLeft === 0 && !savedFinish && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md">
          <div className="w-full max-w-md rounded-2xl border border-rose-500/40 bg-slate-900 p-6 text-center text-white shadow-2xl space-y-4">
            <p className="font-mono text-xs font-bold uppercase tracking-widest text-rose-400">
              5:00 Stage Timer Expired
            </p>
            <h2 className="text-2xl font-black">Robo-Ignite Window Closed</h2>
            <p className="text-sm text-slate-300">
              {clockFormatted === 'Practice'
                ? 'Your 5-minute Robo-Ignite window reached 00:00. Reset the bay to start a fresh 5:00 run.'
                : 'Your 5-minute Robo-Ignite window reached 00:00. Advancing to the next game…'}
            </p>
            {clockFormatted === 'Practice' && (
              <button
                type="button"
                onClick={() => {
                  simTokenRef.current++;
                  setPhase('assembly');
                  setFlowStep(0);
                  setSavedFinish(false);
                  setStageSecondsLeft(ROBO_STAGE_DURATION_SEC);
                  setShuffledParts(shuffleTrayParts());
                  setPlacedParts({});
                  setSelectedPartId(null);
                  setErrorSlotId(null);
                  setPowerChecked(false);
                  setWrongPlacements(0);
                  setProgramBlocks([...circuit.starterProgram]);
                  setShowPathGuide(false);
                  setRunStatus({ text: 'Ready on the grid', tone: 'ready' });
                  setIsSimulating(false);
                  setActiveExecLine(-1);
                }}
                className="w-full cursor-pointer rounded-xl bg-rose-600 py-3 font-bold text-white transition hover:bg-rose-500"
              >
                Restart 5:00 Run
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
