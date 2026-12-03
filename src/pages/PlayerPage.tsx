import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Flame,
  PauseCircle,
  Radio,
  Shield,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { CodeEntryScreen } from '../components/player/CodeEntryScreen';
import { WaitingLobby } from '../components/player/WaitingLobby';
import { BreakdownOverlay } from '../components/player/BreakdownOverlay';
import { GlitchCardModal } from '../components/player/GlitchCardModal';
import { LightsOutOverlay } from '../components/projector/LightsOutOverlay';
import { StageTurboPatterns } from '../components/games/StageTurboPatterns';
import { StageNetworkRoute } from '../components/games/StageNetworkRoute';
import { StagePitCrewBot } from '../components/games/StagePitCrewBot';
import { StageLaserMaze } from '../components/games/StageLaserMaze';
import { StageCastleLocks } from '../components/games/StageCastleLocks';
import { StageRoboIgnite } from '../components/games/StageRoboIgnite';
import { StageGravityRush } from '../components/games/StageGravityRush';
import { F1CarSvg } from '../components/shared/F1CarSvg';
import {
  isSupabaseConfigured,
  subscribeToBatchRealtime,
  supabase,
  unsubscribeChannel,
} from '../lib/supabase';
import { formatSeatCode } from '../lib/liveries';
import { soundEngine } from '../lib/soundEngine';
import { useServerClock } from '../lib/clockSync';
import type {
  Batch,
  GlitchCardResponse,
  GlitchPower,
  JoinSeatResponse,
  PlayerPuzzle,
  PlayerStateResponse,
  RaceEvent,
  RivalSummary,
  SubmitAnswerResponse,
  TeamPublic,
} from '../types/game';

const SESSION_STORAGE_KEY = 'code_heist_session_token';

const VAULT_META: Record<number, { label: string; color: string }> = {
  1: { label: 'VAULT 1 · EASY', color: 'text-emerald-400' },
  2: { label: 'VAULT 2 · MEDIUM', color: 'text-amber-400' },
  3: { label: 'VAULT 3 · HARD', color: 'text-rose-400' },
};

