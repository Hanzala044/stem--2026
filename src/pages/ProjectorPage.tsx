import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  isSupabaseConfigured,
  subscribeToBatchRealtime,
  supabase,
  unsubscribeChannel,
} from '../lib/supabase';
import { useServerClock } from '../lib/clockSync';
import type { Batch, RaceEvent, TeamPublic } from '../types/game';
import {
  ThreeGrandPrixEngine,
  type BannerPayload,
  type CameraMode,
  type CarHudSnapshot,
} from '../components/projector/ThreeGrandPrixEngine';

interface FeedItem {
  id: number;
  icon: string;
  message: string;
  timeStr: string;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export const ProjectorPage: React.FC = () => {
  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const carLabelsRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ThreeGrandPrixEngine | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const feedIdRef = useRef(1);
  const lastLiveCountdownBatchRef = useRef<string | null>(null);
  const lastLiveFinishedBatchRef = useRef<string | null>(null);

  // Supabase Live State
  const [batch, setBatch] = useState<Batch | null>(null);
  const [teams, setTeams] = useState<TeamPublic[]>([]);
  const [serverNow, setServerNow] = useState<string | null>(null);

  // HUD State (driven at 4Hz by ThreeGrandPrixEngine)
  const [hudCars, setHudCars] = useState<CarHudSnapshot[]>([]);
  const [demoRemainingSec, setDemoRemainingSec] = useState(35 * 60);
  const [demoStarLap, setDemoStarLap] = useState(false);
  const [vault1Winner, setVault1Winner] = useState<string | null>(null);
  const [vault2Winner, setVault2Winner] = useState<string | null>(null);
  const [vault3Winner, setVault3Winner] = useState<string | null>(null);

  // UI Controls State
  const [cameraMode, setCameraModeState] = useState<CameraMode>('auto');
  const [muted, setMuted] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [showAllTeams, setShowAllTeams] = useState(false);
  const [simRunning, setSimRunning] = useState(true);
  const [dockHidden, setDockHidden] = useState(false);

  // Overlays State
  const [banner, setBanner] = useState<(BannerPayload & { key: number }) | null>(null);
  const [feedItems, setFeedItems] = useState<FeedItem[]>([]);
  const [lightsOverlay, setLightsOverlay] = useState<{
    visible: boolean;
    litCount: number;
    go: boolean;
    text: string;
  }>({ visible: false, litCount: 0, go: false, text: 'ENGINES READY...' });
  const [podiumTop3, setPodiumTop3] = useState<CarHudSnapshot[] | null>(null);

  const serverClock = useServerClock(serverNow, batch?.ends_at, batch?.status, batch?.paused_at);
  const isLive = Boolean(batch);
  const isLiveStarLap = Boolean(
    batch?.star_lap_until && serverClock.secondsUntil(batch.star_lap_until) > 0
  );
  const starLapActive = isLive ? isLiveStarLap : demoStarLap;

  const formattedClock = useMemo(() => {
    if (batch) {
      if (batch.ends_at && (batch.status === 'RUNNING' || batch.status === 'PAUSED')) {
        return serverClock.formatted;
      }
      return `${String(Math.floor((batch.duration_sec ?? 2100) / 60)).padStart(2, '0')}:00`;
    }
    return formatClock(demoRemainingSec);
  }, [batch, serverClock.formatted, demoRemainingSec]);

  const remainingForFeed = batch
    ? batch.ends_at && (batch.status === 'RUNNING' || batch.status === 'PAUSED')
      ? serverClock.remainingSec
      : batch.duration_sec ?? 2100
    : demoRemainingSec;

  const remainingForFeedRef = useRef(remainingForFeed);
  remainingForFeedRef.current = remainingForFeed;

  const showBanner = useCallback((payload: BannerPayload) => {
    setBanner({ ...payload, key: Date.now() });
    if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => {
      setBanner(null);
    }, 3150);
  }, []);

  const pushFeed = useCallback((icon: string, message: string) => {
    const timeStr = formatClock(remainingForFeedRef.current);
    const id = feedIdRef.current++;
    setFeedItems((prev) => [{ id, icon, message, timeStr }, ...prev].slice(0, 12));
  }, []);

