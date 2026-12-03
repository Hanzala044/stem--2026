import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Backpack,
  Camera,
  Clock,
  Compass,
  Flag,
  Gem,
  Maximize2,
  Minimize2,
  Navigation,
  Pause,
  Play,
  Radar,
  Radio,
  RotateCcw,
  Sparkles,
  Sun,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { createMarsRoverScene } from './marsRoverScene';
import {
  ALL_LUNAR_SPAWNS,
  countRoverFlags,
  createRover,
  findNearestHiddenSample,
  getLunarSpawnForSeat,
  LUNAR_ARENA_LIMIT,
  marsMission,
  roverConditions,
  roverControl,
  roverScore,
  roverSectors,
  ROVER_MISSION_SECONDS,
  ROVER_STEP_MS,
  ROVER_TICKS_PER_SECOND,
  stepRover,
  TOTAL_LUNAR_SAMPLES,
  wrapRoverAngle,
  type RemoteRoverPose,
  type RoverControl,
  type RoverRun,
  type RoverState,
} from '../../lib/marsRover';
import { supabase } from '../../lib/supabase';
import { soundEngine } from '../../lib/soundEngine';
import { formatSeatCode, getLivery } from '../../lib/liveries';
import type { PlayerPuzzle, RivalSummary, SubmitAnswerResponse, TeamPublic } from '../../types/game';
import './StageMarsRover.css';

const keyboardMap: Partial<Record<string, RoverControl>> = {
  KeyW: 'drive',
  ArrowUp: 'drive',
  KeyS: 'reverse',
  ArrowDown: 'reverse',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  Space: 'brake',
  KeyJ: 'solarLeft',
  KeyL: 'solarRight',
  KeyK: 'scan',
  KeyI: 'drill',
};

type Phase = 'title' | 'howto' | 'clockin' | 'running' | 'paused' | 'failed' | 'arrived';

interface Props {
  puzzle?: PlayerPuzzle;
  team: TeamPublic;
  rivals?: RivalSummary[];
  batchId?: string;
  clockFormatted?: string;
  locked?: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onOpenGlitchModal?: () => void;
  submitting: boolean;
  onSubmit: (answer: { rover_run: RoverRun; claimed_mask?: number }) => Promise<SubmitAnswerResponse | null>;
}

