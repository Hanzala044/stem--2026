import React, { useEffect, useMemo, useState } from 'react';
import { Volume2, VolumeX, Crown, Trophy, Radio } from 'lucide-react';
import { F1CarSvg } from '../components/shared/F1CarSvg';
import { CodeHeistLogo } from '../components/shared/CodeHeistLogo';
import {
  isSupabaseConfigured,
  subscribeToBatchRealtime,
  supabase,
  unsubscribeChannel,
} from '../lib/supabase';
import { F1_LIVERIES, formatTeamTag, getLivery } from '../lib/liveries';
import { soundEngine } from '../lib/soundEngine';
import { useServerClock } from '../lib/clockSync';
import type { Batch, RaceEvent, TeamPublic } from '../types/game';

/**
 * Vector Piranha Plant emerging from a Mario-Kart green warp pipe
 * for trackside scenery along the sunlit Grand Prix circuit.
 */
const PiranhaPlantSvg: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg viewBox="0 0 64 84" className={className} fill="none" aria-hidden="true">
    {/* Green Stem & Leaves */}
    <path d="M32 54 L32 34" stroke="#16A34A" strokeWidth="6" strokeLinecap="round" />
    <ellipse cx="21" cy="46" rx="9" ry="5" transform="rotate(-22 21 46)" fill="#22C55E" stroke="#14532D" strokeWidth="1.5" />
    <ellipse cx="43" cy="46" rx="9" ry="5" transform="rotate(22 43 46)" fill="#22C55E" stroke="#14532D" strokeWidth="1.5" />
    {/* Red Spotted Head */}
    <circle cx="32" cy="24" r="15" fill="#E11D48" stroke="#0F172A" strokeWidth="2" />
    <circle cx="24" cy="18" r="3" fill="#FFFFFF" />
    <circle cx="38" cy="15" r="2.6" fill="#FFFFFF" />
    <circle cx="25" cy="30" r="2.5" fill="#FFFFFF" />
    {/* Open Jaws + Teeth */}
    <path d="M31 24 L47 16 L47 32 Z" fill="#0F172A" />
    <path d="M37 21 L41 24 L37 27 Z" fill="#FFFFFF" />
    <path d="M42 18 L46 21 L42 23 Z" fill="#FFFFFF" />
    <path d="M42 25 L46 28 L42 30 Z" fill="#FFFFFF" />
    {/* Green Warp Pipe */}
    <rect x="14" y="54" width="36" height="9" rx="2.5" fill="#22C55E" stroke="#14532D" strokeWidth="2" />
    <rect x="18" y="63" width="28" height="20" fill="#16A34A" stroke="#14532D" strokeWidth="2" />
    <rect x="22" y="65" width="5" height="16" fill="#86EFAC" opacity="0.55" />
  </svg>
);

/**
 * Fairytale Castle Finish Line silhouette on the eastern horizon.
 */
const CastleFinishSvg: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg viewBox="0 0 180 150" className={className} fill="none" aria-hidden="true">
    {/* Side Turrets */}
    <rect x="20" y="68" width="32" height="80" fill="#F8FAFC" stroke="#334155" strokeWidth="2" />
    <polygon points="14,68 36,30 58,68" fill="#E11D48" stroke="#881337" strokeWidth="2" />
    <rect x="128" y="68" width="32" height="80" fill="#F8FAFC" stroke="#334155" strokeWidth="2" />
    <polygon points="122,68 144,30 166,68" fill="#E11D48" stroke="#881337" strokeWidth="2" />
    {/* Central Keep */}
    <rect x="48" y="52" width="84" height="96" fill="#FFFFFF" stroke="#334155" strokeWidth="2" />
    <rect x="72" y="24" width="36" height="30" fill="#F8FAFC" stroke="#334155" strokeWidth="2" />
    <polygon points="66,26 90,2 114,26" fill="#E11D48" stroke="#881337" strokeWidth="2" />
    {/* Pennant Flag */}
    <line x1="90" y1="2" x2="90" y2="-8" stroke="#F59E0B" strokeWidth="2" />
    {/* Gold Vault Arch Gate */}
    <path d="M72 148 V106 C72 95 108 95 108 106 V148 Z" fill="#1E293B" stroke="#F59E0B" strokeWidth="3" />
    <circle cx="90" cy="74" r="10" fill="#FEF08A" stroke="#D97706" strokeWidth="2" />
    <text x="90" y="78" textAnchor="middle" fill="#92400E" fontSize="11" fontWeight="900" fontFamily="JetBrains Mono, monospace">
      {'</>'}
    </text>
  </svg>
);