  // Initialize Three.js Grand Prix Engine once
  useEffect(() => {
    if (!canvasContainerRef.current || !carLabelsRef.current) return;

    const engine = new ThreeGrandPrixEngine({
      onHudTick: (snap) => {
        setHudCars(snap.cars);
        setDemoRemainingSec(snap.raceRemainingSec);
        setDemoStarLap(snap.starLapActive);
        setVault1Winner(snap.vault1Winner);
        setVault2Winner(snap.vault2Winner);
        setVault3Winner(snap.vault3Winner);
      },
      onBanner: showBanner,
      onFeed: pushFeed,
      onPodium: (top3) => setPodiumTop3(top3),
    });

    engineRef.current = engine;
    engine.init(canvasContainerRef.current, carLabelsRef.current, isSupabaseConfigured);

    return () => {
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
      engine.destroy();
      engineRef.current = null;
    };
  }, [showBanner, pushFeed]);

  // Load most recent batch from Supabase (if configured)
  useEffect(() => {
    if (!supabase || !isSupabaseConfigured) return;
    const client = supabase;
    let cancelled = false;

    const loadLatestBatch = async () => {
      const { data: batches } = await client
        .from('batches')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(1);

      if (cancelled || !batches || batches.length === 0) return;
      const latest = batches[0] as Batch;
      setBatch(latest);
      setServerNow(new Date().toISOString());

      const [{ data: teamRows }, { data: eventRows }] = await Promise.all([
        client
          .from('teams_public')
          .select('*')
          .eq('batch_id', latest.id)
          .order('seat_no', { ascending: true }),
        client
          .from('race_events')
          .select('*')
          .eq('batch_id', latest.id)
          .order('id', { ascending: false })
          .limit(12),
      ]);

      if (!cancelled) {
        setTeams((teamRows as TeamPublic[]) ?? []);
        if (eventRows && eventRows.length > 0) {
          const mapped = (eventRows as RaceEvent[]).map((ev) => ({
            id: ev.id,
            icon:
              ev.event_type === 'RED_SHELL'
                ? '🐢'
                : ev.event_type === 'CODE_GLITCH'
                ? '🌀'
                : ev.event_type === 'NITRO'
                ? '🔥'
                : ev.event_type === 'VAULT_UNLOCK'
                ? '🔓'
                : ev.event_type === 'SHIELD_BLOCK'
                ? '🛡️'
                : ev.event_type === 'BREAKDOWN'
                ? '💥'
                : ev.event_type === 'STAR_LAP'
                ? '⭐'
                : ev.event_type === 'RACE_FINISH'
                ? '🏆'
                : '🏁',
            message: ev.message,
            timeStr: new Date(ev.created_at).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            }),
          }));
          setFeedItems(mapped);
        }
      }
    };

    void loadLatestBatch();
    const pollId = window.setInterval(() => {
      void loadLatestBatch();
    }, 3000);

