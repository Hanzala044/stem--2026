import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Flame,
  Gauge,
  Lightbulb,
  Maximize2,
  Minimize2,
  Play,
  Radio,
  RotateCcw,
  Shield,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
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
  { dx: 1, dy: 0, label: 'EAST →' },
  { dx: 0, dy: 1, label: 'SOUTH ↓' },
  { dx: -1, dy: 0, label: 'WEST ←' },
  { dx: 0, dy: -1, label: 'NORTH ↑' },
];

const CMD_META: Record<
  CmdType,
  { label: string; icon: string; codeColor: string; btnStyle: string }
> = {
  START: {
    label: 'START',
    icon: '▶',
    codeColor: 'text-emerald-400',
    btnStyle:
      'bg-gradient-to-b from-emerald-500 to-emerald-600 border-emerald-300 shadow-[0_3px_0_#065f46] text-white',
  },
  POWER_ON: {
    label: 'POWER ON',
    icon: '⚡',
    codeColor: 'text-emerald-400',
    btnStyle:
      'bg-gradient-to-b from-emerald-500 to-teal-600 border-emerald-300 shadow-[0_3px_0_#115e59] text-white',
  },
  MOVE_FORWARD: {
    label: 'MOVE FORWARD',
    icon: '⬆',
    codeColor: 'text-sky-400',
    btnStyle:
      'bg-gradient-to-b from-sky-500 to-blue-600 border-sky-300 shadow-[0_3px_0_#1e40af] text-white',
  },
  TURN_LEFT: {
    label: 'TURN LEFT',
    icon: '↺',
    codeColor: 'text-sky-300',
    btnStyle:
      'bg-gradient-to-b from-indigo-500 to-indigo-600 border-indigo-300 shadow-[0_3px_0_#3730a3] text-white',
  },
  TURN_RIGHT: {
    label: 'TURN RIGHT',
    icon: '↻',
    codeColor: 'text-sky-300',
    btnStyle:
      'bg-gradient-to-b from-indigo-500 to-indigo-600 border-indigo-300 shadow-[0_3px_0_#3730a3] text-white',
  },
  JUMP: {
    label: 'JUMP (2 TILES)',
    icon: '⚡',
    codeColor: 'text-amber-300',
    btnStyle:
      'bg-gradient-to-b from-amber-400 to-orange-500 border-amber-200 shadow-[0_3px_0_#9a3412] text-slate-950',
  },
  END: {
    label: 'END',
    icon: '🏁',
    codeColor: 'text-rose-400',
    btnStyle:
      'bg-gradient-to-b from-rose-500 to-red-600 border-rose-300 shadow-[0_3px_0_#9f1239] text-white',
  },
};

const PALETTE_ORDER: CmdType[] = [
  'START',
  'POWER_ON',
  'MOVE_FORWARD',
  'TURN_LEFT',
  'TURN_RIGHT',
  'JUMP',
  'END',
];

const SLOT_DEFS: Array<{
  id: PartId;
  labelHtml: string;
  style: React.CSSProperties;
  isCore?: boolean;
}> = [
  {
    id: 'head',
    labelHtml: 'HEAD',
    style: { left: 96, top: 14, width: 108, height: 92 },
  },
  {
    id: 'leftArm',
    labelHtml: 'LEFT\nARM',
    style: { left: 24, top: 122, width: 76, height: 98 },
  },
  {
    id: 'battery',
    labelHtml: '⚡\nCORE',
    style: { left: 118, top: 140, width: 64, height: 66 },
    isCore: true,
  },
  {
    id: 'rightArm',
    labelHtml: 'RIGHT\nARM',
    style: { left: 200, top: 122, width: 76, height: 98 },
  },
  {
    id: 'leftLeg',
    labelHtml: 'LEFT\nLEG',
    style: { left: 88, top: 236, width: 58, height: 66 },
  },
  {
    id: 'rightLeg',
    labelHtml: 'RIGHT\nLEG',
    style: { left: 154, top: 236, width: 58, height: 66 },
  },
  {
    id: 'wheels',
    labelHtml: 'WHEELS / BASE',
    style: { left: 92, top: 308, width: 116, height: 58 },
  },
];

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
      <path d="M18 18 L52 18 L56 58 L14 58 Z" fill="#f8fafc" stroke="#94a3b8" stroke-width="2"/>
      <rect x="26" y="24" width="18" height="8" rx="3" fill="#e11d48"/>
      <rect x="10" y="56" width="50" height="14" rx="6" fill="#0f172a" stroke="#38bdf8" stroke-width="2"/>
    </svg>`,
  },
  {
    id: 'rightLeg',
    label: 'Right Leg',
    svg: `<svg viewBox="0 0 70 78" class="w-full h-full drop-shadow-[0_4px_8px_rgba(0,0,0,0.28)]">
      <rect x="22" y="6" width="26" height="14" rx="6" fill="#0f172a" stroke="#38bdf8" stroke-width="1.5"/>
      <path d="M18 18 L52 18 L56 58 L14 58 Z" fill="#f8fafc" stroke="#94a3b8" stroke-width="2"/>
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

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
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

