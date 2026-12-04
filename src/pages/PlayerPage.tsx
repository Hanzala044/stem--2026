import React, { lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { buildStageStandings, RaceResultFrame, StageContinue, StageResult, VaultOneKey, VAULT_ONE_GAMES } from '../components/player/VaultOneKey';
import { WaitingLobby } from '../components/player/WaitingLobby';
import { BreakdownOverlay } from '../components/player/BreakdownOverlay';
import { GlitchCardModal } from '../components/player/GlitchCardModal';
import { LightsOutOverlay } from '../components/projector/LightsOutOverlay';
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
  RaceRound,
  RivalSummary,
  SubmitAnswerResponse,
  TeamPublic,
} from '../types/game';

const StageTurboPatterns = lazy(() => import('../components/games/StageTurboPatterns').then((module) => ({ default: module.StageTurboPatterns })));
const StageLapDoku = lazy(() => import('../components/games/StageLapDoku').then((module) => ({ default: module.StageLapDoku })));
const StageNetworkRoute = lazy(() => import('../components/games/StageNetworkRoute').then((module) => ({ default: module.StageNetworkRoute })));
const StagePitCrewBot = lazy(() => import('../components/games/StagePitCrewBot').then((module) => ({ default: module.StagePitCrewBot })));
const StageLaserMaze = lazy(() => import('../components/games/StageLaserMaze').then((module) => ({ default: module.StageLaserMaze })));
const StageCastleLocks = lazy(() => import('../components/games/StageCastleLocks').then((module) => ({ default: module.StageCastleLocks })));
const StageRoboIgnite = lazy(() => import('../components/games/StageRoboIgnite').then((module) => ({ default: module.StageRoboIgnite })));
const StageGravityRush = lazy(() => import('../components/games/StageGravityRush').then((module) => ({ default: module.StageGravityRush })));
const StageMarsRover = lazy(() => import('../components/games/StageMarsRover').then((module) => ({ default: module.StageMarsRover })));
const StageTripleThreat = lazy(() => import('../components/games/StageTripleThreat').then((module) => ({ default: module.StageTripleThreat })));
const StageSlopShift = lazy(() => import('../components/games/StageSlopShift').then((module) => ({ default: module.StageSlopShift })));
const StageApexFormula = lazy(() => import('../components/games/StageApexFormula').then((module) => ({ default: module.StageApexFormula })));
const StageBombPass = lazy(() => import('../components/games/StageBombPass').then((module) => ({ default: module.StageBombPass })));

const SESSION_STORAGE_KEY = 'code_heist_session_token';

const VAULT_META: Record<number, { label: string; color: string }> = {
  1: { label: 'VAULT 1 · EASY', color: 'text-emerald-400' },
  2: { label: 'VAULT 2 · MEDIUM', color: 'text-amber-400' },
  3: { label: 'VAULT 3 · HARD', color: 'text-rose-400' },
};

const GAME_NAMES: Record<string, string> = {
  robo_ignite: 'Robo-Ignite Power-Up',
  gravity_rush: 'Gravity Rush',
  mars_rover_crew: 'Mars Rover Crew',
  lapdoku: 'LapDoku',
  triple_threat: 'Triple Threat',
  slop_shift: 'Slop Shift',
  apex_formula: 'Apex Formula GP',
  bomb_pass: 'Bomb Pass Arena',
  vault_1_key: 'Vault 1 opened',
  number_sequence: 'Telemetry Sequence',
  binary_injector: 'Binary Fuel Injector',
  logic_gate: 'Logic Gate Circuit',
  symbol_matrix: 'Symbol Matrix',
  network_route: 'Network Route',
  network_route_pro: 'Pro Network Route',
  pit_crew_bot: 'Pit Crew Bot',
  laser_maze: 'Laser Chicane Maze',
};

interface RaceStageResult {
  questionId: string;
  completedGame: string;
  vault: number;
  pointsDelta: number;
  totalScore: number;
  rank: number;
  fragments?: (string | null | undefined)[];
  earnedIndex?: number;
  firstUnlock: boolean;
  streakCard: boolean;
}

function getKeyFragments(puzzles: PlayerPuzzle[]) {
  return Array.from({ length: VAULT_ONE_GAMES }, (_, stage) =>
    puzzles.find((puzzle) => puzzle.vault === 1 && puzzle.stage === stage)?.key_fragment
  );
}

const VAULT_ONE_NEW_GAMES: Partial<Record<number, string>> = {
  1: 'gravity_rush',
  2: 'mars_rover_crew',
  3: 'lapdoku',
  4: 'triple_threat',
};

