import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  RotateCcw,
  Shield,
  Sparkles,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { buildStageStandings } from '../player/VaultOneKey';
import { formatSeatCode, getLivery } from '../../lib/liveries';
import { soundEngine } from '../../lib/soundEngine';
import {
  classifyTripleThreat,
  evaluateTripleThreatRun,
  normalizeRebusPhrase,
  resolveRebusSequence,
  WORD_NINJA_POOL,
  type RebusPuzzleDef,
  type TripleThreatL2Answer,
  type TripleThreatL3Event,
  type TripleThreatRunPayload,
  type TripleThreatStagePhase,
} from '../../lib/tripleThreat';
import type {
  PlayerPuzzle,
  RivalSummary,
  SubmitAnswerResponse,
  TeamPublic,
} from '../../types/game';
import './StageTripleThreat.css';

export interface StageTripleThreatProps {
  puzzle?: PlayerPuzzle;
  team: TeamPublic;
  rivals: RivalSummary[];
  clockFormatted: string;
  sharedSecondsLeft?: number;
  vaultFragmentCount?: number;
  starLapRemainingSec?: number;
  locked?: boolean;
  muted?: boolean;
  onToggleMute?: () => void;
  hasShield?: boolean;
  onOpenGlitchModal?: () => void;
  submitting: boolean;
  onSubmit: (answer: Record<string, unknown>) => Promise<SubmitAnswerResponse | null>;
}

const TARGET_SVGS: Record<string, React.ReactNode> = {
  citrus: (
    <>
      <circle cx="50" cy="54" r="37" fill="#14141b" stroke="#e4e4e7" strokeWidth="2.6" />
      <circle
        cx="50"
        cy="54"
        r="29"
        fill="none"
        stroke="rgba(255,255,255,0.14)"
        strokeWidth="1.5"
        strokeDasharray="6 5"
      />
      <path d="M50 17 C56 6 69 6 73 10 C67 18 58 20 50 17 Z" fill="#e6192e" />
    </>
  ),
  apple: (
    <>
      <path
        d="M50 28 C36 15 12 24 14 55 C16 82 35 93 50 87 C65 93 84 82 86 55 C88 24 64 15 50 28 Z"
        fill="#14141b"
        stroke="#e4e4e7"
        strokeWidth="2.6"
      />
      <path
        d="M50 28 Q52 14 58 8"
        stroke="#a1a1aa"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
      <path d="M55 16 C63 8 74 9 76 12 C72 18 63 20 55 16 Z" fill="#e6192e" />
    </>
  ),
  melon: (
    <>
      <ellipse cx="50" cy="54" rx="42" ry="34" fill="#14141b" stroke="#e4e4e7" strokeWidth="2.6" />
      <path
        d="M33 23 Q24 54 35 85 M50 20 Q46 54 50 88 M67 23 Q76 54 65 85"
        stroke="rgba(255,255,255,0.16)"
        strokeWidth="2.4"
        fill="none"
      />
    </>
  ),
  pine: (
    <>
      <path d="M38 30 L29 9 L45 23 L50 5 L55 23 L71 9 L62 30 Z" fill="#e6192e" />
      <ellipse cx="50" cy="61" rx="29" ry="33" fill="#14141b" stroke="#e4e4e7" strokeWidth="2.6" />
      <path
        d="M30 48 L70 74 M30 74 L70 48"
        stroke="rgba(255,255,255,0.14)"
        strokeWidth="1.8"
      />
    </>
  ),
  apex: (
    <>
      <polygon points="50,8 88,50 50,92 12,50" fill="#1a090d" stroke="#e6192e" strokeWidth="3" />
      <polygon
        points="50,22 74,50 50,78 26,50"
        fill="none"
        stroke="rgba(255,255,255,0.28)"
        strokeWidth="1.5"
      />
    </>
  ),
};

const TARGET_SVG_STRINGS: Record<string, string> = {
  citrus: `<circle cx="50" cy="54" r="37" fill="#14141b" stroke="#e4e4e7" stroke-width="2.6"/><circle cx="50" cy="54" r="29" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="1.5" stroke-dasharray="6 5"/><path d="M50 17 C56 6 69 6 73 10 C67 18 58 20 50 17 Z" fill="#e6192e"/>`,
  apple: `<path d="M50 28 C36 15 12 24 14 55 C16 82 35 93 50 87 C65 93 84 82 86 55 C88 24 64 15 50 28 Z" fill="#14141b" stroke="#e4e4e7" stroke-width="2.6"/><path d="M50 28 Q52 14 58 8" stroke="#a1a1aa" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M55 16 C63 8 74 9 76 12 C72 18 63 20 55 16 Z" fill="#e6192e"/>`,
  melon: `<ellipse cx="50" cy="54" rx="42" ry="34" fill="#14141b" stroke="#e4e4e7" stroke-width="2.6"/><path d="M33 23 Q24 54 35 85 M50 20 Q46 54 50 88 M67 23 Q76 54 65 85" stroke="rgba(255,255,255,0.16)" stroke-width="2.4" fill="none"/>`,
  pine: `<path d="M38 30 L29 9 L45 23 L50 5 L55 23 L71 9 L62 30 Z" fill="#e6192e"/><ellipse cx="50" cy="61" rx="29" ry="33" fill="#14141b" stroke="#e4e4e7" stroke-width="2.6"/><path d="M30 48 L70 74 M30 74 L70 48" stroke="rgba(255,255,255,0.14)" stroke-width="1.8"/>`,
  apex: `<polygon points="50,8 88,50 50,92 12,50" fill="#1a090d" stroke="#e6192e" stroke-width="3"/><polygon points="50,22 74,50 50,78 26,50" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1.5"/>`,
};

const NOTE_FREQS = [
  261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25,
  783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0, 2093.0,
];

const SLASH_SCALE = [659.25, 783.99, 880.0, 987.77, 1174.66, 1318.51];

const NINJA_ARC_SLOWDOWN = 1.4;
const NINJA_SPAWN_SLOWDOWN = 1.1;

function useTripleThreatAudio(muted: boolean) {
  const ctxRef = useRef<AudioContext | null>(null);

  const getCtx = useCallback((): AudioContext | null => {
    if (muted) return null;
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      if (!ctxRef.current) ctxRef.current = new AC();
      if (ctxRef.current.state === 'suspended') {
        void ctxRef.current.resume();
      }
      return ctxRef.current;
    } catch {
      return null;
    }
  }, [muted]);

  const tone = useCallback(
    (freq: number, dur: number, type: OscillatorType = 'triangle', vol = 0.08, delay = 0) => {
      const ctx = getCtx();
      if (!ctx) return;
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(vol, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur);
    },
    [getCtx]
  );

  return useMemo(
    () => ({
      click: () => tone(880, 0.04, 'sine', 0.05),
      light: (isGo: boolean) => {
        if (isGo) {
          tone(523.25, 0.18, 'triangle', 0.08, 0);
          tone(783.99, 0.2, 'triangle', 0.07, 0.01);
          tone(1046.5, 0.24, 'triangle', 0.07, 0.02);
        } else {
          tone(196, 0.09, 'triangle', 0.08);
        }
      },
      tile: (idx: number) => tone(NOTE_FREQS[idx % NOTE_FREQS.length], 0.14, 'triangle', 0.09),
      ok: () => {
        tone(659.25, 0.08, 'triangle', 0.08, 0);
        tone(987.77, 0.15, 'triangle', 0.08, 0.07);
      },
      err: () => {
        tone(146.83, 0.11, 'sawtooth', 0.08, 0);
        tone(110, 0.18, 'sawtooth', 0.08, 0.07);
      },
      slash: (combo: number) => {
        const f = SLASH_SCALE[Math.min(combo, SLASH_SCALE.length - 1)];
        tone(f, 0.1, 'triangle', 0.09);
      },
      tick: () => tone(1046.5, 0.035, 'sine', 0.05),
      finish: () => {
        [523.25, 783.99, 987.77, 1046.5].forEach((f, idx) =>
          tone(f, idx === 3 ? 0.35 : 0.12, 'triangle', 0.08, idx * 0.08)
        );
      },
    }),
    [tone]
  );
}