// ============================================================================
// MAIN FULL-SCREEN CODE HEIST F1 GRAND PRIX COCKPIT
// ============================================================================
export const StageRoboIgnite: React.FC<StageRoboIgniteProps> = ({
  puzzle,
  team,
  rivals,
  clockFormatted,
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
  const [localPoints, setLocalPoints] = useState<number>(0);
  const [toast, setToast] = useState<{ msg: string; type: 'info' | 'success' | 'error' | 'warn' } | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Phase 1: Assembly State
  const [shuffledParts, setShuffledParts] = useState(() => shuffleArray(ROBOT_PARTS));
  const [placedParts, setPlacedParts] = useState<Partial<Record<PartId, boolean>>>({});
  const [selectedPartId, setSelectedPartId] = useState<PartId | null>(null);
  const [errorSlotId, setErrorSlotId] = useState<PartId | null>(null);
  const [hoverSlotId, setHoverSlotId] = useState<PartId | null>(null);
  const [hintSlotId, setHintSlotId] = useState<PartId | null>(null);
  const [powerChecked, setPowerChecked] = useState<boolean>(false);
  const [powerSurging, setPowerSurging] = useState<boolean>(false);
  const [wrongPlacements, setWrongPlacements] = useState<number>(0);

  const pointerDragPartRef = useRef<PartId | null>(null);
  const dragGhostRef = useRef<HTMLDivElement | null>(null);
  const slotRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Phase 2: Programming & Isometric Map State
  const [programBlocks, setProgramBlocks] = useState<CmdType[]>(() => [...circuit.starterProgram]);
  const [showPathGuide, setShowPathGuide] = useState<boolean>(true);
  const [simSpeed, setSimSpeed] = useState<1 | 2>(1);
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [activeExecLine, setActiveExecLine] = useState<number>(-1);
  const [statusPill, setStatusPill] = useState<{ text: string; cls: string }>({
    text: 'READY ON START GRID',
    cls: 'bg-emerald-600/90 border-emerald-300 text-white',
  });
  const [hudFacing, setHudFacing] = useState<string>(DIRS[circuit.start.dir].label);
  const [hudStars, setHudStars] = useState<number>(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const simTokenRef = useRef<number>(0);
  const animTimeRef = useRef<number>(0);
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
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  useEffect(() => {
    simTokenRef.current++;
    setPhase('assembly');
    setFlowStep(0);
    setLocalPoints(0);
    setShuffledParts(shuffleArray(ROBOT_PARTS));
    setPlacedParts({});
    setSelectedPartId(null);
    setPowerChecked(false);
    setPowerSurging(false);
    setWrongPlacements(0);
    setProgramBlocks([...circuit.starterProgram]);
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
  }, [puzzle.question_id, circuit]);

  // ============================================================================
  // PHASE 1: ASSEMBLY LOGIC
  // ============================================================================
  const attemptPlacePart = useCallback(
    (partId: PartId, slotId: PartId) => {
      if (placedParts[slotId]) return;
      if (partId === slotId) {
        soundEngine.playSeatJoined();
        setPlacedParts((prev) => {
          const next = { ...prev, [partId]: true };
          const count = Object.keys(next).length;
          if (count === 7) {
            showToast('All 7 parts locked in! Hit ⚡ RUN POWER CHECK!', 'success');
          }
          return next;
        });
        setSelectedPartId(null);
        setHintSlotId(null);
        setLocalPoints((p) => p + 15);
        setFlowStep((s) => Math.max(s, 1));
      } else {
        soundEngine.playBreakdown();
        setWrongPlacements((w) => w + 1);
        setErrorSlotId(slotId);
        const partObj = ROBOT_PARTS.find((p) => p.id === partId);
        showToast(`Wrong slot! "${partObj?.label ?? partId}" doesn't fit there.`, 'error');
        setTimeout(() => setErrorSlotId(null), 420);
      }
    },
    [placedParts, showToast]
  );

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const partId = pointerDragPartRef.current;
      if (!partId || !dragGhostRef.current) return;
      dragGhostRef.current.style.left = `${e.clientX}px`;
      dragGhostRef.current.style.top = `${e.clientY}px`;

      let foundHover: PartId | null = null;
      for (const def of SLOT_DEFS) {
        const el = slotRefs.current[def.id];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const over =
          e.clientX >= rect.left - 12 &&
          e.clientX <= rect.right + 12 &&
          e.clientY >= rect.top - 12 &&
          e.clientY <= rect.bottom + 12;
        if (over && !placedParts[def.id]) {
          foundHover = def.id;
          break;
        }
      }
      setHoverSlotId(foundHover);
    };

    const onPointerUp = (e: PointerEvent) => {
      const partId = pointerDragPartRef.current;
      if (!partId) return;
      pointerDragPartRef.current = null;
      if (dragGhostRef.current) {
        dragGhostRef.current.style.display = 'none';
      }
      setHoverSlotId(null);

      let targetSlot: PartId | null = null;
      for (const def of SLOT_DEFS) {
        const el = slotRefs.current[def.id];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (
          e.clientX >= rect.left - 14 &&
          e.clientX <= rect.right + 14 &&
          e.clientY >= rect.top - 14 &&
          e.clientY <= rect.bottom + 14
        ) {
          targetSlot = def.id;
          break;
        }
      }

      if (targetSlot && !placedParts[targetSlot]) {
        attemptPlacePart(partId, targetSlot);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [placedParts, attemptPlacePart]);

  const placedCount = Object.keys(placedParts).length;
  const hasBattery = Boolean(placedParts.battery);
  const chassisCount = placedCount - (hasBattery ? 1 : 0);

  const handleResetAssembly = () => {
    soundEngine.playCountdownLight(1);
    setPlacedParts({});
    setSelectedPartId(null);
    setHintSlotId(null);
    setPowerChecked(false);
    setPowerSurging(false);
    setShuffledParts(shuffleArray(ROBOT_PARTS));
    setFlowStep(0);
    showToast('Parts scattered! Rebuild the Pit-Crew Robot.', 'info');
  };

  const handleHintSlot = () => {
    const nextMissing = ROBOT_PARTS.find((p) => !placedParts[p.id]);
    if (!nextMissing) return;
    soundEngine.playCountdownLight(1);
    setSelectedPartId(nextMissing.id);
    setHintSlotId(nextMissing.id);
    showToast(`Hint: Place "${nextMissing.label}" into the glowing gold slot!`, 'warn');
  };

  const handlePowerCheck = () => {
    if (placedCount < 7 || powerChecked) return;
    soundEngine.playVaultUnlock();
    setPowerChecked(true);
    setPowerSurging(true);
    setLocalPoints((p) => p + 45);
    setFlowStep((s) => Math.max(s, 2));
    showToast('⚡ Power Check PASSED! Deploy to the Starting Grid!', 'success');
  };

  const handleDeployToArena = () => {
    soundEngine.playCountdownLight(5);
    setPhase('arena');
    setFlowStep((s) => Math.max(s, 3));
    showToast('🏎️ Robot deployed to START grid! Program the path to GOAL!', 'info');
  };

  // ============================================================================
  // PHASE 2: PROGRAMMING WORKSPACE LOGIC
  // ============================================================================
  const addCommand = (cmd: CmdType, insertAt: number | null = null) => {
    if (isSimulating || submitting) return;
    if (programBlocks.length >= 24) {
      showToast('Maximum 24 commands reached!', 'warn');
      return;
    }
    soundEngine.playCountdownLight(1);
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
    if (isSimulating || submitting) return;
    soundEngine.playCountdownLight(1);
    setProgramBlocks((prev) => prev.filter((_, i) => i !== idx));
  };

  const moveCommand = (idx: number, delta: number) => {
    if (isSimulating || submitting) return;
    const target = idx + delta;
    if (target < 0 || target >= programBlocks.length) return;
    soundEngine.playCountdownLight(1);
    setProgramBlocks((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const clearProgram = () => {
    if (isSimulating || submitting) return;
    soundEngine.playCountdownLight(1);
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
    setStatusPill({
      text: 'READY ON START GRID',
      cls: 'bg-emerald-600/90 border-emerald-300 text-white',
    });
    if (playSfx) soundEngine.playCountdownLight(1);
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
        soundEngine.playStarLap();
        spawnParticles(st.x, st.y, '#facc15', 18);
        showToast('⭐ Golden Star collected! (+Bonus Pts)', 'success');
        setStatusPill({
          text: 'STAR COLLECTED! ⭐',
          cls: 'bg-amber-500 border-amber-200 text-slate-950',
        });
      }
    });
  };

  const triggerCrash = async (message: string, token: number) => {
    soundEngine.playBreakdown();
    spawnParticles(botVisRef.current.x, botVisRef.current.y, '#e11d48', 18);
    setStatusPill({
      text: 'CRASHED — ENGINE BREAKDOWN!',
      cls: 'bg-rose-600 border-rose-300 text-white',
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
    if (isSimulating || submitting) return;
    if (programBlocks.length === 0) {
      soundEngine.playBreakdown();
      showToast('Add commands first! Begin with START and POWER ON.', 'warn');
      return;
    }

    const token = ++simTokenRef.current;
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
    setStatusPill({
      text: 'EXECUTING RACE CODE...',
      cls: 'bg-sky-600 border-sky-300 text-white',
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
        await triggerCrash('Line 1 must begin with a START block!', token);
        return;
      }

      if (cmd === 'START') {
        started = true;
        soundEngine.playCountdownLight(1);
        await tweenBot(220, () => {}, token);
        continue;
      }

      if (cmd === 'POWER_ON') {
        poweredOn = true;
        botVisRef.current.powered = true;
        soundEngine.playSeatJoined();
        spawnParticles(botVisRef.current.x, botVisRef.current.y, '#38bdf8', 12);
        await tweenBot(300, () => {}, token);
        continue;
      }

      if (cmd === 'END') {
        ended = true;
        soundEngine.playCountdownLight(1);
        await tweenBot(200, () => {}, token);
        break;
      }

      if (!started || !poweredOn) {
        await triggerCrash(`Line ${i + 1}: Insert POWER ON before moving the robot!`, token);
        return;
      }

      const dv = DIRS[botVisRef.current.dir];

      if (cmd === 'TURN_LEFT') {
        soundEngine.playCountdownLight(1);
        botVisRef.current.dir = (botVisRef.current.dir + 3) % 4;
        setHudFacing(DIRS[botVisRef.current.dir].label);
        setStatusPill({
          text: 'TURNING LEFT...',
          cls: 'bg-indigo-600 border-indigo-300 text-white',
        });
        await tweenBot(250, () => {}, token);
      } else if (cmd === 'TURN_RIGHT') {
        soundEngine.playCountdownLight(1);
        botVisRef.current.dir = (botVisRef.current.dir + 1) % 4;
        setHudFacing(DIRS[botVisRef.current.dir].label);
        setStatusPill({
          text: 'TURNING RIGHT...',
          cls: 'bg-indigo-600 border-indigo-300 text-white',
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

        soundEngine.playSeatJoined();
        setStatusPill({
          text: 'DRIVING FORWARD...',
          cls: 'bg-sky-600 border-sky-300 text-white',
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

        soundEngine.playNitro();
        spawnParticles(sx, sy, '#facc15', 10);
        setStatusPill({
          text: 'TURBO JUMP!',
          cls: 'bg-amber-500 border-amber-200 text-slate-950',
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

    setIsSimulating(false);
    setActiveExecLine(-1);

    if (reachedGoal && ended) {
      soundEngine.playVaultUnlock();
      spawnParticles(circuit.goal.x, circuit.goal.y, '#facc15', 28);
      spawnParticles(circuit.goal.x, circuit.goal.y, '#22c55e', 22);
      setFlowStep(5);
      setStatusPill({
        text: 'CHECKERED FLAG! SYNCING 🏆',
        cls: 'bg-emerald-600 border-emerald-200 text-white',
      });
      showToast('🏁 GOAL REACHED! Syncing score with Grand Prix Leaderboard...', 'success');

      const res = await onSubmit({
        assembled: powerChecked,
        blocks: programBlocks,
        stars_collected: botVisRef.current.collectedStars.size,
        wrong_placements: wrongPlacements,
      });

      if (!res || !res.ok || res.breakdown || !res.is_correct) {
        soundEngine.playBreakdown();
        setStatusPill({
          text: 'SUBMISSION ERROR — CHECK TELEMETRY',
          cls: 'bg-rose-600 border-rose-200 text-white',
        });
        showToast(
          res?.feedback ||
            res?.error ||
            'Could not verify & record score with the race server.',
          'error'
        );
      } else {
        const earnedPts = res.points_delta ?? 0;
        setLocalPoints(earnedPts);
        setStatusPill({
          text: `STAGE CLEARED! +${earnedPts} PTS 🏆`,
          cls: 'bg-emerald-600 border-emerald-200 text-white',
        });
        showToast(`🏆 Stage Cleared! Earned +${earnedPts} pts!`, 'success');
      }
    } else if (reachedGoal && !ended) {
      soundEngine.playBreakdown();
      setStatusPill({
        text: 'MISSING END BLOCK!',
        cls: 'bg-amber-500 border-amber-200 text-slate-950',
      });
      showToast('You reached GOAL, but forgot the 🏁 END block at the bottom!', 'warn');
    } else {
      soundEngine.playBreakdown();
      setStatusPill({
        text: 'STOPPED SHORT OF GOAL',
        cls: 'bg-rose-600 border-rose-200 text-white',
      });
      showToast('Program finished before reaching GOAL! Add more commands and re-run.', 'error');
    }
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
    window.addEventListener('resize', resize);

    let rafId = 0;
    let lastNow = performance.now();

    const getBoardMetrics = (w: number, h: number) => {
      const padX = 48;
      const padTop = 50;
      const padBot = 52;
      const availW = Math.max(180, w - padX * 2);
      const availH = Math.max(160, h - padTop - padBot);
      const cell = Math.floor(Math.min(availW / circuit.cols, availH / circuit.rows, 96));
      const boardW = cell * circuit.cols;
      const boardH = cell * circuit.rows;
      const ox = Math.floor((w - boardW) / 2);
      const oy = Math.floor(padTop + (availH - boardH) / 2);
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
      animTimeRef.current += dt;
      const animTime = animTimeRef.current;

      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w === 0 || h === 0) return;

      const m = getBoardMetrics(w, h);
      const { cell, boardW, boardH, ox, oy } = m;

      // 1. Mowed Grand Prix Stadium Turf Background (Clean Horizontal Stripes)
      const stripeW = 34;
      for (let x = 0; x < w; x += stripeW) {
        ctx.fillStyle = Math.floor(x / stripeW) % 2 === 0 ? '#15803d' : '#166534';
        ctx.fillRect(x, 0, stripeW, h);
      }
      // Subtle stadium vignette
      const vig = ctx.createRadialGradient(w / 2, h / 2, boardW * 0.3, w / 2, h / 2, w * 0.8);
      vig.addColorStop(0, 'rgba(255,255,255,0.06)');
      vig.addColorStop(1, 'rgba(2, 6, 23, 0.42)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      // 2. Outer Pit-Wall Drop Shadow & Asphalt Apron
      const kerb = Math.max(8, Math.round(cell * 0.14));
      const apron = kerb + 6;
      ctx.fillStyle = 'rgba(2, 6, 23, 0.5)';
      ctx.beginPath();
      ctx.roundRect(ox - apron + 4, oy - apron + 8, boardW + apron * 2, boardH + apron * 2 + 6, 16);
      ctx.fill();

      // 2.5D Track Slab Front Lip
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(ox - apron, oy - apron, boardW + apron * 2, boardH + apron * 2 + 8, 14);
      ctx.fill();

      // Alternating Red & White F1 Racing Kerb Perimeter
      const seg = Math.max(18, Math.round(cell * 0.34));
      const kx = ox - kerb;
      const ky = oy - kerb;
      const kw = boardW + kerb * 2;
      const kh = boardH + kerb * 2;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(kx, ky, kw, kh, 10);
      ctx.clip();
      for (let d = -kh; d < kw + kh; d += seg) {
        ctx.fillStyle = Math.floor((d + kh) / seg) % 2 === 0 ? '#e11d48' : '#ffffff';
        ctx.beginPath();
        ctx.moveTo(kx + d, ky);
        ctx.lineTo(kx + d + seg, ky);
        ctx.lineTo(kx + d + seg - kh * 0.35, ky + kh);
        ctx.lineTo(kx + d - kh * 0.35, ky + kh);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Inner Track Tarmac Base
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(ox - 2, oy - 2, boardW + 4, boardH + 4);

      // 3. Draw Crisp Orthogonal F1 Tarmac Grid Tiles
      for (let gx = 0; gx < circuit.cols; gx++) {
        for (let gy = 0; gy < circuit.rows; gy++) {
          const tx = ox + gx * cell;
          const ty = oy + gy * cell;
          const isStart = gx === circuit.start.x && gy === circuit.start.y;
          const isGoal = gx === circuit.goal.x && gy === circuit.goal.y;

          if (isStart) {
            const sg = ctx.createLinearGradient(tx, ty, tx, ty + cell);
            sg.addColorStop(0, '#16a34a');
            sg.addColorStop(1, '#15803d');
            ctx.fillStyle = sg;
            ctx.fillRect(tx + 1, ty + 1, cell - 2, cell - 2);

            // F1 Starting Grid White Bracket Box
            ctx.strokeStyle = 'rgba(255,255,255,0.85)';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(tx + cell * 0.16, ty + cell * 0.25);
            ctx.lineTo(tx + cell * 0.16, ty + cell * 0.16);
            ctx.lineTo(tx + cell * 0.84, ty + cell * 0.16);
            ctx.lineTo(tx + cell * 0.84, ty + cell * 0.25);
            ctx.moveTo(tx + cell * 0.16, ty + cell * 0.75);
            ctx.lineTo(tx + cell * 0.16, ty + cell * 0.84);
            ctx.lineTo(tx + cell * 0.84, ty + cell * 0.84);
            ctx.lineTo(tx + cell * 0.84, ty + cell * 0.75);
            ctx.stroke();

            ctx.fillStyle = 'rgba(255,255,255,0.92)';
            ctx.font = `900 ${Math.max(10, Math.floor(cell * 0.17))}px "Barlow Condensed", sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('START', tx + cell / 2, ty + cell * 0.87);
          } else if (isGoal) {
            // F1 Checkered Finish Tile
            const sq = cell / 4;
            for (let r = 0; r < 4; r++) {
              for (let c = 0; c < 4; c++) {
                ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#0f172a';
                ctx.fillRect(tx + c * sq, ty + r * sq, sq, sq);
              }
            }
            ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
            ctx.fillRect(tx, ty, cell, cell);
          } else {
            const alt = (gx + gy) % 2 === 0;
            ctx.fillStyle = alt ? '#1e293b' : '#263347';
            ctx.fillRect(tx + 1, ty + 1, cell - 2, cell - 2);

            // Subtle asphalt highlight & inner seam
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
            ctx.lineWidth = 1;
            ctx.strokeRect(tx + 1.5, ty + 1.5, cell - 3, cell - 3);
          }
        }
      }

      // 4. Racing Line Guide (Animated F1 Chevrons)
      if (showPathGuide && circuit.guidePath.length > 1) {
        ctx.save();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.lineWidth = Math.max(4, cell * 0.09);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.setLineDash([cell * 0.22, cell * 0.16]);
        ctx.lineDashOffset = -animTime * 34;
        ctx.beginPath();
        circuit.guidePath.forEach((pt, idx) => {
          const { cx, cy } = cellCenter(pt.x, pt.y, 0, m);
          if (idx === 0) ctx.moveTo(cx, cy);
          else ctx.lineTo(cx, cy);
        });
        ctx.stroke();
        ctx.restore();
      }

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
          ctx.fillStyle = '#334155';
          ctx.beginPath();
          ctx.roundRect(bx, by + 6, bw, bh, 8);
          ctx.fill();
          // Top steel pit crate face
          ctx.fillStyle = '#94a3b8';
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.roundRect(bx, by - 4, bw, bh, 8);
          ctx.fill();
          ctx.stroke();
          // Cross brace & rivets
          ctx.strokeStyle = '#475569';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(bx + 6, by + 2);
          ctx.lineTo(bx + bw - 6, by + bh - 10);
          ctx.moveTo(bx + bw - 6, by + 2);
          ctx.lineTo(bx + 6, by + bh - 10);
          ctx.stroke();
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
            ctx.fillStyle = Math.floor((sx + bh) / 12) % 2 === 0 ? '#e11d48' : '#ffffff';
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

        // D. Turbo Boost Jump Ramp (Jumpable)
        const ramp = circuit.ramps.find((r) => r.x === gx && r.y === gy);
        if (ramp) {
          const rw = cell * 0.72;
          const rh = cell * 0.56;
          const rx = cx - rw / 2;
          const ry = cy - rh / 2;
          const grad = ctx.createLinearGradient(rx, ry, rx + rw, ry);
          grad.addColorStop(0, '#334155');
          grad.addColorStop(0.55, '#f59e0b');
          grad.addColorStop(1, '#fde047');
          ctx.fillStyle = grad;
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(rx, ry, rw, rh, 7);
          ctx.fill();
          ctx.stroke();

          // Animated Boost Chevrons
          const pulse = 0.55 + Math.sin(animTime * 6) * 0.45;
          ctx.strokeStyle = `rgba(15, 23, 42, ${pulse})`;
          ctx.lineWidth = 2.8;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          [-rw * 0.16, rw * 0.1].forEach((off) => {
            ctx.beginPath();
            ctx.moveTo(cx + off - 5, cy - 7);
            ctx.lineTo(cx + off + 4, cy);
            ctx.lineTo(cx + off - 5, cy + 7);
            ctx.stroke();
          });
        }

        // E. Golden Championship Star
        const starIdx = circuit.stars.findIndex((st) => st.x === gx && st.y === gy);
        if (starIdx >= 0 && !botVisRef.current.collectedStars.has(starIdx)) {
          const bob = Math.sin(animTime * 4.5 + gx) * 3.5;
          const r = cell * 0.24;
          ctx.save();
          ctx.fillStyle = 'rgba(2, 6, 23, 0.4)';
          ctx.beginPath();
          ctx.ellipse(cx, cy + r * 0.75, r * 0.7, r * 0.32, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.shadowColor = '#facc15';
          ctx.shadowBlur = 14;
          ctx.fillStyle = '#facc15';
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cx, cy - 3 + bob, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#fffbeb';
          ctx.beginPath();
          for (let i = 0; i < 10; i++) {
            const ang = (i * Math.PI) / 5 - Math.PI / 2;
            const rad = i % 2 === 0 ? r * 0.62 : r * 0.28;
            const px = cx + Math.cos(ang) * rad;
            const py = cy - 3 + bob + Math.sin(ang) * rad;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // F. Overhead GOAL Finish Gantry Banner
        if (gx === circuit.goal.x && gy === circuit.goal.y) {
          ctx.save();
          const gw = cell * 0.82;
          const gh = cell * 0.34;
          ctx.fillStyle = '#0f172a';
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(cx - gw / 2, ty - gh * 0.55, gw, gh, 5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#facc15';
          ctx.font = `900 ${Math.max(10, Math.floor(cell * 0.2))}px "Barlow Condensed", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('🏁 GOAL', cx, ty - gh * 0.55 + gh / 2 + 0.5);
          ctx.restore();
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

      // Green forward direction arrow on tarmac
      const dv = DIRS[bot.dir];
      const ahead = cellCenter(bot.x + dv.dx * 0.52, bot.y + dv.dy * 0.52, 0, m);
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(groundPos.cx, groundPos.cy);
      ctx.lineTo(ahead.cx, ahead.cy);
      ctx.stroke();
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(ahead.cx, ahead.cy, 4.2, 0, Math.PI * 2);
      ctx.fill();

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

      const idleBob = isSimulating ? 0 : Math.sin(animTime * 4.5) * 2;
      ctx.translate(rx, ry + idleBob);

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
      window.removeEventListener('resize', resize);
    };
  }, [phase, circuit, showPathGuide, isSimulating]);

  // ============================================================================
  // RIGHT SIDEBAR: F1 LIVE TIMING TOWER LEADERBOARD (Matches ProjectorPage!)
  // ============================================================================
  const LeaderboardCard = (
    <div className="rounded-2xl border-2 border-slate-900/15 bg-white shadow-lg flex flex-col flex-1 min-h-0 overflow-hidden">
      <div className="px-3.5 py-2.5 bg-gradient-to-r from-rose-600 via-rose-500 to-orange-500 flex items-center justify-between border-b border-rose-700/30 shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-sm">🏁</span>
          <span
            className="font-display text-sm font-black italic tracking-wider text-white uppercase"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            LIVE TELEMETRY
          </span>
          <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-black/25 text-emerald-200 font-bold">
            ● SYNCED
          </span>
        </div>
        <span className="font-mono text-xs font-black text-amber-200">
          #{myRank} / {leaderboard.length}
        </span>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1.5 bg-slate-50">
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
      className={`min-h-screen lg:h-screen w-full gp-sky-backdrop text-slate-900 flex flex-col lg:overflow-hidden relative ${
        starLapRemainingSec > 0 ? 'star-lap-pulse' : ''
      }`}
    >
      {/* Top F1 Red-and-White Kerb Border */}
      <div className="f1-kerb-stripe h-2.5 w-full shrink-0" aria-hidden="true" />

      {/* Floating Drag Ghost for Assembly */}
      <div
        ref={dragGhostRef}
        className="fixed pointer-events-none z-50 w-24 h-24 -translate-x-1/2 -translate-y-1/2 scale-110 drop-shadow-[0_12px_24px_rgba(15,23,42,0.45)]"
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
      <header className="shrink-0 bg-slate-950 px-4 py-2.5 text-white shadow-md border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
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

        {/* Center: CODE HEIST × ROBO-IGNITE POWER-UP Logo */}
        <div className="flex flex-col items-center">
          <div className="flex items-center gap-2 italic tracking-tight">
            <div className="checkered-flag w-6 h-4 -skew-x-12 rounded-xs hidden sm:block" />
            <h1
              className="font-display text-2xl sm:text-3xl font-black italic leading-none"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <span className="bg-gradient-to-b from-white via-slate-100 to-slate-300 bg-clip-text text-transparent">
                ROBO-IGNITE
              </span>
              <span className="ml-1.5 bg-gradient-to-b from-rose-400 via-rose-500 to-red-600 bg-clip-text text-transparent">
                POWER-UP
              </span>
            </h1>
            <div className="checkered-flag w-6 h-4 -skew-x-12 rounded-xs hidden sm:block" />
          </div>
          <span className="text-[9px] font-bold tracking-[0.22em] text-slate-400 uppercase">
            Vault 1 · Stage 1 · Pit-Crew Robotics
          </span>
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
              {starLapRemainingSec > 0 ? '★ STAR LAP (+25)' : 'TIME LEFT'}
            </span>
            <span
              className={`font-mono text-lg font-black tabular-nums ${
                starLapRemainingSec > 0 ? 'text-amber-300' : 'text-white'
              }`}
            >
              {clockFormatted}
            </span>
          </div>

          <div className="text-right">
            <span className="block text-[9px] font-bold text-slate-400">SCORE · #{myRank}</span>
            <span className="font-mono text-lg font-black tabular-nums text-emerald-400">
              {team.score}
              {localPoints > 0 && (
                <span className="text-[10px] text-sky-300 ml-1">(+{localPoints})</span>
              )}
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
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            className="rounded-lg border border-rose-500/60 bg-rose-600 hover:bg-rose-500 p-2 text-white shadow transition"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* FULL-SCREEN MAIN WORKSPACE (3-PANE COCKPIT) */}
      <div className="flex-1 min-h-0 p-2.5 sm:p-3 grid grid-cols-1 lg:grid-cols-12 gap-3">
        {phase === 'assembly' ? (
          <>
            {/* LEFT: 01 SCATTERED PARTS */}
            <div className="lg:col-span-4 rounded-2xl border-2 border-slate-900/15 bg-white p-3.5 shadow-lg flex flex-col min-h-0">
              <div className="flex items-center justify-between mb-2 shrink-0">
                <div className="inline-flex items-center gap-2">
                  <span className="-skew-x-12 inline-block px-2 py-0.5 rounded bg-rose-600 text-white font-mono text-xs font-black shadow-xs">
                    <span className="skew-x-12 inline-block">01</span>
                  </span>
                  <h2
                    className="font-display text-lg font-black italic tracking-tight uppercase text-slate-900"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    SCATTERED PARTS
                  </h2>
                </div>
                <span className="font-mono text-xs font-black px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-300 text-slate-800">
                  {placedCount} / 7
                </span>
              </div>

              <p className="text-xs text-slate-600 mb-2.5 shrink-0">
                <strong className="text-rose-600">Drag &amp; drop</strong> each robot part into its holographic slot—or <strong className="text-slate-900">click part then slot</strong>.
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2 flex-1 min-h-0 overflow-y-auto pr-0.5">
                {shuffledParts.map((p) => {
                  const isPlaced = Boolean(placedParts[p.id]);
                  const isSelected = selectedPartId === p.id;
                  return (
                    <div
                      key={p.id}
                      onPointerDown={(e) => {
                        if (isPlaced) return;
                        e.preventDefault();
                        soundEngine.playCountdownLight(1);
                        setSelectedPartId(p.id);
                        pointerDragPartRef.current = p.id;
                        if (dragGhostRef.current) {
                          dragGhostRef.current.innerHTML = p.svg;
                          dragGhostRef.current.style.left = `${e.clientX}px`;
                          dragGhostRef.current.style.top = `${e.clientY}px`;
                          dragGhostRef.current.style.display = 'block';
                        }
                      }}
                      className={`part-card rounded-xl border-2 p-2 flex flex-col items-center justify-center gap-1 cursor-grab ${
                        isPlaced
                          ? 'part-placed bg-slate-100 border-slate-200'
                          : isSelected
                            ? 'bg-amber-50 border-amber-500 shadow-md -translate-y-0.5'
                            : 'bg-slate-50 border-slate-200 hover:border-rose-500 hover:bg-white'
                      }`}
                    >
                      <div
                        className="w-14 h-12 sm:w-16 sm:h-14 flex items-center justify-center pointer-events-none"
                        dangerouslySetInnerHTML={{ __html: p.svg }}
                      />
                      <div className="text-[11px] font-extrabold tracking-wide text-slate-800 pointer-events-none">
                        {p.label}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-2.5 pt-2.5 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleHintSlot}
                  className="px-3 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-900 text-xs font-extrabold flex items-center gap-1.5 transition"
                >
                  <Lightbulb className="w-3.5 h-3.5" /> SLOT HINT
                </button>
                <button
                  type="button"
                  onClick={handleResetAssembly}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 text-xs font-extrabold flex items-center gap-1.5 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> RESET
                </button>
              </div>
            </div>

            {/* CENTER: 02 PIT-GARAGE ASSEMBLY STATION */}
            <div className="lg:col-span-5 rounded-2xl border-2 border-slate-900/15 bg-white p-3.5 shadow-lg flex flex-col min-h-[380px]">
              <div className="flex items-center justify-between mb-2 shrink-0">
                <div className="inline-flex items-center gap-2">
                  <span className="-skew-x-12 inline-block px-2 py-0.5 rounded bg-rose-600 text-white font-mono text-xs font-black shadow-xs">
                    <span className="skew-x-12 inline-block">02</span>
                  </span>
                  <h2
                    className="font-display text-lg font-black italic tracking-tight uppercase text-slate-900"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    PIT GARAGE ASSEMBLY
                  </h2>
                </div>
                <span
                  className={`font-mono text-[11px] font-black px-2.5 py-0.5 rounded-full border ${
                    powerChecked
                      ? 'bg-emerald-100 border-emerald-400 text-emerald-800'
                      : 'bg-slate-100 border-slate-300 text-slate-700'
                  }`}
                >
                  {powerChecked ? '✓ BOT READY' : 'HOLOGRAM BAY'}
                </span>
              </div>

              <div className="relative flex-1 min-h-0 flex items-center justify-center rounded-xl bg-slate-900 border-2 border-slate-800 overflow-hidden">
                <div
                  className="absolute inset-0 pointer-events-none opacity-25"
                  style={{
                    background:
                      'repeating-linear-gradient(0deg, rgba(56,189,248,0.12) 0px, rgba(56,189,248,0.12) 1px, transparent 1px, transparent 6px)',
                  }}
                />
                <div className="absolute bottom-4 w-64 h-12 rounded-[100%] border-2 border-rose-500/60 bg-rose-500/15 shadow-[0_0_30px_rgba(225,29,72,0.35)] pointer-events-none" />

                <div
                  className={`relative w-[300px] h-[380px] select-none scale-90 sm:scale-100 ${
                    powerSurging ? 'power-surge-active float-bob' : ''
                  }`}
                >
                  <svg viewBox="0 0 300 380" className="absolute inset-0 w-full h-full pointer-events-none">
                    <line x1="150" y1="108" x2="150" y2="128" stroke="#38bdf8" strokeWidth="2" strokeDasharray="4 3" opacity="0.65" />
                    <line x1="90" y1="155" x2="112" y2="155" stroke="#38bdf8" strokeWidth="2" strokeDasharray="4 3" opacity="0.65" />
                    <line x1="188" y1="155" x2="210" y2="155" stroke="#38bdf8" strokeWidth="2" strokeDasharray="4 3" opacity="0.65" />
                    <line x1="126" y1="224" x2="126" y2="242" stroke="#38bdf8" strokeWidth="2" strokeDasharray="4 3" opacity="0.65" />
                    <line x1="174" y1="224" x2="174" y2="242" stroke="#38bdf8" strokeWidth="2" strokeDasharray="4 3" opacity="0.65" />
                    <line x1="150" y1="298" x2="150" y2="314" stroke="#38bdf8" strokeWidth="2" strokeDasharray="4 3" opacity="0.65" />
                    <g>
                      <rect
                        x="106"
                        y="122"
                        width="88"
                        height="104"
                        rx="22"
                        fill={powerChecked ? '#f8fafc' : 'rgba(14,165,233,0.12)'}
                        stroke={powerChecked ? '#22c55e' : '#38bdf8'}
                        strokeWidth="2.5"
                      />
                      <rect x="118" y="134" width="64" height="80" rx="14" fill="rgba(15,23,42,0.75)" stroke="rgba(56,189,248,0.5)" strokeWidth="1.5" />
                      <rect x="134" y="110" width="32" height="14" rx="5" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.5" />
                      <path d="M114 218 L186 218 L178 236 L122 236 Z" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.5" />
                    </g>
                  </svg>

                  {SLOT_DEFS.map((def) => {
                    const isFilled = Boolean(placedParts[def.id]);
                    const partObj = ROBOT_PARTS.find((p) => p.id === def.id);
                    const isHover = hoverSlotId === def.id || hintSlotId === def.id;
                    const isErr = errorSlotId === def.id;

                    return (
                      <div
                        key={def.id}
                        ref={(el) => {
                          slotRefs.current[def.id] = el;
                        }}
                        onClick={() => {
                          if (selectedPartId && !isFilled) {
                            attemptPlacePart(selectedPartId, def.id);
                          }
                        }}
                        style={def.style}
                        className={`holo-slot absolute rounded-2xl flex flex-col items-center justify-center cursor-pointer ${
                          isFilled ? 'slot-filled' : 'slot-empty'
                        } ${isHover && !isFilled ? 'slot-hover' : ''} ${isErr ? 'slot-error' : ''}`}
                      >
                        {isFilled && partObj ? (
                          <div
                            className="w-full h-full p-0.5"
                            dangerouslySetInnerHTML={{ __html: partObj.svg }}
                          />
                        ) : (
                          <span
                            className={`font-mono text-[9px] font-bold tracking-wider uppercase text-center leading-tight whitespace-pre-line ${
                              def.isCore ? 'text-amber-300' : 'text-sky-300'
                            }`}
                          >
                            {def.labelHtml}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* RIGHT: 03 DIAGNOSTICS + 06 LIVE TELEMETRY LEADERBOARD */}
            <div className="lg:col-span-3 flex flex-col gap-3 min-h-0">
              <div className="rounded-2xl border-2 border-slate-900/15 bg-white p-3.5 shadow-lg flex flex-col gap-2.5 shrink-0">
                <div className="flex items-center gap-2">
                  <span className="-skew-x-12 inline-block px-2 py-0.5 rounded bg-rose-600 text-white font-mono text-xs font-black shadow-xs">
                    <span className="skew-x-12 inline-block">03</span>
                  </span>
                  <h2
                    className="font-display text-lg font-black italic tracking-tight uppercase text-slate-900"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    DIAGNOSTICS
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
                  className={`w-full py-2.5 px-3 rounded-xl font-display text-base font-black italic tracking-wide uppercase transition flex items-center justify-center gap-1.5 ${
                    powerChecked
                      ? 'bg-emerald-100 text-emerald-800 border-2 border-emerald-400 cursor-default'
                      : placedCount === 7
                        ? 'bg-gradient-to-b from-amber-400 to-orange-500 hover:brightness-105 text-slate-950 shadow-[0_4px_0_#9a3412] animate-pulse cursor-pointer'
                        : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                  }`}
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  <Zap className="w-4 h-4" />
                  <span>{powerChecked ? 'POWER NOMINAL ✓' : 'RUN POWER CHECK'}</span>
                </button>

                {powerChecked && (
                  <button
                    type="button"
                    onClick={handleDeployToArena}
                    className="w-full py-2.5 px-3 rounded-xl font-display text-base font-black italic tracking-wide uppercase transition flex items-center justify-center gap-1.5 bg-gradient-to-b from-rose-500 to-red-600 hover:from-rose-400 hover:to-red-500 text-white shadow-[0_4px_0_#9f1239] cursor-pointer"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    <span>🏎️</span>
                    <span>DEPLOY TO START GRID</span>
                  </button>
                )}
              </div>

              {LeaderboardCard}
            </div>
          </>
        ) : (
          <>
            {/* LEFT: 04 COMMAND PROGRAMMING */}
            <div className="lg:col-span-4 rounded-2xl border-2 border-slate-900/15 bg-white p-3.5 shadow-lg flex flex-col gap-2.5 min-h-0">
              <div className="flex items-center justify-between gap-2 shrink-0">
                <div className="inline-flex items-center gap-2">
                  <span className="-skew-x-12 inline-block px-2 py-0.5 rounded bg-rose-600 text-white font-mono text-xs font-black shadow-xs">
                    <span className="skew-x-12 inline-block">04</span>
                  </span>
                  <h2
                    className="font-display text-lg font-black italic tracking-tight uppercase text-slate-900"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    RACE COMMANDS
                  </h2>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 border border-slate-300 text-slate-700">
                    {programBlocks.length}/{circuit.optimalBlocks} OPT
                  </span>
                  <button
                    type="button"
                    onClick={() => setSimSpeed((s) => (s === 1 ? 2 : 1))}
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
                    CLICK OR DRAG
                  </div>
                  {PALETTE_ORDER.map((cmd) => {
                    const meta = CMD_META[cmd];
                    return (
                      <button
                        key={cmd}
                        type="button"
                        draggable={!isSimulating}
                        onDragStart={(e) => {
                          e.dataTransfer.setData('text/plain', `PALETTE:${cmd}`);
                        }}
                        onClick={() => addCommand(cmd)}
                        className={`rounded-xl border px-2.5 py-2 text-left text-[11px] font-extrabold tracking-wide flex items-center gap-1.5 shrink-0 transition active:translate-y-0.5 ${meta.btnStyle}`}
                      >
                        <span className="text-xs">{meta.icon}</span>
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
                      &lt;/&gt; RACE SEQUENCE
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
                        <div className="text-xl mb-1">🏎️</div>
                        <div className="text-[11px] font-bold text-slate-300">
                          DROP OR CLICK BLOCKS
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
                            <span className="text-xs">{meta.icon}</span>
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
                                onClick={() => moveCommand(idx, -1)}
                                className="w-4 h-4 rounded hover:bg-slate-700 text-slate-400 hover:text-white text-[9px]"
                              >
                                ▲
                              </button>
                              <button
                                type="button"
                                onClick={() => moveCommand(idx, 1)}
                                className="w-4 h-4 rounded hover:bg-slate-700 text-slate-400 hover:text-white text-[9px]"
                              >
                                ▼
                              </button>
                              <button
                                type="button"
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
                      disabled={isSimulating || submitting}
                      onClick={() => void runSimulation()}
                      className="flex-1 py-2 px-2.5 rounded-xl bg-gradient-to-b from-emerald-500 to-emerald-600 hover:brightness-105 disabled:opacity-50 text-white font-display text-sm font-black italic tracking-wide shadow-[0_3px_0_#065f46] transition flex items-center justify-center gap-1 cursor-pointer"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{submitting ? 'SYNCING...' : 'LIGHTS OUT & RUN'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => resetRobotPosition(true)}
                      className="py-2 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white text-xs font-bold transition"
                    >
                      ↺
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* CENTER: 05 GRAND PRIX 3D CIRCUIT MAP */}
            <div className="lg:col-span-5 rounded-2xl border-2 border-slate-900/15 bg-white p-3.5 shadow-lg flex flex-col gap-2 min-h-[380px]">
              <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="inline-flex items-center gap-2 min-w-0">
                  <span className="-skew-x-12 inline-block px-2 py-0.5 rounded bg-rose-600 text-white font-mono text-xs font-black shadow-xs">
                    <span className="skew-x-12 inline-block">05</span>
                  </span>
                  <div className="min-w-0">
                    <h2
                      className="font-display text-base sm:text-lg font-black italic tracking-tight uppercase text-slate-900 truncate leading-none"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {circuit.title}
                    </h2>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">{circuit.subtitle}</div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playCountdownLight(1);
                      setShowPathGuide((v) => !v);
                    }}
                    className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border transition ${
                      showPathGuide
                        ? 'bg-sky-100 border-sky-400 text-sky-900'
                        : 'bg-slate-100 border-slate-300 text-slate-600'
                    }`}
                  >
                    💡 GUIDE: {showPathGuide ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    disabled={isSimulating}
                    onClick={() => setPhase('assembly')}
                    className="px-2 py-1 rounded-lg text-[10px] font-extrabold bg-slate-100 border border-slate-300 text-slate-700 hover:bg-slate-200 transition"
                  >
                    🔧 BOT
                  </button>
                </div>
              </div>

              <div
                ref={wrapRef}
                className="relative flex-1 min-h-0 rounded-xl overflow-hidden bg-slate-900 border-2 border-slate-800 shadow-inner"
              >
                <canvas ref={canvasRef} className="block w-full h-full" />

                <div className="absolute top-2.5 left-2.5 pointer-events-none flex flex-wrap items-center gap-1.5">
                  <div className="px-2 py-1 rounded-lg bg-slate-950/85 border border-slate-700 text-[10px] font-mono text-slate-200">
                    FACING: <span className="font-extrabold text-white">{hudFacing}</span>
                  </div>
                  <div className="px-2 py-1 rounded-lg bg-slate-950/85 border border-amber-400/60 text-[10px] font-mono text-amber-200">
                    STARS:{' '}
                    <span className="font-extrabold text-amber-300">
                      {hudStars} / {circuit.stars.length}
                    </span>
                  </div>
                </div>

                <div className="absolute bottom-2 left-2 right-2 pointer-events-none flex flex-wrap items-center justify-between gap-1.5 text-[10px] font-bold">
                  <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950/85 border border-white/15 text-slate-100">
                    <span>
                      🟨/🔺 = <strong className="text-amber-300">JUMP</strong>
                    </span>
                    <span className="text-slate-500">|</span>
                    <span>
                      📦/🚧 = <strong className="text-rose-400">SOLID</strong>
                    </span>
                    <span className="text-slate-500">|</span>
                    <span>
                      ⭐ = <strong className="text-amber-300">BONUS</strong>
                    </span>
                  </div>
                  <div className={`px-2.5 py-1 rounded-lg border font-extrabold ${statusPill.cls}`}>
                    {statusPill.text}
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT: CIRCUIT TELEMETRY + 06 LIVE TELEMETRY LEADERBOARD */}
            <div className="lg:col-span-3 flex flex-col gap-3 min-h-0">
              <div className="rounded-2xl border-2 border-slate-900/15 bg-white p-3 shadow-lg shrink-0">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] font-extrabold tracking-wider text-rose-600 uppercase">
                    CIRCUIT TELEMETRY
                  </span>
                  <span className="font-mono text-[10px] font-bold text-slate-500">
                    Attempt {puzzle.attempts + 1} / {puzzle.max_attempts}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-center">
                  <div className="p-1.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[9px] font-bold text-slate-500">MAX PTS</div>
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

      {/* COMPACT BOTTOM CORE RACE FLOW BAR + KERB */}
      <footer className="shrink-0 px-2.5 sm:px-3 pb-2">
        <div className="rounded-xl border-2 border-slate-900/15 bg-white px-3 py-1.5 shadow flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 mr-2 shrink-0">
            <span className="-skew-x-12 inline-block px-2 py-0.5 rounded bg-rose-600 text-white font-mono text-[10px] font-black">
              <span className="skew-x-12 inline-block">07</span>
            </span>
            <span className="text-[11px] font-extrabold tracking-wider uppercase text-slate-800">
              RACE FLOW
            </span>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 flex-1">
            {[
              { icon: '🔧', label: 'Scatter Parts' },
              { icon: '⚙️', label: 'Assemble Bot' },
              { icon: '🏎️', label: 'Deploy Grid' },
              { icon: '</>', label: 'Commands' },
              { icon: '▶', label: 'Run Sim' },
              { icon: '🏁', label: 'Reach Goal' },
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
                <span>{st.icon}</span>
                <span className="truncate">{st.label}</span>
              </div>
            ))}
          </div>
        </div>
      </footer>

      <div className="f1-kerb-stripe h-2.5 w-full shrink-0" aria-hidden="true" />
    </div>
  );
};