export const ProjectorPage: React.FC = () => {
  const [batch, setBatch] = useState<Batch | null>(null);
  const [teams, setTeams] = useState<TeamPublic[]>([]);
  const [events, setEvents] = useState<RaceEvent[]>([]);
  const [serverNow, setServerNow] = useState<string | null>(null);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [muted, setMuted] = useState(false);

  // Load most recent active batch when Supabase is configured
  useEffect(() => {
    if (!supabase || !isSupabaseConfigured) return;
    const client = supabase;

    let cancelled = false;

    const loadInitial = async () => {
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
          .limit(8),
      ]);

      if (!cancelled) {
        setTeams((teamRows as TeamPublic[]) ?? []);
        setEvents((eventRows as RaceEvent[]) ?? []);
      }
    };

    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, []);

  // Subscribe to live Realtime updates for the active batch
  useEffect(() => {
    if (!batch?.id || !isSupabaseConfigured) return;

    const channel = subscribeToBatchRealtime(batch.id, {
      onBatchChange: (updated) => {
        setBatch(updated);
      },
      onTeamChange: (updatedTeam) => {
        setTeams((prev) => {
          const exists = prev.some((t) => t.id === updatedTeam.id);
          if (!exists) return [...prev, updatedTeam].sort((a, b) => a.seat_no - b.seat_no);
          return prev.map((t) => (t.id === updatedTeam.id ? { ...t, ...updatedTeam } : t));
        });
      },
      onRaceEvent: (newEvent) => {
        setEvents((prev) => {
          if (prev.some((e) => e.id === newEvent.id)) return prev;
          return [newEvent, ...prev].slice(0, 8);
        });
        // Trigger synthesized arcade audio cues
        switch (newEvent.event_type) {
          case 'SEAT_JOINED':
            soundEngine.playSeatJoined();
            break;
          case 'VAULT_UNLOCK':
            soundEngine.playVaultUnlock();
            break;
          case 'RED_SHELL':
            soundEngine.playRedShell();
            break;
          case 'CODE_GLITCH':
            soundEngine.playCodeGlitch();
            break;
          case 'SHIELD_BLOCK':
            soundEngine.playShieldBlock();
            break;
          case 'NITRO':
            soundEngine.playNitro();
            break;
          case 'BREAKDOWN':
            soundEngine.playBreakdown();
            break;
          case 'STAR_LAP':
            soundEngine.playStarLap();
            break;
          case 'RACE_FINISH':
            soundEngine.playFinishFireworks();
            break;
          default:
            break;
        }
      },
    });

    return () => unsubscribeChannel(channel);
  }, [batch?.id]);

  const clock = useServerClock(
    serverNow,
    batch?.ends_at,
    batch?.status,
    batch?.paused_at
  );

  const isStarLapActive = Boolean(
    batch?.star_lap_until && clock.secondsUntil(batch.star_lap_until) > 0
  );

  // Display live batch teams, or 20-car starting grid preview when awaiting first batch
  const displayCars = useMemo(() => {
    if (teams.length > 0) {
      return teams.map((t) => ({
        id: t.id,
        seatNo: t.seat_no,
        tag: formatTeamTag(t.seat_no),
        name: t.team_name,
        liveryIndex: t.livery_index,
        score: t.score,
        vault: t.current_vault,
        shielded: t.current_vault < t.shield_until_vault,
        nitro: t.nitro_active,
        frozen: Boolean(t.frozen_until && clock.secondsUntil(t.frozen_until) > 0),
        status: t.status,
      }));
    }

    return F1_LIVERIES.map((liv, i) => ({
      id: `grid-${i + 1}`,
      seatNo: i + 1,
      tag: formatTeamTag(i + 1),
      name: liv.name,
      liveryIndex: liv.index,
      score: 0,
      vault: 1,
      shielded: false,
      nitro: false,
      frozen: false,
      status: 'REGISTERED' as const,
    }));
  }, [teams, clock]);

  const topFive = useMemo(() => {
    return [...displayCars]
      .sort((a, b) => b.score - a.score || a.seatNo - b.seatNo)
      .slice(0, 5);
  }, [displayCars]);

  const leaderId = teams.length > 0 && topFive[0]?.score > 0 ? topFive[0].id : null;

  const handleToggleAudio = () => {
    if (!audioUnlocked) {
      soundEngine.unlock();
      soundEngine.setMuted(false);
      soundEngine.playSeatJoined();
      setAudioUnlocked(true);
      setMuted(false);
    } else {
      const nextMuted = !muted;
      soundEngine.setMuted(nextMuted);
      setMuted(nextMuted);
    }
  };

  const formattedClock =
    batch?.ends_at && (batch.status === 'RUNNING' || batch.status === 'PAUSED')
      ? clock.formatted
      : `${String(Math.floor((batch?.duration_sec ?? 2160) / 60)).padStart(2, '0')}:00`;

  return (
    <div
      className={`flex h-screen w-screen overflow-hidden bg-slate-950 text-white ${
        isStarLapActive ? 'star-lap-pulse' : ''
      }`}
    >
      {/* LEFT 75% — LIVE 60 FPS F1 × MARIO KART GRAND PRIX CIRCUIT */}
      <section className="relative flex w-[75%] flex-col overflow-hidden gp-sky-backdrop">
        {/* Top Broadcast Header Strip */}
        <header className="relative z-20 flex items-center justify-between px-6 pt-4 pb-2">
          <div className="flex items-center gap-4">
            <CodeHeistLogo size="sm" />
            <div className="hidden xl:flex items-center gap-2 text-xs font-bold text-slate-800">
              <span>AITM DS Lab</span>
              <span aria-hidden="true">·</span>
              <span>{batch ? batch.label : 'Starting Grid Ready'}</span>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs font-extrabold tracking-wide text-slate-900">
            <span className="text-emerald-700">Sector 1 · Vault 1 (250)</span>
            <span aria-hidden="true">/</span>
            <span className="text-amber-700">Sector 2 · Vault 2 (600)</span>
            <span aria-hidden="true">/</span>
            <span className="text-rose-700">Sector 3 · Castle (1000+)</span>
          </div>
        </header>

        {/* Sunlit Daytime Scenery Horizon (Clouds, Ferris Wheel, Hills, Piranha Plants, Castle) */}
        <div className="relative h-36 w-full shrink-0 overflow-hidden">
          {/* Fluffy Sunlit Clouds */}
          <div className="absolute left-12 top-4 h-10 w-28 rounded-full bg-white/85 blur-[1px]" />
          <div className="absolute left-20 top-1 h-11 w-16 rounded-full bg-white/90" />
          <div className="absolute left-[42%] top-6 h-9 w-32 rounded-full bg-white/80 blur-[1px]" />
          <div className="absolute left-[48%] top-2 h-11 w-16 rounded-full bg-white/90" />

          {/* Rolling Green Hills */}
          <svg
            viewBox="0 0 1200 140"
            preserveAspectRatio="none"
            className="absolute inset-x-0 bottom-0 h-24 w-full"
            aria-hidden="true"
          >
            <path d="M0 140 Q180 45 380 110 T780 92 T1200 105 L1200 140 Z" fill="#4ADE80" />
            <path d="M0 140 Q260 72 520 120 T1020 96 L1200 120 L1200 140 Z" fill="#22C55E" />
          </svg>

          {/* Trackside Piranha Plants */}
          <PiranhaPlantSvg className="absolute bottom-0 left-[24%] h-20 w-16 drop-shadow-md" />
          <PiranhaPlantSvg className="absolute bottom-0 left-[58%] h-20 w-16 drop-shadow-md" />

          {/* Fairytale Castle Finish Line on Right Horizon */}
          <CastleFinishSvg className="absolute right-4 bottom-0 h-32 w-40 drop-shadow-lg" />
        </div>

        {/* Royal Blue Track Barrier + Top Red-White F1 Kerb */}
        <div className="h-3 w-full bg-blue-600 border-y border-blue-800 shrink-0" aria-hidden="true" />
        <div className="f1-kerb-stripe h-3.5 w-full shrink-0" aria-hidden="true" />

        {/* Multi-Sector Racing Tarmac with 20 Staggered F1 Lanes */}
        <div className="relative flex-1 gp-asphalt overflow-hidden">
          {/* Sector Vertical Gate Lines */}
          <div
            className="pointer-events-none absolute inset-y-0 left-[28%] border-l-2 border-dashed border-emerald-400/70"
            aria-hidden="true"
          >
            <span className="absolute top-2 left-2 font-display text-sm font-extrabold tracking-wider text-emerald-300">
              VAULT 1 GATE · 250 PTS
            </span>
          </div>

          <div
            className="pointer-events-none absolute inset-y-0 left-[61%] border-l-2 border-dashed border-amber-400/70"
            aria-hidden="true"
          >
            <span className="absolute top-2 left-2 font-display text-sm font-extrabold tracking-wider text-amber-300">
              VAULT 2 GATE · 600 PTS
            </span>
          </div>

          {/* Checkered Finish Line on Far Right */}
          <div
            className="checkered-flag pointer-events-none absolute inset-y-0 right-6 w-5 opacity-90 shadow-lg"
            aria-hidden="true"
          />

          {/* Horizontal Racing Lane Dashes */}
          <div className="pointer-events-none absolute inset-0 flex flex-col justify-evenly opacity-20" aria-hidden="true">
            {Array.from({ length: 9 }).map((_, idx) => (
              <div key={idx} className="w-full border-t border-dashed border-slate-300" />
            ))}
          </div>

          {/* 20 Live F1 Cars in Staggered Non-Overlapping Lanes */}
          <div className="relative h-full w-full px-6 py-4">
            {displayCars.map((car, idx) => {
              // Map score 0..1050 smoothly to X% (3% start grid -> 88% Castle finish)
              const progressPct = Math.min(1, Math.max(0, car.score / 1050));
              // Slight staggered grid offset when score === 0 so starting grid looks like F1 formation!
              const gridOffsetPct = car.score === 0 ? (idx % 2 === 0 ? 1.5 : 5.2) : 0;
              const leftPct = 2 + gridOffsetPct + progressPct * 84;
              const laneRow = idx % 10;
              const topPct = 3 + laneRow * 9.3 + (idx >= 10 ? 2.4 : 0);
              const livery = getLivery(car.liveryIndex);
              const isLeader = leaderId === car.id;

              return (
                <div
                  key={car.id}
                  className="absolute flex items-center gap-1.5 transition-transform duration-500 ease-out"
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    transform: 'translate3d(0, 0, 0)',
                  }}
                >
                  {/* Crisp Team Tag */}
                  <span
                    className="font-mono text-[11px] font-extrabold tabular-nums px-1.5 py-0.5 rounded bg-slate-950/90 border border-white/15 text-white shadow"
                    style={{ borderColor: livery.primary }}
                  >
                    {car.tag}
                  </span>

                  <div className="relative flex items-center">
                    {isLeader && (
                      <Crown className="absolute -top-3.5 left-6 h-4 w-4 text-amber-400 drop-shadow" />
                    )}
                    <F1CarSvg
                      liveryIndex={car.liveryIndex}
                      width={78}
                      shielded={car.shielded}
                      nitro={car.nitro}
                      frozen={car.frozen}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Red-White F1 Kerb + Royal Blue Barrier */}
        <div className="f1-kerb-stripe h-3.5 w-full shrink-0" aria-hidden="true" />
        <div className="h-3 w-full bg-blue-600 border-t border-blue-800 shrink-0" aria-hidden="true" />
      </section>

      {/* RIGHT 25% — LIVE BROADCAST TELEMETRY SIDEBAR */}
      <aside className="flex w-[25%] flex-col border-l border-slate-800 bg-slate-950">
        {/* Race Clock & Audio Controls */}
        <div className="border-b border-slate-800 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-wider text-slate-400">
              {batch ? batch.status : 'STANDBY GRID'}
            </span>
            <button
              type="button"
              onClick={handleToggleAudio}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              {muted || !audioUnlocked ? (
                <>
                  <VolumeX className="h-3.5 w-3.5 text-amber-400" />
                  <span>{audioUnlocked ? 'Unmute SFX' : 'Enable Audio'}</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                  <span>SFX Active</span>
                </>
              )}
            </button>
          </div>

          <div
            className={`mt-2 font-mono text-5xl font-extrabold tracking-tight tabular-nums ${
              isStarLapActive ? 'text-amber-300' : 'text-white'
            }`}
          >
            {formattedClock}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {batch
              ? `${batch.label} · ${teams.length} / ${batch.max_seats} Cars`
              : isSupabaseConfigured
                ? 'Awaiting active batch from Race Control'
                : 'Connect Supabase to stream live batch telemetry'}
          </p>
        </div>

        {/* Top 5 Live Leaderboard */}
        <div className="border-b border-slate-800 p-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-100">
              <Trophy className="h-4 w-4 text-amber-400" />
              <span>Top 5 Standings</span>
            </h2>
            <span className="font-mono text-xs text-slate-400">PTS</span>
          </div>

          <ol className="mt-3 space-y-2.5">
            {topFive.map((car, index) => {
              const liv = getLivery(car.liveryIndex);
              return (
                <li
                  key={car.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/90 px-3 py-2 border border-slate-800"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="w-5 font-mono text-xs font-extrabold tabular-nums text-slate-400">
                      P{index + 1}
                    </span>
                    <span
                      className="h-5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: liv.primary }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-white">{car.name}</p>
                      <p className="text-[11px] text-slate-400">
                        {car.tag} · Vault {Math.min(car.vault, 3)}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-extrabold tabular-nums text-amber-300">
                    {car.score}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>

        {/* Live Action Feed (Last 8 Events) */}
        <div className="flex flex-1 flex-col overflow-hidden p-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-100">
            <Radio className="h-4 w-4 text-rose-500" />
            <span>Live Action Feed</span>
          </h2>

          <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-1">
            {events.length === 0 ? (
              <p className="text-xs leading-relaxed text-slate-400">
                Live race events — seat check-ins, 1st-to-unlock Vault bonuses, Red Shell hits, Shield blocks, and breakdowns — stream here in real time.
              </p>
            ) : (
              events.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs text-slate-200"
                >
                  <p className="font-semibold leading-snug">{ev.message}</p>
                  <p className="mt-0.5 font-mono text-[10px] text-slate-500">
                    {new Date(ev.created_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </aside>
    </div>
  );
};