function renderRebusGraphic(id: string) {
  switch (id) {
    case 'rb_box':
      return (
        <div className="tt-rebus-box-row">
          <span className="tt-rebus-box-word">THINK</span>
          <div className="tt-rebus-box-frame" />
        </div>
      );
    case 'rb_moon':
      return (
        <div className="tt-rebus-stk">
          <span style={{ fontSize: '0.74em', letterSpacing: '3px' }}>ONCE IN A</span>
          <span style={{ color: '#1558d6', fontSize: '1.36em', letterSpacing: '5px' }}>MOON</span>
        </div>
      );
    case 'rb_stand':
      return (
        <div className="tt-rebus-stk">
          <span style={{ letterSpacing: '4px' }}>STAND</span>
          <span style={{ fontSize: '1.12em', color: '#e6192e' }}>I</span>
        </div>
      );
    case 'rb_mind':
      return (
        <div className="tt-rebus-stk">
          <span style={{ letterSpacing: '4px' }}>MIND</span>
          <span style={{ letterSpacing: '3px', color: '#52525b' }}>MATTER</span>
        </div>
      );
    case 'rb_read':
      return (
        <div className="tt-rebus-stk">
          <div className="tt-rebus-ln" />
          <span style={{ letterSpacing: '5px' }}>READING</span>
          <div className="tt-rebus-ln" />
        </div>
      );
    case 'rb_heels':
      return (
        <div className="tt-rebus-stk">
          <span style={{ letterSpacing: '5px' }}>HEAD</span>
          <div className="tt-rebus-ln" style={{ width: 'min(260px, 50vw)', height: '4px' }} />
          <span style={{ letterSpacing: '5px', color: '#52525b' }}>HEELS</span>
        </div>
      );
    case 'rb_split':
      return (
        <div className="tt-rebus-stk">
          <div style={{ display: 'flex', alignItems: 'center', gap: '24px' }}>
            <span style={{ letterSpacing: '4px' }}>BAN</span>
            <span style={{ width: '4px', height: '1.3em', background: '#e6192e' }} />
            <span style={{ letterSpacing: '4px' }}>ANA</span>
          </div>
        </div>
      );
    case 'rb_cycle':
      return (
        <div className="tt-rebus-stk" style={{ gap: '6px', fontSize: 'clamp(22px, 4.2vw, 38px)' }}>
          <span style={{ letterSpacing: '5px' }}>CYCLE</span>
          <span style={{ letterSpacing: '5px', color: '#e6192e' }}>CYCLE</span>
          <span style={{ letterSpacing: '5px' }}>CYCLE</span>
        </div>
      );
    default:
      return (
        <div className="tt-rebus-stk">
          <span>{id.toUpperCase()}</span>
        </div>
      );
  }
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
}

interface ActiveNinjaTarget {
  el: HTMLDivElement;
  mEl: HTMLSpanElement;
  uEl: HTMLSpanElement;
  word: string;
  type: string;
  isBonus: boolean;
  t0: number;
  T: number;
  g: number;
  v: number;
  x0: number;
  vx: number;
  r0: number;
  w: number;
  x: number;
  y: number;
  r: number;
  size: number;
}

const STAGE_SPECS = [
  {
    n: '01',
    title: 'MEMORY MATRIX',
    d: 'Circuit nodes illuminate in strict order. Memorize the visual and audio sequence, then replicate it without error. Grid expands from 3x3 to 4x4 in Round 3.',
    specs: [
      ['ROUNDS', '05'],
      ['LIVES', '03'],
      ['FLAWLESS BONUS', '+50 PTS'],
    ],
  },
  {
    n: '02',
    title: 'PHRASE HUNTER',
    d: 'Decode five visual rebus transmissions. Position, typography, scale, and arrangement encode each hidden phrase. Faster solves award higher velocity bonuses.',
    specs: [
      ['PUZZLES', '05'],
      ['TIME LIMIT', '30s EACH'],
      ['HINT PENALTY', '-15 PTS'],
    ],
  },
  {
    n: '03',
    title: 'WORD NINJA',
    d: 'High-speed targets launch across the full-screen arena. Type each word cleanly to lock-on and sever it. Chain slashes for streak multipliers. Five drops terminate the run.',
    specs: [
      ['DURATION', '60 SECONDS'],
      ['DROP PENALTY', '-50 PTS'],
      ['MAX DROPS', '05'],
    ],
  },
] as const;

const TRIPLE_STAGE_DURATION_SEC = 300;