function formatTime(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function drawLunarRadar(
  canvas: HTMLCanvasElement,
  r: RoverState,
  pingedUntilTick: number[],
  claimedByOthersMask: number,
  remoteRovers: readonly RemoteRoverPose[]
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = 216;
  if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
    canvas.width = size * dpr;
    canvas.height = size * dpr;
  }
  ctx.save();
  ctx.scale(dpr, dpr);

  const half = size / 2;
  const scale = (half - 12) / (LUNAR_ARENA_LIMIT + 15);
  const toX = (x: number) => half + x * scale;
  const toZ = (z: number) => half + z * scale;

  ctx.fillStyle = '#050914';
  ctx.fillRect(0, 0, size, size);

  // Polar range rings
  [100, 200, 300].forEach((rad) => {
    ctx.beginPath();
    ctx.arc(half, half, rad * scale, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();
  });

  // Crosshair axes
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.09)';
  ctx.beginPath();
  ctx.moveTo(half, 8);
  ctx.lineTo(half, size - 8);
  ctx.moveTo(8, half);
  ctx.lineTo(size - 8, half);
  ctx.stroke();

  // Central Shadow Crater Zone
  ctx.beginPath();
  ctx.arc(half, half, marsMission.storm.r * scale, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.fill();
  ctx.save();
  ctx.setLineDash([3, 3]);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.38)';
  ctx.stroke();
  ctx.restore();

  // Craters
  marsMission.craters.forEach((c) => {
    ctx.beginPath();
    ctx.arc(toX(c.x), toZ(c.z), Math.max(2, c.r * scale), 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30, 41, 59, 0.75)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  });

  // 4 Solar Outposts (amber diamonds)
  marsMission.outposts.forEach((o) => {
    ctx.save();
    ctx.translate(toX(o.x), toZ(o.z));
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(-3, -3, 6, 6);
    ctx.restore();
  });

  // Central Artemis Return Hub
  ctx.beginPath();
  ctx.arc(half, half, marsMission.goal.r * scale, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(16, 185, 129, 0.25)';
  ctx.fill();
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // ONLY show hidden samples temporarily when pinged by LIDAR [K]! (Never leak hidden ones)
  const unavailable = r.collected | claimedByOthersMask;
  marsMission.samples.forEach((s, idx) => {
    if (unavailable & (1 << idx)) return;
    const ticksLeft = (pingedUntilTick[idx] ?? 0) - r.ticks;
    if (ticksLeft <= 0) return;
    const alpha = Math.min(1, ticksLeft / 25);
    const sx = toX(s.x);
    const sz = toZ(s.z);
    ctx.beginPath();
    ctx.arc(sx, sz, 5, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(0, 229, 255, ${alpha * 0.7})`;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(sx, sz, 2.4, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(0, 229, 255, ${alpha})`;
    ctx.fill();
  });

  // Live Rival Rovers (each in team livery color)
  remoteRovers.forEach((pose) => {
    const livery = getLivery(pose.liveryIndex);
    const rx = toX(pose.x);
    const rz = toZ(pose.z);
    ctx.beginPath();
    ctx.arc(rx, rz, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = livery.primary;
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 7px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`C${pose.seatNo}`, rx, rz - 5);
  });

  // Own Rover Directional Chevron + Forward Sensor Cone
  const ownX = toX(r.x);
  const ownZ = toZ(r.z);
  ctx.save();
  ctx.translate(ownX, ownZ);
  ctx.rotate(r.heading);

  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 15, -0.45, 0.45);
  ctx.closePath();
  ctx.fillStyle = 'rgba(0, 229, 255, 0.16)';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(6.2, 0);
  ctx.lineTo(-4.2, -3.8);
  ctx.lineTo(-2.2, 0);
  ctx.lineTo(-4.2, 3.8);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#00e5ff';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

export function StageMarsRover({
  puzzle,
  team,
  rivals = [],
  batchId,
  clockFormatted,
  locked,
  muted,
  onToggleMute,
  onOpenGlitchModal,
  submitting,
  onSubmit,
}: Props) {
  const spawnInfo = useMemo(() => getLunarSpawnForSeat(team.seat_no), [team.seat_no]);

  const [phase, setPhase] = useState<Phase>('title');
  const [telemetry, setTelemetry] = useState<RoverState>(() => createRover(team.seat_no));
  const [overhead, setOverhead] = useState(false);
  const [usingMapFallback, setUsingMapFallback] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showInventory, setShowInventory] = useState(false);
  const [showTouchControls, setShowTouchControls] = useState(() =>
    typeof window !== 'undefined' && 'ontouchstart' in window
  );
  const [p1Ready, setP1Ready] = useState(false);
  const [p2Ready, setP2Ready] = useState(false);
  const [activeKeyBadges, setActiveKeyBadges] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<string>('');
  const [toastVisible, setToastVisible] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // Multiplayer State: remote rovers + samples claimed by rival teams
  const [remoteRovers, setRemoteRovers] = useState<RemoteRoverPose[]>([]);
  const [claimedByOthersMask, setClaimedByOthersMask] = useState(0);

  const roverRef = useRef<RoverState>(createRover(team.seat_no));
  const runRef = useRef<RoverRun>([]);
  const phaseRef = useRef<Phase>('title');
  const overheadRef = useRef(false);
  const lockedRef = useRef(locked);
  lockedRef.current = locked;
  const keysRef = useRef(new Map<string, RoverControl>());
  const touchesRef = useRef(new Map<number, RoverControl>());
  const pulseRef = useRef(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const miniCanvasRef = useRef<HTMLCanvasElement>(null);
  const saveInFlight = useRef(false);
  const toastTimerRef = useRef<number>(0);

  const claimedByOthersRef = useRef(0);
  claimedByOthersRef.current = claimedByOthersMask;
  const remoteRoversRef = useRef<RemoteRoverPose[]>([]);
  remoteRoversRef.current = remoteRovers;
  const pingedUntilTickRef = useRef<number[]>(Array(TOTAL_LUNAR_SAMPLES).fill(0));
  const lastClaimedSentRef = useRef(0);

  const camDragRef = useRef({ active: false, lastX: 0, lastY: 0, yawOffset: 0, pitch: 0.34 });
  const channelRef = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);

  const triggerToast = useCallback((msg: string) => {
    setToast(msg);
    setToastVisible(true);
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastVisible(false), 3200);
  }, []);

  const releaseInputs = useCallback(() => {
    keysRef.current.clear();
    touchesRef.current.clear();
    pulseRef.current = 0;
    setActiveKeyBadges({});
  }, []);

  const updatePhase = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  // Live Multiplayer Room via Supabase Realtime (Broadcast + Presence)
  useEffect(() => {
    if (!supabase || !batchId) {
      // Practice mode fallback: populate autonomous simulated rovers on other perimeter pads so multiplayer arena is alive
      const simCount = Math.max(3, Math.min(8, rivals.length || 5));
      const botSeeds = ALL_LUNAR_SPAWNS.filter((s) => s.padNo !== team.seat_no).slice(0, simCount);
      const bots: RemoteRoverPose[] = botSeeds.map((sp, idx) => ({
        teamId: `practice-bot-${sp.padNo}`,
        seatNo: sp.padNo,
        teamName: rivals[idx]?.team_name ?? `Crew-${String(sp.padNo).padStart(2, '0')}`,
        liveryIndex: rivals[idx]?.livery_index ?? ((sp.padNo - 1) % 20),
        x: sp.x,
        z: sp.z,
        heading: sp.heading,
        speed: 14,
        panel: -0.35,
        collectedCount: 0,
        updatedAt: Date.now(),
      }));
      setRemoteRovers(bots);

      // Gentle autonomous patrol animation for practice mode only
      const timer = window.setInterval(() => {
        if (phaseRef.current !== 'running') return;
        setRemoteRovers((prev) =>
          prev.map((bot, idx) => {
            const turn = Math.sin(Date.now() * 0.0005 + idx * 1.9) * 0.045;
            let nextHeading = wrapRoverAngle(bot.heading + turn);
            let nx = bot.x + Math.cos(nextHeading) * 1.15;
            let nz = bot.z + Math.sin(nextHeading) * 1.15;
            if (Math.hypot(nx, nz) > 295) {
              nextHeading = wrapRoverAngle(Math.atan2(-nz, -nx));
              nx = bot.x + Math.cos(nextHeading) * 1.15;
              nz = bot.z + Math.sin(nextHeading) * 1.15;
            }
            return { ...bot, x: nx, z: nz, heading: nextHeading, updatedAt: Date.now() };
          })
        );
      }, 100);
      return () => window.clearInterval(timer);
    }

    const remoteMap = new Map<string, RemoteRoverPose>();
    const channel = supabase.channel(`lunar-rover-${batchId}`, {
      config: { presence: { key: team.id } },
    });
    channelRef.current = channel;

    channel
      .on('broadcast', { event: 'rover_pose' }, ({ payload }) => {
        const pose = payload as RemoteRoverPose;
        if (!pose || pose.teamId === team.id) return;
        remoteMap.set(pose.teamId, { ...pose, updatedAt: Date.now() });
        setRemoteRovers(Array.from(remoteMap.values()));
      })
      .on('broadcast', { event: 'sample_claimed' }, ({ payload }) => {
        const data = payload as { sampleIndex: number; teamId: string; seatNo: number; teamName: string };
        if (!data || data.teamId === team.id) return;
        setClaimedByOthersMask((prev) => prev | (1 << data.sampleIndex));
        const site = marsMission.samples[data.sampleIndex];
        if (site) {
          triggerToast(`C${String(data.seatNo).padStart(2, '0')} ${data.teamName} CLAIMED ${site.name.toUpperCase()}!`);
        }
      })
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<{
          teamId: string;
          seatNo: number;
          teamName: string;
          liveryIndex: number;
          claimedMask?: number;
        }>();
        let mergedClaimed = 0;
        const activeIds = new Set<string>();
        Object.values(state).forEach((presences) => {
          presences.forEach((p) => {
            if (!p.teamId || p.teamId === team.id) return;
            activeIds.add(p.teamId);
            if (p.claimedMask) mergedClaimed |= p.claimedMask;
            if (!remoteMap.has(p.teamId)) {
              const sp = getLunarSpawnForSeat(p.seatNo);
              remoteMap.set(p.teamId, {
                teamId: p.teamId,
                seatNo: p.seatNo,
                teamName: p.teamName,
                liveryIndex: p.liveryIndex,
                x: sp.x,
                z: sp.z,
                heading: sp.heading,
                speed: 0,
                panel: -0.35,
                collectedCount: countRoverFlags(p.claimedMask ?? 0),
                updatedAt: Date.now(),
              });
            }
          });
        });
        for (const id of remoteMap.keys()) {
          if (!activeIds.has(id)) remoteMap.delete(id);
        }
        setRemoteRovers(Array.from(remoteMap.values()));
        if (mergedClaimed) {
          setClaimedByOthersMask((prev) => prev | mergedClaimed);
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void channel.track({
            teamId: team.id,
            seatNo: team.seat_no,
            teamName: team.team_name,
            liveryIndex: team.livery_index,
            claimedMask: roverRef.current.collected,
          });
        }
      });

    // Broadcast own pose at ~10 Hz while driving
    const poseTimer = window.setInterval(() => {
      if (phaseRef.current !== 'running' && phaseRef.current !== 'arrived') return;
      const r = roverRef.current;
      void channel.send({
        type: 'broadcast',
        event: 'rover_pose',
        payload: {
          teamId: team.id,
          seatNo: team.seat_no,
          teamName: team.team_name,
          liveryIndex: team.livery_index,
          x: Number(r.x.toFixed(2)),
          z: Number(r.z.toFixed(2)),
          heading: Number(r.heading.toFixed(3)),
          speed: Number(r.speed.toFixed(1)),
          panel: Number(r.panel.toFixed(2)),
          collectedCount: countRoverFlags(r.collected),
        },
      });
    }, 100);

    return () => {
      window.clearInterval(poseTimer);
      channelRef.current = null;
      void supabase?.removeChannel(channel);
    };
  }, [batchId, team.id, team.seat_no, team.team_name, team.livery_index, rivals, triggerToast]);

  const launchExpedition = useCallback(() => {
    soundEngine.playGameCue('lander-launch');
    roverRef.current = createRover(team.seat_no);
    setTelemetry({ ...roverRef.current });
    runRef.current = [];
    pingedUntilTickRef.current.fill(0);
    lastClaimedSentRef.current = 0;
    camDragRef.current.yawOffset = 0;
    camDragRef.current.pitch = overheadRef.current ? 0.72 : 0.34;
    releaseInputs();
    setSubmitError(null);
    setSaved(false);
    updatePhase('running');
    triggerToast(`DEPLOYED AT PAD #${String(team.seat_no).padStart(2, '0')} — USE [K] LIDAR TO HUNT 20 HIDDEN CORES`);
  }, [releaseInputs, team.seat_no, triggerToast, updatePhase]);

  const finishAndBank = useCallback(() => {
    const cores = countRoverFlags(roverRef.current.collected);
    if (cores <= 0) {
      triggerToast('EXTRACT AT LEAST 1 LUNAR CORE BEFORE BANKING!');
      return;
    }
    roverRef.current.status = 'arrived';
    setTelemetry({ ...roverRef.current });
    soundEngine.playGameCue('lander-touchdown');
    updatePhase('arrived');
  }, [triggerToast, updatePhase]);

  const togglePause = useCallback(() => {
    if (phaseRef.current !== 'running' && phaseRef.current !== 'paused') return;
    const next: Phase = phaseRef.current === 'running' ? 'paused' : 'running';
    releaseInputs();
    updatePhase(next);
  }, [releaseInputs, updatePhase]);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (phase === 'running' && miniCanvasRef.current) {
      drawLunarRadar(
        miniCanvasRef.current,
        roverRef.current,
        pingedUntilTickRef.current,
        claimedByOthersRef.current,
        remoteRoversRef.current
      );
    }
  }, [phase]);

  // Keyboard bindings
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.metaKey || event.ctrlKey || lockedRef.current) return;

      if (phaseRef.current === 'clockin') {
        if (event.code === 'KeyW') {
          setP1Ready(true);
          soundEngine.playGameCue('control');
        } else if (event.code === 'KeyI') {
          setP2Ready(true);
          soundEngine.playGameCue('control');
        } else if (event.code === 'Enter') {
          event.preventDefault();
          launchExpedition();
        }
        return;
      }

      if (event.code === 'Escape' && !event.repeat) {
        if (phaseRef.current === 'howto') {
          updatePhase('title');
          return;
        }
        if (showInventory) {
          setShowInventory(false);
          return;
        }
        togglePause();
        return;
      }

      if (event.code === 'Tab' && phaseRef.current === 'running') {
        event.preventDefault();
        setShowInventory((v) => !v);
        return;
      }

      const control = keyboardMap[event.code];
      if (
        phaseRef.current !== 'running' ||
        !control ||
        (event.code === 'Space' && document.activeElement instanceof HTMLButtonElement)
      ) {
        return;
      }

      event.preventDefault();
      keysRef.current.set(event.code, control);
      setActiveKeyBadges((prev) => ({ ...prev, [control]: true }));
      if (control === 'scan' && !event.repeat) pulseRef.current |= roverControl.scan;
    };

    const onKeyUp = (event: KeyboardEvent) => {
      const removed = keysRef.current.get(event.code);
      if (keysRef.current.delete(event.code)) {
        event.preventDefault();
        if (removed) {
          setActiveKeyBadges((prev) => ({ ...prev, [removed]: false }));
        }
      }
    };

    const onBlur = () => {
      if (phaseRef.current === 'running') togglePause();
      else releaseInputs();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [launchExpedition, releaseInputs, showInventory, togglePause, updatePhase]);

  // Fixed-step 20 Hz simulation + Smooth 60/120 Hz Three.js loop
  useEffect(() => {
    let sceneApi: ReturnType<typeof createMarsRoverScene> | undefined;
    if (canvasRef.current) {
      try {
        sceneApi = createMarsRoverScene(canvasRef.current, team.seat_no, team.livery_index);
      } catch {
        setUsingMapFallback(true);
      }
    }

    let frame = 0;
    let prior = performance.now();
    let accumulator = 0;
    let wasAligned = true;
    const prevSnap = {
      x: roverRef.current.x,
      z: roverRef.current.z,
      heading: roverRef.current.heading,
      panel: roverRef.current.panel,
      sun: roverRef.current.sun,
    };

    function animate(now: number) {
      const deltaMs = Math.min(150, now - prior);
      const dt = deltaMs / 1000;
      prior = now;
      const state = roverRef.current;

      if (phaseRef.current === 'running' && !lockedRef.current) {
        accumulator += deltaMs;
        while (accumulator >= ROVER_STEP_MS && phaseRef.current === 'running') {
          accumulator -= ROVER_STEP_MS;
          prevSnap.x = state.x;
          prevSnap.z = state.z;
          prevSnap.heading = state.heading;
          prevSnap.panel = state.panel;
          prevSnap.sun = state.sun;

          let mask = pulseRef.current;
          pulseRef.current = 0;
          for (const control of keysRef.current.values()) mask |= roverControl[control];
          for (const control of touchesRef.current.values()) mask |= roverControl[control];

          const previous = runRef.current.at(-1);
          if (previous?.[0] === mask) previous[1]++;
          else runRef.current.push([mask, 1]);

          stepRover(state, mask, claimedByOthersRef.current);

          const cond = roverConditions(state);
          const isAlignedNow = Math.abs(cond.sunDelta) <= 0.45;
          if (isAlignedNow && !wasAligned) {
            soundEngine.playGameCue('control');
          }
          wasAligned = isAlignedNow;

          // On LIDAR scan, ping any hidden samples within 85m on our radar for 5s
          if (state.event === 'scan') {
            soundEngine.playGameCue('lander-diagnostic');
            let pingHits = 0;
            marsMission.samples.forEach((site, idx) => {
              const taken = (state.collected | claimedByOthersRef.current) & (1 << idx);
              if (!taken && Math.hypot(site.x - state.x, site.z - state.z) <= 85) {
                pingedUntilTickRef.current[idx] = state.ticks + 100;
                pingHits++;
              }
            });
            triggerToast(
              pingHits > 0
                ? `LIDAR PING: ${pingHits} SUBSURFACE CORE${pingHits > 1 ? 'S' : ''} DETECTED ON RADAR!`
                : 'LIDAR PULSE CLEAR — NO CORES WITHIN 85M'
            );
          } else if (state.event === 'extraction') {
            soundEngine.playGameCue('robot-star');
            const extractedCount = countRoverFlags(state.collected);
            triggerToast(`CORE STORED IN INVENTORY (${extractedCount}/20) • +6% POWER`);

            // Broadcast newly claimed sample index to live multiplayer peers
            const newlyClaimed = state.collected & ~lastClaimedSentRef.current;
            if (newlyClaimed) {
              for (let i = 0; i < TOTAL_LUNAR_SAMPLES; i++) {
                if (newlyClaimed & (1 << i)) {
                  void channelRef.current?.send({
                    type: 'broadcast',
                    event: 'sample_claimed',
                    payload: {
                      sampleIndex: i,
                      teamId: team.id,
                      seatNo: team.seat_no,
                      teamName: team.team_name,
                    },
                  });
                }
              }
              lastClaimedSentRef.current = state.collected;
              void channelRef.current?.track({
                teamId: team.id,
                seatNo: team.seat_no,
                teamName: team.team_name,
                liveryIndex: team.livery_index,
                claimedMask: state.collected,
              });
            }
          } else if (state.event === 'slip') {
            soundEngine.playGameCue('reject');
            triggerToast('DRILL SLIPPED — HOLD [I] & RELEASE INSIDE GREEN LOCK ZONE!');
          } else if (state.event === 'impact') {
            soundEngine.playGameCue('robot-impact');
            triggerToast('CRATER/BOULDER IMPACT — STEER CLEAR');
          }

          if (state.ticks % 3 === 0 || state.drillTicks || state.event !== 'none') {
            setTelemetry({ ...state });
            if (miniCanvasRef.current) {
              drawLunarRadar(
                miniCanvasRef.current,
                state,
                pingedUntilTickRef.current,
                claimedByOthersRef.current,
                remoteRoversRef.current
              );
            }
          }

          if (state.status === 'arrived' || state.status === 'depleted' || state.status === 'expired') {
            updatePhase(state.status === 'arrived' ? 'arrived' : 'failed');
            if (state.status === 'arrived') soundEngine.playGameCue('lander-touchdown');
            else soundEngine.playGameCue('lander-miss');
            setTelemetry({ ...state });
          }
        }
      } else {
        accumulator = 0;
        prevSnap.x = state.x;
        prevSnap.z = state.z;
        prevSnap.heading = state.heading;
        prevSnap.panel = state.panel;
        prevSnap.sun = state.sun;
        if (lockedRef.current) releaseInputs();
      }

      // Smooth sub-frame visual interpolation
      const alpha =
        phaseRef.current === 'running' && !lockedRef.current
          ? Math.min(1, accumulator / ROVER_STEP_MS)
          : 1;
      const renderState: RoverState =
        alpha >= 0.999
          ? state
          : {
              ...state,
              x: prevSnap.x + (state.x - prevSnap.x) * alpha,
              z: prevSnap.z + (state.z - prevSnap.z) * alpha,
              heading: wrapRoverAngle(
                prevSnap.heading + wrapRoverAngle(state.heading - prevSnap.heading) * alpha
              ),
              panel: wrapRoverAngle(
                prevSnap.panel + wrapRoverAngle(state.panel - prevSnap.panel) * alpha
              ),
              sun: wrapRoverAngle(prevSnap.sun + wrapRoverAngle(state.sun - prevSnap.sun) * alpha),
            };

      if (!camDragRef.current.active && Math.abs(state.speed) > 2 && phaseRef.current === 'running') {
        camDragRef.current.yawOffset *= Math.pow(0.18, dt);
      }

      const steerInput =
        (Array.from(keysRef.current.values()).includes('left') ||
        Array.from(touchesRef.current.values()).includes('left')
          ? 1
          : 0) -
        (Array.from(keysRef.current.values()).includes('right') ||
        Array.from(touchesRef.current.values()).includes('right')
          ? 1
          : 0);

      sceneApi?.draw(renderState, {
        overhead: overheadRef.current,
        orbitingMenu: phaseRef.current === 'title' || phaseRef.current === 'howto' || phaseRef.current === 'clockin',
        steerInput,
        dt,
        camYawOffset: camDragRef.current.yawOffset,
        camPitch: camDragRef.current.pitch,
        claimedMask: claimedByOthersRef.current,
        remoteRovers: remoteRoversRef.current,
      });

      frame = requestAnimationFrame(animate);
    }

    frame = requestAnimationFrame(animate);
    return () => {
      cancelAnimationFrame(frame);
      sceneApi?.dispose();
    };
  }, [releaseInputs, team.id, team.livery_index, team.seat_no, team.team_name, triggerToast, updatePhase]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!camDragRef.current.active || phaseRef.current !== 'running') return;
      const dx = e.clientX - camDragRef.current.lastX;
      const dy = e.clientY - camDragRef.current.lastY;
      camDragRef.current.lastX = e.clientX;
      camDragRef.current.lastY = e.clientY;
      camDragRef.current.yawOffset += dx * 0.0065;
      camDragRef.current.pitch = Math.max(0.15, Math.min(0.95, camDragRef.current.pitch + dy * 0.0045));
    };
    const onUp = () => {
      camDragRef.current.active = false;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  async function submitRun() {
    if (submitting || locked || saved || saveInFlight.current || phaseRef.current !== 'arrived') return;
    saveInFlight.current = true;
    setSaving(true);
    setSubmitError(null);
    try {
      const result = await onSubmit({
        rover_run: runRef.current,
        claimed_mask: claimedByOthersRef.current,
      });
      if (result?.ok && result.is_correct) {
        setSaved(true);
      } else {
        setSubmitError(result?.error ?? result?.feedback ?? 'Could not save the mission. Try submitting again.');
      }
    } catch {
      setSubmitError('Could not save the mission. Try submitting again.');
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }

  const bindHoldControl = (control: RoverControl) => ({
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || phaseRef.current !== 'running' || lockedRef.current) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      touchesRef.current.set(e.pointerId, control);
      setActiveKeyBadges((prev) => ({ ...prev, [control]: true }));
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      touchesRef.current.delete(e.pointerId);
      setActiveKeyBadges((prev) => ({ ...prev, [control]: false }));
    },
    onPointerCancel: (e: React.PointerEvent<HTMLElement>) => {
      touchesRef.current.delete(e.pointerId);
      setActiveKeyBadges((prev) => ({ ...prev, [control]: false }));
    },
    onLostPointerCapture: (e: React.PointerEvent<HTMLElement>) => {
      touchesRef.current.delete(e.pointerId);
      setActiveKeyBadges((prev) => ({ ...prev, [control]: false }));
    },
  });

  // Live Telemetry & Inventory
  const environment = roverConditions(telemetry);
  const collectedCount = countRoverFlags(telemetry.collected);
  const claimedTotalCount = countRoverFlags(telemetry.collected | claimedByOthersMask);
  const remainingSamplesInArena = Math.max(0, TOTAL_LUNAR_SAMPLES - claimedTotalCount);
  const remainingSec = Math.max(0, ROVER_MISSION_SECONDS - Math.floor(telemetry.ticks / ROVER_TICKS_PER_SECOND));
  const batteryPct = Math.round(telemetry.battery);
  const aligned = Math.abs(environment.sunDelta) <= 0.45;
  const sunMarkerPct = 50 + (Math.max(-1.6, Math.min(1.6, environment.sunDelta)) / 1.6) * 44;

  const nearestHidden = findNearestHiddenSample(telemetry, claimedByOthersMask);
  const proxSignalDist = nearestHidden && nearestHidden.dist <= 38 ? Math.round(nearestHidden.dist) : null;
  const proxRelBearingDeg =
    nearestHidden !== null
      ? Math.round((wrapRoverAngle(nearestHidden.bearing - telemetry.heading) * 180) / Math.PI)
      : 0;

  const activeSample = telemetry.sample >= 0 ? marsMission.samples[telemetry.sample] : null;
  const inDrillZone = Boolean(
    activeSample && telemetry.drillGauge >= activeSample.low && telemetry.drillGauge <= activeSample.high
  );
  const scanCooldownSec = Math.max(0, Math.ceil((telemetry.nextScan - telemetry.ticks) / ROVER_TICKS_PER_SECOND));

  const inventoryItems = useMemo(
    () => marsMission.samples.filter((_, idx) => Boolean(telemetry.collected & (1 << idx))),
    [telemetry.collected]
  );

  // Live Arena Crew Leaderboard (Own team + connected rivals sorted by cores collected)
  const arenaStandings = useMemo(() => {
    const rows = [
      {
        teamId: team.id,
        seatNo: team.seat_no,
        teamName: team.team_name,
        liveryIndex: team.livery_index,
        cores: collectedCount,
        isSelf: true,
      },
      ...remoteRovers.map((r) => ({
        teamId: r.teamId,
        seatNo: r.seatNo,
        teamName: r.teamName,
        liveryIndex: r.liveryIndex,
        cores: r.collectedCount,
        isSelf: false,
      })),
    ];
    return rows.sort((a, b) => b.cores - a.cores || a.seatNo - b.seatNo);
  }, [team.id, team.seat_no, team.team_name, team.livery_index, collectedCount, remoteRovers]);

  const callout = (() => {
    if (phase !== 'running') return null;
    if (activeSample) {
      return {
        tone: 'cyan' as const,
        text: `HIDDEN CORE DETECTED (${activeSample.name.toUpperCase()}) — HOLD [I] TO DRILL & RELEASE IN GREEN!`,
      };
    }
    if (environment.atHub && collectedCount > 0) {
      return {
        tone: 'emerald' as const,
        text: `AT ARTEMIS RETURN HUB WITH ${collectedCount} CORE${collectedCount > 1 ? 'S' : ''} — CLICK "BANK CARGO" TO LOCK IN ${roverScore(telemetry)} PTS OR KEEP HUNTING!`,
      };
    }
    if (proxSignalDist !== null) {
      return {
        tone: 'cyan' as const,
        text: `SPECTROMETER SIGNAL: ${proxSignalDist}m AWAY — FOLLOW BEARING & BRAKE TO EXTRACT`,
      };
    }
    if (!aligned && batteryPct < 85) {
      return {
        tone: 'amber' as const,
        text: `SOLAR DRIFTED — OPERATOR: ${environment.sunDelta < 0 ? 'HOLD [J] ↺' : 'HOLD [L] ↻'} TO ALIGN WINGS`,
      };
    }
    return null;
  })();

  const projectedPoints = roverScore(telemetry);
  const debriefRank =
    phase === 'arrived'
      ? projectedPoints >= 64
        ? 'S'
        : projectedPoints >= 46
          ? 'A'
          : projectedPoints >= 28
            ? 'B'
            : 'C'
      : 'F';

  const padLabel = `PAD #${String(spawnInfo.padNo).padStart(2, '0')}`;

  return (
    <main className="mars-crew-root" data-mission={puzzle?.question_id ?? 'lunar'}>
      {/* FULL-SCREEN 3D LUNAR WEBGL CANVAS */}
      <canvas
        ref={canvasRef}
        className="mars-canvas"
        aria-hidden="true"
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (phase !== 'running' || e.button !== 0) return;
          camDragRef.current.active = true;
          camDragRef.current.lastX = e.clientX;
          camDragRef.current.lastY = e.clientY;
        }}
      />

      {usingMapFallback && (
        <div className="fixed inset-0 z-[2] grid place-items-center bg-[#04070e] p-6">
          <div className="text-center font-orbitron text-cyan-300 text-sm">
            WebGL unavailable — navigate using the Tactical Lunar Radar below.
          </div>
        </div>
      )}

      {/* =========================================================
           SCREEN 1: TITLE SCREEN
           ========================================================= */}
      {phase === 'title' && (
        <section
          className="mars-screen mars-scanlines px-4"
          style={{
            background:
              'radial-gradient(circle at 50% 45%, rgba(6, 12, 24, 0.2) 0%, rgba(2, 4, 10, 0.82) 84%)',
          }}
        >
          <div className="fixed top-4 left-4 right-4 flex items-center justify-between gap-2 z-30 pointer-events-none">
            <div className="hud-pill rounded-xl px-3.5 py-2 flex items-center gap-2.5 text-xs pointer-events-auto">
              <span className="font-orbitron font-bold text-cyan-300">{formatSeatCode(team.seat_no)}</span>
              <span className="text-slate-300 font-semibold">{team.team_name}</span>
              <span className="text-slate-600">|</span>
              <span className="font-orbitron text-amber-300">{padLabel}</span>
              {clockFormatted && (
                <>
                  <span className="text-slate-600">|</span>
                  <span className="text-slate-300">
                    Race <strong className="font-orbitron text-white">{clockFormatted}</strong>
                  </span>
                </>
              )}
              <span className="text-slate-600">|</span>
              <span className="text-emerald-300 font-orbitron font-bold">{team.score} pts</span>
              {team.pending_glitch_cards > 0 && onOpenGlitchModal && (
                <button
                  type="button"
                  onClick={onOpenGlitchModal}
                  className="ml-1 rounded-lg bg-amber-400 px-2 py-1 text-[11px] font-bold text-slate-950 flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles size={13} />
                  <span>Glitch</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 pointer-events-auto">
              <button
                type="button"
                onClick={onToggleMute}
                className="hud-pill px-3 py-2 rounded-xl text-xs font-semibold text-cyan-200 hover:text-white flex items-center gap-1.5 cursor-pointer"
              >
                {muted ? <VolumeX size={15} className="text-rose-400" /> : <Volume2 size={15} />}
                <span className="hidden sm:inline font-orbitron">AUDIO</span>
              </button>
              <button
                type="button"
                onClick={toggleFullscreen}
                className="hud-pill px-3 py-2 rounded-xl text-xs font-semibold text-cyan-200 hover:text-white flex items-center gap-1.5 cursor-pointer"
              >
                {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                <span className="hidden sm:inline font-orbitron">FULLSCREEN</span>
              </button>
            </div>
          </div>

          <div className="max-w-2xl w-full text-center flex flex-col items-center">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-cyan-500/15 border border-cyan-400/45 text-cyan-200 text-xs sm:text-sm font-orbitron tracking-widest uppercase mb-4 backdrop-blur-md">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
              20 Hidden Lunar Cores &bull; Multiplayer Rover Hunt ({padLabel})
            </div>

            <h1 className="font-orbitron font-black text-4xl sm:text-6xl md:text-7xl tracking-tight leading-none mars-title-glow mb-3">
              <span className="text-white">LUNAR </span>
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 via-sky-400 to-amber-300">
                ROVER{' '}
              </span>
              <span className="text-white block sm:inline">CREW</span>
            </h1>

            <p className="text-slate-200 text-sm sm:text-base md:text-lg max-w-xl mb-8 tracking-wide drop-shadow">
              Deploy from your team’s dedicated lunar pad alongside rival crews. Sweep the Moon with LIDAR{' '}
              <b className="text-cyan-300">[K]</b> to reveal 20 hidden mineral cores, store them in your Cargo Inventory, and score more points by collecting more cores!
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 w-full max-w-md">
              <button
                type="button"
                disabled={locked}
                onClick={() => {
                  soundEngine.playGameCue('control');
                  updatePhase('clockin');
                }}
                className="btn-mars-primary w-full sm:w-auto flex-1 px-8 py-4 rounded-2xl font-orbitron font-extrabold text-base sm:text-lg tracking-wider text-white flex items-center justify-center gap-2"
              >
                <span>PLAY MISSION</span>
                <Play size={18} className="fill-current" />
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playGameCue('control');
                  updatePhase('howto');
                }}
                className="btn-mars-cyan w-full sm:w-auto px-6 py-4 rounded-2xl font-orbitron font-bold text-sm sm:text-base tracking-wider text-cyan-100"
              >
                ROLE BRIEFING
              </button>
            </div>
          </div>

          <div className="fixed bottom-4 left-0 right-0 text-center text-xs text-slate-300/85 font-orbitron tracking-widest">
            20 TEAM DROP-ZONES &bull; DRIVER (WASD) + OPERATOR (IJKL) &bull; COLLECT MOST CORES TO WIN
          </div>
        </section>
      )}

      {/* =========================================================
           SCREEN 2: ROLE BRIEFING
           ========================================================= */}
      {phase === 'howto' && (
        <section className="mars-screen px-4 bg-slate-950/82 backdrop-blur-md">
          <div className="sci-panel rounded-3xl max-w-4xl w-full p-6 sm:p-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <div>
                <p className="text-xs font-orbitron tracking-widest text-cyan-400 uppercase">
                  Artemis Expedition Briefing
                </p>
                <h2 className="font-orbitron font-extrabold text-2xl sm:text-3xl text-white">
                  20 HIDDEN CORES &bull; MULTIPLAYER HUNT
                </h2>
              </div>
              <button
                type="button"
                onClick={() => updatePhase('title')}
                className="w-10 h-10 rounded-xl bg-slate-800/80 border border-slate-600 text-slate-300 hover:text-white hover:border-cyan-400 flex items-center justify-center cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-6">
              <div className="rounded-2xl p-5 bg-orange-500/10 border border-orange-400/40">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-11 h-11 rounded-xl bg-orange-500/25 border border-orange-400/50 flex items-center justify-center text-orange-300">
                    <Compass size={22} />
                  </div>
                  <div>
                    <h3 className="font-orbitron font-bold text-orange-300 text-lg">PLAYER 1: DRIVER</h3>
                    <p className="text-xs text-slate-300">Spawn at {padLabel} &amp; Hunt Hidden Sites</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 mb-3">
                  <span className="mars-keycap">W</span>
                  <span className="mars-keycap">A</span>
                  <span className="mars-keycap">S</span>
                  <span className="mars-keycap">D</span>
                  <span className="text-xs text-slate-300 ml-2">Drive &amp; Steer Rover</span>
                </div>
                <ul className="text-sm text-slate-200 space-y-2">
                  <li>
                    &bull; Each team starts at its own <b className="text-cyan-300">Perimeter Descent Pad</b> ({padLabel}) while rival rovers roam live!
                  </li>
                  <li>
                    &bull; Samples are <b className="text-amber-300">hidden</b> — follow LIDAR sonar pings and spectrometer proximity alerts, then brake (<b className="text-white">Space</b>) over the signal!
                  </li>
                  <li>
                    &bull; Return to the central <b className="text-emerald-300">Artemis Hub</b> to bank your inventory whenever ready (more cores = higher score!).
                  </li>
                </ul>
              </div>

              <div className="rounded-2xl p-5 bg-cyan-500/10 border border-cyan-400/40">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-11 h-11 rounded-xl bg-cyan-500/25 border border-cyan-400/50 flex items-center justify-center text-cyan-300">
                    <Wrench size={22} />
                  </div>
                  <div>
                    <h3 className="font-orbitron font-bold text-cyan-300 text-lg">PLAYER 2: OPERATOR</h3>
                    <p className="text-xs text-slate-300">Solar Power, LIDAR Ping &amp; Core Inventory</p>
                  </div>
                </div>
                <div className="space-y-2.5 text-sm text-slate-200">
                  <div className="flex items-start gap-2.5 bg-slate-900/65 p-2.5 rounded-xl border border-slate-700/70">
                    <div className="flex gap-1 shrink-0">
                      <span className="mars-keycap mars-keycap-sm">J</span>
                      <span className="mars-keycap mars-keycap-sm">L</span>
                    </div>
                    <div>
                      <b className="text-amber-300">Solar Sun-Tracking:</b> Rotate solar wings (<b className="text-white">J/L</b>) into the <b className="text-emerald-400">GREEN</b> lock zone to charge battery!
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5 bg-slate-900/65 p-2.5 rounded-xl border border-slate-700/70">
                    <span className="mars-keycap mars-keycap-sm shrink-0">K</span>
                    <div>
                      <b className="text-sky-300">LIDAR Subsurface Ping:</b> Press <b className="text-white">K</b> to flash hidden lunar samples within 85m onto your Tactical Radar for 5s!
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5 bg-slate-900/65 p-2.5 rounded-xl border border-slate-700/70">
                    <span className="mars-keycap mars-keycap-sm shrink-0">I</span>
                    <div>
                      <b className="text-cyan-300">Core Extraction &amp; Inventory:</b> Hold <b className="text-white">[I]</b> &amp; release in green to store cores in your <b className="text-white">Cargo Bay [TAB]</b>!
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playGameCue('control');
                  updatePhase('clockin');
                }}
                className="btn-mars-primary px-7 py-3 rounded-xl font-orbitron font-bold text-sm tracking-wider text-white"
              >
                PROCEED TO CREW CLOCK-IN &#9656;
              </button>
            </div>
          </div>
        </section>
      )}

      {/* =========================================================
           SCREEN 3: CREW CLOCK-IN
           ========================================================= */}
      {phase === 'clockin' && (
        <section className="mars-screen mars-scanlines px-4 bg-slate-950/78 backdrop-blur-md">
          <div className="sci-panel rounded-3xl max-w-3xl w-full p-6 sm:p-8">
            <div className="flex items-center justify-between mb-6">
              <div>
                <p className="text-xs font-orbitron tracking-widest text-cyan-400 uppercase">
                  Drop Zone Assigned &bull; {padLabel}
                </p>
                <h2 className="font-orbitron font-extrabold text-2xl sm:text-3xl text-white">
                  ASSIGN CREW ROLES
                </h2>
              </div>
              <button
                type="button"
                onClick={() => updatePhase('title')}
                className="px-3.5 py-2 rounded-xl bg-slate-800/80 border border-slate-600 text-xs font-orbitron text-slate-300 hover:text-white cursor-pointer"
              >
                &#9666; BACK
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-7">
              <div
                className={`rounded-2xl p-5 border-2 transition-all duration-200 flex flex-col justify-between ${
                  p1Ready
                    ? 'bg-orange-500/15 border-orange-400'
                    : 'bg-slate-900/85 border-orange-500/40'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="px-2.5 py-1 rounded-lg bg-orange-500/20 text-orange-300 font-orbitron text-xs font-bold">
                      PLAYER 1
                    </span>
                    <span className={`text-xs font-orbitron font-bold ${p1Ready ? 'text-emerald-400' : 'text-slate-400'}`}>
                      {p1Ready ? 'READY ✓' : 'WAITING...'}
                    </span>
                  </div>
                  <h3 className="font-orbitron font-extrabold text-2xl text-white mb-1">DRIVER</h3>
                  <p className="text-xs text-slate-300 mb-4">
                    Steers from {padLabel}, avoids craters &amp; parks over hidden sample signals.
                  </p>
                  <div className="flex flex-col items-center gap-1.5 my-4">
                    <span className="mars-keycap">W</span>
                    <div className="flex gap-1.5">
                      <span className="mars-keycap">A</span>
                      <span className="mars-keycap">S</span>
                      <span className="mars-keycap">D</span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setP1Ready(true);
                    soundEngine.playGameCue('control');
                  }}
                  className="w-full py-2.5 rounded-xl bg-orange-500/20 hover:bg-orange-500/35 border border-orange-400/50 font-orbitron font-bold text-xs tracking-wider text-orange-200 transition cursor-pointer"
                >
                  {p1Ready ? 'DRIVER CLOCKED IN ✓' : 'PRESS [W] OR CLICK TO CLOCK IN'}
                </button>
              </div>

              <div
                className={`rounded-2xl p-5 border-2 transition-all duration-200 flex flex-col justify-between ${
                  p2Ready
                    ? 'bg-cyan-500/15 border-cyan-400'
                    : 'bg-slate-900/85 border-cyan-500/40'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="px-2.5 py-1 rounded-lg bg-cyan-500/20 text-cyan-300 font-orbitron text-xs font-bold">
                      PLAYER 2
                    </span>
                    <span className={`text-xs font-orbitron font-bold ${p2Ready ? 'text-emerald-400' : 'text-slate-400'}`}>
                      {p2Ready ? 'READY ✓' : 'WAITING...'}
                    </span>
                  </div>
                  <h3 className="font-orbitron font-extrabold text-2xl text-white mb-1">OPERATOR</h3>
                  <p className="text-xs text-slate-300 mb-4">
                    Tracks Sun (<b className="text-amber-300">J/L</b>), Pings Hidden Cores (<b className="text-sky-300">K</b>) &amp; Drills (<b className="text-cyan-300">I</b>).
                  </p>
                  <div className="flex flex-col items-center gap-1.5 my-4">
                    <span className="mars-keycap">I</span>
                    <div className="flex gap-1.5">
                      <span className="mars-keycap">J</span>
                      <span className="mars-keycap">K</span>
                      <span className="mars-keycap">L</span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setP2Ready(true);
                    soundEngine.playGameCue('control');
                  }}
                  className="w-full py-2.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/50 font-orbitron font-bold text-xs tracking-wider text-cyan-200 transition cursor-pointer"
                >
                  {p2Ready ? 'OPERATOR CLOCKED IN ✓' : 'PRESS [I] OR CLICK TO CLOCK IN'}
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2 border-t border-slate-700/70">
              <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showTouchControls}
                  onChange={(e) => setShowTouchControls(e.target.checked)}
                  className="w-4 h-4 accent-cyan-400 rounded"
                />
                <span>Show On-Screen Touch / Click Controls</span>
              </label>
              <button
                type="button"
                disabled={locked}
                onClick={launchExpedition}
                className="btn-mars-primary w-full sm:w-auto px-8 py-3.5 rounded-2xl font-orbitron font-extrabold text-sm sm:text-base tracking-wider text-white flex items-center justify-center gap-2"
              >
                <UserCheck size={17} />
                <span>DEPLOY TO {padLabel} &#9656;</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* =========================================================
           SCREEN 4: IN-GAME FLOATING HUD OVERLAY
           ========================================================= */}
      {(phase === 'running' || phase === 'paused') && (
        <div className="fixed inset-0 z-10 pointer-events-none">
          {/* TOP HUD BAR */}
          <div className="w-full px-3 sm:px-5 pt-3 flex flex-wrap items-start justify-between gap-2">
            {/* Left Telemetry Pills */}
            <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 pointer-events-auto">
              {/* Battery */}
              <div className="hud-pill rounded-2xl px-3 py-2 flex items-center gap-2.5">
                <div
                  className={`relative w-8 h-4 rounded border-2 p-0.5 flex items-center ${
                    batteryPct < 25 ? 'border-rose-400' : batteryPct < 50 ? 'border-amber-400' : 'border-emerald-400'
                  }`}
                >
                  <div
                    className={`h-full rounded-sm transition-all duration-150 ${
                      batteryPct < 25 ? 'bg-rose-500' : batteryPct < 50 ? 'bg-amber-400' : 'bg-emerald-400'
                    }`}
                    style={{ width: `${batteryPct}%` }}
                  />
                  <div
                    className={`absolute -right-1.5 top-1 w-1 h-2 rounded-r ${
                      batteryPct < 25 ? 'bg-rose-400' : batteryPct < 50 ? 'bg-amber-400' : 'bg-emerald-400'
                    }`}
                  />
                </div>
                <div>
                  <div className="text-[10px] font-orbitron text-slate-400 leading-none flex items-center gap-1">
                    BATTERY
                    {(environment.charging || aligned) && <Zap size={10} className="text-amber-300 fill-current" />}
                  </div>
                  <div
                    className={`font-orbitron font-bold text-sm sm:text-base leading-tight ${
                      batteryPct < 25 ? 'text-rose-400' : batteryPct < 50 ? 'text-amber-300' : 'text-emerald-300'
                    }`}
                  >
                    {batteryPct}%
                  </div>
                </div>
              </div>

              {/* Cargo Inventory Pill (Clickable Drawer Toggle) */}
              <button
                type="button"
                onClick={() => setShowInventory((v) => !v)}
                className={`hud-pill rounded-2xl px-3 py-2 flex items-center gap-2 cursor-pointer transition ${
                  showInventory ? '!border-cyan-400' : 'hover:border-cyan-400/60'
                }`}
                title="Open Cargo Inventory (TAB)"
              >
                <Backpack size={17} className="text-cyan-300" />
                <div className="text-left">
                  <div className="text-[10px] font-orbitron text-slate-400 leading-none">
                    INVENTORY [TAB]
                  </div>
                  <div className="font-orbitron font-bold text-sm sm:text-base text-cyan-300 leading-tight">
                    {collectedCount} CORES &bull; {projectedPoints} PTS
                  </div>
                </div>
              </button>

              {/* Timer */}
              <div className="hud-pill rounded-2xl px-3 py-2 flex items-center gap-2">
                <Clock size={17} className={remainingSec < 45 ? 'text-rose-400' : 'text-slate-300'} />
                <div>
                  <div className="text-[10px] font-orbitron text-slate-400 leading-none">TIME</div>
                  <div
                    className={`font-orbitron font-bold text-sm sm:text-base leading-tight ${
                      remainingSec < 45 ? 'text-rose-400' : 'text-white'
                    }`}
                  >
                    {formatTime(remainingSec)}
                  </div>
                </div>
              </div>

              {/* Arena Remaining Cores & Rovers */}
              <div className="hud-pill rounded-2xl px-3 py-2 hidden md:flex items-center gap-2">
                <Gem size={16} className="text-amber-300" />
                <div>
                  <div className="text-[10px] font-orbitron text-slate-400 leading-none">MOON POOL</div>
                  <div className="font-orbitron font-bold text-xs text-amber-200 leading-tight mt-0.5">
                    {remainingSamplesInArena}/20 LEFT &bull; {remoteRovers.length + 1} ROVERS
                  </div>
                </div>
              </div>

              {/* Proximity Signal / Hub Bearing */}
              <div className="hud-pill rounded-2xl px-3 py-2 hidden lg:flex items-center gap-2 border-cyan-400/35">
                <Navigation
                  size={15}
                  className={proxSignalDist !== null ? 'text-emerald-300' : 'text-slate-400'}
                  style={
                    proxSignalDist !== null
                      ? { transform: `rotate(${proxRelBearingDeg}deg)` }
                      : undefined
                  }
                />
                <div>
                  <div className="text-[10px] font-orbitron text-cyan-300 leading-none">
                    {proxSignalDist !== null ? 'SIGNAL LOCK' : 'HUB DISTANCE'}
                  </div>
                  <div className="font-orbitron font-bold text-xs text-white leading-tight mt-0.5">
                    {proxSignalDist !== null ? `${proxSignalDist}m (${proxRelBearingDeg > 0 ? `+${proxRelBearingDeg}` : proxRelBearingDeg}°)` : `${Math.round(environment.radius)}m`}
                  </div>
                </div>
              </div>
            </div>

            {/* Top-Right Controls & Bank Cargo Button */}
            <div className="flex items-center gap-2 pointer-events-auto">
              {collectedCount > 0 && (
                <button
                  type="button"
                  onClick={finishAndBank}
                  className={`h-10 rounded-xl px-3.5 font-orbitron font-bold text-xs flex items-center gap-1.5 cursor-pointer transition ${
                    environment.atHub
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-[0_0_20px_rgba(16,185,129,0.55)]'
                      : 'hud-pill text-emerald-300 hover:border-emerald-400'
                  }`}
                  title={
                    environment.atHub
                      ? 'Bank collected cores and finish!'
                      : 'Bank collected cores anytime or drive to center Artemis Hub'
                  }
                >
                  <Flag size={14} />
                  <span>{environment.atHub ? 'BANK & FINISH' : `BANK (${collectedCount})`}</span>
                </button>
              )}

              <div className="hidden xl:flex hud-pill rounded-xl px-3 h-10 items-center gap-2 text-xs">
                <span className="font-orbitron font-bold text-cyan-300">{formatSeatCode(team.seat_no)}</span>
                {clockFormatted && (
                  <>
                    <span className="text-slate-600">|</span>
                    <span className="font-orbitron text-slate-200">{clockFormatted}</span>
                  </>
                )}
              </div>

              {team.pending_glitch_cards > 0 && onOpenGlitchModal && (
                <button
                  type="button"
                  onClick={onOpenGlitchModal}
                  className="h-10 rounded-xl bg-amber-400 hover:bg-amber-300 px-3 text-xs font-orbitron font-bold text-slate-950 flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles size={14} />
                  <span>GLITCH</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  soundEngine.playGameCue('control');
                  const next = !overheadRef.current;
                  overheadRef.current = next;
                  setOverhead(next);
                  camDragRef.current.yawOffset = 0;
                  camDragRef.current.pitch = next ? 0.72 : 0.34;
                }}
                title="Cycle Camera Angle"
                className="hud-pill px-3 h-10 rounded-xl font-orbitron font-bold text-[11px] text-amber-200 hover:border-amber-400 transition flex items-center gap-1.5 cursor-pointer"
              >
                <Camera size={14} />
                <span>{overhead ? 'OVERHEAD' : 'CHASE'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleMute}
                title="Toggle Audio"
                className="hud-pill w-10 h-10 rounded-xl flex items-center justify-center hover:border-cyan-400 transition cursor-pointer"
              >
                {muted ? <VolumeX size={16} className="text-rose-400" /> : <Volume2 size={16} className="text-cyan-200" />}
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                title="Toggle Fullscreen"
                className="hud-pill w-10 h-10 rounded-xl flex items-center justify-center hover:border-cyan-400 transition cursor-pointer"
              >
                {isFullscreen ? <Minimize2 size={16} className="text-cyan-200" /> : <Maximize2 size={16} className="text-cyan-200" />}
              </button>

              <button
                type="button"
                onClick={togglePause}
                className="hud-pill px-3.5 h-10 rounded-xl font-orbitron font-bold text-xs text-cyan-200 hover:border-cyan-400 transition flex items-center gap-1.5 cursor-pointer"
              >
                <Pause size={14} />
                <span className="hidden sm:inline">PAUSE</span>
              </button>
            </div>
          </div>

          {/* LIVE CONTEXTUAL CO-OP CALLOUT & TOAST (fixed slot height prevents layout jump) */}
          <div className="w-full flex flex-col items-center mt-2.5 px-4 gap-1.5">
            <div className="min-h-[38px] flex items-center justify-center">
              {callout && (
                <div
                  className={`px-5 py-2 rounded-2xl font-orbitron font-bold text-xs sm:text-sm tracking-wide backdrop-blur-md text-center border-2 ${
                    callout.tone === 'emerald'
                      ? 'bg-emerald-950/90 border-emerald-400 text-emerald-100 shadow-[0_0_24px_rgba(16,185,129,0.4)]'
                      : callout.tone === 'cyan'
                        ? 'bg-cyan-950/90 border-cyan-400 text-cyan-100 shadow-[0_0_24px_rgba(0,229,255,0.4)]'
                        : 'bg-slate-950/90 border-amber-400/80 text-amber-200 shadow-lg'
                  }`}
                >
                  {callout.text}
                </div>
              )}
            </div>

            <div
              className={`transition-opacity duration-300 px-4 py-1.5 rounded-full bg-emerald-500/25 border border-emerald-300/60 text-emerald-100 font-orbitron text-xs tracking-wider backdrop-blur-md ${
                toastVisible && toast ? 'opacity-100' : 'opacity-0'
              }`}
            >
              {toast || 'ROVER ONLINE'}
            </div>
          </div>

          {/* EXPANDABLE CARGO INVENTORY & MULTIPLAYER HUNT STANDINGS DRAWER */}
          {showInventory && (
            <aside className="fixed top-20 left-3 sm:left-5 z-30 w-80 sm:w-96 hud-pill rounded-2xl p-4 border-cyan-400/50 pointer-events-auto max-h-[60vh] overflow-y-auto">
              <div className="flex items-center justify-between mb-3 pb-2 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <Backpack size={16} className="text-cyan-300" />
                  <h3 className="font-orbitron font-bold text-xs tracking-wider text-white uppercase">
                    Rover Cargo Inventory ({collectedCount}/20)
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowInventory(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>

              {inventoryItems.length === 0 ? (
                <p className="text-xs text-slate-400 py-3 text-center bg-slate-950/60 rounded-xl border border-white/5">
                  Cargo bay empty. Press <b className="text-cyan-300">[K]</b> to ping hidden lunar cores with LIDAR, then drill with <b className="text-cyan-300">[I]</b>!
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-1.5 mb-3">
                  {inventoryItems.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl px-2.5 py-2 bg-slate-950/80 border border-cyan-400/25 flex flex-col gap-0.5"
                    >
                      <div className="flex items-center justify-between text-[10px] font-orbitron">
                        <span className="text-cyan-300 font-bold">{item.id}</span>
                        <span
                          className={
                            item.rarity === 'Ultra'
                              ? 'text-amber-300'
                              : item.rarity === 'Rare'
                                ? 'text-sky-300'
                                : 'text-emerald-300'
                          }
                        >
                          {item.rarity}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-white truncate">{item.name}</div>
                      <div className="text-[10px] text-slate-400 truncate">{item.mineral}</div>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2 border-t border-white/10">
                <div className="flex items-center justify-between text-[10px] font-orbitron text-slate-400 mb-1.5">
                  <span className="inline-flex items-center gap-1 text-orange-300">
                    <Users size={12} /> ARENA SAMPLE LEADERS
                  </span>
                  <span>+6 PTS / CORE</span>
                </div>
                <div className="space-y-1 max-h-36 overflow-y-auto">
                  {arenaStandings.slice(0, 6).map((row, idx) => {
                    const livery = getLivery(row.liveryIndex);
                    return (
                      <div
                        key={row.teamId}
                        className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs border ${
                          row.isSelf
                            ? 'bg-cyan-500/15 border-cyan-400/50 text-white'
                            : 'bg-slate-950/60 border-white/5 text-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-orbitron text-[10px] text-slate-400 w-4">#{idx + 1}</span>
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ background: livery.primary }} />
                          <span className="truncate font-semibold">
                            C{String(row.seatNo).padStart(2, '0')} {row.teamName}
                          </span>
                        </div>
                        <span className="font-orbitron font-bold text-cyan-300">{row.cores} cores</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </aside>
          )}

          {/* ROBOTIC DRILL & SAMPLE EXTRACTION HUD */}
          {activeSample && phase === 'running' && (
            <div className="fixed bottom-36 sm:bottom-28 left-1/2 -translate-x-1/2 hud-pill rounded-2xl px-6 py-4 flex flex-col items-center gap-2.5 border-2 border-cyan-400 shadow-[0_0_32px_rgba(0,229,255,0.4)] pointer-events-auto">
              <div className="flex items-center gap-2">
                <span
                  className={`mars-keycap mars-keycap-sm mars-keycap-alert ${
                    activeKeyBadges.drill ? 'mars-keycap-active' : ''
                  }`}
                >
                  I
                </span>
                <span
                  className={`font-orbitron font-extrabold text-xs sm:text-sm tracking-wider ${
                    inDrillZone && telemetry.drillTicks > 0 ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {telemetry.drillTicks > 0
                    ? inDrillZone
                      ? 'IN GREEN LOCK ZONE — RELEASE [I] NOW!'
                      : `DRILLING ${activeSample.name.toUpperCase()}...`
                    : `HIDDEN CORE READY — HOLD [I] TO EXTRACT`}
                </span>
              </div>

              <button
                type="button"
                {...bindHoldControl('drill')}
                aria-label="Hold to drill lunar core"
                className="relative w-64 h-6 rounded-full bg-slate-950 border-2 border-cyan-400/80 overflow-hidden cursor-pointer"
              >
                <div
                  className="absolute top-0 bottom-0 bg-emerald-400/90 border-x-2 border-white flex items-center justify-center"
                  style={{
                    left: `${activeSample.low}%`,
                    width: `${activeSample.high - activeSample.low}%`,
                  }}
                >
                  <span className="text-[9px] font-orbitron font-black text-slate-950 tracking-tighter">
                    LOCK
                  </span>
                </div>
                <div
                  className="absolute top-0 bottom-0 w-2 bg-white shadow-[0_0_10px_#fff]"
                  style={{ left: `${telemetry.drillGauge}%` }}
                />
              </button>

              <div className="text-[11px] text-slate-300">
                1. Hold <b className="text-white">[I]</b> until white bar enters{' '}
                <b className="text-emerald-400">GREEN LOCK</b> &bull; 2. Release <b className="text-white">[I]</b>!
              </div>
            </div>
          )}

          {/* BOTTOM-LEFT: TACTICAL LUNAR RADAR (Does NOT leak un-pinged hidden samples) */}
          <div className="fixed bottom-3 left-3 sm:bottom-5 sm:left-5 pointer-events-none hidden sm:block">
            <div className="hud-pill rounded-2xl p-3 border-cyan-400/40">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5">
                  <Radio size={12} className="text-cyan-300" />
                  <span className="text-[10px] font-orbitron font-bold tracking-widest text-cyan-300 uppercase">
                    Lunar Radar
                  </span>
                </div>
                <span className="text-[10px] font-orbitron font-bold text-slate-300">
                  {roverSectors[environment.sector]?.name.toUpperCase()}
                </span>
              </div>

              <canvas
                ref={miniCanvasRef}
                style={{ width: 216, height: 216 }}
                className="rounded-xl border border-cyan-400/20 bg-[#050914] block"
              />

              <div className="mt-1.5 flex items-center justify-between text-[9px] font-orbitron text-slate-400">
                <span className="text-cyan-300">[K] LIDAR REVEALS CORES</span>
                <span className="text-emerald-300">CENTER: HUB</span>
              </div>
            </div>
          </div>

          {/* BOTTOM-RIGHT: OPERATOR CONSOLE */}
          <div className="fixed bottom-3 right-3 sm:bottom-5 sm:right-5 pointer-events-auto">
            <div className="hud-pill rounded-2xl p-3 w-72 sm:w-80 border-cyan-400/45">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-orbitron font-bold tracking-widest text-cyan-300 uppercase">
                  Operator Console
                </span>
                <span
                  className={`font-orbitron font-bold text-[11px] ${
                    aligned
                      ? environment.charging
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                      : 'text-amber-300'
                  }`}
                >
                  {aligned
                    ? environment.charging
                      ? 'OUTPOST BOOST +++'
                      : environment.storm
                        ? 'SHADOW DIM +'
                        : 'SOLAR LOCKED +'
                    : environment.sunDelta < 0
                      ? 'HOLD [J] ↺ TO ALIGN'
                      : 'HOLD [L] ↻ TO ALIGN'}
                </span>
              </div>

              {/* LINEAR SUN-ALIGNMENT TRACKER BAR */}
              <div className="bg-slate-950/90 rounded-xl p-2 border border-slate-700/80 mb-2">
                <div className="flex items-center justify-between text-[10px] font-orbitron mb-1">
                  <button
                    type="button"
                    {...bindHoldControl('solarLeft')}
                    className={`flex items-center gap-1 cursor-pointer ${
                      !aligned && environment.sunDelta < 0 ? 'text-amber-300 font-bold' : 'text-slate-400'
                    }`}
                  >
                    <span
                      className={`mars-keycap mars-keycap-sm ${
                        activeKeyBadges.solarLeft ? 'mars-keycap-active' : ''
                      }`}
                    >
                      J
                    </span>
                    <span>&#8634; LEFT</span>
                  </button>
                  <span className="text-amber-300 inline-flex items-center gap-1">
                    <Sun size={11} /> SUN TRACKER
                  </span>
                  <button
                    type="button"
                    {...bindHoldControl('solarRight')}
                    className={`flex items-center gap-1 cursor-pointer ${
                      !aligned && environment.sunDelta > 0 ? 'text-amber-300 font-bold' : 'text-slate-400'
                    }`}
                  >
                    <span>RIGHT &#8635;</span>
                    <span
                      className={`mars-keycap mars-keycap-sm ${
                        activeKeyBadges.solarRight ? 'mars-keycap-active' : ''
                      }`}
                    >
                      L
                    </span>
                  </button>
                </div>

                <div className="relative w-full h-4 rounded-full bg-slate-900 border border-slate-700 overflow-hidden">
                  <div
                    className={`absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-12 border-x-2 ${
                      aligned
                        ? 'bg-emerald-500/35 border-emerald-400'
                        : 'bg-rose-500/20 border-rose-400'
                    }`}
                  />
                  <div
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-amber-300 shadow-[0_0_10px_#ffd166] transition-all duration-75"
                    style={{ left: `${sunMarkerPct}%` }}
                  />
                </div>
              </div>

              {/* OPERATOR ACTION PILLS */}
              <div className="grid grid-cols-2 gap-2 text-[10px] font-orbitron">
                <button
                  type="button"
                  {...bindHoldControl('drill')}
                  className={`rounded-xl px-2.5 py-1.5 border flex items-center gap-2 text-left cursor-pointer ${
                    activeSample
                      ? 'bg-cyan-500/20 border-cyan-400'
                      : 'bg-slate-900/90 border-slate-700'
                  }`}
                >
                  <span
                    className={`mars-keycap mars-keycap-sm ${
                      activeKeyBadges.drill ? 'mars-keycap-active' : ''
                    }`}
                  >
                    I
                  </span>
                  <div>
                    <div className="text-slate-400 text-[9px]">DRILL ARM</div>
                    <div className={activeSample ? 'text-emerald-300 font-bold' : 'text-slate-300 font-bold'}>
                      {activeSample ? (telemetry.drillTicks > 0 ? 'DRILLING!' : 'HOLD [I]!') : 'STANDBY'}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={scanCooldownSec > 0 || telemetry.battery < 2.5}
                  onClick={() => {
                    if (phaseRef.current === 'running' && !lockedRef.current) {
                      pulseRef.current |= roverControl.scan;
                    }
                  }}
                  className="rounded-xl px-2.5 py-1.5 border bg-slate-900/90 border-slate-700 hover:border-cyan-400 flex items-center gap-2 text-left cursor-pointer disabled:opacity-60"
                >
                  <span
                    className={`mars-keycap mars-keycap-sm ${
                      activeKeyBadges.scan ? 'mars-keycap-active' : ''
                    }`}
                  >
                    K
                  </span>
                  <div>
                    <div className="text-slate-400 text-[9px] flex items-center gap-1">
                      <Radar size={10} /> LIDAR PING
                    </div>
                    <div className={scanCooldownSec > 0 ? 'text-slate-400 font-bold' : 'text-cyan-300 font-bold'}>
                      {scanCooldownSec > 0 ? `${scanCooldownSec}s` : 'READY'}
                    </div>
                  </div>
                </button>
              </div>
            </div>
          </div>

          {/* OPTIONAL ON-SCREEN TOUCH / CLICK DRIVE CONTROLS */}
          {showTouchControls && (
            <div className="fixed inset-x-0 bottom-36 px-4 flex items-end justify-between pointer-events-none">
              <div className="grid grid-cols-3 gap-1.5 w-36 pointer-events-auto">
                <div />
                <button type="button" className="mars-touch-btn h-11" {...bindHoldControl('drive')}>
                  &#9650;
                </button>
                <div />
                <button type="button" className="mars-touch-btn h-11" {...bindHoldControl('left')}>
                  &#9664;
                </button>
                <button type="button" className="mars-touch-btn h-11" {...bindHoldControl('reverse')}>
                  &#9660;
                </button>
                <button type="button" className="mars-touch-btn h-11" {...bindHoldControl('right')}>
                  &#9654;
                </button>
                <button
                  type="button"
                  className="mars-touch-btn col-span-3 h-9 text-[10px] text-amber-200"
                  {...bindHoldControl('brake')}
                >
                  BRAKE
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5 w-36 pointer-events-auto">
                <div />
                <button
                  type="button"
                  className="mars-touch-btn h-11 text-cyan-300 text-xs"
                  {...bindHoldControl('drill')}
                >
                  DRILL
                </button>
                <div />
                <button
                  type="button"
                  className="mars-touch-btn h-11 text-amber-300 text-xs"
                  {...bindHoldControl('solarLeft')}
                >
                  &#9728;&#8634;
                </button>
                <button
                  type="button"
                  className="mars-touch-btn h-11 text-sky-300 text-xs"
                  onClick={() => {
                    if (phaseRef.current === 'running') pulseRef.current |= roverControl.scan;
                  }}
                >
                  SCAN
                </button>
                <button
                  type="button"
                  className="mars-touch-btn h-11 text-amber-300 text-xs"
                  {...bindHoldControl('solarRight')}
                >
                  &#9728;&#8635;
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =========================================================
           SCREEN 5: PAUSE OVERLAY
           ========================================================= */}
      {phase === 'paused' && (
        <section className="mars-screen px-4 bg-slate-950/78 backdrop-blur-md">
          <div className="sci-panel rounded-3xl max-w-sm w-full p-7 text-center">
            <p className="text-xs font-orbitron tracking-widest text-cyan-400 uppercase mb-1">
              Mission Paused
            </p>
            <h2 className="font-orbitron font-extrabold text-3xl text-white mb-6">PAUSED</h2>
            <div className="flex flex-col gap-3">
              <button
                type="button"
                disabled={locked}
                onClick={togglePause}
                className="btn-mars-primary py-3.5 rounded-xl font-orbitron font-bold text-sm tracking-wider text-white"
              >
                RESUME EXPEDITION
              </button>
              <button
                type="button"
                disabled={locked}
                onClick={launchExpedition}
                className="btn-mars-cyan py-3 rounded-xl font-orbitron font-bold text-sm tracking-wider text-cyan-100"
              >
                RESTART FROM {padLabel}
              </button>
              <button
                type="button"
                onClick={() => updatePhase('title')}
                className="py-3 rounded-xl bg-slate-800/80 border border-slate-600 font-orbitron font-bold text-sm tracking-wider text-slate-300 hover:text-white cursor-pointer"
              >
                MAIN MENU
              </button>
            </div>
          </div>
        </section>
      )}

      {/* =========================================================
           SCREEN 6: MISSION DEBRIEF
           ========================================================= */}
      {(phase === 'arrived' || phase === 'failed') && (
        <section className="mars-screen mars-scanlines px-4 bg-slate-950/85 backdrop-blur-md">
          <div className="sci-panel rounded-3xl max-w-lg w-full p-7 sm:p-8 text-center">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl mb-3 bg-white/5 border border-white/15">
              {phase === 'arrived' ? (
                <Award size={30} className="text-amber-300" />
              ) : (
                <AlertTriangle size={30} className="text-rose-400" />
              )}
            </div>
            <p
              className={`text-xs font-orbitron tracking-widest uppercase mb-1 ${
                phase === 'arrived' ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {phase === 'arrived' ? 'Lunar Cargo Banked' : 'Expedition Terminated'}
            </p>
            <h2 className="font-orbitron font-black text-3xl sm:text-4xl text-white mb-2">
              {phase === 'arrived' ? 'MISSION COMPLETE' : 'MISSION FAILED'}
            </h2>
            <p className="text-sm text-slate-300 mb-6">
              {phase === 'arrived'
                ? `Stored ${collectedCount} lunar core${collectedCount > 1 ? 's' : ''} in Cargo Inventory (+${projectedPoints} mission pts).`
                : telemetry.status === 'depleted'
                  ? 'Rover battery depleted. Track the Sun [J/L] to keep solar wings charged.'
                  : '5-minute expedition expired with 0 lunar cores collected.'}
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
              <div className="rounded-2xl p-3 bg-slate-900/85 border border-slate-700">
                <div className="text-[10px] font-orbitron text-slate-400">CORES</div>
                <div className="font-orbitron font-bold text-lg text-cyan-300 mt-0.5">
                  {collectedCount}/20
                </div>
              </div>
              <div className="rounded-2xl p-3 bg-slate-900/85 border border-slate-700">
                <div className="text-[10px] font-orbitron text-slate-400">POINTS</div>
                <div className="font-orbitron font-bold text-lg text-emerald-300 mt-0.5">
                  +{projectedPoints}
                </div>
              </div>
              <div className="rounded-2xl p-3 bg-slate-900/85 border border-slate-700">
                <div className="text-[10px] font-orbitron text-slate-400">BATTERY</div>
                <div className="font-orbitron font-bold text-lg text-white mt-0.5">
                  {batteryPct}%
                </div>
              </div>
              <div className="rounded-2xl p-3 bg-slate-900/85 border border-slate-700">
                <div className="text-[10px] font-orbitron text-slate-400">RANK</div>
                <div className="font-orbitron font-black text-lg text-amber-300 mt-0.5">
                  {debriefRank}
                </div>
              </div>
            </div>

            {submitError && (
              <p
                role="alert"
                className="mb-4 rounded-xl border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-xs text-rose-200"
              >
                {submitError}
              </p>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              {phase === 'arrived' ? (
                <button
                  type="button"
                  disabled={submitting || saving || locked || saved}
                  onClick={() => void submitRun()}
                  className="btn-mars-primary flex-1 py-3.5 rounded-xl font-orbitron font-bold text-sm tracking-wider text-white flex items-center justify-center gap-2"
                >
                  <Flag size={16} />
                  <span>
                    {saved
                      ? 'SCORE SAVED'
                      : saving || submitting
                        ? 'SAVING MISSION...'
                        : 'SUBMIT MISSION SCORE'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={locked}
                  onClick={launchExpedition}
                  className="btn-mars-primary flex-1 py-3.5 rounded-xl font-orbitron font-bold text-sm tracking-wider text-white flex items-center justify-center gap-2"
                >
                  <RotateCcw size={16} />
                  <span>PLAY AGAIN</span>
                </button>
              )}

              <button
                type="button"
                disabled={locked}
                onClick={phase === 'arrived' ? launchExpedition : () => updatePhase('title')}
                className="btn-mars-cyan flex-1 py-3.5 rounded-xl font-orbitron font-bold text-sm tracking-wider text-cyan-100"
              >
                {phase === 'arrived' ? 'RETRY HUNT' : 'MAIN MENU'}
              </button>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