function retiredGame(puzzle: PlayerPuzzle | null) {
  if (puzzle?.vault !== 1) return null;
  const expected = VAULT_ONE_NEW_GAMES[puzzle.stage];
  return !expected || puzzle.puzzle_type === expected ? null : { title: GAME_NAMES[expected], game: puzzle.stage + 1 };
}

function getResultProgress(result: RaceStageResult, puzzles: PlayerPuzzle[], finished: boolean) {
  const nextPuzzle = puzzles.find((puzzle) => puzzle.status === 'OPEN') ?? null;
  const syncedFragments = getKeyFragments(puzzles);
  const fragments = result.fragments?.map((fragment, index) => syncedFragments[index] ?? fragment);
  const fragmentPending = result.earnedIndex !== undefined && !fragments?.[result.earnedIndex];
  const requiredStage = result.earnedIndex === undefined ? null : result.earnedIndex + 1;
  const requiredGame = requiredStage === null ? null : VAULT_ONE_NEW_GAMES[requiredStage];
  const missingNext = nextPuzzle?.vault === 1 && requiredGame &&
    puzzles.find((puzzle) => puzzle.vault === 1 && puzzle.stage === requiredStage)?.puzzle_type !== requiredGame;
  const retiredStage = retiredGame(nextPuzzle)?.title ?? (missingNext ? GAME_NAMES[requiredGame] : null);
  const ready = finished || (
    !fragmentPending && !retiredStage && nextPuzzle !== null && nextPuzzle.question_id !== result.questionId
  );

  return { nextPuzzle, fragments, fragmentPending, retiredStage, ready };
}

