import React, { useEffect, useMemo, useState } from 'react';
import { Radio, Trophy, Volume2, VolumeX } from 'lucide-react';
import { CodeHeistLogo } from '../components/shared/CodeHeistLogo';
import {
  GrandPrixCanvas,
  type ProjectileCue,
  type TrackCarModel,
} from '../components/projector/GrandPrixCanvas';
import { LightsOutOverlay } from '../components/projector/LightsOutOverlay';
import { BroadcastBanner } from '../components/projector/BroadcastBanner';
import { PodiumCeremony } from '../components/projector/PodiumCeremony';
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

const BANNER_EVENT_TYPES = new Set([
  'VAULT_UNLOCK',
  'RED_SHELL',
  'CODE_GLITCH',
  'SHIELD_BLOCK',
  'NITRO',
  'STAR_LAP',
  'ANNOUNCEMENT',
  'RACE_FINISH',
]);

export const ProjectorPage: React.FC = () => {
  const [batch, setBatch] = useState<Batch | null>(null);
  const [teams, setTeams] = useState<TeamPublic[]>([]);
  const [events, setEvents] = useState<RaceEvent[]>([]);
  const [projectiles, setProjectiles] = useState<ProjectileCue[]>([]);
  const [activeBanner, setActiveBanner] = useState<RaceEvent | null>(null);
  const [serverNow, setServerNow] = useState<string | null>(null);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [muted, setMuted] = useState(false);

  // Load most recent batch (and poll lightly if none exists yet before Batch 1 opens)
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
      setBatch((prev) => (prev?.id === latest.id ? prev : latest));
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

    void loadLatestBatch();
    const pollId = window.setInterval(() => {
      void loadLatestBatch();
    }, 8000);

    return () => {
      cancelled = true;
      window.clearInterval(pollId);
    };
  }, []);

  // Live Realtime updates on active batch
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
        setEvents((prev) => {
          if (prev.some((e) => e.id === newEvent.id)) return prev;
          return [newEvent, ...prev].slice(0, 8);
        });

        // Spawn arcing Red Shell / Code Glitch projectile on the 60 FPS canvas
        if (newEvent.event_type === 'RED_SHELL' || newEvent.event_type === 'CODE_GLITCH') {
          const cue: ProjectileCue = {
            id: newEvent.id,
            type: newEvent.event_type,
            fromTeamId: newEvent.actor_team_id,
            toTeamId: newEvent.target_team_id,
            createdAt: Date.now(),
          };
          setProjectiles((prev) => [...prev.slice(-6), cue]);
        }

        // Trigger 2.8s Broadcast Center Banner
        if (BANNER_EVENT_TYPES.has(newEvent.event_type)) {
          setActiveBanner(newEvent);
          window.setTimeout(() => {
            setActiveBanner((curr) => (curr?.id === newEvent.id ? null : curr));
          }, 2800);
        }

        // Synthesized offline arcade audio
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

  const clock = useServerClock(serverNow, batch?.ends_at, batch?.status, batch?.paused_at);
  const isStarLapActive = Boolean(
    batch?.star_lap_until && clock.secondsUntil(batch.star_lap_until) > 0
  );

  // Build 20-car canvas models (live teams, or 20-car Starting Grid preview when awaiting batch)
  const trackCars: TrackCarModel[] = useMemo(() => {
    if (teams.length > 0) {
      const sortedByScore = [...teams].sort((a, b) => b.score - a.score || a.seat_no - b.seat_no);
      const leaderId = sortedByScore[0]?.score > 0 ? sortedByScore[0].id : null;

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
        glitched: Boolean(t.glitch_until && clock.secondsUntil(t.glitch_until) > 0),
        isLeader: t.id === leaderId,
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
      glitched: false,
      isLeader: false,
    }));
  }, [teams, clock]);

  const topFive = useMemo(
    () => [...trackCars].sort((a, b) => b.score - a.score || a.seatNo - b.seatNo).slice(0, 5),
    [trackCars]
  );

  const handleToggleAudio = () => {
    if (!audioUnlocked) {
      soundEngine.unlock();
      soundEngine.setMuted(false);
      soundEngine.playSeatJoined();
      setAudioUnlocked(true);
      setMuted(false);
    } else {
      const next = !muted;
      soundEngine.setMuted(next);
      setMuted(next);
    }
  };

  const formattedClock =
    batch?.ends_at && (batch.status === 'RUNNING' || batch.status === 'PAUSED')
      ? clock.formatted
      : `${String(Math.floor((batch?.duration_sec ?? 2160) / 60)).padStart(2, '0')}:00`;

  return (
    <div
      className={`relative flex h-screen w-screen overflow-hidden bg-slate-950 text-white ${
        isStarLapActive ? 'star-lap-pulse' : ''
      }`}
    >
      {/* F1 5-Red-Lights Countdown Overlay */}
      {batch?.status === 'COUNTDOWN' && (
        <LightsOutOverlay
          startsAtIso={batch.starts_at}
          serverNowIso={serverNow}
          playAudio={audioUnlocked && !muted}
        />
      )}

      {/* Center Broadcast Toast Banner */}
      <BroadcastBanner event={activeBanner} />

      {/* End-of-Race Top-3 Podium Ceremony */}
      {batch?.status === 'FINISHED' && teams.length > 0 && (
        <PodiumCeremony batchLabel={batch.label} teams={teams} />
      )}

      {/* LEFT 75% — 60 FPS F1 × MARIO KART GRAND PRIX CANVAS */}
      <section className="relative flex w-[75%] flex-col overflow-hidden">
        {/* Crisp Floating Top Broadcast Header over Sky */}
        <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between px-6 pt-3">
          <div className="flex items-center gap-4">
            <CodeHeistLogo size="sm" />
            <div className="hidden xl:flex items-center gap-2 text-xs font-extrabold text-slate-900">
              <span>AITM DS Lab</span>
              <span aria-hidden="true">·</span>
              <span>{batch ? batch.label : 'Starting Grid Ready'}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl bg-slate-950/75 px-4 py-1.5 text-xs font-extrabold backdrop-blur-xs">
            <span className="text-emerald-300">Vault 1 (250)</span>
            <span className="text-slate-500" aria-hidden="true">/</span>
            <span className="text-amber-300">Vault 2 (600)</span>
            <span className="text-slate-500" aria-hidden="true">/</span>
            <span className="text-rose-300">Castle Finish (1000+)</span>
          </div>
        </header>

        <div className="h-full w-full flex-1">
          <GrandPrixCanvas
            cars={trackCars}
            projectiles={projectiles}
            isStarLapActive={isStarLapActive}
            isRacing={batch?.status === 'RUNNING'}
          />
        </div>
      </section>

      {/* RIGHT 25% — LIVE BROADCAST TELEMETRY SIDEBAR */}
      <aside className="flex w-[25%] flex-col border-l border-slate-800 bg-slate-950">
        {/* Race Clock & Audio Controls */}
        <div className="border-b border-slate-800 p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold tracking-wider text-slate-400">
              {isStarLapActive ? '★ GOLD STAR LAP' : batch ? batch.status : 'STANDBY GRID'}
            </span>
            <button
              type="button"
              onClick={handleToggleAudio}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              {muted || !audioUnlocked ? (
                <>
                  <VolumeX className="h-3.5 w-3.5 text-amber-400" />
                  <span>{audioUnlocked ? 'Unmute' : 'Enable Audio'}</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                  <span>SFX On</span>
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

          <ol className="mt-3 space-y-2">
            {topFive.map((car, idx) => {
              const liv = getLivery(car.liveryIndex);
              return (
                <li
                  key={car.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/90 px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="w-5 font-mono text-xs font-extrabold tabular-nums text-slate-400">
                      P{idx + 1}
                    </span>
                    <span
                      className="h-5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: liv.primary }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-white">{car.name}</p>
                      <p className="text-[11px] text-slate-400">
                        {car.tag} · {car.vault > 3 ? 'Castle Done' : `Vault ${car.vault}`}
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
                Seat check-ins, 1st-to-unlock Vault bonuses, Red Shell hits, Shield blocks, and breakdowns stream here in real time.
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