export const PlayerPage: React.FC = () => {
  const [sessionToken, setSessionToken] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(SESSION_STORAGE_KEY);
    } catch {
      return null;
    }
  });

  const [batch, setBatch] = useState<Batch | null>(null);
  const [team, setTeam] = useState<TeamPublic | null>(null);
  const [puzzles, setPuzzles] = useState<PlayerPuzzle[]>([]);
  const [rivals, setRivals] = useState<RivalSummary[]>([]);
  const [serverNow, setServerNow] = useState<string | null>(null);
  const [seatedCount, setSeatedCount] = useState(0);
  const [maxSeats, setMaxSeats] = useState(20);
  const [latestTicker, setLatestTicker] = useState<string>(
    'Eyes on the track — solve fast, avoid Piranha breakdowns!'
  );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resultBanner, setResultBanner] = useState<{
    type: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);

  const [glitchModalOpen, setGlitchModalOpen] = useState(false);
  const [glitchBusy, setGlitchBusy] = useState(false);
  const [glitchError, setGlitchError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [stageTransition, setStageTransition] = useState<{
    completedGame: string;
    pointsDelta: number;
    totalScore: number;
    rank: number;
    totalTeams: number;
    feedback: string;
    nextGameLabel: string;
    vaultCompleted: boolean;
    firstUnlock: boolean;
    streakCard: boolean;
  } | null>(null);
  const prevGlitchCardsRef = useRef<number>(0);

  const hydrateState = useCallback(async (token: string, silent = false) => {
    if (!supabase) return;
    if (!silent) setLoading(true);
    try {
      const { data, error: rpcError } = await supabase.rpc('rpc_get_player_state', {
        p_session_token: token,
      });
      if (rpcError) throw rpcError;
      const res = data as PlayerStateResponse;
      if (!res?.ok || !res.team || !res.batch) {
        if (res?.session_invalid) {
          window.localStorage.removeItem(SESSION_STORAGE_KEY);
          setSessionToken(null);
          setTeam(null);
          setBatch(null);
        }
        if (!silent) setError(res?.error ?? 'Could not restore seat session.');
        return;
      }

      setBatch(res.batch);
      setTeam(res.team);
      setPuzzles(res.puzzles ?? []);
      setRivals(res.rivals ?? []);
      if (res.server_now) setServerNow(res.server_now);
      setSeatedCount(res.lobby?.seated_count ?? 1);
      setMaxSeats(res.lobby?.max_seats ?? res.batch.max_seats ?? 20);
      setError(null);

      // Auto-pop Glitch Card modal when a new card is earned
      if (res.team.pending_glitch_cards > prevGlitchCardsRef.current) {
        setGlitchModalOpen(true);
      }
      prevGlitchCardsRef.current = res.team.pending_glitch_cards;
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : 'Unable to sync with game server.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  // Hydrate on mount / token set (survives F5 page refresh seamlessly)
  useEffect(() => {
    if (sessionToken && isSupabaseConfigured) {
      void hydrateState(sessionToken);
    }
  }, [sessionToken, hydrateState]);

  // Live Supabase Realtime sync for Batch, Own Team attacks/freezes, and Race Events ticker
  useEffect(() => {
    if (!batch?.id || !sessionToken || !isSupabaseConfigured) return;

    const channel = subscribeToBatchRealtime(batch.id, {
      onBatchChange: (updatedBatch) => {
        setBatch(updatedBatch);
        // Refresh full state when race starts or resumes
        if (updatedBatch.status === 'RUNNING' || updatedBatch.status === 'FINISHED') {
          void hydrateState(sessionToken, true);
        }
      },
      onTeamChange: (updatedTeam) => {
        if (team && updatedTeam.id === team.id) {
          setTeam((prev) => (prev ? { ...prev, ...updatedTeam } : updatedTeam));
          if (updatedTeam.freeze_reason === 'RED_SHELL' && updatedTeam.frozen_until) {
            soundEngine.playRedShell();
          }
          if (updatedTeam.glitch_until) {
            soundEngine.playCodeGlitch();
          }
        } else {
          // Keep lobby seated count & rival scores fresh
          void hydrateState(sessionToken, true);
        }
      },
      onRaceEvent: (ev: RaceEvent) => {
        setLatestTicker(ev.message);
        if (ev.event_type === 'STAR_LAP') {
          soundEngine.playStarLap();
        }
      },
    });

    return () => unsubscribeChannel(channel);
  }, [batch?.id, sessionToken, team?.id, hydrateState]);

  const clock = useServerClock(serverNow, batch?.ends_at, batch?.status, batch?.paused_at);

  const freezeRemainingSec = clock.secondsUntil(team?.frozen_until);
  const glitchRemainingSec = clock.secondsUntil(team?.glitch_until);
  const starLapRemainingSec = clock.secondsUntil(batch?.star_lap_until);

  const handleJoinSeat = async (code: string) => {
    soundEngine.unlock();
    setError(null);
    if (!supabase || !isSupabaseConfigured) {
      setError(
        'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to connect.'
      );
      return;
    }

    setLoading(true);
    try {
      const { data, error: rpcError } = await supabase.rpc('rpc_join_seat', {
        p_join_code: code,
      });
      if (rpcError) {
        setError(rpcError.message);
        return;
      }
      const res = data as JoinSeatResponse;
      if (!res?.ok || !res.session_token) {
        setError(res?.error ?? 'Invalid 6-digit seat code.');
        return;
      }

      soundEngine.playSeatJoined();
      window.localStorage.setItem(SESSION_STORAGE_KEY, res.session_token);
      setSessionToken(res.session_token);
      await hydrateState(res.session_token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to validate seat code.');
    } finally {
      setLoading(false);
    }
  };

  const handleSwitchSeat = () => {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    setSessionToken(null);
    setTeam(null);
    setBatch(null);
    setPuzzles([]);
    setError(null);
  };

  const activePuzzle = useMemo(() => {
    return puzzles.find((p) => p.status === 'OPEN') ?? puzzles[0] ?? null;
  }, [puzzles]);

  const handleSubmitAnswer = async (
    answer: Record<string, unknown>
  ): Promise<SubmitAnswerResponse | null> => {
    if (!supabase || !sessionToken || !activePuzzle) return null;
    soundEngine.unlock();
    setSubmitting(true);
    setResultBanner(null);

    try {
      const actionId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

      const { data, error: rpcError } = await supabase.rpc('rpc_submit_answer', {
        p_session_token: sessionToken,
        p_action_id: actionId,
        p_question_id: activePuzzle.question_id,
        p_answer: answer,
      });

      if (rpcError) {
        setResultBanner({ type: 'err', text: rpcError.message });
        return null;
      }

      const res = data as SubmitAnswerResponse;
      if (res.server_now) setServerNow(res.server_now);
      if (res.team) setTeam(res.team);

      if (!res.ok) {
        setResultBanner({ type: 'err', text: res.error ?? 'Submission rejected.' });
        return res;
      }

      if (res.is_correct) {
        if (res.finish_bonus && res.finish_bonus > 0) {
          soundEngine.playFinishFireworks();
        } else if (res.vault_completed) {
          soundEngine.playVaultUnlock();
        } else {
          soundEngine.playCorrect();
        }
        const completedLabelMap: Record<string, string> = {
          robo_ignite: 'ROBO-IGNITE: POWER-UP',
          gravity_rush: 'GRAVITY RUSH: PLANETARY LANDER',
          number_sequence: 'TELEMETRY SEQUENCE',
          binary_injector: 'BINARY FUEL INJECTOR',
          logic_gate: 'LOGIC GATE CIRCUIT',
          symbol_matrix: 'SYMBOL MATRIX',
          network_route: 'NETWORK ROUTE',
          network_route_pro: 'PRO NETWORK ROUTE',
          pit_crew_bot: 'PIT CREW BOT',
          laser_maze: 'LASER CHICANE MAZE',
        };
        const currentIdx = puzzles.findIndex((p) => p.question_id === activePuzzle.question_id);
        const nextPuzzle =
          puzzles.find((p, idx) => idx > currentIdx && p.status === 'OPEN') ?? null;
        const nextGameLabel = nextPuzzle
          ? completedLabelMap[nextPuzzle.puzzle_type] ?? nextPuzzle.puzzle_type.toUpperCase()
          : res.vault_completed
            ? 'NEXT VAULT CHALLENGE'
            : 'NEXT STAGE';

        const updatedScore = res.team?.score ?? (team?.score ?? 0) + (res.points_delta ?? 0);
        const allStandings = [
          ...rivals.filter((r) => r.id !== team?.id).map((r) => ({ id: r.id, score: r.score })),
          { id: team?.id ?? 'self', score: updatedScore },
        ].sort((a, b) => b.score - a.score);
        const computedRank = Math.max(
          1,
          allStandings.findIndex((s) => s.id === (team?.id ?? 'self')) + 1
        );

        // Notify Projector scene immediately via BroadcastChannel (plus Supabase Realtime)
        try {
          if (typeof BroadcastChannel !== 'undefined' && team) {
            const bc = new BroadcastChannel('code_heist_projector_sync');
            bc.postMessage({
              type: 'STAGE_CLEAR',
              teamId: team.id,
              teamName: team.team_name,
              seatNo: team.seat_no,
              score: updatedScore,
              pointsDelta: res.points_delta ?? 0,
              gameName: completedLabelMap[activePuzzle.puzzle_type] ?? 'STAGE',
              rank: computedRank,
            });
            bc.close();
          }
        } catch {
          // ignore broadcast errors
        }

        if (!(res.finish_bonus && res.finish_bonus > 0)) {
          setStageTransition({
            completedGame:
              completedLabelMap[activePuzzle.puzzle_type] ?? 'STAGE COMPLETE',
            pointsDelta: res.points_delta ?? 0,
            totalScore: updatedScore,
            rank: computedRank,
            totalTeams: allStandings.length,
            feedback: res.feedback ?? 'Stage Cleared!',
            nextGameLabel,
            vaultCompleted: Boolean(res.vault_completed),
            firstUnlock: Boolean(res.first_unlock),
            streakCard: Boolean(res.streak_card),
          });
        }

        setResultBanner({
          type: 'ok',
          text: `${res.feedback ?? 'Correct!'} (+${res.points_delta ?? 0} pts)${
            res.first_unlock ? ' — FIRST UNLOCK BONUS: +Glitch Card +Shield!' : ''
          }${res.streak_card ? ' — 4× STREAK ? ITEM BOX!' : ''}`,
        });
      } else if (res.breakdown) {
        soundEngine.playBreakdown();
        setResultBanner({ type: 'err', text: res.feedback ?? '10s Engine Breakdown!' });
      } else {
        // Valid sub-optimal routing partial credit
        soundEngine.playCorrect();
        setResultBanner({
          type: 'warn',
          text: res.feedback ?? `Earned +${res.points_delta ?? 0} pts.`,
        });
      }

      // Re-fetch authoritative next stage / vault puzzles
      await hydrateState(sessionToken, true);
      return res;
    } catch (err) {
      setResultBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Network error submitting answer.',
      });
      return null;
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeployGlitch = async (power: GlitchPower, targetTeamId: string | null) => {
    if (!supabase || !sessionToken) return;
    setGlitchBusy(true);
    setGlitchError(null);
    try {
      const { data, error: rpcError } = await supabase.rpc('rpc_use_glitch_card', {
        p_session_token: sessionToken,
        p_power: power,
        p_target_team_id: targetTeamId,
      });
      if (rpcError) {
        setGlitchError(rpcError.message);
        return;
      }
      const res = data as GlitchCardResponse;
      if (!res.ok) {
        setGlitchError(res.error ?? 'Could not deploy Glitch Card.');
        return;
      }

      if (power === 'NITRO') soundEngine.playNitro();
      else if (res.blocked) soundEngine.playShieldBlock();
      else if (power === 'RED_SHELL') soundEngine.playRedShell();
      else soundEngine.playCodeGlitch();

      setGlitchModalOpen(false);
      setResultBanner({ type: 'ok', text: res.message ?? 'Glitch Card deployed!' });
      await hydrateState(sessionToken, true);
    } catch (err) {
      setGlitchError(err instanceof Error ? err.message : 'Failed to deploy Glitch Card.');
    } finally {
      setGlitchBusy(false);
    }
  };

  const toggleMute = () => {
    const next = !muted;
    soundEngine.setMuted(next);
    setMuted(next);
  };

  // Screen A — Locked 6-Digit Code Entry
  if (!team || !batch) {
    return (
      <CodeEntryScreen onJoinSeat={handleJoinSeat} loading={loading} error={error} />
    );
  }

  // Screen B — Starting Grid Waiting Lobby
  if (batch.status === 'LOBBY' || batch.status === 'DRAFT') {
    return (
      <WaitingLobby
        batch={batch}
        team={team}
        seatedCount={seatedCount}
        maxSeats={maxSeats}
        onSwitchSeat={handleSwitchSeat}
      />
    );
  }

  // Checkered Flag / Finished Lock Screen
  const isFinished = batch.status === 'FINISHED' || team.status === 'FINISHED' || team.current_vault > 3;
  if (isFinished) {
    return (
      <main className="min-h-screen w-full gp-sky-backdrop flex flex-col">
        <div className="checkered-flag h-4 w-full shrink-0" aria-hidden="true" />
        <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-6 py-10 text-center">
          <div className="w-full rounded-2xl border-2 border-slate-900 bg-white p-10 shadow-2xl">
            <Trophy className="mx-auto h-14 w-14 text-amber-500" />
            <h1
              className="mt-4 font-display text-6xl font-black italic text-slate-900"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              CHECKERED FLAG!
            </h1>
            <p className="mt-2 text-sm font-semibold text-slate-600">
              {formatSeatCode(team.seat_no)} · {team.team_name} — Watch the Projector for the Official Podium Reveal!
            </p>

            <div className="mt-6 flex justify-center rounded-xl bg-slate-900 py-5">
              <F1CarSvg liveryIndex={team.livery_index} width={210} />
            </div>

            <div className="mt-6 grid grid-cols-3 gap-4 border-t border-slate-200 pt-6">
              <div>
                <span className="text-xs font-bold text-slate-500">FINAL SCORE</span>
                <p className="mt-1 font-mono text-3xl font-black tabular-nums text-emerald-700">
                  {team.score}
                </p>
              </div>
              <div>
                <span className="text-xs font-bold text-slate-500">VAULTS CLEARED</span>
                <p className="mt-1 font-mono text-3xl font-black tabular-nums text-slate-900">
                  {Math.min(3, team.current_vault > 3 ? 3 : team.current_vault - 1)} / 3
                </p>
              </div>
              <div>
                <span className="text-xs font-bold text-slate-500">BREAKDOWNS</span>
                <p className="mt-1 font-mono text-3xl font-black tabular-nums text-rose-600">
                  {team.breakdowns}
                </p>
              </div>
            </div>
          </div>
        </div>
        <div className="checkered-flag h-4 w-full shrink-0" aria-hidden="true" />
      </main>
    );
  }

  // Screen C — Active Race Cockpit
  const vaultInfo = VAULT_META[team.current_vault] ?? VAULT_META[1];
  const hasShield = team.current_vault < team.shield_until_vault;
  const isGlitched = glitchRemainingSec > 0;

  return (
    <div
      className={`min-h-screen w-full bg-slate-100 flex flex-col ${
        starLapRemainingSec > 0 ? 'star-lap-pulse' : ''
      }`}
    >
      {/* F1 5-Red-Lights Countdown Overlay */}
      {batch.status === 'COUNTDOWN' && (
        <LightsOutOverlay
          startsAtIso={batch.starts_at}
          serverNowIso={serverNow}
          playAudio={!muted}
        />
      )}

      {/* Safety Car Paused Overlay */}
      {batch.status === 'PAUSED' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/85 p-6 text-white backdrop-blur-xs">
          <div className="rounded-2xl border-2 border-amber-400 bg-slate-900 px-10 py-8 text-center shadow-2xl">
            <PauseCircle className="mx-auto h-12 w-12 text-amber-400" />
            <h2
              className="mt-3 font-display text-5xl font-black italic"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              SAFETY CAR — RACE PAUSED
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              Timer is frozen by the Race Director. Stand by for the Green Flag!
            </p>
          </div>
        </div>
      )}

      {/* Screen D — 10-Second Engine Breakdown / Red Shell Freeze Modal */}
      <BreakdownOverlay
        remainingSec={freezeRemainingSec}
        reason={team.freeze_reason}
        attackerName={team.freeze_by}
      />

      {/* Screen D — Glitch Card Picker Modal */}
      <GlitchCardModal
        open={glitchModalOpen && team.pending_glitch_cards > 0}
        rivals={rivals}
        busy={glitchBusy}
        error={glitchError}
        onClose={() => setGlitchModalOpen(false)}
        onDeploy={handleDeployGlitch}
      />

      {/* STAGE COMPLETE — SCORE, TRACK POSITION & CONTINUE GATE */}
      {stageTransition && (
        <div className="fixed inset-0 z-50 gp-sky-backdrop flex flex-col">
          <div className="f1-kerb-stripe h-3 w-full shrink-0" aria-hidden="true" />
          <div className="flex-1 flex items-center justify-center p-4 sm:p-6">
            <div className="max-w-xl w-full rounded-3xl border-2 border-slate-900/20 bg-white p-6 sm:p-8 shadow-2xl text-center">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-100 border border-emerald-400 text-emerald-800 text-xs font-extrabold uppercase tracking-wider">
                🏁 {stageTransition.completedGame} COMPLETE
              </div>

              <h2
                className="mt-3 font-display text-4xl sm:text-5xl font-black italic text-slate-900 tracking-tight"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                P{stageTransition.rank} ON THE TRACK!
              </h2>
              <p className="mt-1 text-sm text-slate-600 font-medium">
                {stageTransition.feedback}
              </p>

              {/* Score & Track Position Telemetry Cards */}
              <div className="mt-6 grid grid-cols-3 gap-3">
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5">
                  <div className="text-[10px] font-bold tracking-wider text-emerald-700 uppercase">
                    POINTS EARNED
                  </div>
                  <div className="mt-1 font-mono text-2xl sm:text-3xl font-black text-emerald-700">
                    +{stageTransition.pointsDelta}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                    TOTAL SCORE
                  </div>
                  <div className="mt-1 font-mono text-2xl sm:text-3xl font-black text-slate-900">
                    {stageTransition.totalScore}
                  </div>
                </div>
                <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5">
                  <div className="text-[10px] font-bold tracking-wider text-rose-700 uppercase">
                    TRACK POSITION
                  </div>
                  <div className="mt-1 font-mono text-2xl sm:text-3xl font-black text-rose-600">
                    #{stageTransition.rank}
                    <span className="text-sm text-slate-500">/{stageTransition.totalTeams}</span>
                  </div>
                </div>
              </div>

              {/* Live Track Progress Visualization */}
              <div className="mt-5 rounded-2xl bg-slate-950 p-4 text-left border border-slate-800">
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 mb-2">
                  <span>START GRID</span>
                  <span className="text-emerald-400 font-bold">
                    {formatSeatCode(team.seat_no)} · {team.team_name} (P{stageTransition.rank})
                  </span>
                  <span>CASTLE FINISH</span>
                </div>
                <div className="relative h-4 w-full rounded-full bg-slate-800 overflow-hidden border border-slate-700">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-400 transition-all duration-700"
                    style={{
                      width: `${Math.min(100, Math.max(8, (stageTransition.totalScore / 1000) * 100))}%`,
                    }}
                  />
                </div>
                <div className="mt-2.5 flex items-center justify-center">
                  <F1CarSvg liveryIndex={team.livery_index} width={150} />
                </div>
              </div>

              {(stageTransition.firstUnlock || stageTransition.streakCard) && (
                <div className="mt-4 rounded-xl bg-amber-50 border border-amber-300 px-4 py-2 text-xs font-extrabold text-amber-900">
                  {stageTransition.firstUnlock && '🔓 FIRST UNLOCK BONUS: +Glitch Card +Vault Shield! '}
                  {stageTransition.streakCard && '⭐ 4× HOT STREAK: ? Item Box Earned!'}
                </div>
              )}

              <div className="mt-6">
                <div className="text-[11px] font-mono font-bold uppercase tracking-widest text-slate-500 mb-2">
                  UP NEXT: <span className="text-rose-600">{stageTransition.nextGameLabel}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playSeatJoined();
                    setStageTransition(null);
                    setResultBanner(null);
                    if (sessionToken) void hydrateState(sessionToken, true);
                  }}
                  className="w-full py-4 px-6 rounded-2xl bg-gradient-to-b from-rose-500 to-red-600 hover:from-rose-400 hover:to-red-500 text-white font-display text-2xl font-black italic tracking-wide shadow-[0_5px_0_#9f1239] active:translate-y-0.5 transition cursor-pointer"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  CONTINUE TO NEXT GAME ▶
                </button>
              </div>
            </div>
          </div>
          <div className="f1-kerb-stripe h-3 w-full shrink-0" aria-hidden="true" />
        </div>
      )}

      {/* Floating Telemetry Banner for Full-Screen Mini-Games */}
      {(activePuzzle?.puzzle_type === 'robo_ignite' ||
        activePuzzle?.puzzle_type === 'gravity_rush') &&
        !stageTransition &&
        resultBanner && (
          <div
            className={`fixed top-16 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 rounded-xl border-2 px-4 py-2.5 text-sm font-bold shadow-2xl ${
              resultBanner.type === 'ok'
                ? 'border-emerald-500 bg-emerald-950/95 text-emerald-200'
                : resultBanner.type === 'warn'
                  ? 'border-amber-400 bg-amber-950/95 text-amber-200'
                  : 'border-rose-500 bg-rose-950/95 text-rose-200'
            }`}
          >
            <span>{resultBanner.text}</span>
            <button
              type="button"
              onClick={() => setResultBanner(null)}
              className="rounded px-1.5 py-0.5 text-xs bg-white/10 hover:bg-white/20 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

      {/* FULL-SCREEN MINI-GAME VIEWPORTS (ROBO-IGNITE & GRAVITY RUSH) */}
      {activePuzzle?.puzzle_type === 'robo_ignite' ? (
        <div className={`relative w-full flex-1 ${isGlitched ? 'code-glitch-active' : ''}`}>
          {isGlitched && (
            <div className="code-glitch-scanlines fixed inset-0 z-30 pointer-events-none" />
          )}
          <StageRoboIgnite
            puzzle={activePuzzle}
            team={team}
            rivals={rivals}
            clockFormatted={clock.formatted}
            starLapRemainingSec={starLapRemainingSec}
            latestTicker={latestTicker}
            muted={muted}
            onToggleMute={toggleMute}
            hasShield={hasShield}
            onOpenGlitchModal={() => setGlitchModalOpen(true)}
            submitting={submitting}
            onSubmit={handleSubmitAnswer}
          />
        </div>
      ) : activePuzzle?.puzzle_type === 'gravity_rush' ? (
        <div className={`relative w-full flex-1 ${isGlitched ? 'code-glitch-active' : ''}`}>
          {isGlitched && (
            <div className="code-glitch-scanlines fixed inset-0 z-30 pointer-events-none" />
          )}
          <StageGravityRush
            puzzle={activePuzzle}
            team={team}
            rivals={rivals}
            clockFormatted={clock.formatted}
            starLapRemainingSec={starLapRemainingSec}
            muted={muted}
            onToggleMute={toggleMute}
            hasShield={hasShield}
            onOpenGlitchModal={() => setGlitchModalOpen(true)}
            submitting={submitting}
            onSubmit={handleSubmitAnswer}
          />
        </div>
      ) : (
      <>
      {/* Top Racing Kerb */}
      <div className="f1-kerb-stripe h-2 w-full shrink-0" aria-hidden="true" />

      {/* Top Telemetry HUD */}
      <header className="bg-slate-950 px-5 py-3 text-white shadow-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="font-mono text-sm font-black text-rose-500">
              {formatSeatCode(team.seat_no)}
            </span>
            <span className="font-bold text-sm text-white">{team.team_name}</span>
            <span className="text-slate-600" aria-hidden="true">/</span>
            <span className={`font-mono text-xs font-extrabold ${vaultInfo.color}`}>
              {vaultInfo.label}
            </span>
          </div>

          <div className="flex items-center gap-5">
            {/* Synced Countdown Timer */}
            <div className="text-right">
              <span className="block text-[10px] font-bold text-slate-400">
                {starLapRemainingSec > 0 ? '★ STAR LAP (+25)' : 'TIME LEFT'}
              </span>
              <span
                className={`font-mono text-xl font-black tabular-nums ${
                  starLapRemainingSec > 0 ? 'text-amber-300' : 'text-white'
                }`}
              >
                {clock.formatted}
              </span>
            </div>

            {/* Live Score */}
            <div className="text-right">
              <span className="block text-[10px] font-bold text-slate-400">SCORE</span>
              <span className="font-mono text-xl font-black tabular-nums text-emerald-400">
                {team.score}
              </span>
            </div>

            {/* Hot-Streak Meter (0/4) */}
            <div className="hidden sm:block text-right">
              <span className="block text-[10px] font-bold text-slate-400">STREAK</span>
              <span className="font-mono text-sm font-extrabold tabular-nums text-amber-300">
                {team.streak} / 4
              </span>
            </div>

            {/* Active Buff Indicators */}
            <div className="flex items-center gap-2">
              {hasShield && (
                <span
                  title="Shield Active — absorbs next rival attack"
                  className="inline-flex items-center gap-1 text-xs font-extrabold text-sky-400"
                >
                  <Shield className="h-4 w-4" />
                  <span className="hidden md:inline">Shield</span>
                </span>
              )}
              {team.nitro_active && (
                <span
                  title="DRS Nitro Active — +50% on next correct answer"
                  className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-400"
                >
                  <Flame className="h-4 w-4" />
                  <span className="hidden md:inline">Nitro +50%</span>
                </span>
              )}
              {team.pending_glitch_cards > 0 && (
                <button
                  type="button"
                  onClick={() => setGlitchModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-black text-slate-950 shadow hover:bg-amber-300 whitespace-nowrap"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>USE GLITCH CARD</span>
                </button>
              )}

              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 hover:bg-slate-800"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Slim 1-Line Live Broadcast Ticker */}
      <div className="border-b border-slate-200 bg-white px-5 py-2">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 text-xs">
          <div className="flex min-w-0 items-center gap-2 font-semibold text-slate-700">
            <Radio className="h-3.5 w-3.5 shrink-0 text-rose-600" />
            <span className="truncate">{latestTicker}</span>
          </div>
          {isGlitched && (
            <span className="flex shrink-0 items-center gap-1 font-mono font-black text-violet-700">
              <Zap className="h-3.5 w-3.5" />
              <span>CODE GLITCH ACTIVE ({glitchRemainingSec}s)</span>
            </span>
          )}
        </div>
      </div>

      {/* Center Interactive Puzzle Stage */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-5 py-6">
        {/* Stage Progress Strip */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-600">
          <div className="flex items-center gap-3">
            {puzzles.map((p, idx) => {
              const isCurrent = activePuzzle?.question_id === p.question_id;
              return (
                <span
                  key={p.question_id}
                  className={`inline-flex items-center gap-1 font-mono ${
                    p.status === 'SOLVED'
                      ? 'text-emerald-700'
                      : p.status === 'EXHAUSTED'
                        ? 'text-slate-400 line-through'
                        : isCurrent
                          ? 'text-rose-600 underline underline-offset-4'
                          : 'text-slate-400'
                  }`}
                >
                  {p.status === 'SOLVED' && <CheckCircle2 className="h-3.5 w-3.5" />}
                  <span>Stage {idx + 1}</span>
                </span>
              );
            })}
          </div>
          {activePuzzle && (
            <span className="font-mono text-xs text-slate-500">
              Attempt {activePuzzle.attempts + 1} of {activePuzzle.max_attempts}
            </span>
          )}
        </div>

        {/* Submission Feedback Banner */}
        {resultBanner && (
          <div
            className={`mb-4 rounded-xl border px-4 py-3 text-sm font-bold ${
              resultBanner.type === 'ok'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : resultBanner.type === 'warn'
                  ? 'border-amber-300 bg-amber-50 text-amber-950'
                  : 'border-rose-300 bg-rose-50 text-rose-900'
            }`}
          >
            {resultBanner.text}
          </div>
        )}

        {/* High-Contrast White Puzzle Card */}
        <section
          className={`relative rounded-2xl border-2 border-slate-900/15 bg-white p-6 shadow-lg sm:p-8 ${
            isGlitched ? 'code-glitch-active border-violet-500' : ''
          }`}
        >
          {isGlitched && (
            <div className="code-glitch-scanlines absolute inset-0 z-10 rounded-2xl" />
          )}

          {!activePuzzle ? (
            <div className="py-12 text-center text-sm font-semibold text-slate-500">
              Loading next Vault challenge from race server...
            </div>
          ) : ['number_sequence', 'binary_injector', 'logic_gate', 'symbol_matrix'].includes(
              activePuzzle.puzzle_type
            ) ? (
            <StageTurboPatterns
              puzzle={activePuzzle}
              submitting={submitting}
              onSubmit={handleSubmitAnswer}
            />
          ) : ['network_route', 'network_route_pro'].includes(activePuzzle.puzzle_type) ? (
            <StageNetworkRoute
              puzzle={activePuzzle}
              submitting={submitting}
              onSubmit={handleSubmitAnswer}
            />
          ) : activePuzzle.puzzle_type === 'pit_crew_bot' ? (
            <StagePitCrewBot
              puzzle={activePuzzle}
              submitting={submitting}
              onSubmit={handleSubmitAnswer}
            />
          ) : activePuzzle.puzzle_type === 'laser_maze' ? (
            <StageLaserMaze
              puzzle={activePuzzle}
              submitting={submitting}
              locked={freezeRemainingSec > 0 || batch.status !== 'RUNNING'}
              onSubmit={handleSubmitAnswer}
            />
          ) : (
            <StageCastleLocks
              puzzle={activePuzzle}
              submitting={submitting}
              onSubmit={handleSubmitAnswer}
            />
          )}
        </section>
      </main>
      </>
      )}
    </div>
  );
};