export const PlayerPage: React.FC = () => {
  const [sessionToken, setSessionToken] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(SESSION_STORAGE_KEY);
    } catch {
      return null;
    }
  });

  const [round, setRound] = useState<RaceRound | null>(null);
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
  const [expiredPuzzleId, setExpiredPuzzleId] = useState<string | null>(null);
  const [resultBanner, setResultBanner] = useState<{
    type: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);

  const [glitchModalOpen, setGlitchModalOpen] = useState(false);
  const [glitchBusy, setGlitchBusy] = useState(false);
  const [glitchError, setGlitchError] = useState<string | null>(null);
  const [glitchNotice, setGlitchNotice] = useState<string | null>(null);
  const [muted, setMuted] = useState(() => soundEngine.isMuted());
  const [stageTransition, setStageTransition] = useState<RaceStageResult | null>(null);
  const [continuing, setContinuing] = useState(false);
  const [continueError, setContinueError] = useState(false);
  const submitInFlight = useRef(false);
  const submissionRetry = useRef<{ payload: string; id: string } | null>(null);
  const hydrationRequest = useRef(0);
  const inFlightHydration = useRef<{
    version: number;
    token: string;
    promise: Promise<PlayerStateResponse | null>;
  } | null>(null);
  const prevGlitchCardsRef = useRef<number>(0);

  const hydrateState = useCallback(async (token: string, silent = false) => {
    if (!supabase) return null;
    const pending = inFlightHydration.current;
    if (pending?.token === token && pending.version === hydrationRequest.current) {
      return pending.promise;
    }
    const request = ++hydrationRequest.current;
    if (!silent) setLoading(true);
    let run: Promise<PlayerStateResponse | null> | null = null;
    run = (async (): Promise<PlayerStateResponse | null> => {
      try {
        const requestedAt = performance.now();
        const { data, error: rpcError } = await supabase.rpc('rpc_get_player_state', {
          p_session_token: token,
        });
        if (request !== hydrationRequest.current) return null;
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
          return null;
        }

        setBatch(res.batch);
        setRound(res.round ?? null);
        setTeam(res.team);
        setPuzzles(res.puzzles ?? []);
        setRivals(res.rivals ?? []);
        if (res.server_now) {
          const estimatedNow = Date.parse(res.server_now) + (performance.now() - requestedAt) / 2;
          setServerNow(new Date(estimatedNow).toISOString());
        }
        setSeatedCount(res.lobby?.seated_count ?? 1);
        setMaxSeats(res.lobby?.max_seats ?? res.batch.max_seats ?? 20);
        setError(null);

        // Auto-pop Glitch Card modal when a new card is earned
        if (res.team.pending_glitch_cards > prevGlitchCardsRef.current) {
          setGlitchModalOpen(true);
        }
        prevGlitchCardsRef.current = res.team.pending_glitch_cards;
        return res;
      } catch (err) {
        if (!silent && request === hydrationRequest.current) {
          setError(err instanceof Error ? err.message : 'Unable to sync with game server.');
        }
        return null;
      } finally {
        if (inFlightHydration.current?.promise === run) {
          inFlightHydration.current = null;
        }
        if (!silent && request === hydrationRequest.current) setLoading(false);
      }
    })();
    inFlightHydration.current = { version: request, token, promise: run };
    return run;
  }, []);

  // Hydrate on mount / token set (survives F5 page refresh seamlessly)
  useEffect(() => {
    if (sessionToken && isSupabaseConfigured) {
      void hydrateState(sessionToken);
    }
  }, [sessionToken, hydrateState]);

  const latestTeam = useRef(team);
  latestTeam.current = team;

  // Live Supabase Realtime sync for Batch, Own Team attacks/freezes, and Race Events ticker
  useEffect(() => {
    if (!batch?.id || !sessionToken || !isSupabaseConfigured) return;

    const channel = subscribeToBatchRealtime(batch.id, {
      onStatusChange: (status) => {
        if (status === 'SUBSCRIBED') void hydrateState(sessionToken, true);
      },
      onBatchChange: () => {
        void hydrateState(sessionToken, true);
      },
      onTeamChange: (updatedTeam) => {
        const ownTeam = latestTeam.current;
        if (ownTeam?.id === updatedTeam.id) {
          if (updatedTeam.freeze_reason === 'RED_SHELL' && updatedTeam.frozen_until !== ownTeam.frozen_until) {
            soundEngine.playRedShell();
          }
          if (updatedTeam.glitch_until && updatedTeam.glitch_until !== ownTeam.glitch_until) {
            soundEngine.playCodeGlitch();
          }
        }
        void hydrateState(sessionToken, true);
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

  // Poll as a fallback for missed Realtime events and resync on tab wake.
  useEffect(() => {
    if (!sessionToken || !batch?.id || !isSupabaseConfigured) return;
    const refresh = () => void hydrateState(sessionToken, true);
    const id = window.setInterval(refresh, 4000);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [sessionToken, batch?.id, hydrateState]);

  const clock = useServerClock(serverNow, batch?.ends_at, batch?.status, batch?.paused_at);
  const roundClock = useServerClock(serverNow, round?.ends_at, batch?.status, batch?.paused_at);
  const scheduled = batch?.shared_rounds === true;
  const roundClosed = scheduled && round !== null && roundClock.remainingMs === 0;
  const displayedClock = scheduled && round ? roundClock.formatted : clock.formatted;
  const countdownEnded = scheduled && batch?.status === 'COUNTDOWN' &&
    Boolean(batch.starts_at && clock.nowMs >= Date.parse(batch.starts_at));

  useEffect(() => {
    if (!scheduled || !sessionToken) return;
    const waitingForRound = batch?.status === 'RUNNING' && round?.vault !== 4 && (!round?.ends_at || roundClosed);
    if (!waitingForRound && !countdownEnded) return;
    const refresh = () => void hydrateState(sessionToken, true);
    refresh();
    const id = window.setInterval(refresh, 750);
    return () => window.clearInterval(id);
  }, [scheduled, batch?.status, sessionToken, round?.ends_at, round?.vault, roundClosed, countdownEnded, hydrateState]);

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
    setRound(null);
    setPuzzles([]);
    setExpiredPuzzleId(null);
    setStageTransition(null);
    submissionRetry.current = null;
    hydrationRequest.current++;
    setLoading(false);
    setError(null);
  };

  const activePuzzle = useMemo(() => {
    return puzzles.find((p) => p.status === 'OPEN' && (!scheduled ||
      (p.vault === round?.vault && p.stage === round?.stage))) ?? null;
  }, [puzzles, scheduled, round?.vault, round?.stage]);

  const keyFragments = getKeyFragments(puzzles);
  const raceExpired = batch?.status === 'RUNNING' && Boolean(batch.ends_at) && clock.remainingMs === 0;

  const submitAnswer = async (
    answer: Record<string, unknown>
  ): Promise<SubmitAnswerResponse | null> => {
    if (!supabase || !sessionToken || !activePuzzle || submitInFlight.current) return null;
    if (batch?.status !== 'RUNNING' || raceExpired || roundClosed) return { ok: false, error: 'The round is closed.' };
    if (retiredGame(activePuzzle)) return { ok: false, error: 'The next game is awaiting activation' };
    submitInFlight.current = true;
    soundEngine.unlock();
    setSubmitting(true);
    setResultBanner(null);

    try {
      const payload = JSON.stringify([sessionToken, activePuzzle.question_id, answer]);
      if (submissionRetry.current?.payload !== payload) {
        const id = typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
              (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16)
            );
        submissionRetry.current = { payload, id };
      }

      const { data, error: rpcError } = await supabase.rpc('rpc_submit_answer', {
        p_session_token: sessionToken,
        p_action_id: submissionRetry.current.id,
        p_question_id: activePuzzle.question_id,
        p_answer: answer,
      });

      if (rpcError) {
        setResultBanner({ type: 'err', text: rpcError.message });
        return null;
      }

      submissionRetry.current = null;
      ++hydrationRequest.current;
      const res = data as SubmitAnswerResponse;
      if (res.team) setTeam(res.team);

      if (!res.ok) {
        setResultBanner({ type: 'err', text: res.error ?? 'Submission rejected.' });
        await hydrateState(sessionToken, true);
        return res;
      }

      const miniGameFinishCue = activePuzzle.puzzle_type === 'robo_ignite' ? 'robot-finish'
        : ['gravity_rush', 'mars_rover_crew', 'lapdoku', 'triple_threat', 'slop_shift', 'apex_formula', 'bomb_pass'].includes(activePuzzle.puzzle_type) ? 'lander-finish' : null;

      if (res.is_correct) {
        if (res.finish_bonus && res.finish_bonus > 0) {
          soundEngine.playFinishFireworks();
        } else if (res.vault_completed) {
          soundEngine.playVaultUnlock();
        } else if (miniGameFinishCue) {
          soundEngine.playGameCue(miniGameFinishCue);
        } else {
          soundEngine.playCorrect();
        }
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
              gameName: GAME_NAMES[activePuzzle.puzzle_type] ?? 'STAGE',
              rank: computedRank,
            });
            bc.close();
          }
        } catch {
          // ignore broadcast errors
        }

        if (!(res.finish_bonus && res.finish_bonus > 0)) {
          const earnedIndex = activePuzzle.vault === 1 && activePuzzle.stage < VAULT_ONE_GAMES
            ? activePuzzle.stage : undefined;
          setStageTransition({
            questionId: activePuzzle.question_id,
            completedGame: GAME_NAMES[activePuzzle.puzzle_type] ?? 'Stage cleared',
            vault: activePuzzle.vault,
            pointsDelta: res.points_delta ?? 0,
            totalScore: updatedScore,
            rank: computedRank,
            fragments: earnedIndex === undefined ? undefined : keyFragments.map(
              (fragment, index) => index === earnedIndex ? res.key_fragment ?? fragment : fragment
            ),
            earnedIndex,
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
      } else if (scheduled && activePuzzle.puzzle_type === 'lapdoku' && (answer.laptops === 'miss' || res.extra?.lives_remaining !== undefined)) {
        // LapDoku displays the remaining lives directly on its board.
      } else if (answer.stage_timeout === true) {
        setStageTransition(null);
        setResultBanner({ type: 'warn', text: res.feedback ?? 'Stage time expired — moving to next game.' });
      } else if (res.breakdown) {
        if (!miniGameFinishCue) soundEngine.playBreakdown();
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
      submitInFlight.current = false;
      setSubmitting(false);
    }
  };

  const submitAnswerRef = useRef(submitAnswer);
  submitAnswerRef.current = submitAnswer;
  const advancingExpiredStage = expiredPuzzleId !== null && expiredPuzzleId === activePuzzle?.question_id;
  const stageAlreadyCleared = expiredPuzzleId !== null && expiredPuzzleId === stageTransition?.questionId;
  const canAdvanceTimeout = batch?.status === 'RUNNING' && !raceExpired;

  useEffect(() => {
    if (!sessionToken || !advancingExpiredStage || !canAdvanceTimeout || stageAlreadyCleared) return;

    let cancelled = false;
    let timeout: number | undefined;
    let acknowledged = false;

    const advance = async () => {
      if (cancelled) return;
      if (acknowledged) {
        await hydrateState(sessionToken, true);
      } else {
        const response = await submitAnswerRef.current({ stage_timeout: true });
        acknowledged = response?.ok === true;
      }
      if (!cancelled) timeout = window.setTimeout(() => void advance(), 1500);
    };

    void advance();
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [advancingExpiredStage, canAdvanceTimeout, expiredPuzzleId, hydrateState, sessionToken, stageAlreadyCleared]);

  const handleSubmitAnswer = async (answer: Record<string, unknown>): Promise<SubmitAnswerResponse | null> => {
    if (answer.stage_timeout === true && scheduled) return null;
    if (answer.stage_timeout === true && activePuzzle) {
      setExpiredPuzzleId(activePuzzle.question_id);
      return null;
    }
    if (advancingExpiredStage) return null;
    return submitAnswer(answer);
  };

  useEffect(() => {
    if (!scheduled || !round || !stageTransition || stageTransition.questionId === activePuzzle?.question_id) return;
    if (activePuzzle || round.vault === 4 || batch?.status === 'FINISHED') {
      setStageTransition(null);
      setResultBanner(null);
    }
  }, [scheduled, round, stageTransition, activePuzzle, batch?.status]);

  useEffect(() => {
    setResultBanner(null);
    setGlitchNotice(null);
  }, [round?.vault, round?.stage]);

  const continueRace = async () => {
    if (!sessionToken || !stageTransition || continuing) return;
    const finishedBeforeSync = raceExpired || team?.status === 'FINISHED' || batch?.status === 'FINISHED';
    const wasReady = getResultProgress(stageTransition, puzzles, finishedBeforeSync).ready;
    if (wasReady) {
      soundEngine.playGameCue('control');
      setContinueError(false);
      setStageTransition(null);
      setResultBanner(null);
      void hydrateState(sessionToken, true);
      return;
    }
    setContinuing(true);
    setContinueError(false);
    const state = await hydrateState(sessionToken, true);
    const finished = raceExpired || state?.team?.status === 'FINISHED' || state?.batch?.status === 'FINISHED';
    if (!state || !getResultProgress(stageTransition, state.puzzles ?? [], finished).ready) {
      setContinueError(true);
    } else {
      soundEngine.playGameCue('control');
      setStageTransition(null);
      setResultBanner(null);
    }
    setContinuing(false);
  };

  const handleDeployGlitch = async (power: GlitchPower, targetTeamId: string | null) => {
    if (!supabase || !sessionToken) return;
    setGlitchBusy(true);
    setGlitchError(null);
    setGlitchNotice(null);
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
      const message = res.message ?? 'Glitch card used';
      setGlitchNotice(message);
      setResultBanner({ type: 'ok', text: message });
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
  const isFinished = batch.status === 'FINISHED' ||
    (scheduled ? round?.vault === 4 : raceExpired || team.status === 'FINISHED' || team.current_vault > 3);
  const holdingForRound = scheduled && !isFinished && (batch.status !== 'RUNNING' || !activePuzzle || roundClosed);
  const readyToHold = holdingForRound && (batch.status !== 'PAUSED' || !activePuzzle || roundClosed);
  const roundTitle = round && [
    [], ['Robo Ignite', 'Gravity Rush', 'Mars Rover Crew', 'LapDoku', 'Triple Threat', 'Vault key'],
    ['Slop Shift', 'Apex Formula GP'], ['Bomb Pass'],
  ][round.vault]?.[round.stage];
  const roundRoomId = scheduled ? `${batch.id}-${batch.starts_at}` : batch.id;
  const waitingCard = (
    <GlitchCardModal
      open={glitchModalOpen && team.pending_glitch_cards > 0 && batch.status === 'RUNNING' && !roundClosed}
      rivals={rivals}
      busy={glitchBusy}
      error={glitchError}
      onClose={() => setGlitchModalOpen(false)}
      onDeploy={handleDeployGlitch}
    />
  );
  if (isFinished && (scheduled || !stageTransition)) {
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
              {raceExpired && !scheduled ? 'Race time expired' : 'Checkered flag'}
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
                <span className="text-xs font-bold text-slate-500">{scheduled ? 'VAULTS PLAYED' : 'VAULTS CLEARED'}</span>
                <p className="mt-1 font-mono text-3xl font-black tabular-nums text-slate-900">
                  {scheduled ? (round?.vault === 4 ? 3 : Math.max(0, (round?.vault ?? 1) - 1)) : Math.min(3, team.current_vault - 1)} / 3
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

  if (scheduled && readyToHold) {
    const lapDokuExhausted = round?.vault === 1 && round.stage === 3 &&
      puzzles.some((p) => p.puzzle_type === 'lapdoku' && p.status === 'EXHAUSTED' && p.attempts >= 3);
    const hasFinished = Boolean(round && (puzzles.some((p) => p.vault === round.vault && p.stage === round.stage && p.status !== 'OPEN') ||
      team.current_vault > round.vault ||
      (team.current_vault === round.vault && team.current_stage > round.stage)));
    const waitContent = (
      <>
        <p className="race-result-notice" role="status">
          {batch.status === 'PAUSED' ? 'The Race Director paused the round.'
            : !round || roundClosed ? 'Syncing the next round…'
            : lapDokuExhausted ? 'All three lives used. Moving on once other teams finish or timer ends.'
            : hasFinished || stageTransition ? 'Your result is saved. Moving to next round as soon as all teams finish…'
            : 'Waiting for round sync…'}
        </p>
        {glitchNotice && <p className="race-result-notice" role="status">{glitchNotice}</p>}
        {round && <output className="text-4xl font-mono tabular-nums text-slate-900" role="timer" aria-label="Round time remaining">{roundClock.formatted}</output>}
        {batch.status === 'RUNNING' && !roundClosed && team.pending_glitch_cards > 0 && team.status !== 'FINISHED' && (
          <StageContinue onClick={() => setGlitchModalOpen(true)}>Use glitch card</StageContinue>
        )}
      </>
    );
    return (
      <>
        {batch.status === 'COUNTDOWN' && <LightsOutOverlay startsAtIso={batch.starts_at} serverNowIso={serverNow} playAudio={!muted} />}
        {waitingCard}
        {stageTransition ? (
          <StageResult
            title={stageTransition.completedGame}
            earned={stageTransition.pointsDelta}
            total={stageTransition.totalScore}
            rank={stageTransition.rank}
            fragments={stageTransition.fragments}
            earnedIndex={stageTransition.earnedIndex}
            seatNo={team.seat_no}
            teamName={team.team_name}
            liveryIndex={team.livery_index}
            standings={buildStageStandings(team, rivals)}
          >{waitContent}</StageResult>
        ) : (
          <RaceResultFrame title={roundTitle || 'Starting grid'} label="Live race" seatNo={team.seat_no} teamName={team.team_name}>
            <div className="race-result-actions">{waitContent}</div>
          </RaceResultFrame>
        )}
      </>
    );
  }

  if (stageTransition && !scheduled) {
    const progress = getResultProgress(stageTransition, puzzles, isFinished);
    const next = progress.nextPuzzle;
    const syncing = continuing || submitting;
    const continueLabel = syncing ? 'Syncing race progress…'
      : isFinished ? 'View final score'
      : !progress.ready ? 'Retry progress sync'
      : next?.puzzle_type === 'vault_1_key' ? 'Assemble the Vault 1 key'
      : next && next.vault > stageTransition.vault ? `Continue to Vault ${next.vault}`
      : next ? `Continue to ${GAME_NAMES[next.puzzle_type] ?? next.puzzle_type.replaceAll('_', ' ')}`
      : 'Continue';

    const stageStandings = buildStageStandings(team, rivals, stageTransition.totalScore);

    return (
      <StageResult
        title={stageTransition.completedGame}
        earned={stageTransition.pointsDelta}
        total={stageTransition.totalScore}
        rank={stageTransition.rank}
        fragments={progress.fragments}
        earnedIndex={stageTransition.earnedIndex}
        fragmentPending={progress.fragmentPending}
        seatNo={team.seat_no}
        teamName={team.team_name}
        liveryIndex={team.livery_index}
        nitroActive={team.nitro_active}
        shielded={team.current_vault < team.shield_until_vault}
        standings={stageStandings}
      >
        {stageTransition.firstUnlock && <p className="race-result-notice">First to open the vault. Glitch card and shield awarded.</p>}
        {stageTransition.streakCard && <p className="race-result-notice">Hot streak. Glitch card awarded.</p>}
        {!syncing && !isFinished && progress.retiredStage && (
          <p className="race-result-notice" role="status">{progress.retiredStage} is next. The race server still has the previous game assigned to this seat.</p>
        )}
        {continueError && <p role="alert" className="race-result-notice">The server hasn’t confirmed the next game or key progress. Try syncing again.</p>}
        <StageContinue disabled={syncing} onClick={() => void continueRace()}>{continueLabel}</StageContinue>
      </StageResult>
    );
  }

  const pendingGame = retiredGame(activePuzzle);
  if (pendingGame) {
    return (
      <RaceResultFrame title={pendingGame.title} label={`Vault 1 · Game ${pendingGame.game}`} seatNo={team.seat_no} teamName={team.team_name}>
        <VaultOneKey fragments={keyFragments} />
        <div className="race-result-actions">
          <p className="race-result-notice" role="status">The race server still has the previous game assigned to this seat. Your race score is saved.</p>
          {continueError && <p className="race-result-notice" role="alert">{pendingGame.title} is still awaiting activation.</p>}
          <StageContinue disabled={continuing} onClick={async () => {
            if (!sessionToken) return;
            setContinueError(false);
            setContinuing(true);
            const state = await hydrateState(sessionToken, true);
            setContinueError(!state || Boolean(retiredGame(state.puzzles?.find((puzzle) => puzzle.status === 'OPEN') ?? null)));
            setContinuing(false);
          }}>{continuing ? 'Syncing race progress…' : 'Retry progress sync'}</StageContinue>
        </div>
      </RaceResultFrame>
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
      {advancingExpiredStage && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/80 p-4">
          <section className="w-full max-w-sm space-y-2 rounded-2xl border border-slate-700 bg-slate-900 p-6 text-center text-white" role="status">
            <h2 className="text-xl font-bold">Stage time expired</h2>
            <p className="text-sm text-slate-300">Advancing to the next game…</p>
            {resultBanner?.type === 'err' && <p className="text-sm text-amber-200">Waiting for race sync. Retrying automatically.</p>}
          </section>
        </div>
      )}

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
        open={glitchModalOpen && team.pending_glitch_cards > 0 && activePuzzle?.puzzle_type !== 'vault_1_key'}
        rivals={rivals}
        busy={glitchBusy}
        error={glitchError}
        onClose={() => setGlitchModalOpen(false)}
        onDeploy={handleDeployGlitch}
      />

      {/* Floating Telemetry Banner for Full-Screen Mini-Games */}
      {(['robo_ignite', 'gravity_rush', 'mars_rover_crew', 'lapdoku', 'triple_threat', 'slop_shift', 'apex_formula', 'bomb_pass'].includes(activePuzzle?.puzzle_type ?? '')) &&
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
      {activePuzzle?.puzzle_type === 'vault_1_key' ? (
        <main className="grid min-h-dvh place-items-center bg-[#101319] p-4 text-white">
          <section className="w-full max-w-lg space-y-5 rounded-2xl border border-white/15 bg-[#1a1e26] p-6 sm:p-8">
            <h1 className="text-3xl font-semibold">Open Vault 1</h1>
            <p className="text-sm text-slate-300">Use the fragments you collected across the five games.</p>
            <VaultOneKey fragments={keyFragments} />
            {resultBanner?.type === 'err' && <p role="alert" className="text-sm text-rose-200">{resultBanner.text}</p>}
            <StageContinue disabled={batch.status !== 'RUNNING' || submitting || keyFragments.some((fragment) => !fragment)}
              onClick={() => void handleSubmitAnswer({ key: keyFragments.join('') })}>
              {submitting ? 'Opening Vault 1…' : 'Open Vault 1'}
            </StageContinue>
          </section>
        </main>
      ) : activePuzzle?.puzzle_type === 'robo_ignite' ? (
        <div className={`relative w-full flex-1 ${isGlitched ? 'code-glitch-active' : ''}`}>
          {isGlitched && (
            <div className="code-glitch-scanlines fixed inset-0 z-30 pointer-events-none" />
          )}
          <StageRoboIgnite key={`${roundRoomId}-${activePuzzle.question_id}`}
            puzzle={activePuzzle}
            vaultFragmentCount={keyFragments.filter(Boolean).length}
            team={team}
            rivals={rivals}
            clockFormatted={displayedClock}
            sharedSecondsLeft={scheduled ? roundClock.remainingSec : undefined}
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
          <StageGravityRush key={`${roundRoomId}-${activePuzzle.question_id}`}
            puzzle={activePuzzle}
            vaultFragmentCount={keyFragments.filter(Boolean).length}
            team={team}
            rivals={rivals}
            clockFormatted={displayedClock}
            sharedSecondsLeft={scheduled ? roundClock.remainingSec : undefined}
            starLapRemainingSec={starLapRemainingSec}
            muted={muted}
            onToggleMute={toggleMute}
            hasShield={hasShield}
            onOpenGlitchModal={() => setGlitchModalOpen(true)}
            submitting={submitting}
            onSubmit={handleSubmitAnswer}
          />
        </div>
      ) : activePuzzle?.puzzle_type === 'mars_rover_crew' ? (
        <div className={`relative w-full flex-1 ${isGlitched ? 'code-glitch-active' : ''}`}>
          {isGlitched && <div className="code-glitch-scanlines fixed inset-0 z-30 pointer-events-none" />}
          <StageMarsRover key={`${roundRoomId}-${activePuzzle.question_id}`}
            puzzle={activePuzzle}
            team={team}
            rivals={rivals}
            batchId={roundRoomId}
            clockFormatted={displayedClock}
            locked={batch.status !== 'RUNNING' || freezeRemainingSec > 0 || (glitchModalOpen && team.pending_glitch_cards > 0)}
            muted={muted}
            onToggleMute={toggleMute}
            onOpenGlitchModal={() => setGlitchModalOpen(true)}
            submitting={submitting}
            onSubmit={handleSubmitAnswer}
          />
        </div>
      ) : activePuzzle?.puzzle_type === 'lapdoku' ? (
        <div className={`relative w-full flex-1 ${isGlitched ? 'code-glitch-active' : ''}`}>
          {isGlitched && <div className="code-glitch-scanlines fixed inset-0 z-30 pointer-events-none" />}
          <StageLapDoku
            key={`${roundRoomId}-${activePuzzle.question_id}`}
            boards={String(activePuzzle.public_payload.boards ?? '')}
            livesRemaining={scheduled ? Math.max(0, 3 - activePuzzle.attempts) : undefined}
            maxPoints={activePuzzle.max_points}
            locked={submitting || freezeRemainingSec > 0 || raceExpired || batch.status !== 'RUNNING'}
            submitting={submitting}
            team={team}
            rivals={rivals}
            clockFormatted={displayedClock}
            sharedSecondsLeft={scheduled ? roundClock.remainingSec : undefined}
            starLapRemainingSec={starLapRemainingSec}
            muted={muted}
            onToggleMute={toggleMute}
            hasShield={hasShield}
            onOpenGlitchModal={() => setGlitchModalOpen(true)}
            onSubmit={handleSubmitAnswer}
          />
        </div>
      ) : activePuzzle?.puzzle_type === 'triple_threat' ? (
        <div className={`relative w-full flex-1 ${isGlitched ? 'code-glitch-active' : ''}`}>
          {isGlitched && <div className="code-glitch-scanlines fixed inset-0 z-30 pointer-events-none" />}
          <StageTripleThreat
            key={`${roundRoomId}-${activePuzzle.question_id}`}
            puzzle={activePuzzle}
            team={team}
            rivals={rivals}
            clockFormatted={displayedClock}
            sharedSecondsLeft={scheduled ? roundClock.remainingSec : undefined}
            vaultFragmentCount={keyFragments.filter(Boolean).length}
            starLapRemainingSec={starLapRemainingSec}
            locked={batch.status !== 'RUNNING' || freezeRemainingSec > 0 || (glitchModalOpen && team.pending_glitch_cards > 0)}
            muted={muted}
            onToggleMute={toggleMute}
            hasShield={hasShield}
            onOpenGlitchModal={() => setGlitchModalOpen(true)}
            submitting={submitting}
            onSubmit={handleSubmitAnswer}
          />
        </div>
      ) : activePuzzle?.puzzle_type === 'slop_shift' ? (
        <div className={`relative w-full flex-1 ${isGlitched ? 'code-glitch-active' : ''}`}>
          {isGlitched && <div className="code-glitch-scanlines fixed inset-0 z-30 pointer-events-none" />}
          <StageSlopShift
            key={`${roundRoomId}-${activePuzzle.question_id}`}
            maxPoints={activePuzzle.max_points}
            locked={submitting || freezeRemainingSec > 0 || raceExpired || batch.status !== 'RUNNING'}
            submitting={submitting}
            team={team}
            clockFormatted={displayedClock}
            sharedSecondsLeft={scheduled ? roundClock.remainingSec : undefined}
            paused={batch.status !== 'RUNNING' || freezeRemainingSec > 0}
            starLapRemainingSec={starLapRemainingSec}
            muted={muted}
            onSubmit={handleSubmitAnswer}
          />
        </div>
      ) : activePuzzle?.puzzle_type === 'apex_formula' ? (
        <div className={`relative w-full flex-1 ${isGlitched ? 'code-glitch-active' : ''}`}>
          {isGlitched && <div className="code-glitch-scanlines fixed inset-0 z-30 pointer-events-none" />}
          <StageApexFormula
            key={`${roundRoomId}-${activePuzzle.question_id}`}
            maxPoints={activePuzzle.max_points}
            locked={submitting || freezeRemainingSec > 0 || raceExpired || batch.status !== 'RUNNING'}
            submitting={submitting}
            team={team}
            batchId={roundRoomId}
            rivals={rivals}
            clockFormatted={displayedClock}
            sharedSecondsLeft={scheduled ? roundClock.remainingSec : undefined}
            paused={batch.status !== 'RUNNING' || freezeRemainingSec > 0}
            starLapRemainingSec={starLapRemainingSec}
            muted={muted}
            onSubmit={handleSubmitAnswer}
          />
        </div>
      ) : activePuzzle?.puzzle_type === 'bomb_pass' ? (
        <div className={`relative w-full flex-1 ${isGlitched ? 'code-glitch-active' : ''}`}>
          {isGlitched && <div className="code-glitch-scanlines fixed inset-0 z-30 pointer-events-none" />}
          <StageBombPass
            key={`${roundRoomId}-${activePuzzle.question_id}`}
            puzzle={activePuzzle}
            team={team}
            roomId={`race-${roundRoomId}`}
            clockFormatted={displayedClock}
            sharedSecondsLeft={scheduled ? roundClock.remainingSec : undefined}
            serverOffsetMs={clock.offsetMs}
            starLapRemainingSec={starLapRemainingSec}
            locked={submitting || freezeRemainingSec > 0 || raceExpired || batch.status !== 'RUNNING'}
            paused={batch.status !== 'RUNNING'}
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
                  <span>{p.puzzle_type === 'vault_1_key' ? 'Vault key' : `Game ${idx + 1}`}</span>
                </span>
              );
            })}
          </div>
          {activePuzzle && (
            <span className="font-mono text-xs text-slate-500">
              {activePuzzle.vault === 1 ? `Attempt ${activePuzzle.attempts + 1}` : `Attempt ${activePuzzle.attempts + 1} of ${activePuzzle.max_attempts}`}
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