export const StageTripleThreat: React.FC<StageTripleThreatProps> = ({
  puzzle,
  team,
  rivals,
  clockFormatted,
  sharedSecondsLeft,
  starLapRemainingSec = 0,
  locked = false,
  muted = false,
  onToggleMute,
  hasShield = false,
  onOpenGlitchModal,
  submitting,
  onSubmit,
}) => {
  const sfx = useTripleThreatAudio(muted);
  const rebusList = useMemo<RebusPuzzleDef[]>(
    () => resolveRebusSequence(puzzle?.public_payload),
    [puzzle?.public_payload]
  );
  const maxRacePts = puzzle?.max_points ?? 75;
  const livery = getLivery(team.livery_index);

  // Shell & FX state
  const shellRef = useRef<HTMLDivElement>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement>(null);
  const sparksRef = useRef<Spark[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [phase, setPhase] = useState<TripleThreatStagePhase>('briefing');
  const [railStep, setRailStep] = useState<number>(0);
  const [rawScores, setRawScores] = useState<[number, number, number]>([0, 0, 0]);
  const [localSecondsLeft, setStageSecondsLeft] = useState(TRIPLE_STAGE_DURATION_SEC);
  const stageSecondsLeft = sharedSecondsLeft ?? localSecondsLeft;
  const [scoreBump, setScoreBump] = useState(false);
  const [submitErr, setSubmitErr] = useState<string | null>(null);

  // Gantry state
  const [gantryTarget, setGantryTarget] = useState<0 | 1 | 2>(0);
  const [gantryStep, setGantryStep] = useState<'standby' | 'r1' | 'r2' | 'r3' | 'go'>('standby');

  // Stage 1 (Memory Matrix)
  const [l1Round, setL1Round] = useState(1);
  const [l1Lives, setL1Lives] = useState(3);
  const [l1Seq, setL1Seq] = useState<number[]>([]);
  const [l1Input, setL1Input] = useState<number[]>([]);
  const [l1Busy, setL1Busy] = useState(true);
  const [l1Status, setL1Status] = useState<{ text: string; tone: '' | 'go' | 'err' }>({
    text: 'INITIALIZING SEQUENCE',
    tone: '',
  });
  const [l1DotCount, setL1DotCount] = useState(0);
  const [l1DotMode, setL1DotMode] = useState<'watch' | 'play'>('watch');
  const [l1TileFlash, setL1TileFlash] = useState<{ idx: number; kind: 'lit' | 'ok' | 'err' } | null>(null);
  const [l1Shake, setL1Shake] = useState(false);
  const l1RoundLivesRef = useRef<number[]>([]);
  const l1BoardRef = useRef<HTMLDivElement>(null);

  // Stage 2 (Phrase Hunter)
  const [l2Index, setL2Index] = useState(0);
  const [l2TimeLeft, setL2TimeLeft] = useState(30);
  const [l2HintUsed, setL2HintUsed] = useState(false);
  const [l2Solved, setL2Solved] = useState(false);
  const [l2SolvedCount, setL2SolvedCount] = useState(0);
  const [l2AnswerText, setL2AnswerText] = useState('');
  const [l2Msg, setL2Msg] = useState<{ text: string; color: string }>({ text: '', color: '' });
  const [l2Shake, setL2Shake] = useState(false);
  const l2AnswersRef = useRef<TripleThreatL2Answer[]>([]);
  const l2InputRef = useRef<HTMLInputElement>(null);
  const l2CardRef = useRef<HTMLDivElement>(null);
  const l2LastBeepRef = useRef(30);

  // Stage 3 (Word Ninja)
  const l3ShellRef = useRef<HTMLElement>(null);
  const l3ArenaRef = useRef<HTMLDivElement>(null);
  const l3InputRef = useRef<HTMLInputElement>(null);
  const l3EventsRef = useRef<TripleThreatL3Event[]>([]);
  const [l3Hud, setL3Hud] = useState({
    score: 0,
    sec: 60,
    drops: 0,
    combo: 0,
    slashed: 0,
    maxCombo: 0,
    over: false,
    missFlash: false,
    banner: '' as '' | 'terminated' | 'finished',
  });
  const [l3Typed, setL3Typed] = useState('');

  // Final podium animated display
  const [finalCountDisplay, setFinalCountDisplay] = useState(0);
  const [failReason, setFailReason] = useState<string | null>(null);

  const runEpochRef = useRef(0);
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  }, []);

  const scheduleLater = useCallback((fn: () => void, ms: number) => {
    const epoch = runEpochRef.current;
    const id = window.setTimeout(() => {
      if (runEpochRef.current === epoch) fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const burstSparks = useCallback((x?: number, y?: number, count = 22) => {
    const cols = ['#ffffff', '#e6192e', '#a1a1aa'];
    const shell = shellRef.current;
    const rect = shell?.getBoundingClientRect();
    const cx = x ?? (rect ? rect.width / 2 : window.innerWidth / 2);
    const cy = y ?? (rect ? rect.height / 2 : window.innerHeight / 2);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 6.5;
      sparksRef.current.push({
        x: cx,
        y: cy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 1.5,
        color: cols[i % cols.length],
        life: 1,
      });
    }
  }, []);

  // Spark particle loop
  useEffect(() => {
    const canvas = fxCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const shell = shellRef.current;
      const w = shell?.clientWidth ?? window.innerWidth;
      const h = shell?.clientHeight ?? window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    let raf = 0;
    const tick = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      const list = sparksRef.current;
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.16;
        p.vx *= 0.97;
        p.life -= 0.024;
        if (p.life <= 0) {
          list.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = p.life;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 2.2, p.y - p.vy * 2.2);
        ctx.stroke();
        ctx.restore();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      runEpochRef.current++;
      clearTimers();
    };
  }, [clearTimers]);

  // Fullscreen toggle
  const toggleFullscreen = useCallback(() => {
    sfx.click();
    try {
      if (!document.fullscreenElement) {
        void document.documentElement.requestFullscreen();
      } else {
        void document.exitFullscreen();
      }
    } catch {
      // ignore if unsupported
    }
  }, [sfx]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const addStageScore = useCallback((idx: 0 | 1 | 2, delta: number) => {
    setRawScores((prev) => {
      const next: [number, number, number] = [...prev] as [number, number, number];
      next[idx] = Math.max(0, next[idx] + delta);
      return next;
    });
    setScoreBump(true);
    window.setTimeout(() => setScoreBump(false), 200);
  }, []);

  const rawTotal = rawScores[0] + rawScores[1] + rawScores[2];

  // =========================================================================
  // RESET & GANTRY LAUNCHER
  // =========================================================================
  const startL1Round = useCallback(
    (roundNum: number, initialLives?: number) => {
      const n = roundNum <= 2 ? 3 : 4;
      const len = roundNum + 2;
      const nextSeq: number[] = [];
      for (let i = 0; i < len; i++) {
        let pick: number;
        do {
          pick = Math.floor(Math.random() * n * n);
        } while (i > 0 && pick === nextSeq[i - 1]);
        nextSeq.push(pick);
      }

      setL1Round(roundNum);
      if (initialLives !== undefined) setL1Lives(initialLives);
      setL1Seq(nextSeq);
      setL1Input([]);
      setL1Busy(true);
      setL1Status({ text: 'OBSERVE SEQUENCE', tone: '' });
      setL1DotCount(0);
      setL1DotMode('watch');

      const onMs = Math.max(340, 490 - (roundNum - 1) * 28);
      const gapMs = Math.max(150, 200 - (roundNum - 1) * 10);

      let stepIdx = 0;
      const playStep = () => {
        if (stepIdx >= nextSeq.length) {
          scheduleLater(() => {
            setL1Busy(false);
            setL1Status({ text: 'INPUT SEQUENCE', tone: 'go' });
            setL1DotCount(0);
            setL1DotMode('play');
          }, 240);
          return;
        }
        const tile = nextSeq[stepIdx];
        setL1TileFlash({ idx: tile, kind: 'lit' });
        sfx.tile(tile);
        setL1DotCount(stepIdx + 1);
        scheduleLater(() => {
          setL1TileFlash(null);
          stepIdx++;
          scheduleLater(playStep, gapMs);
        }, onMs);
      };

      scheduleLater(playStep, 500);
    },
    [scheduleLater, sfx]
  );

  const launchGantry = useCallback(
    (stageIdx: 0 | 1 | 2) => {
      clearTimers();
      runEpochRef.current++;
      setGantryTarget(stageIdx);
      setRailStep(stageIdx);
      setGantryStep('standby');
      setPhase('gantry');

      scheduleLater(() => {
        setGantryStep('r1');
        sfx.light(false);
      }, 120);
      scheduleLater(() => {
        setGantryStep('r2');
        sfx.light(false);
      }, 420);
      scheduleLater(() => {
        setGantryStep('r3');
      }, 720);
      scheduleLater(() => {
        setGantryStep('go');
        sfx.light(true);
      }, 1020);
      scheduleLater(() => {
        if (stageIdx === 0) {
          setPhase('l1');
          l1RoundLivesRef.current = [];
          startL1Round(1, 3);
        } else if (stageIdx === 1) {
          setPhase('l2');
          setL2Index(0);
          setL2TimeLeft(30);
          setL2HintUsed(false);
          setL2Solved(false);
          setL2SolvedCount(0);
          setL2AnswerText('');
          setL2Msg({ text: '', color: '' });
          l2AnswersRef.current = [];
          l2LastBeepRef.current = 30;
        } else {
          setPhase('l3');
          l3EventsRef.current = [];
          setL3Typed('');
          setL3Hud({
            score: 0,
            sec: 60,
            drops: 0,
            combo: 0,
            slashed: 0,
            maxCombo: 0,
            over: false,
            missFlash: false,
            banner: '',
          });
        }
      }, 1340);
    },
    [clearTimers, scheduleLater, sfx, startL1Round]
  );

  const retryWithinWindow = useCallback(
    (resetClock: boolean) => {
      clearTimers();
      runEpochRef.current++;
      setRawScores([0, 0, 0]);
      if (resetClock) {
        setStageSecondsLeft(TRIPLE_STAGE_DURATION_SEC);
      }
      setRailStep(0);
      setFailReason(null);
      setSubmitErr(null);
      l1RoundLivesRef.current = [];
      l2AnswersRef.current = [];
      l3EventsRef.current = [];
      if (resetClock) {
        setPhase('briefing');
      } else {
        launchGantry(0);
      }
    },
    [clearTimers, launchGantry]
  );

  // Enforce strict 5-minute overall Easy-stage countdown (never pauses on retry)
  useEffect(() => {
    if (sharedSecondsLeft !== undefined || phase === 'briefing' || phase === 'final' || locked) return;
    const iv = window.setInterval(() => {
      setStageSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(iv);
  }, [locked, phase, sharedSecondsLeft]);

  useEffect(() => {
    if (stageSecondsLeft > 0) return;
    if (phase === 'briefing' || phase === 'final') return;
    clearTimers();
    runEpochRef.current++;
    setRailStep(3);
    setFailReason('5:00 stage timer expired');
    setPhase(l1RoundLivesRef.current.length >= 5 ? 'final' : 'terminated');
  }, [clearTimers, phase, stageSecondsLeft]);

  // =========================================================================
  // STAGE 01: MEMORY MATRIX INTERACTION
  // =========================================================================
  const replayL1Sequence = useCallback(
    (seqToPlay: number[], roundNum: number) => {
      setL1Busy(true);
      setL1Input([]);
      setL1Status({ text: 'OBSERVE SEQUENCE', tone: '' });
      setL1DotCount(0);
      setL1DotMode('watch');

      const onMs = Math.max(340, 490 - (roundNum - 1) * 28);
      const gapMs = Math.max(150, 200 - (roundNum - 1) * 10);
      let k = 0;

      const step = () => {
        if (k >= seqToPlay.length) {
          scheduleLater(() => {
            setL1Busy(false);
            setL1Status({ text: 'INPUT SEQUENCE', tone: 'go' });
            setL1DotCount(0);
            setL1DotMode('play');
          }, 240);
          return;
        }
        const tile = seqToPlay[k];
        setL1TileFlash({ idx: tile, kind: 'lit' });
        sfx.tile(tile);
        setL1DotCount(k + 1);
        scheduleLater(() => {
          setL1TileFlash(null);
          k++;
          scheduleLater(step, gapMs);
        }, onMs);
      };
      scheduleLater(step, 420);
    },
    [scheduleLater, sfx]
  );

  const handleTileClick = useCallback(
    (tileIdx: number) => {
      if (locked || phase !== 'l1' || l1Busy) return;
      const nextInp = [...l1Input, tileIdx];
      const pos = nextInp.length - 1;

      if (tileIdx !== l1Seq[pos]) {
        const nextLives = l1Lives - 1;
        setL1Lives(nextLives);
        setL1Busy(true);
        setL1TileFlash({ idx: tileIdx, kind: 'err' });
        setL1Shake(true);
        sfx.err();
        scheduleLater(() => setL1TileFlash(null), 340);
        scheduleLater(() => setL1Shake(false), 320);

        if (nextLives <= 0) {
          setL1Status({ text: 'SYSTEM LOCKOUT // OUT OF LIVES', tone: 'err' });
          setFailReason('Eliminated in Stage 01: Out of Lives');
          if (clockFormatted !== 'Practice') {
            void onSubmit({
              triple_run: { l1_round_lives: [], l2_answers: [], l3_events: [] },
            });
          }
          scheduleLater(() => {
            setRailStep(3);
            setPhase('terminated');
          }, 1050);
          return;
        }

        setL1Status({ text: 'SEQUENCE ERROR // REPLAYING', tone: 'err' });
        scheduleLater(() => replayL1Sequence(l1Seq, l1Round), 960);
        return;
      }

      setL1Input(nextInp);
      setL1TileFlash({ idx: tileIdx, kind: 'ok' });
      sfx.tile(tileIdx);
      setL1DotCount(nextInp.length);
      scheduleLater(() => setL1TileFlash(null), 170);

      if (nextInp.length === l1Seq.length) {
        setL1Busy(true);
        const pts = l1Seq.length * 100 + (l1Lives === 3 ? 50 : 0);
        l1RoundLivesRef.current = [...l1RoundLivesRef.current, l1Lives];
        addStageScore(0, pts);
        sfx.ok();

        const shellRect = shellRef.current?.getBoundingClientRect();
        const boardRect = l1BoardRef.current?.getBoundingClientRect();
        if (boardRect && shellRect) {
          burstSparks(
            boardRect.left - shellRect.left + boardRect.width / 2,
            boardRect.top - shellRect.top + boardRect.height / 2,
            20
          );
        } else {
          burstSparks(undefined, undefined, 20);
        }

        if (l1Round >= 5) {
          setL1Status({ text: `STAGE 01 CLEARED // +${pts} PTS`, tone: 'go' });
          scheduleLater(() => {
            setRailStep(1);
            setPhase('intro_2');
          }, 1180);
          return;
        }

        const nextRound = l1Round + 1;
        setL1Status({ text: `ROUND CLEARED // +${pts} PTS`, tone: 'go' });
        scheduleLater(() => startL1Round(nextRound), 940);
      }
    },
    [
      addStageScore,
      burstSparks,
      l1Busy,
      l1Input,
      l1Lives,
      l1Round,
      l1Seq,
      locked,
      phase,
      replayL1Sequence,
      scheduleLater,
      sfx,
      startL1Round,
    ]
  );

  // =========================================================================
  // STAGE 02: PHRASE HUNTER TIMER & VERIFICATION
  // =========================================================================
  const currentRebus = rebusList[l2Index] ?? rebusList[0];

  useEffect(() => {
    if (phase !== 'l2') return;
    window.setTimeout(() => l2InputRef.current?.focus(), 60);
  }, [phase, l2Index]);

  useEffect(() => {
    if (phase !== 'l2' || l2Solved || locked) return;
    const iv = window.setInterval(() => {
      setL2TimeLeft((prev) => {
        const next = Math.max(0, Number((prev - 0.1).toFixed(2)));
        const sec = Math.ceil(next);
        if (sec !== l2LastBeepRef.current) {
          l2LastBeepRef.current = sec;
          if (sec <= 5 && sec > 0) sfx.tick();
        }
        return next;
      });
    }, 100);
    return () => window.clearInterval(iv);
  }, [locked, l2Solved, phase, sfx]);

  // Timeout watcher for Phrase Hunter
  useEffect(() => {
    if (phase !== 'l2' || l2Solved || l2TimeLeft > 0) return;
    setL2Solved(true);
    sfx.err();
    l2AnswersRef.current = [
      ...l2AnswersRef.current,
      { id: currentRebus.id, answer: '', time_left: 0, hint_used: l2HintUsed },
    ];
    setL2Msg({
      text: `TIMEOUT // ${currentRebus.answers[0].toUpperCase()}`,
      color: 'var(--tt-red)',
    });
    scheduleLater(() => {
      if (l2Index + 1 >= rebusList.length) {
        setRailStep(2);
        setPhase('intro_3');
      } else {
        setL2Index((idx) => idx + 1);
        setL2TimeLeft(30);
        setL2HintUsed(false);
        setL2Solved(false);
        setL2AnswerText('');
        setL2Msg({ text: '', color: '' });
        l2LastBeepRef.current = 30;
      }
    }, 1850);
  }, [currentRebus, l2HintUsed, l2Index, l2Solved, l2TimeLeft, phase, rebusList.length, scheduleLater, sfx]);

  const checkL2Answer = useCallback(
    (candidate: string, manual: boolean) => {
      if (phase !== 'l2' || l2Solved || locked) return;
      const norm = normalizeRebusPhrase(candidate);
      const isMatch = currentRebus.answers.some((a) => normalizeRebusPhrase(a) === norm);
      if (isMatch) {
        setL2Solved(true);
        const pts = Math.max(60, 100 + Math.ceil(l2TimeLeft) * 5 - (l2HintUsed ? 15 : 0));
        l2AnswersRef.current = [
          ...l2AnswersRef.current,
          { id: currentRebus.id, answer: candidate, time_left: l2TimeLeft, hint_used: l2HintUsed },
        ];
        addStageScore(1, pts);
        setL2SolvedCount((c) => c + 1);
        sfx.ok();

        const shellRect = shellRef.current?.getBoundingClientRect();
        const cardRect = l2CardRef.current?.getBoundingClientRect();
        if (cardRect && shellRect) {
          burstSparks(
            cardRect.left - shellRect.left + cardRect.width / 2,
            cardRect.top - shellRect.top + cardRect.height / 2,
            22
          );
        }

        setL2Msg({ text: `VERIFIED // +${pts} PTS`, color: 'var(--tt-white)' });
        scheduleLater(() => {
          if (l2Index + 1 >= rebusList.length) {
            setRailStep(2);
            setPhase('intro_3');
          } else {
            setL2Index((idx) => idx + 1);
            setL2TimeLeft(30);
            setL2HintUsed(false);
            setL2Solved(false);
            setL2AnswerText('');
            setL2Msg({ text: '', color: '' });
            l2LastBeepRef.current = 30;
          }
        }, 1020);
        return;
      }

      if (manual && norm) {
        sfx.err();
        setL2Msg({ text: 'MISMATCH — RETRY', color: 'var(--tt-red)' });
        setL2Shake(true);
        scheduleLater(() => setL2Shake(false), 320);
      }
    },
    [
      addStageScore,
      burstSparks,
      currentRebus,
      l2HintUsed,
      l2Index,
      l2Solved,
      l2TimeLeft,
      locked,
      phase,
      rebusList.length,
      scheduleLater,
      sfx,
    ]
  );

  const handleL2KeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        checkL2Answer(e.currentTarget.value, true);
        return;
      }
      if (e.key !== ' ') return;

      e.preventDefault();
      const input = e.currentTarget;
      const start = input.selectionStart ?? input.value.length;
      const end = input.selectionEnd ?? start;
      const next = `${input.value.slice(0, start)} ${input.value.slice(end)}`;
      setL2AnswerText(next);
      checkL2Answer(next, false);
      requestAnimationFrame(() => {
        if (l2InputRef.current === input) input.setSelectionRange(start + 1, start + 1);
      });
    },
    [checkL2Answer]
  );

  const l2CheckRef = useRef(checkL2Answer);
  useEffect(() => {
    l2CheckRef.current = checkL2Answer;
  }, [checkL2Answer]);

  useEffect(() => {
    if (phase !== 'l2' || l2Solved || locked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== ' ' && e.code !== 'Space') return;
      const input = l2InputRef.current;
      if (!input || document.activeElement === input) return;
      if (document.activeElement instanceof HTMLButtonElement) return;

      e.preventDefault();
      input.focus();
      const next = `${input.value} `;
      setL2AnswerText(next);
      l2CheckRef.current(next, false);
      requestAnimationFrame(() => input.setSelectionRange(next.length, next.length));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [locked, l2Solved, phase]);

  // =========================================================================
  // STAGE 03: WORD NINJA PARABOLIC TYPING ENGINE
  // =========================================================================
  const ninjaStateRef = useRef<{
    active: ActiveNinjaTarget[];
    score: number;
    misses: number;
    combo: number;
    slashed: number;
    maxCombo: number;
    tleft: number;
    acc: number;
    last: number;
    lastSec: number;
    over: boolean;
    spawns: number;
  }>({
    active: [],
    score: 0,
    misses: 0,
    combo: 0,
    slashed: 0,
    maxCombo: 0,
    tleft: 60000,
    acc: 900,
    last: 0,
    lastSec: 60,
    over: false,
    spawns: 0,
  });

  const applyNinjaHighlight = useCallback((typed: string) => {
    const clean = typed.replace(/[^a-zA-Z]/g, '').toUpperCase();
    const list = ninjaStateRef.current.active;
    let exactMatch: ActiveNinjaTarget | null = null;
    for (const f of list) {
      const matchPrefix = Boolean(clean) && f.word.startsWith(clean);
      f.el.classList.toggle('locked', matchPrefix);
      f.mEl.textContent = matchPrefix ? f.word.slice(0, clean.length) : '';
      f.uEl.textContent = matchPrefix ? f.word.slice(clean.length) : f.word;
      if (f.word === clean) exactMatch = f;
    }
    return { clean, exactMatch };
  }, []);

  const slashNinjaTarget = useCallback(
    (f: ActiveNinjaTarget, now: number) => {
      const ns = ninjaStateRef.current;
      const A = l3ArenaRef.current;
      if (!A) return;

      ns.combo++;
      ns.slashed++;
      if (ns.combo > ns.maxCombo) ns.maxCombo = ns.combo;

      const mult = ns.combo >= 8 ? 3 : ns.combo >= 4 ? 2 : 1;
      const elapsed = (now - f.t0) / 1000;
      const spdPts = Math.round(Math.max(0, 1 - elapsed / f.T) * 100);
      const rawPts = Math.round(
        (100 + spdPts) * (f.isBonus ? 1.5 : 1) * (mult === 1 ? 1 : mult === 2 ? 1.25 : 1.5)
      );
      ns.score += rawPts;

      l3EventsRef.current.push({
        t: 'slash',
        word: f.word,
        speed_pts: spdPts,
        bonus: f.isBonus,
      });

      addStageScore(2, rawPts);
      sfx.slash(ns.combo);

      const cx = f.x + f.size / 2;
      const cy = f.y + f.size / 2;

      const sl = document.createElement('div');
      sl.className = 'tt-slash-line';
      sl.style.left = `${cx}px`;
      sl.style.top = `${cy}px`;
      A.appendChild(sl);
      window.setTimeout(() => sl.remove(), 320);

      const shellRect = shellRef.current?.getBoundingClientRect();
      const arenaRect = A.getBoundingClientRect();
      if (shellRect) {
        burstSparks(
          arenaRect.left - shellRect.left + cx,
          arenaRect.top - shellRect.top + cy,
          f.isBonus ? 22 : 12
        );
      }

      const popEl = document.createElement('div');
      popEl.className = 'tt-score-pop';
      const W = A.clientWidth;
      popEl.style.left = `${Math.max(54, Math.min(W - 54, cx))}px`;
      popEl.style.top = `${Math.max(24, f.y + 8)}px`;
      popEl.textContent = `+${rawPts}${f.isBonus ? ' APEX' : ''}`;
      A.appendChild(popEl);
      window.setTimeout(() => popEl.remove(), 800);

      // Split target halves drop effect
      for (let s = 0; s < 2; s++) {
        const half = document.createElement('div');
        half.className = 'tt-target tt-target-half';
        half.innerHTML = `<div class="tt-target-inner"><svg viewBox="0 0 100 100">${TARGET_SVG_STRINGS[f.type]}</svg></div>`;
        const inner = half.firstChild as HTMLElement;
        inner.style.clipPath = s ? 'inset(0 0 0 50%)' : 'inset(0 50% 0 0)';
        half.style.transform = `translate3d(${f.x}px,${f.y}px,0) rotate(${f.r}deg)`;
        A.appendChild(half);
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            const dir = s ? 1 : -1;
            half.style.transform = `translate3d(${f.x + dir * 70}px,${f.y + 150}px,0) rotate(${f.r + dir * 45}deg)`;
            half.style.opacity = '0';
          })
        );
        window.setTimeout(() => half.remove(), 640);
      }

      f.el.remove();
      const idx = ns.active.indexOf(f);
      if (idx !== -1) ns.active.splice(idx, 1);

      setL3Hud((prev) => ({
        ...prev,
        score: ns.score,
        combo: ns.combo,
        slashed: ns.slashed,
        maxCombo: ns.maxCombo,
      }));
    },
    [addStageScore, burstSparks, sfx]
  );

  const handleNinjaType = useCallback(
    (nextVal: string) => {
      if (phase !== 'l3' || ninjaStateRef.current.over || locked) return;
      const { clean, exactMatch } = applyNinjaHighlight(nextVal);
      if (exactMatch) {
        slashNinjaTarget(exactMatch, performance.now());
        setL3Typed('');
        applyNinjaHighlight('');
      } else {
        setL3Typed(clean);
      }
    },
    [applyNinjaHighlight, locked, phase, slashNinjaTarget]
  );

  useEffect(() => {
    if (phase !== 'l3') return;
    const A = l3ArenaRef.current;
    if (!A) return;

    // Reset arena DOM
    A.querySelectorAll('.tt-target, .tt-slash-line, .tt-score-pop').forEach((n) => n.remove());
    const ns = ninjaStateRef.current;
    ns.active = [];
    ns.score = 0;
    ns.misses = 0;
    ns.combo = 0;
    ns.slashed = 0;
    ns.maxCombo = 0;
    ns.tleft = 60000;
    ns.acc = 900;
    ns.last = performance.now();
    ns.lastSec = 60;
    ns.over = false;
    ns.spawns = 0;

    window.setTimeout(() => l3InputRef.current?.focus(), 60);

    const onGlobalKey = (e: KeyboardEvent) => {
      if (ns.over || locked || document.activeElement === l3InputRef.current) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[a-zA-Z]$/.test(e.key)) {
        l3InputRef.current?.focus();
        const combined = (l3InputRef.current?.value ?? '') + e.key;
        handleNinjaType(combined);
        e.preventDefault();
      } else if (e.key === 'Backspace') {
        l3InputRef.current?.focus();
        const sliced = (l3InputRef.current?.value ?? '').slice(0, -1);
        handleNinjaType(sliced);
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onGlobalKey);

    const pickWord = () => {
      let w = '';
      let tries = 0;
      do {
        w = WORD_NINJA_POOL[Math.floor(Math.random() * WORD_NINJA_POOL.length)];
        tries++;
      } while (tries < 50 && ns.active.some((f) => f.word === w || f.word[0] === w[0]));
      return w;
    };

    const spawnTarget = (now: number) => {
      const W = A.clientWidth;
      const H = A.clientHeight;
      if (W < 60 || H < 80) return;

      ns.spawns++;
      const baseTypes = ['citrus', 'apple', 'melon', 'pine'];
      const isBonus = ns.spawns % 7 === 0;
      const type = isBonus ? 'apex' : baseTypes[Math.floor(Math.random() * baseTypes.length)];
      const word = pickWord();
      const size = W < 560 ? 104 : 122;

      const prog = (60000 - ns.tleft) / 60000;
      const T = Math.max(3.2, 4.8 - prog * 1.4) * NINJA_ARC_SLOWDOWN;
      const peak = (0.7 + Math.random() * 0.15) * H;
      const g = (8 * peak) / (T * T);
      const v = (g * T) / 2;
      const x0 = W * 0.08 + Math.random() * Math.max(W * 0.1, W - size - W * 0.16);
      const xe = Math.min(
        W - size - 16,
        Math.max(16, x0 + (-0.22 + Math.random() * 0.44) * W)
      );

      const el = document.createElement('div');
      el.className = 'tt-target' + (isBonus ? ' bonus' : '');
      el.innerHTML = `
        <div class="tt-target-lock"></div>
        <div class="tt-target-inner">
          <svg viewBox="0 0 100 100">${TARGET_SVG_STRINGS[type]}</svg>
          <div class="tt-target-word"><span class="m"></span><span class="u">${word}</span></div>
        </div>
      `;
      A.appendChild(el);

      const tObj: ActiveNinjaTarget = {
        el,
        mEl: el.querySelector('.m') as HTMLSpanElement,
        uEl: el.querySelector('.u') as HTMLSpanElement,
        word,
        type,
        isBonus,
        t0: now,
        T,
        g,
        v,
        x0,
        vx: (xe - x0) / T,
        r0: -10 + Math.random() * 20,
        w: -12 + Math.random() * 24,
        x: x0,
        y: H,
        r: 0,
        size,
      };
      ns.active.push(tObj);
      applyNinjaHighlight(l3InputRef.current?.value ?? '');
    };

    const missTarget = (f: ActiveNinjaTarget) => {
      const H = A.clientHeight;
      const W = A.clientWidth;
      ns.misses++;
      ns.combo = 0;
      ns.score = Math.max(0, ns.score - 50);
      l3EventsRef.current.push({ t: 'drop' });
      setRawScores((prev) => [prev[0], prev[1], ns.score]);
      sfx.err();

      const popEl = document.createElement('div');
      popEl.className = 'tt-score-pop neg';
      popEl.style.left = `${Math.max(54, Math.min(W - 54, f.x + f.size / 2))}px`;
      popEl.style.top = `${Math.max(24, H - 40)}px`;
      popEl.textContent = '-50 DROP';
      A.appendChild(popEl);
      window.setTimeout(() => popEl.remove(), 800);

      f.el.remove();
      const idx = ns.active.indexOf(f);
      if (idx !== -1) ns.active.splice(idx, 1);

      setL3Hud((prev) => ({
        ...prev,
        score: ns.score,
        drops: ns.misses,
        combo: 0,
        missFlash: true,
      }));
      window.setTimeout(() => setL3Hud((prev) => ({ ...prev, missFlash: false })), 260);
    };

    let raf = 0;
    const frame = (now: number) => {
      if (ns.over) return;
      if (locked) {
        ns.last = now;
        raf = requestAnimationFrame(frame);
        return;
      }

      const dt = Math.min(now - ns.last, 60);
      ns.last = now;
      ns.tleft = Math.max(0, ns.tleft - dt);
      ns.acc += dt;

      const prog = (60000 - ns.tleft) / 60000;
      const interval = Math.max(920, 1640 - prog * 680) * NINJA_SPAWN_SLOWDOWN;
      if (ns.acc >= interval && ns.active.length < 5) {
        ns.acc = 0;
        spawnTarget(now);
      }

      const H = A.clientHeight;
      for (const f of ns.active.slice()) {
        const t = (now - f.t0) / 1000;
        if (t >= f.T) {
          missTarget(f);
          continue;
        }
        f.x = f.x0 + f.vx * t;
        f.y = H - (f.v * t - 0.5 * f.g * t * t);
        f.r = Math.max(-18, Math.min(18, f.r0 + f.w * t));
        f.el.style.transform = `translate3d(${f.x}px,${f.y}px,0) rotate(${f.r}deg)`;
      }

      const sec = Math.ceil(ns.tleft / 1000);
      if (sec !== ns.lastSec) {
        ns.lastSec = sec;
        if (sec <= 5 && sec > 0) sfx.tick();
        setL3Hud((prev) => ({ ...prev, sec }));
      }

      if (ns.tleft <= 0 || ns.misses >= 5) {
        ns.over = true;
        const term = ns.misses >= 5;
        setL3Hud((prev) => ({
          ...prev,
          over: true,
          score: ns.score,
          drops: ns.misses,
          banner: term ? 'terminated' : 'finished',
        }));
        if (!term) sfx.finish();
        scheduleLater(() => {
          setRailStep(3);
          setFailReason(term ? 'Drop limit exceeded in Stage 03' : null);
          setPhase('final');
        }, 1650);
        return;
      }

      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame((now) => {
      ns.last = now;
      raf = requestAnimationFrame(frame);
    });

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onGlobalKey);
    };
  }, [applyNinjaHighlight, handleNinjaType, locked, phase, scheduleLater, sfx]);

  // Final podium animated raw counter + sparks
  useEffect(() => {
    if (phase !== 'final') return;
    setFinalCountDisplay(0);
    if (!failReason) {
      sfx.finish();
      burstSparks(window.innerWidth * 0.35, window.innerHeight * 0.35, 24);
      burstSparks(window.innerWidth * 0.65, window.innerHeight * 0.35, 24);
    }
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / 800);
      setFinalCountDisplay(Math.round(rawTotal * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [burstSparks, failReason, phase, rawTotal, sfx]);

  // Build submission payload + local projection
  const evaluated = useMemo(() => {
    const payload: TripleThreatRunPayload = {
      l1_round_lives: l1RoundLivesRef.current,
      l2_answers: l2AnswersRef.current,
      l3_events: l3EventsRef.current,
    };
    return evaluateTripleThreatRun(
      payload,
      rebusList.map((r) => r.id),
      maxRacePts
    );
  }, [maxRacePts, phase, rebusList]);

  const handleSubmitRun = useCallback(async () => {
    if (submitting) return;
    setSubmitErr(null);
    soundEngine.playGameCue('lander-finish');
    const payload: TripleThreatRunPayload = {
      l1_round_lives: l1RoundLivesRef.current,
      l2_answers: l2AnswersRef.current,
      l3_events: l3EventsRef.current,
    };
    const res = await onSubmit({ triple_run: payload });
    if (res && !res.ok) {
      setSubmitErr(res.error ?? res.feedback ?? 'Submission could not be verified.');
    }
  }, [onSubmit, submitting]);

  const autoSubmittedRef = useRef(false);

  useEffect(() => {
    if (phase !== 'final') {
      autoSubmittedRef.current = false;
      return;
    }
    if (
      clockFormatted !== 'Practice' &&
      evaluated.points > 0 &&
      !autoSubmittedRef.current &&
      !submitting &&
      !locked
    ) {
      autoSubmittedRef.current = true;
      void handleSubmitRun();
    }
  }, [clockFormatted, evaluated.points, handleSubmitRun, locked, phase, submitting]);

  const standings = useMemo(
    () => buildStageStandings(team, rivals, team.score + (evaluated.points > 0 ? evaluated.points : 0)),
    [evaluated.points, rivals, team]
  );

  // =========================================================================
  // RENDER
  // =========================================================================
  const comboMult = l3Hud.combo >= 8 ? 3 : l3Hud.combo >= 4 ? 2 : 1;

  return (
    <div
      ref={shellRef}
      className={`tt-shell ${starLapRemainingSec > 0 ? 'star-lap-pulse' : ''}`}
    >
      <canvas ref={fxCanvasRef} className="tt-fx-canvas" />

      {/* TOP TELEMETRY BAR (THEME + LIVE WEBSITE HUD) */}
      <header className="tt-topbar">
        <div className="tt-brand-mini">
          <div className="tt-brand-mark">
            CODE <span>HEIST</span>
          </div>
          <div className="tt-brand-meta">VAULT 1 · GAME 5 // TRIPLE THREAT</div>
        </div>

        <div className="tt-top-hud">
          <div className="tt-hud-item">
            <span className="tt-seat-pill">
              <span className="tt-seat-dot" style={{ backgroundColor: livery.primary }} />
              <span className="val">{formatSeatCode(team.seat_no)}</span>
            </span>
            <span className="val hidden sm:inline">{team.team_name}</span>
          </div>
          <div className="tt-hud-item">
            <span className="lbl">STAGE</span>
            <span
              className="val"
              style={{
                color:
                  stageSecondsLeft <= 30
                    ? 'var(--tt-red)'
                    : starLapRemainingSec > 0
                      ? '#fde047'
                      : 'var(--tt-white)',
              }}
            >
              {String(Math.floor(stageSecondsLeft / 60)).padStart(2, '0')}:
              {String(stageSecondsLeft % 60).padStart(2, '0')}
            </span>
          </div>
          {clockFormatted !== 'Practice' && (
            <div className="tt-hud-item hidden lg:flex">
              <span className="lbl">RACE</span>
              <span className="val" style={{ color: starLapRemainingSec > 0 ? '#fde047' : '#a1a1aa' }}>
                {starLapRemainingSec > 0 ? `★ ${clockFormatted}` : clockFormatted}
              </span>
            </div>
          )}
          <div className="tt-hud-item">
            <span className="lbl">RUN</span>
            <span className={`val score-val ${scoreBump ? 'bump' : ''}`}>{rawTotal}</span>
          </div>
          <div className="tt-hud-item hidden md:flex">
            <span className="lbl">RACE</span>
            <span className="val" style={{ color: '#34d399' }}>
              {team.score}
            </span>
          </div>
        </div>

        <div className="tt-top-actions">
          {hasShield && (
            <span className="tt-ctrl-btn accent" title="Vault Shield Active">
              <Shield size={13} />
              <span>SHIELD</span>
            </span>
          )}
          {team.pending_glitch_cards > 0 && onOpenGlitchModal && (
            <button
              type="button"
              onClick={onOpenGlitchModal}
              className="tt-ctrl-btn danger"
              title="Deploy Sabotage Glitch Card"
            >
              <Zap size={13} />
              <span>GLITCH ({team.pending_glitch_cards})</span>
            </button>
          )}
          {onToggleMute && (
            <button
              type="button"
              onClick={onToggleMute}
              className="tt-ctrl-btn"
              title={muted ? 'Unmute Audio' : 'Mute Audio'}
            >
              {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
              <span>{muted ? 'MUTED' : 'AUDIO'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={toggleFullscreen}
            className="tt-ctrl-btn"
            title="Toggle Fullscreen"
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span>{isFullscreen ? 'WINDOW' : 'FULL'}</span>
          </button>
        </div>
      </header>

      {/* MAIN FULL-SCREEN STAGE */}
      <main className="tt-stage">
        {phase === 'briefing' && (
          <section className="tt-screen">
            <div className="tt-home-layout tt-mission-brief">
              <header>
                <p className="tt-mission-context">Vault 1 finale</p>
                <h1>Triple Threat</h1>
              </header>
              <ol className="tt-home-stages">
                <li className="tt-stage-tile">
                  <h2 className="tt-st-name">Memory Matrix</h2>
                  <p className="tt-st-desc">Repeat the sequence of lit nodes.</p>
                </li>
                <li className="tt-stage-tile">
                  <h2 className="tt-st-name">Phrase Hunter</h2>
                  <p className="tt-st-desc">Decode five picture clues.</p>
                </li>
                <li className="tt-stage-tile">
                  <h2 className="tt-st-name">Word Ninja</h2>
                  <p className="tt-st-desc">Type the words before they fall.</p>
                </li>
              </ol>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => {
                    sfx.ok();
                    launchGantry(0);
                  }}
                  className="tt-btn-primary tt-mission-start"
                >
                  Start Memory Matrix
                </button>
              </div>
            </div>
          </section>
        )}

        {(phase === 'intro_2' || phase === 'intro_3') && (
          <section className="tt-screen">
            {(() => {
              const idx = phase === 'intro_2' ? 1 : 2;
              const spec = STAGE_SPECS[idx];
              return (
                <div className="tt-brief-box">
                  <div>
                    <div className="tt-brief-kicker">STAGE {spec.n} OF 03 // BRIEFING</div>
                    <h1 className="tt-brief-title">{spec.title}</h1>
                  </div>
                  <p className="tt-brief-desc">{spec.d}</p>
                  <div className="tt-spec-row">
                    {spec.specs.map(([k, v]) => (
                      <div key={k} className="tt-spec-cell">
                        <span className="k">{k}</span>
                        <span className="v">{v}</span>
                      </div>
                    ))}
                  </div>
                  <div>
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => {
                        sfx.click();
                        launchGantry(idx);
                      }}
                      className="tt-btn-primary"
                    >
                      START STAGE {spec.n}
                    </button>
                  </div>
                </div>
              );
            })()}
          </section>
        )}

        {phase === 'gantry' && (
          <section className="tt-screen">
            <div className="tt-gantry-screen">
              <div className="tt-gantry-bar">
                <div
                  className={`tt-g-lamp ${
                    gantryStep === 'go'
                      ? 'lit-go'
                      : gantryStep === 'r1' || gantryStep === 'r2' || gantryStep === 'r3'
                        ? 'lit-red'
                        : ''
                  }`}
                />
                <div
                  className={`tt-g-lamp ${
                    gantryStep === 'go'
                      ? 'lit-go'
                      : gantryStep === 'r2' || gantryStep === 'r3'
                        ? 'lit-red'
                        : ''
                  }`}
                />
                <div
                  className={`tt-g-lamp ${
                    gantryStep === 'go' ? 'lit-go' : gantryStep === 'r3' ? 'lit-red' : ''
                  }`}
                />
              </div>
              <div className={`tt-gantry-label ${gantryStep === 'go' ? 'go' : ''}`}>
                {gantryStep === 'go'
                  ? 'ENGAGE'
                  : gantryStep === 'r2' || gantryStep === 'r3'
                    ? 'SET'
                    : gantryStep === 'r1'
                      ? 'READY'
                      : `STAGE 0${gantryTarget + 1} STANDBY`}
              </div>
            </div>
          </section>
        )}

        {phase === 'l1' && (
          <section className="tt-screen">
            <div className="tt-l1-wrap">
              <div className="tt-stage-header">
                <div className="tt-sh-left">
                  <span className="tt-sh-tag">STAGE 01</span>
                  <h2 className="tt-sh-title">MEMORY MATRIX</h2>
                </div>
                <div className="tt-sh-metrics">
                  <span>
                    ROUND <b style={{ color: 'var(--tt-white)' }}>{l1Round}</b>/5
                  </span>
                  <span className="tt-life-pips" aria-label={`Lives remaining: ${l1Lives}`}>
                    {[0, 1, 2].map((i) => (
                      <span key={i} className={`tt-life-pip ${i < l1Lives ? '' : 'lost'}`} />
                    ))}
                  </span>
                </div>
              </div>

              <div className="tt-l1-status-bar">
                <div className={`tt-status-txt ${l1Status.tone}`}>{l1Status.text}</div>
                <div className="tt-seq-dots">
                  {l1Seq.map((_, i) => (
                    <div
                      key={i}
                      className={`tt-seq-dot ${
                        i < l1DotCount ? (l1DotMode === 'watch' ? 'watch' : 'hit') : ''
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div
                ref={l1BoardRef}
                className={`tt-matrix-board ${l1Busy || locked ? 'locked' : ''} ${
                  l1Shake ? 'tt-shake' : ''
                }`}
                style={{
                  gridTemplateColumns: `repeat(${l1Round <= 2 ? 3 : 4}, 1fr)`,
                }}
              >
                {Array.from({ length: (l1Round <= 2 ? 3 : 4) ** 2 }, (_, idx) => {
                  const flash = l1TileFlash?.idx === idx ? l1TileFlash.kind : '';
                  return (
                    <button
                      key={idx}
                      type="button"
                      className={`tt-m-tile ${flash}`}
                      aria-label={`Node ${idx + 1}`}
                      onClick={() => handleTileClick(idx)}
                    />
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {phase === 'l2' && currentRebus && (
          <section className="tt-screen">
            <div className="tt-l2-wrap">
              <div className="tt-stage-header">
                <div className="tt-sh-left">
                  <span className="tt-sh-tag">STAGE 02</span>
                  <h2 className="tt-sh-title">PHRASE HUNTER</h2>
                </div>
                <div className="tt-sh-metrics">
                  <span>
                    SIGNAL <b style={{ color: 'var(--tt-white)' }}>0{l2Index + 1}</b>/0
                    {rebusList.length}
                  </span>
                  <span
                    style={{
                      color: l2TimeLeft <= 8 ? 'var(--tt-red)' : 'var(--tt-white)',
                      fontWeight: 800,
                    }}
                  >
                    {Math.ceil(l2TimeLeft)}s
                  </span>
                </div>
              </div>

              <div
                ref={l2CardRef}
                className="tt-rebus-stage"
                data-idx={`0${l2Index + 1} // 0${rebusList.length}`}
              >
                {renderRebusGraphic(currentRebus.id)}
              </div>

              <div className="tt-l2-controls">
                <div className="tt-timer-rail">
                  <i
                    className={l2TimeLeft <= 8 ? 'low' : ''}
                    style={{ width: `${(l2TimeLeft / 30) * 100}%` }}
                  />
                </div>
                <div className="tt-l2-form">
                  <input
                    ref={l2InputRef}
                    className={`tt-field ${l2Shake ? 'tt-shake' : ''}`}
                    placeholder="ENTER DECODED PHRASE"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    disabled={l2Solved || locked}
                    value={l2AnswerText}
                    onChange={(e) => {
                      const val = e.target.value;
                      setL2AnswerText(val);
                      checkL2Answer(val, false);
                    }}
                    onKeyDown={handleL2KeyDown}
                  />
                  <button
                    type="button"
                    className="tt-btn-primary"
                    disabled={l2Solved || locked}
                    onClick={() => checkL2Answer(l2AnswerText, true)}
                  >
                    VERIFY
                  </button>
                  <button
                    type="button"
                    className="tt-btn-secondary"
                    disabled={l2HintUsed || l2Solved || locked}
                    onClick={() => {
                      if (l2HintUsed || l2Solved) return;
                      sfx.click();
                      setL2HintUsed(true);
                      l2InputRef.current?.focus();
                    }}
                  >
                    HINT (-15)
                  </button>
                </div>
                <div className="tt-l2-meta">
                  <span className="tt-l2-hint-txt">{l2HintUsed ? currentRebus.hint : ''}</span>
                  <span className="tt-l2-msg" style={{ color: l2Msg.color }}>
                    {l2Msg.text}
                  </span>
                </div>
              </div>
            </div>
          </section>
        )}

        {phase === 'l3' && (
          <section
            ref={l3ShellRef}
            className={`tt-l3-fullscreen ${l3Hud.missFlash ? 'miss-flash' : ''}`}
          >
            <div className="tt-l3-subbar">
              <div className="tt-sh-left">
                <span className="tt-sh-tag">STAGE 03</span>
                <h2 className="tt-sh-title">WORD NINJA</h2>
              </div>
              <div className="tt-sh-metrics">
                <span>
                  PTS <b style={{ color: 'var(--tt-white)' }}>{l3Hud.score}</b>
                </span>
                <span style={{ color: l3Hud.sec <= 10 ? 'var(--tt-red)' : 'var(--tt-white)' }}>
                  {l3Hud.sec}s
                </span>
                <span style={{ color: 'var(--tt-red)' }}>DROPS {l3Hud.drops}/5</span>
              </div>
            </div>

            <div ref={l3ArenaRef} className="tt-l3-arena">
              <div className={`tt-l3-combo ${l3Hud.combo >= 2 ? 'show' : ''}`}>
                {l3Hud.combo} STREAK // x{comboMult}
              </div>

              {/* Hidden SVG defs sanity icon keep; targets use DOM injection matching original */}
              <svg className="hidden" aria-hidden="true">
                {TARGET_SVGS.apex}
              </svg>

              {l3Hud.banner && (
                <div className="tt-arena-overlay">
                  {l3Hud.banner === 'terminated' ? (
                    <>
                      <h3>RUN TERMINATED</h3>
                      <p>DROP LIMIT EXCEEDED // COMPILING TELEMETRY</p>
                    </>
                  ) : (
                    <>
                      <h3>FINISH LINE</h3>
                      <p>STAGE 03 SCORE // {l3Hud.score} PTS</p>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="tt-l3-dock">
              <input
                ref={l3InputRef}
                className="tt-field"
                placeholder="TYPE TARGET WORD"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                disabled={l3Hud.over || locked}
                value={l3Typed}
                onChange={(e) => handleNinjaType(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === 'Escape') {
                    if (l3Typed) {
                      if (e.key === 'Enter') sfx.err();
                      handleNinjaType('');
                    }
                  }
                }}
              />
            </div>
          </section>
        )}

        {(phase === 'terminated' || phase === 'final') && (
          <section className="tt-screen">
            <div className="tt-final-grid">
              <div className="tt-card">
                <div>
                  <span className="tt-final-rank">
                    {phase === 'terminated'
                      ? 'SYSTEM LOCKOUT // STAGE 01 FAILED'
                      : failReason
                        ? `RUN TERMINATED // +${evaluated.points} RACE PTS`
                        : `${classifyTripleThreat(rawTotal)} // +${evaluated.points} RACE PTS`}
                  </span>
                  <div style={{ marginTop: '16px' }} className="tt-final-score-num">
                    {phase === 'terminated' ? rawTotal : finalCountDisplay}
                  </div>
                  <div className="tt-final-team">
                    TEAM <b>{team.team_name}</b> · {formatSeatCode(team.seat_no)}
                    {failReason && (
                      <>
                        {' // '}
                        <span style={{ color: 'var(--tt-red)' }}>{failReason}</span>
                      </>
                    )}
                  </div>
                </div>

                <div>
                  <div className="tt-card-label">STAGE TELEMETRY</div>
                  <table className="tt-data-table">
                    <tbody>
                      <tr>
                        <td>01 MEMORY MATRIX ({l1RoundLivesRef.current.length}/5)</td>
                        <td>{rawScores[0]}</td>
                      </tr>
                      <tr>
                        <td>02 PHRASE HUNTER ({l2SolvedCount}/{rebusList.length})</td>
                        <td>{rawScores[1]}</td>
                      </tr>
                      <tr>
                        <td>
                          03 WORD NINJA ({l3Hud.slashed} SLASHED · MAX {l3Hud.maxCombo})
                        </td>
                        <td>{rawScores[2]}</td>
                      </tr>
                      <tr>
                        <td style={{ color: 'var(--tt-white)' }}>VAULT 1 POINTS EARNED</td>
                        <td style={{ color: '#34d399' }}>
                          {phase === 'terminated' ? 0 : `${evaluated.points} / ${maxRacePts}`}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {submitErr && (
                  <p
                    role="alert"
                    className="text-xs font-mono text-rose-400 border border-rose-500/40 bg-rose-950/40 px-3 py-2 rounded-lg"
                  >
                    {submitErr}
                  </p>
                )}

                <div className="flex flex-col sm:flex-row gap-2.5">
                  {phase === 'final' && evaluated.points > 0 && (
                    <button
                      type="button"
                      disabled={submitting || locked}
                      onClick={() => void handleSubmitRun()}
                      className="tt-btn-primary flex-1"
                    >
                      <Sparkles size={15} />
                      <span>
                        {submitting
                          ? 'VERIFYING TELEMETRY…'
                          : `BANK & UNLOCK G5 (+${evaluated.points} PTS)`}
                      </span>
                    </button>
                  )}
                  {(phase === 'terminated' && stageSecondsLeft > 0) || clockFormatted === 'Practice' ? (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        sfx.click();
                        retryWithinWindow(stageSecondsLeft <= 0 || clockFormatted === 'Practice');
                      }}
                      className="tt-btn-secondary"
                    >
                      <RotateCcw size={14} />
                      <span>
                        {stageSecondsLeft <= 0
                          ? 'RESTART 5:00 WINDOW'
                          : phase === 'terminated'
                            ? 'RETRY STAGE 01 (KEEP CLOCK)'
                            : 'RETRY RUN'}
                      </span>
                    </button>
                  ) : stageSecondsLeft <= 0 && clockFormatted !== 'Practice' ? (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        void onSubmit({ triple_run: { completed: false, timed_out: true }, stage_timeout: true });
                      }}
                      className="tt-btn-primary"
                    >
                      <Sparkles size={15} />
                      <span>{submitting ? 'ADVANCING…' : 'TIME UP — MOVE TO NEXT GAME'}</span>
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="tt-card">
                <div>
                  <div className="tt-card-label">DS LAB LEADERBOARD // LIVE STANDINGS</div>
                  <table className="tt-data-table">
                    <tbody>
                      {standings.slice(0, 7).map((row, idx) => (
                        <tr key={row.id} className={row.isSelf ? 'me' : ''}>
                          <td>
                            0{idx + 1} // {row.team_name} ({formatSeatCode(row.seat_no)})
                          </td>
                          <td>{row.score} PTS</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div
                  style={{
                    fontFamily: 'JetBrains Mono, monospace',
                    fontSize: '10.5px',
                    letterSpacing: '1.6px',
                    color: 'var(--tt-ink-3)',
                  }}
                >
                  LIVE RACE TELEMETRY · STEM &apos;26 · CODE HEIST
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* BOTTOM STAGE PROGRESS RAIL */}
      <footer className="tt-bottombar">
        {['01 MEMORY', '02 DECODE', '03 NINJA', '04 FINISH'].map((label, idx) => {
          const isDone = idx < railStep;
          const isActive = idx === railStep;
          return (
            <div
              key={label}
              className={`tt-rail-step ${isDone ? 'done' : ''} ${isActive ? 'active' : ''}`}
            >
              {label}
            </div>
          );
        })}
      </footer>
    </div>
  );
};