    return () => {
      cancelled = true;
      window.clearInterval(pollId);
    };
  }, []);

  // Live Supabase Realtime subscription
  useEffect(() => {
    if (!batch?.id || !isSupabaseConfigured) return;

    const channel = subscribeToBatchRealtime(batch.id, {
      onBatchChange: (updated) => {
        setBatch(updated);
        setServerNow(new Date().toISOString());
      },
      onTeamChange: (updatedTeam) => {
        setTeams((prev) => {
          const exists = prev.some((t) => t.id === updatedTeam.id);
          if (!exists) return [...prev, updatedTeam].sort((a, b) => a.seat_no - b.seat_no);
          return prev.map((t) => (t.id === updatedTeam.id ? { ...t, ...updatedTeam } : t));
        });
      },
      onRaceEvent: (newEvent) => {
        engineRef.current?.triggerLiveEventEffect(newEvent);
        setFeedItems((prev) => [
          {
            id: newEvent.id,
            icon:
              newEvent.event_type === 'RED_SHELL' ? '🐢'
                : newEvent.event_type === 'CODE_GLITCH' ? '🌀'
                : newEvent.event_type === 'NITRO' ? '🔥'
                : newEvent.event_type === 'VAULT_UNLOCK' ? '🔓'
                : newEvent.event_type === 'SHIELD_BLOCK' ? '🛡️'
                : newEvent.event_type === 'BREAKDOWN' ? '💥'
                : newEvent.event_type === 'STAR_LAP' ? '⭐'
                : newEvent.event_type === 'RACE_FINISH' ? '🏆'
                : '🏁',
            message: newEvent.message,
            timeStr: new Date(newEvent.created_at).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            }),
          },
          ...prev.filter((item) => item.id !== newEvent.id),
        ].slice(0, 12));
      },
    });

    return () => unsubscribeChannel(channel);
  }, [batch?.id]);

  // Same-browser instant sync from Player / Mini-Game tabs via BroadcastChannel
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const bc = new BroadcastChannel('code_heist_projector_sync');
    bc.onmessage = (event) => {
      const payload = event.data as {
        type?: string;
        teamId?: string;
        teamName?: string;
        seatNo?: number;
        score?: number;
        pointsDelta?: number;
        gameName?: string;
        rank?: number;
      } | null;
      if (!payload || payload.type !== 'STAGE_CLEAR') return;

      if (payload.teamId && typeof payload.score === 'number') {
        const nextScore = payload.score;
        setTeams((prev) =>
          prev.some((t) => t.id === payload.teamId)
            ? prev.map((t) =>
                t.id === payload.teamId ? { ...t, score: Math.max(t.score, nextScore) } : t
              )
            : prev
        );
      }

      const teamLabel = payload.teamName || (payload.seatNo ? `Seat ${payload.seatNo}` : 'PILOT');
      const gameLabel = payload.gameName || 'STAGE';
      const ptsStr = typeof payload.pointsDelta === 'number' && payload.pointsDelta > 0
        ? `+${payload.pointsDelta} PTS`
        : 'CLEARED';
      const rankStr = typeof payload.rank === 'number' && payload.rank > 0 ? ` • P${payload.rank}` : '';

      const syntheticEvent: RaceEvent = {
        id: Date.now(),
        batch_id: batch?.id ?? 'local',
        event_type: 'ANNOUNCEMENT',
        actor_team_id: payload.teamId ?? null,
        target_team_id: null,
        message: `${teamLabel} cleared ${gameLabel} (${ptsStr}${rankStr})`,
        meta: {
          stage_clear: true,
          points: payload.pointsDelta ?? 0,
          score: payload.score ?? undefined,
        },
        created_at: new Date().toISOString(),
      };

      if (engineRef.current) {
        engineRef.current.triggerLiveEventEffect(syntheticEvent);
      } else {
        showBanner({
          kicker: 'STAGE CLEARED!',
          title: syntheticEvent.message.toUpperCase(),
          sub: `${ptsStr}${rankStr}`,
          icon: '🏁',
          gradientClass: 'from-amber-500 via-rose-500 to-indigo-600',
        });
        pushFeed('🏁', syntheticEvent.message);
      }
    };
    return () => bc.close();
  }, [batch?.id, showBanner, pushFeed]);

  // Sync live teams & batch status into Three.js engine
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;

    const v1Name = batch?.vault1_first_team_id
      ? teams.find((t) => t.id === batch.vault1_first_team_id)?.team_name ?? null
      : null;
    const v2Name = batch?.vault2_first_team_id
      ? teams.find((t) => t.id === batch.vault2_first_team_id)?.team_name ?? null
      : null;
    const v3Team = teams.find((t) => t.status === 'FINISHED');

    engine.syncLiveTeams(teams, {
      isLive: isSupabaseConfigured || Boolean(batch),
      isStarLap: isLiveStarLap,
      vault1Winner: v1Name,
      vault2Winner: v2Name,
      vault3Winner: v3Team?.team_name ?? null,
    });
  }, [batch, teams, isLiveStarLap]);

  // Trigger F1 Lights Out sequence when live batch enters COUNTDOWN
  const runLightsOutSequence = useCallback((isDemo: boolean) => {
    const engine = engineRef.current;
    if (!engine) return;

    if (isDemo) {
      engine.resetRaceDemo(true);
      engine.simRunning = false;
      setSimRunning(false);
    }

    setLightsOverlay({ visible: true, litCount: 0, go: false, text: 'ENGINES READY...' });

    for (let i = 0; i < 5; i++) {
      window.setTimeout(() => {
        engineRef.current?.audio.beep(false);
        setLightsOverlay({
          visible: true,
          litCount: i + 1,
          go: false,
          text: `${5 - i}...`,
        });
      }, 550 + i * 650);
    }

    window.setTimeout(() => {
      engineRef.current?.audio.beep(true);
      setLightsOverlay({
        visible: true,
        litCount: 5,
        go: true,
        text: 'LIGHTS OUT — RACE ON!',
      });
      if (isDemo && engineRef.current) {
        engineRef.current.simRunning = true;
        setSimRunning(true);
        pushFeed('🚦', 'LIGHTS OUT! Batch 01 is LIVE — 20 F1 Cars away!');
      }
      engineRef.current?.launchLaunchBoost();
      window.setTimeout(() => {
        setLightsOverlay((prev) => ({ ...prev, visible: false }));
      }, 1100);
    }, 550 + 5 * 650 + 500);
  }, [pushFeed]);

  useEffect(() => {
    if (!batch) return;
    if (batch.status === 'COUNTDOWN' && lastLiveCountdownBatchRef.current !== batch.id) {
      lastLiveCountdownBatchRef.current = batch.id;
      runLightsOutSequence(false);
    }
    if (
      batch.status === 'FINISHED' &&
      lastLiveFinishedBatchRef.current !== batch.id &&
      engineRef.current
    ) {
      lastLiveFinishedBatchRef.current = batch.id;
      engineRef.current.triggerDemoPodium();
    }
  }, [batch, runLightsOutSequence]);

  // UI Control Handlers
  const handleSetCameraMode = (mode: CameraMode) => {
    setCameraModeState(mode);
    if (engineRef.current) engineRef.current.cameraMode = mode;
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    if (engineRef.current) engineRef.current.audio.muted = next;
  };

  const handleToggleLabels = () => {
    const next = !showLabels;
    setShowLabels(next);
    if (engineRef.current) engineRef.current.showCarLabels = next;
  };

  const handleToggleSimulation = () => {
    const next = !simRunning;
    setSimRunning(next);
    if (engineRef.current) engineRef.current.simRunning = next;
  };

  const displayedCars = showAllTeams ? hudCars : hudCars.slice(0, 10);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0c192c] select-none">
      {/* 3D WebGL Scene Container */}
      <div
        ref={canvasContainerRef}
        id="canvas-container"
        className="fixed inset-0 w-full h-full cursor-grab active:cursor-grabbing"
      />

      {/* Crisp 2D Projected Floating Team Badges over 3D F1 Cars */}
      <div
        ref={carLabelsRef}
        id="car-labels-layer"
        className="fixed inset-0 pointer-events-none overflow-hidden z-10"
      />

      {/* Star Lap Fullscreen Golden Aura Frame */}
      {starLapActive && (
        <div
          id="star-lap-frame"
          className="fixed inset-0 pointer-events-none z-20 star-lap-frame"
        />
      )}

      {/* ==================================================================== */}
      {/* TOP BROADCAST HEADER BAR                                             */}
      {/* ==================================================================== */}
      <header className="fixed top-3 left-3 right-3 z-30 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        {/* Left: CODE HEIST Poster Branding */}
        <div className="glass-panel rounded-2xl px-4 py-2 flex items-center gap-3 pointer-events-auto border-l-4 border-l-rose-500">
          <div className="checkered-strip w-3 h-10 rounded-sm shrink-0" />
          <div className="leading-none">
            <div className="flex items-baseline gap-1.5 italic tracking-wider">
              <span className="font-racing text-xl sm:text-2xl logo-code">CODE</span>
              <span className="font-racing text-xl sm:text-2xl logo-heist">HEIST</span>
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="inline-flex items-center gap-1 text-[10px] font-hud font-bold uppercase tracking-widest text-cyan-300">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                AITM • DS LAB
              </span>
              <span className="text-[10px] font-mono-code font-bold px-1.5 py-0.5 rounded bg-white/10 text-amber-300 uppercase">
                {batch ? batch.label : 'BATCH 01'}
              </span>
            </div>
          </div>
        </div>

        {/* Center: Live Race Clock & 3-Vault Sector Progress */}
        <div className="glass-panel rounded-2xl px-4 py-2 flex items-center gap-4 pointer-events-auto">
          <div className="text-center pr-3 border-r border-white/15">
            <div className="text-[9px] font-hud uppercase tracking-widest text-slate-400">
              GRAND PRIX CLOCK
            </div>
            <div className="font-mono-code text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-none mt-0.5">
              {formattedClock}
            </div>
          </div>

          <div className="hidden md:flex items-center gap-2">
            <div className="px-2.5 py-1 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-center">
              <div className="text-[9px] font-hud font-bold text-emerald-300 tracking-wider">
                VAULT 1 • EASY
              </div>
              <div className="text-[10px] font-bold text-white truncate max-w-[105px]">
                {vault1Winner ?? 'OPEN'}
              </div>
            </div>
            <div className="text-slate-500 font-bold text-xs">▶</div>
            <div className="px-2.5 py-1 rounded-xl bg-amber-500/20 border border-amber-400/40 text-center">
              <div className="text-[9px] font-hud font-bold text-amber-300 tracking-wider">
                VAULT 2 • MED
              </div>
              <div className="text-[10px] font-bold text-white truncate max-w-[105px]">
                {vault2Winner ?? 'LOCKED'}
              </div>
            </div>
            <div className="text-slate-500 font-bold text-xs">▶</div>
            <div className="px-2.5 py-1 rounded-xl bg-rose-500/20 border border-rose-400/40 text-center">
              <div className="text-[9px] font-hud font-bold text-rose-300 tracking-wider">
                CASTLE VAULT
              </div>
              <div className="text-[10px] font-bold text-white truncate max-w-[105px]">
                {vault3Winner ?? 'FINISH'}
              </div>
            </div>
          </div>

          {starLapActive && (
            <div className="px-3 py-1 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 font-racing text-xs tracking-wider shadow-lg animate-bounce">
              ★ 1.5x STAR LAP
            </div>
          )}
        </div>

        {/* Right: Broadcast Camera Selector & Audio Toggle */}
        <div className="glass-panel rounded-2xl px-2.5 py-1.5 flex items-center gap-1.5 pointer-events-auto">
          {(
            [
              ['auto', 'TV AUTO'],
              ['chase', 'CHASE'],
              ['hero', 'POSTER'],
              ['overview', 'TRACK'],
              ['orbit', 'ORBIT'],
            ] as [CameraMode, string][]
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => handleSetCameraMode(mode)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-hud font-bold tracking-wider transition ${
                cameraMode === mode
                  ? 'bg-rose-600 text-white shadow'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              {label}
            </button>
          ))}

          <div className="w-px h-5 bg-white/15 mx-0.5" />

          <button
            type="button"
            onClick={handleToggleMute}
            title="Toggle Arcade Audio"
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition"
          >
            {muted ? '🔇' : '🔊'}
          </button>
          <button
            type="button"
            onClick={handleToggleLabels}
            title="Toggle Car Badges"
            className={`p-2 rounded-xl text-xs font-hud font-bold transition ${
              showLabels
                ? 'bg-cyan-500/25 border border-cyan-400/40 text-cyan-200'
                : 'bg-white/10 text-slate-400'
            }`}
          >
            TAGS
          </button>
        </div>
      </header>

      {/* ==================================================================== */}
      {/* RIGHT FLOATING F1 TIMING TOWER + LIVE EVENT FEED                     */}
      {/* ==================================================================== */}
      <aside className="fixed top-20 right-3 bottom-3 w-72 xl:w-80 z-30 flex flex-col gap-2.5 pointer-events-none">
        {/* Live Leaderboard Tower */}
        <div className="glass-panel rounded-2xl flex flex-col overflow-hidden flex-1 min-h-0 pointer-events-auto">
          <div className="px-3.5 py-2.5 bg-gradient-to-r from-rose-600/90 via-rose-500/80 to-orange-500/80 flex items-center justify-between border-b border-white/15">
            <div className="flex items-center gap-2">
              <span className="text-sm">🏁</span>
              <span className="font-racing text-xs tracking-widest text-white uppercase">
                LIVE TELEMETRY
              </span>
            </div>
            {hudCars.length > 10 && (
              <button
                type="button"
                onClick={() => setShowAllTeams((v) => !v)}
                className="text-[10px] font-hud font-bold px-2 py-0.5 rounded-lg bg-black/30 hover:bg-black/50 text-white transition"
              >
                {showAllTeams ? `ALL ${hudCars.length}` : `TOP 10 / ${hudCars.length}`}
              </button>
            )}
          </div>
          <div className="p-2 space-y-1 overflow-y-auto timing-scroll flex-1">
            {displayedCars.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-slate-400">
                Awaiting teams to register &amp; check in...
              </div>
            ) : (
              displayedCars.map((c) => {
              const vColors = [
                '',
                'bg-emerald-500/25 text-emerald-300',
                'bg-amber-500/25 text-amber-300',
                'bg-rose-500/25 text-rose-300',
                'bg-yellow-400 text-slate-950',
              ];
              const vText = c.vault >= 4 ? 'WIN' : `V${c.vault}`;
              const rankBadge =
                c.rank === 1
                  ? 'bg-amber-400 text-slate-950'
                  : c.rank === 2
                  ? 'bg-slate-200 text-slate-900'
                  : c.rank === 3
                  ? 'bg-orange-400 text-slate-950'
                  : 'bg-white/10 text-slate-300';

              return (
                <div
                  key={c.id}
                  className={`flex items-center gap-2 px-2 py-1.5 rounded-xl transition ${
                    c.rank === 1
                      ? 'bg-amber-400/15 border border-amber-400/35'
                      : 'bg-white/5 border border-white/5'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-md flex items-center justify-center font-racing text-[10px] shrink-0 ${rankBadge}`}
                  >
                    {c.rank}
                  </div>
                  <div
                    className="w-1.5 h-6 rounded-full shrink-0"
                    style={{ background: c.colorHex }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <span className="font-mono-code text-[10px] font-extrabold text-cyan-300">
                        {c.symbol}
                      </span>
                      <span className="text-xs font-bold text-white truncate">{c.name}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-400 leading-none mt-0.5">
                      <span className="font-mono-code">{c.code}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-hud font-bold ${
                          vColors[Math.min(4, Math.max(1, c.vault))]
                        }`}
                      >
                        {vText}
                      </span>
                      <span className="flex items-center gap-0.5 text-[11px]">
                        {c.shield && <span title="Shield Active">🛡️</span>}
                        {c.isNitro && <span title="DRS Nitro">🔥</span>}
                        {c.isFrozen && (
                          <span
                            title={
                              c.freezeType === 'RED_SHELL' ? 'Red Shell Freeze' : '10s Breakdown'
                            }
                          >
                            {c.freezeType === 'RED_SHELL' ? '❄️' : '💥'}
                          </span>
                        )}
                        {c.isGlitch && <span title="Screen Glitch">🌀</span>}
                      </span>
                    </div>
                  </div>
                  <div className="font-mono-code text-sm font-extrabold text-white shrink-0">
                    {Math.round(c.score)}
                  </div>
                </div>
              );
            }))}
          </div>
        </div>

        {/* Esports Live Action Feed */}
        <div className="glass-panel rounded-2xl overflow-hidden shrink-0 h-44 flex flex-col pointer-events-auto">
          <div className="px-3.5 py-2 bg-slate-900/80 border-b border-white/10 flex items-center justify-between">
            <span className="font-hud text-[11px] font-bold tracking-widest text-cyan-300 uppercase flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
              RACE CONTROL FEED
            </span>
            <span className="text-[10px] font-mono-code text-slate-400">
              {hudCars.length} {hudCars.length === 1 ? 'CAR' : 'CARS'}
            </span>
          </div>
          <div className="p-2 space-y-1.5 overflow-y-auto timing-scroll flex-1 text-xs">
            {feedItems.map((item) => (
              <div
                key={item.id}
                className="flex items-start gap-2 px-2 py-1.5 rounded-xl bg-white/5 border border-white/10"
              >
                <span className="text-sm leading-none mt-0.5">{item.icon}</span>
                <div className="min-w-0 flex-1 break-words text-[11px] font-medium leading-snug text-slate-100">
                  {item.message}
                </div>
                <span className="font-mono-code text-[9px] text-slate-400 shrink-0">
                  {item.timeStr}
                </span>
              </div>
            ))}
          </div>
        </div>
      </aside>

      {/* ==================================================================== */}
      {/* CENTER CINEMATIC BROADCAST TOAST BANNER                              */}
      {/* ==================================================================== */}
      {banner && (
        <div
          key={banner.key}
          className="fixed top-24 left-1/2 -translate-x-1/2 z-40 pointer-events-none banner-active"
        >
          <div
            className={`px-7 py-3.5 rounded-2xl border-2 border-white/40 shadow-2xl flex items-center gap-4 bg-gradient-to-r ${banner.gradientClass}`}
          >
            <div className="text-4xl drop-shadow">{banner.icon}</div>
            <div>
              <div className="font-hud text-[11px] font-bold uppercase tracking-[0.22em] text-yellow-200">
                {banner.kicker}
              </div>
              <div className="font-racing text-xl sm:text-2xl text-white tracking-wide drop-shadow">
                {banner.title}
              </div>
              <div className="text-xs font-semibold text-white/90">{banner.sub}</div>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* F1 5-RED-LIGHTS STARTING GANTRY OVERLAY                              */}
      {/* ==================================================================== */}
      {lightsOverlay.visible && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/55 backdrop-blur-sm pointer-events-none">
          <div className="bg-slate-900 border-4 border-slate-700 rounded-3xl px-7 py-6 shadow-2xl">
            <div className="text-center font-hud text-xs font-bold tracking-[0.35em] text-slate-400 mb-4 uppercase">
              CODE HEIST GRAND PRIX • START SEQUENCE
            </div>
            <div className="flex items-center gap-4 sm:gap-6">
              {[0, 1, 2, 3, 4].map((podIdx) => {
                const isLit = podIdx < lightsOverlay.litCount;
                const bulbClass = lightsOverlay.go
                  ? 'f1-light-go'
                  : isLit
                  ? 'f1-light-on'
                  : 'bg-slate-800';
                return (
                  <div
                    key={podIdx}
                    className="flex flex-col gap-2 bg-black p-2.5 rounded-2xl border border-slate-700"
                  >
                    <div
                      className={`w-10 h-10 sm:w-12 sm:h-12 rounded-full border-2 border-slate-700 ${bulbClass}`}
                    />
                    <div
                      className={`w-10 h-10 sm:w-12 sm:h-12 rounded-full border-2 border-slate-700 ${bulbClass}`}
                    />
                  </div>
                );
              })}
            </div>
          </div>
          <div
            className={`mt-6 font-racing text-4xl sm:text-6xl italic tracking-wider drop-shadow-[0_6px_24px_rgba(0,0,0,0.95)] ${
              lightsOverlay.go ? 'text-emerald-400' : 'text-white'
            }`}
          >
            {lightsOverlay.text}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* PODIUM CEREMONY OVERLAY (CASTLE FINISH)                              */}
      {/* ==================================================================== */}
      {podiumTop3 && podiumTop3.length >= 3 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-md p-4">
          <div className="glass-panel rounded-3xl max-w-3xl w-full p-6 sm:p-8 text-center border-2 border-amber-400/50 relative overflow-hidden">
            <div className="checkered-strip h-3 w-full absolute top-0 left-0 right-0" />
            <div className="mt-2 font-hud text-xs font-bold tracking-[0.35em] text-amber-300 uppercase">
              AITM • DS LAB • {batch ? batch.label : 'BATCH 01'} OFFICIAL RESULTS
            </div>
            <h2 className="font-racing text-3xl sm:text-5xl italic text-white mt-1 drop-shadow">
              GRAND PRIX PODIUM
            </h2>

            <div className="grid grid-cols-3 gap-3 sm:gap-5 items-end mt-8 mb-6">
              {[podiumTop3[1], podiumTop3[0], podiumTop3[2]].map((t, i) => {
                const heights = ['h-32', 'h-44', 'h-24'];
                const medals = ['🥈 2ND', '🏆 1ST PLACE', '🥉 3RD'];
                const borders = ['border-slate-300', 'border-amber-400', 'border-orange-400'];
                const darkText = t.colorHex === '#F8FAFC' || t.colorHex === '#EAB308';
                return (
                  <div key={t.id} className="flex flex-col items-center">
                    <div
                      className={`font-mono-code text-lg font-extrabold px-3 py-1 rounded-xl mb-2 border-2 ${borders[i]}`}
                      style={{
                        background: t.colorHex,
                        color: darkText ? '#0f172a' : '#fff',
                      }}
                    >
                      {t.symbol}
                    </div>
                    <div className="font-racing text-sm sm:text-base text-white truncate max-w-full">
                      {t.name}
                    </div>
                    <div className="font-mono-code text-xs text-cyan-300 mb-2">
                      {Math.round(t.score)} PTS
                    </div>
                    <div
                      className={`w-full ${heights[i]} rounded-t-2xl bg-gradient-to-b from-white/20 to-white/5 border-t-4 ${borders[i]} flex flex-col items-center justify-center p-2`}
                    >
                      <div className="font-racing text-sm sm:text-lg text-white">{medals[i]}</div>
                      <div className="text-[10px] font-hud text-slate-300 mt-1">{t.code}</div>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setPodiumTop3(null)}
              className="px-6 py-2.5 rounded-2xl bg-gradient-to-r from-rose-600 to-orange-500 hover:brightness-110 text-white font-racing tracking-wider text-sm shadow-lg transition"
            >
              BACK TO LIVE 3D TRACK
            </button>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* BOTTOM-LEFT INTERACTIVE DIRECTOR DEMO DOCK (TEST ALL LIVE EFFECTS!)  */}
      {/* ==================================================================== */}
      {!isLive && (
        <div className="fixed bottom-3 left-3 z-30 flex flex-col items-start gap-2">
          <button
            type="button"
            onClick={() => setDockHidden((v) => !v)}
            className="glass-panel rounded-xl px-3 py-1.5 text-[11px] font-hud font-bold tracking-wider text-amber-300 hover:text-white flex items-center gap-1.5 transition"
          >
            <span>🎮</span>
            <span>{dockHidden ? 'SHOW LIVE EVENT TESTER' : 'HIDE LIVE EVENT TESTER'}</span>
          </button>

          {!dockHidden && (
            <div className="glass-panel rounded-2xl p-2.5 max-w-[calc(100vw-20rem)] flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => runLightsOutSequence(true)}
                className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:brightness-110 text-white text-[11px] font-hud font-bold tracking-wide shadow transition"
              >
                🚦 LIGHTS OUT
              </button>
              <button
                type="button"
                onClick={handleToggleSimulation}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-hud font-bold tracking-wide shadow transition ${
                  simRunning
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                }`}
              >
                {simRunning ? '⏸ PAUSE RACE' : '▶ RESUME RACE'}
              </button>
              <div className="w-px h-5 bg-white/15 mx-0.5" />
              <button
                type="button"
                onClick={() => engineRef.current?.triggerDemoRedShell()}
                className="px-3 py-1.5 rounded-xl bg-red-500/25 border border-red-400/50 hover:bg-red-500/40 text-red-100 text-[11px] font-hud font-bold transition"
              >
                🐢 RED SHELL
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.triggerDemoGlitch()}
                className="px-3 py-1.5 rounded-xl bg-fuchsia-500/25 border border-fuchsia-400/50 hover:bg-fuchsia-500/40 text-fuchsia-100 text-[11px] font-hud font-bold transition"
              >
                🌀 CODE GLITCH
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.triggerDemoNitro()}
                className="px-3 py-1.5 rounded-xl bg-cyan-500/25 border border-cyan-400/50 hover:bg-cyan-500/40 text-cyan-100 text-[11px] font-hud font-bold transition"
              >
                🔥 DRS NITRO
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.triggerDemoBreakdown()}
                className="px-3 py-1.5 rounded-xl bg-orange-500/25 border border-orange-400/50 hover:bg-orange-500/40 text-orange-100 text-[11px] font-hud font-bold transition"
              >
                💥 10s BREAKDOWN
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.triggerDemoShield()}
                className="px-3 py-1.5 rounded-xl bg-sky-500/25 border border-sky-400/50 hover:bg-sky-500/40 text-sky-100 text-[11px] font-hud font-bold transition"
              >
                🛡️ SHIELD UP
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.triggerDemoStarLap()}
                className="px-3 py-1.5 rounded-xl bg-amber-400/25 border border-amber-300/60 hover:bg-amber-400/45 text-amber-100 text-[11px] font-hud font-bold transition"
              >
                ★ STAR LAP
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.triggerDemoPodium()}
                className="px-3 py-1.5 rounded-xl bg-indigo-500/30 border border-indigo-400/50 hover:bg-indigo-500/50 text-indigo-100 text-[11px] font-hud font-bold transition"
              >
                🏆 CASTLE PODIUM
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.resetRaceDemo(false)}
                className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 text-[11px] font-hud font-bold transition"
                title="Reset All Cars to Starting Grid"
              >
                ↺ RESET
              </button>
            </div>
          )}
        </div>
      )}

      {/* Hint Toast for Orbit Dragging */}
      {cameraMode === 'orbit' && (
        <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 glass-panel rounded-full px-4 py-1 text-[11px] font-hud text-slate-200 pointer-events-none">
          🖱️ Drag to orbit camera • Scroll to zoom
        </div>
      )}
    </div>
  );
};
