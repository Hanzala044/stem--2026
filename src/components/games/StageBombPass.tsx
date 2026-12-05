import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bomb,
  Clipboard,
  Clock3,
  LogOut,
  Maximize2,
  Minimize2,
  Music,
  Shield,
  Skull,
  Send,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  BOMB_CHARACTER_CYCLE,
  BOMB_STAGE_DURATION_SEC,
  advanceBombRound,
  createBombRoomToken,
  eliminateBombHolder,
  eliminateBombPlayer,
  evaluateBombPassRun,
  generateBombChallenge,
  getChallengeShortLabel,
  validateBombChallenge,
  type BombChallengeType,
  type BombCharacterPose,
  type BombPassingTransfer,
  type BombPlayer,
  type BombRoomState,
  type BombRunPayload,
  type BombTensionLevel,
} from '../../lib/bombPass';
import { bombPassSound } from '../../lib/bombPassSound';
import { soundEngine } from '../../lib/soundEngine';
import { supabase } from '../../lib/supabase';
import type { PlayerPuzzle, SubmitAnswerResponse, TeamPublic } from '../../types/game';
import { BombGraphic } from './bombpass/BombGraphic';
import { CartoonCharacter } from './bombpass/CartoonCharacter';
import { ChallengePanel } from './bombpass/ChallengePanel';
import './StageBombPass.css';

export interface StageBombPassProps {
  puzzle?: PlayerPuzzle;
  team: TeamPublic;
  roomId: string;
  practiceCode?: string;
  clockFormatted: string;
  sharedSecondsLeft?: number;
  serverOffsetMs?: number;
  starLapRemainingSec?: number;
  locked?: boolean;
  paused?: boolean;
  muted?: boolean;
  onToggleMute?: () => void;
  onLeave?: () => void;
  hasShield?: boolean;
  onOpenGlitchModal?: () => void;
  submitting: boolean;
  onSubmit: (answer: Record<string, unknown>) => Promise<SubmitAnswerResponse | null>;
}

const BOMB_FUSE_MS = 30000;
const PASS_BONUS_MS = 5000;
const PASS_BONUS_THRESHOLD_MS = 5000;
const WRONG_ANSWER_PENALTY_MS = 2000;
const MIN_FUSE_MS = 1000;
const TRANSFER_DURATION_MS = 720;
const COUNTDOWN_STEP_MS = 900;
const EXPLOSION_DURATION_MS = 650;
const DISCONNECT_GRACE_MS = 12000;
const AUTO_START_GRACE_MS = 2000;

type BombPeer = {
  id: string;
  name: string;
  seatNo: number;
  connectionId: string;
  joinedAt: number;
};

type BombRoomConnection = 'connecting' | 'connected' | 'offline';

function createPlayerEntry(id: string, name: string, seatNo: number): BombPlayer {
  const charMeta = BOMB_CHARACTER_CYCLE[(seatNo - 1) % BOMB_CHARACTER_CYCLE.length];
  return {
    id,
    name,
    seatNo,
    characterId: charMeta.id,
    avatarColor: charMeta.color,
    lives: 3,
    isEliminated: false,
    roundsSurvived: 0,
    timesHeldBomb: 0,
    passesCompleted: 0,
    challengesSolved: 0,
    fastestChallengeMs: null,
  };
}

function rankPlayers(players: BombPlayer[]): BombPlayer[] {
  return [...players].sort(
    (a, b) => b.lives - a.lives || b.roundsSurvived - a.roundsSurvived || b.challengesSolved - a.challengesSolved
  );
}

function applyWrongAnswerPenalty(state: BombRoomState, now: number): BombRoomState {
  return {
    ...state,
    fuseEndsAt: Math.max(now + MIN_FUSE_MS, state.fuseEndsAt - WRONG_ANSWER_PENALTY_MS),
  };
}

export const StageBombPass: React.FC<StageBombPassProps> = ({
  puzzle,
  team,
  roomId,
  practiceCode,
  clockFormatted,
  sharedSecondsLeft,
  serverOffsetMs = 0,
  starLapRemainingSec = 0,
  locked = false,
  paused = false,
  muted = false,
  onToggleMute,
  onLeave,
  hasShield = false,
  onOpenGlitchModal,
  submitting,
  onSubmit,
}) => {
  const myId = team.id;
  const maxPoints = puzzle?.max_points ?? 75;

  const configuredDuration = puzzle?.public_payload.stage_seconds;
  const durationSec = typeof configuredDuration === 'number' && Number.isSafeInteger(configuredDuration) && configuredDuration > 0
    ? configuredDuration
    : BOMB_STAGE_DURATION_SEC;

  const [musicEnabled, setMusicEnabled] = useState(true);
  const [volume, setVolume] = useState(0.65);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [justReceivedId, setJustReceivedId] = useState<string | null>(null);
  const [explosionFlash, setExplosionFlash] = useState(false);
  const [flightPos, setFlightPos] = useState<{
    x: number;
    y: number;
    trail: Array<{ x: number; y: number; opacity: number }>;
  } | null>(null);

  const [isHost, setIsHost] = useState(false);
  const [connection, setConnection] = useState<BombRoomConnection>('connecting');
  const [onlineIds, setOnlineIds] = useState<Set<string>>(() => new Set());
  const [inviteCopied, setInviteCopied] = useState(false);
  const [scoreSaved, setScoreSaved] = useState(false);
  const [connectionId] = useState(createBombRoomToken);
  const serverOffset = useRef(serverOffsetMs);
  serverOffset.current = serverOffsetMs;
  const raceNow = useCallback(() => Date.now() + serverOffset.current, []);
  const joinedAt = useRef(raceNow());
  const sharedClock = useRef(sharedSecondsLeft);
  sharedClock.current = sharedSecondsLeft;
  const usesSharedClock = sharedSecondsLeft !== undefined;
  const peersRef = useRef<BombPeer[]>([]);
  const disconnectedAtRef = useRef(new Map<string, number>());
  const hostIdRef = useRef<string | null>(null);

  const [roomState, setRoomState] = useState<BombRoomState>(() => {
    return {
      phase: 'LOBBY',
      players: [],
      roundNumber: 1,
      countdownValue: 3,
      bombHolderId: null,
      fuseEndsAt: 0,
      fuseDurationMs: 0,
      isPassing: false,
      passingTransfer: null,
      challengeCompleted: false,
      activeChallenge: null,
      holderChallengeLabel: null,
      tensionLevel: 0,
      roundPasses: 0,
      roundSummary: null,
      winnerId: null,
      stageSecondsLeft: durationSec,
    };
  });

  const stateRef = useRef<BombRoomState>(roomState);
  const initialRoom = useRef(roomState);

  const isHostRef = useRef(isHost);

  const channelRef = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const handAnchorRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const challengeStartRef = useRef<number>(0);
  const pausedAtRef = useRef<number | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const lastChallengeTypeRef = useRef<BombChallengeType | null>(null);
  const autoSubmittedRef = useRef(false);

  const prevPhaseRef = useRef(roomState.phase);
  const prevCountdownRef = useRef(roomState.countdownValue);
  const prevTransferIdRef = useRef<string | null>(null);
  const prevHolderRef = useRef<string | null>(roomState.bombHolderId);
  const prevCompletedRef = useRef(roomState.challengeCompleted);

  const broadcastState = useCallback((next: BombRoomState) => {
    if (!isHostRef.current) return;
    stateRef.current = next;
    setRoomState(next);
    if (channelRef.current) {
      void channelRef.current.send({
        type: 'broadcast',
        event: 'state_sync',
        payload: { hostId: hostIdRef.current, state: next },
      });
    }
  }, []);

  // =========================================================================
  // HOST AUTHORITATIVE ROUND, FUSE, CHALLENGE & PASS ENGINE
  // =========================================================================
  const assignChallengeForHolder = useCallback((state: BombRoomState, holderId: string) => {
    const tier = state.roundNumber >= 4 || state.roundPasses >= 6 ? 3 : state.roundNumber >= 2 ? 2 : 1;
    const ch = generateBombChallenge(lastChallengeTypeRef.current, tier);
    lastChallengeTypeRef.current = ch.type;
    challengeStartRef.current = raceNow();
    return { activeChallenge: ch, holderChallengeLabel: getChallengeShortLabel(ch.type) };
  }, []);

  const executeTransfer = useCallback(
    (senderId: string, targetId: string) => {
      const cur = stateRef.current;
      if (pausedRef.current || cur.phase !== 'PLAYING' || cur.isPassing || cur.bombHolderId !== senderId) return;
      const now = raceNow();
      if (now >= cur.fuseEndsAt) {
        broadcastState(eliminateBombHolder(cur, 'fuse'));
        return;
      }
      const sender = cur.players.find((p) => p.id === senderId && !p.isEliminated);
      const target = cur.players.find((p) => p.id === targetId && !p.isEliminated && p.id !== senderId);
      if (!sender || !target || !peersRef.current.some((player) => player.id === targetId)) return;

      const transfer: BombPassingTransfer = {
        id: `xfer_${now}_${Math.random().toString(36).slice(2, 6)}`,
        fromId: sender.id,
        fromName: sender.name,
        toId: target.id,
        toName: target.name,
        startedAt: now,
        durationMs: TRANSFER_DURATION_MS,
      };

      const remaining = cur.fuseEndsAt - now;
      const passBonus = remaining > 0 && remaining < PASS_BONUS_THRESHOLD_MS ? PASS_BONUS_MS : 0;
      const next: BombRoomState = {
        ...cur,
        players: cur.players.map((p) =>
          p.id === sender.id ? { ...p, passesCompleted: p.passesCompleted + 1 } : p
        ),
        isPassing: true,
        fuseEndsAt: cur.fuseEndsAt + (cur.stageSecondsLeft > 0 ? TRANSFER_DURATION_MS : 0) + passBonus,
        passingTransfer: transfer,
        roundPasses: cur.roundPasses + 1,
      };
      broadcastState(next);
    },
    [broadcastState, raceNow]
  );

  const handleChallengeSubmitHost = useCallback(
    (playerId: string, challengeId: string, answer: unknown) => {
      const cur = stateRef.current;
      if (pausedRef.current || cur.phase !== 'PLAYING' || cur.isPassing) return;
      if (cur.bombHolderId !== playerId || !cur.activeChallenge || cur.activeChallenge.id !== challengeId) {
        return;
      }
      if (cur.challengeCompleted) return;
      if (raceNow() >= cur.fuseEndsAt) {
        broadcastState(eliminateBombHolder(cur, 'fuse'));
        return;
      }

      const now = raceNow();
      const { solved } = validateBombChallenge(cur.activeChallenge, answer);
      if (solved) {
        const solveMs = Math.max(150, now - challengeStartRef.current);
        const next: BombRoomState = {
          ...cur,
          players: cur.players.map((p) =>
            p.id === playerId
              ? {
                  ...p,
                  challengesSolved: p.challengesSolved + 1,
                  fastestChallengeMs:
                    p.fastestChallengeMs === null ? solveMs : Math.min(p.fastestChallengeMs, solveMs),
                }
              : p
          ),
          challengeCompleted: true,
        };
        broadcastState(next);
      } else {
        // Wrong answers never eliminate — only shave 2s off the fuse so the player can retry.
        broadcastState(applyWrongAnswerPenalty(cur, now));
      }
    },
    [broadcastState, raceNow]
  );

  const registerWrongAnswerHost = useCallback(
    (playerId: string, challengeId: string) => {
      const cur = stateRef.current;
      if (pausedRef.current || cur.phase !== 'PLAYING' || cur.isPassing) return;
      if (cur.bombHolderId !== playerId || !cur.activeChallenge || cur.activeChallenge.id !== challengeId) {
        return;
      }
      if (cur.challengeCompleted) return;
      const now = raceNow();
      if (now >= cur.fuseEndsAt) {
        broadcastState(eliminateBombHolder(cur, 'fuse'));
        return;
      }
      broadcastState(applyWrongAnswerPenalty(cur, now));
    },
    [broadcastState, raceNow]
  );

  useEffect(() => {
    if (!supabase) {
      setConnection('offline');
      return;
    }

    const client = supabase;
    const ch = client.channel(`bomb-pass-v2-${roomId}`, {
      config: { presence: { key: connectionId } },
    });
    channelRef.current = ch;

    const peer: BombPeer = { id: myId, name: team.team_name, seatNo: team.seat_no, connectionId, joinedAt: joinedAt.current };
    ch.on('presence', { event: 'sync' }, () => {
      const connections = Object.values(ch.presenceState<BombPeer>())
        .flat()
        .filter((entry) => entry.connectionId && entry.id)
        .sort((a, b) => a.joinedAt - b.joinedAt || a.connectionId.localeCompare(b.connectionId));
      const distinctTeams = new Map<string, BombPeer>();
      for (const entry of connections) {
        if (!distinctTeams.has(entry.id)) distinctTeams.set(entry.id, entry);
      }
      const peers = [...distinctTeams.values()];
      peersRef.current = peers;
      const memberIds = new Set(distinctTeams.keys());
      setOnlineIds(memberIds);
      hostIdRef.current = peers[0]?.connectionId ?? null;
      const hosting = hostIdRef.current === connectionId;
      isHostRef.current = hosting;
      setIsHost(hosting);
      if (!hosting) return;

      const latest = stateRef.current;
      for (const player of latest.players) {
        if (player.isEliminated || memberIds.has(player.id)) {
          disconnectedAtRef.current.delete(player.id);
        } else if (!disconnectedAtRef.current.has(player.id)) {
          disconnectedAtRef.current.set(player.id, raceNow());
        }
      }
      const finishedRaceMatch = !usesSharedClock && !practiceCode && latest.phase === 'GAME_OVER' &&
        latest.players.every((player) => !memberIds.has(player.id));
      const current = finishedRaceMatch ? initialRoom.current : latest;
      const newcomers = peers
        .filter(({ id }) => !current.players.some((player) => player.id === id))
        .map(({ id, name, seatNo }, index) => {
          // Practice entrants have no assigned racing seat. Use lobby order for their characters.
          return createPlayerEntry(id, name, practiceCode ? current.players.length + index + 1 : seatNo);
        });

      if (current.phase === 'LOBBY' || (current.phase === 'COUNTDOWN' && current.roundNumber === 1)) {
        const players = [...current.players.filter((player) => memberIds.has(player.id)), ...newcomers];
        broadcastState({ ...current, players, phase: players.length < 2 ? 'LOBBY' : current.phase });
      } else if (usesSharedClock && !practiceCode && current.phase !== 'GAME_OVER') {
        const players = [...current.players.filter((player) => memberIds.has(player.id)), ...newcomers];
        broadcastState({ ...current, players });
      } else if (!usesSharedClock && !practiceCode && current.phase !== 'GAME_OVER') {
        broadcastState({ ...current, players: [...current.players, ...newcomers] });
      } else {
        broadcastState(current);
      }
    });

    ch.on('broadcast', { event: 'state_sync' }, ({ payload }) => {
      const incoming = payload?.state as BombRoomState | undefined;
      if (isHostRef.current || payload?.hostId !== hostIdRef.current || !Array.isArray(incoming?.players)) return;
      const current = stateRef.current;
      const next = {
        ...incoming,
        activeChallenge: current.activeChallenge?.id === incoming.activeChallenge?.id
          ? current.activeChallenge
          : incoming.activeChallenge,
        passingTransfer: current.passingTransfer?.id === incoming.passingTransfer?.id
          ? current.passingTransfer
          : incoming.passingTransfer,
      };
      stateRef.current = next;
      setRoomState(next);
    });

    ch.on('broadcast', { event: 'player_action' }, ({ payload }) => {
      if (!isHostRef.current) return;
      const act = payload as
        | { kind: 'challenge'; connectionId: string; challengeId: string; answer: unknown }
        | { kind: 'wrong'; connectionId: string; challengeId: string }
        | { kind: 'pass'; connectionId: string; targetId: string };
      const sender = peersRef.current.find((entry) => entry.connectionId === act?.connectionId);
      if (!sender) return;
      if (act.kind === 'challenge') handleChallengeSubmitHost(sender.id, act.challengeId, act.answer);
      else if (act.kind === 'wrong') registerWrongAnswerHost(sender.id, act.challengeId);
      else if (act.kind === 'pass' && stateRef.current.challengeCompleted) executeTransfer(sender.id, act.targetId);
    });

    ch.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        void ch.track(peer).then((result) => {
          if (channelRef.current === ch) setConnection(result === 'ok' ? 'connected' : 'offline');
        });
      } else {
        isHostRef.current = false;
        setIsHost(false);
        setConnection('offline');
      }
    });

    return () => {
      channelRef.current = null;
      isHostRef.current = false;
      hostIdRef.current = null;
      void client.removeChannel(ch);
    };
  }, [broadcastState, connectionId, executeTransfer, handleChallengeSubmitHost, registerWrongAnswerHost, myId, practiceCode, roomId, team.seat_no, team.team_name, durationSec, raceNow, usesSharedClock]);

  const startMatch = useCallback(() => {
    const current = stateRef.current;
    if (!isHostRef.current || pausedRef.current || current.phase !== 'LOBBY') return;
    const known = new Set(current.players.map((player) => player.id));
    const peers = peersRef.current
      .filter(({ id }) => !known.has(id))
      .map(({ id, name, seatNo }, index) => createPlayerEntry(
        id, name, practiceCode ? current.players.length + index + 1 : seatNo,
      ));
    const players = [...current.players, ...peers];
    if (players.length === 0) return;
    broadcastState({ ...current, players, phase: 'COUNTDOWN', countdownValue: 3, stageSecondsLeft: sharedClock.current ?? durationSec });
  }, [broadcastState, durationSec, practiceCode]);

  const { phase, countdownValue, bombHolderId, isPassing } = roomState;
  const matchFinished = phase === 'GAME_OVER';
  const inLobby = phase === 'LOBBY';
  const isParticipant = roomState.players.some((player) => player.id === myId);

  useEffect(() => {
    if (!isHost || !inLobby || practiceCode || paused || connection !== 'connected' || roomState.players.length === 0) return;
    const timer = window.setTimeout(startMatch, AUTO_START_GRACE_MS);
    return () => window.clearTimeout(timer);
  }, [connection, inLobby, isHost, paused, practiceCode, roomState.players.length, startMatch]);

  // A presence update or reconnect can arrive before the elected host is known locally.
  useEffect(() => {
    if (!isHost) return;
    const heartbeat = window.setInterval(() => broadcastState(stateRef.current), 1500);
    return () => window.clearInterval(heartbeat);
  }, [broadcastState, isHost]);

  useEffect(() => {
    if (paused) {
      pausedAtRef.current ??= raceNow();
      return;
    }
    const pausedAt = pausedAtRef.current;
    pausedAtRef.current = null;
    const latest = stateRef.current;
    if (!isHost || pausedAt === null || latest.phase !== 'PLAYING') return;
    const delay = raceNow() - pausedAt;
    challengeStartRef.current += delay;
    const transfer = latest.passingTransfer;
    broadcastState({
      ...latest,
      fuseEndsAt: latest.fuseEndsAt + delay,
      passingTransfer: transfer ? { ...transfer, startedAt: transfer.startedAt + delay } : null,
    });
  }, [broadcastState, isHost, paused, raceNow]);

  useEffect(() => {
    if (!isHost || paused || inLobby || matchFinished || usesSharedClock) return;

    const deadline = performance.now() + stateRef.current.stageSecondsLeft * 1000;
    const timer = window.setInterval(() => {
      const latest = stateRef.current;
      if (latest.phase === 'GAME_OVER') return;
      const secondsLeft = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
      if (secondsLeft === latest.stageSecondsLeft) return;

      broadcastState({
        ...latest,
        stageSecondsLeft: secondsLeft,
        fuseEndsAt: secondsLeft === 0
          ? Math.min(latest.fuseEndsAt, raceNow() + BOMB_FUSE_MS)
          : latest.fuseEndsAt,
      });
    }, 200);

    return () => window.clearInterval(timer);
  }, [broadcastState, inLobby, isHost, matchFinished, paused, raceNow, usesSharedClock]);

  useEffect(() => {
    if (!isHost || paused || inLobby || matchFinished || sharedSecondsLeft === undefined) return;
    const latest = stateRef.current;
    if (sharedSecondsLeft <= 3) {
      const [leader, runnerUp] = rankPlayers(latest.players.filter((player) => !player.isEliminated));
      const tied = leader && runnerUp && leader.roundsSurvived === runnerUp.roundsSurvived &&
        leader.challengesSolved === runnerUp.challengesSolved;
      broadcastState({
        ...latest, phase: 'GAME_OVER', stageSecondsLeft: sharedSecondsLeft,
        winnerId: tied ? null : leader?.id ?? null, isPassing: false, passingTransfer: null,
      });
    } else if (latest.stageSecondsLeft !== sharedSecondsLeft) {
      broadcastState({ ...latest, stageSecondsLeft: sharedSecondsLeft });
    }
  }, [broadcastState, inLobby, isHost, matchFinished, paused, sharedSecondsLeft]);

  useEffect(() => {
    if (!isHost || paused) return;
    if (phase === 'COUNTDOWN') {
      const t = window.setTimeout(() => {
        const latest = stateRef.current;
        if (latest.phase !== 'COUNTDOWN') return;
        if (latest.countdownValue > 1) {
          broadcastState({ ...latest, countdownValue: latest.countdownValue - 1 });
        } else {
          const alive = latest.players.filter((p) => !p.isEliminated);
          if (alive.length === 0) {
            broadcastState({ ...latest, phase: 'GAME_OVER', winnerId: null });
            return;
          }
          const minHeld = Math.min(...alive.map((p) => p.timesHeldBomb));
          const fairPool = alive.filter((p) => p.timesHeldBomb === minHeld);
          const firstHolder = fairPool[Math.floor(Math.random() * fairPool.length)];
          if (!firstHolder) return;
          const chInfo = assignChallengeForHolder(latest, firstHolder.id);
          broadcastState({
            ...latest,
            phase: 'PLAYING',
            countdownValue: 0,
            bombHolderId: firstHolder.id,
            fuseEndsAt: raceNow() + BOMB_FUSE_MS,
            fuseDurationMs: BOMB_FUSE_MS,
            isPassing: false,
            passingTransfer: null,
            challengeCompleted: false,
            activeChallenge: chInfo.activeChallenge,
            holderChallengeLabel: chInfo.holderChallengeLabel,
            tensionLevel: 0,
            roundPasses: 0,
            roundSummary: null,
            players: latest.players.map((p) =>
              p.id === firstHolder.id ? { ...p, timesHeldBomb: p.timesHeldBomb + 1 } : p
            ),
          });
        }
      }, COUNTDOWN_STEP_MS);
      return () => window.clearTimeout(t);
    }

    if (phase === 'PLAYING') {
      const iv = window.setInterval(() => {
        const latest = stateRef.current;
        if (latest.phase !== 'PLAYING') return;
        const now = raceNow();
        const transfer = latest.passingTransfer;
        if (transfer) {
          if (now < transfer.startedAt + transfer.durationMs) return;
          const target = latest.players.find((p) => p.id === transfer.toId && !p.isEliminated);
          if (!target) return;
          broadcastState({
            ...latest,
            ...assignChallengeForHolder(latest, target.id),
            players: latest.players.map((p) =>
              p.id === target.id ? { ...p, timesHeldBomb: p.timesHeldBomb + 1 } : p
            ),
            bombHolderId: target.id,
            isPassing: false,
            passingTransfer: null,
            challengeCompleted: false,
          });
          return;
        }

        const disconnected = latest.players.find((player) => {
          const leftAt = disconnectedAtRef.current.get(player.id);
          return !player.isEliminated && leftAt !== undefined && now - leftAt >= DISCONNECT_GRACE_MS;
        });
        if (disconnected) {
          broadcastState(eliminateBombPlayer(latest, disconnected.id, 'left_room'));
          return;
        }

        const remaining = latest.fuseEndsAt - now;
        if (remaining <= 0) {
          broadcastState(eliminateBombHolder(latest, 'fuse'));
          return;
        }
        const progress = 1 - remaining / Math.max(1, latest.fuseDurationMs);
        const tension: BombTensionLevel =
          progress >= 0.78 ? 3 : progress >= 0.52 ? 2 : progress >= 0.28 ? 1 : 0;

        if (tension !== latest.tensionLevel) {
          broadcastState({ ...latest, tensionLevel: tension });
        }
      }, 220);
      return () => window.clearInterval(iv);
    }

    if (phase === 'EXPLOSION') {
      const t = window.setTimeout(() => {
        const latest = stateRef.current;
        broadcastState(advanceBombRound(latest));
      }, EXPLOSION_DURATION_MS);
      return () => window.clearTimeout(t);
    }
  }, [assignChallengeForHolder, broadcastState, countdownValue, isHost, paused, phase, raceNow]);

  // =========================================================================
  // AUDIO, MUSIC, FLIGHT TRAIL & AUTO-SUBMIT
  // =========================================================================
  useEffect(() => {
    bombPassSound.setMuted(muted);
    bombPassSound.setMusicEnabled(musicEnabled);
    bombPassSound.setVolume(volume);
  }, [muted, musicEnabled, volume]);

  useEffect(() => {
    if ((roomState.phase === 'PLAYING' || roomState.phase === 'COUNTDOWN') && !muted && musicEnabled) {
      bombPassSound.startMusic(roomState.tensionLevel);
    } else {
      bombPassSound.stopMusic();
    }
    return () => bombPassSound.stopMusic();
  }, [musicEnabled, muted, roomState.phase, roomState.tensionLevel]);

  useEffect(() => {
    bombPassSound.updateMusicTension(roomState.tensionLevel);
  }, [roomState.tensionLevel]);

  useEffect(() => {
    if (roomState.phase === 'COUNTDOWN') {
      if (
        prevPhaseRef.current !== 'COUNTDOWN' ||
        prevCountdownRef.current !== roomState.countdownValue
      ) {
        bombPassSound.playCountdownBeep(false);
      }
    }
    if (roomState.phase === 'PLAYING' && prevPhaseRef.current === 'COUNTDOWN') {
      bombPassSound.playCountdownBeep(true);
    }
    if (roomState.phase === 'EXPLOSION' && prevPhaseRef.current !== 'EXPLOSION') {
      const wasBombed = roomState.roundSummary?.reason === 'fuse';
      if (wasBombed) bombPassSound.playExplosion();
      else if (roomState.roundSummary?.reason === 'wrong_answer') bombPassSound.playError();
      setExplosionFlash(wasBombed);
      const t = window.setTimeout(() => setExplosionFlash(false), 380);
      prevPhaseRef.current = roomState.phase;
      prevCountdownRef.current = roomState.countdownValue;
      return () => window.clearTimeout(t);
    }
    if (roomState.phase === 'GAME_OVER' && prevPhaseRef.current !== 'GAME_OVER') {
      bombPassSound.playVictory();
    }
    prevPhaseRef.current = roomState.phase;
    prevCountdownRef.current = roomState.countdownValue;
  }, [roomState.countdownValue, roomState.phase, roomState.roundSummary?.reason]);

  useEffect(() => {
    if (
      roomState.phase === 'PLAYING' &&
      !roomState.isPassing &&
      roomState.bombHolderId &&
      prevHolderRef.current &&
      prevHolderRef.current !== roomState.bombHolderId
    ) {
      bombPassSound.playReceive();
      setJustReceivedId(roomState.bombHolderId);
      const t = window.setTimeout(() => setJustReceivedId(null), 450);
      prevHolderRef.current = roomState.bombHolderId;
      return () => window.clearTimeout(t);
    }
    prevHolderRef.current = roomState.bombHolderId;
  }, [roomState.bombHolderId, roomState.isPassing, roomState.phase]);

  useEffect(() => {
    if (paused || roomState.phase !== 'PLAYING' || roomState.isPassing) return;
    const intervals = [950, 620, 400, 240];
    const id = window.setInterval(() => {
      bombPassSound.playTick(roomState.tensionLevel);
    }, intervals[roomState.tensionLevel]);
    return () => window.clearInterval(id);
  }, [paused, roomState.isPassing, roomState.phase, roomState.tensionLevel]);

  useEffect(() => {
    if (roomState.challengeCompleted && !prevCompletedRef.current && roomState.bombHolderId === myId) {
      bombPassSound.playCorrect();
    }
    prevCompletedRef.current = roomState.challengeCompleted;
  }, [myId, roomState.bombHolderId, roomState.challengeCompleted]);

  useEffect(() => {
    setSelectedTargetId(null);
  }, [roomState.bombHolderId, roomState.isPassing, roomState.roundNumber]);

  // Bomb pass parabolic flight animation
  useEffect(() => {
    const transfer = roomState.passingTransfer;
    if (!roomState.isPassing || !transfer) {
      setFlightPos(null);
      prevTransferIdRef.current = null;
      return;
    }
    if (prevTransferIdRef.current !== transfer.id) {
      bombPassSound.playPass();
      prevTransferIdRef.current = transfer.id;
    }
    let rafId = 0;
    const trail: Array<{ x: number; y: number; opacity: number }> = [];
    const step = () => {
      const arenaEl = arenaRef.current;
      const fromEl = handAnchorRefs.current[transfer.fromId];
      const toEl = handAnchorRefs.current[transfer.toId];
      if (!arenaEl || !fromEl || !toEl) {
        rafId = requestAnimationFrame(step);
        return;
      }
      const aRect = arenaEl.getBoundingClientRect();
      const fRect = fromEl.getBoundingClientRect();
      const tRect = toEl.getBoundingClientRect();
      const sx = fRect.left - aRect.left + fRect.width / 2;
      const sy = fRect.top - aRect.top + fRect.height / 2;
      const ex = tRect.left - aRect.left + tRect.width / 2;
      const ey = tRect.top - aRect.top + tRect.height / 2;
      const elapsed = (pausedAtRef.current ?? raceNow()) - transfer.startedAt;
      const rawT = Math.min(1, Math.max(0, elapsed / transfer.durationMs));
      const t = 1 - Math.pow(1 - rawT, 2);
      const x = sx + (ex - sx) * t;
      const y = sy + (ey - sy) * t - Math.sin(Math.PI * rawT) * 78;
      trail.unshift({ x, y, opacity: 0.7 });
      if (trail.length > 6) trail.pop();
      setFlightPos({
        x,
        y,
        trail: trail.map((pt, idx) => ({ ...pt, opacity: Math.max(0, 0.55 - idx * 0.1) })),
      });
      if (rawT < 1) rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [raceNow, roomState.isPassing, roomState.passingTransfer]);

  // Auto-submit on GAME_OVER
  const me = roomState.players.find((p) => p.id === myId);
  const myRunPayload: BombRunPayload = useMemo(
    () => ({
      completed: true,
      challenges_solved: me?.challengesSolved ?? 0,
      passes_completed: me?.passesCompleted ?? 0,
      rounds_survived: me?.roundsSurvived ?? 0,
      lives_remaining: me?.lives ?? 0,
      won_match: roomState.winnerId === myId,
    }),
    [me?.challengesSolved, me?.lives, me?.passesCompleted, me?.roundsSurvived, myId, roomState.winnerId]
  );
  const projectedPts = useMemo(
    () => evaluateBombPassRun(myRunPayload, maxPoints),
    [maxPoints, myRunPayload]
  );

  const submitMatch = useCallback(async () => {
    if (!isParticipant || autoSubmittedRef.current || submitting || locked) return;
    autoSubmittedRef.current = true;
    soundEngine.playGameCue('lander-finish');
    const res = await onSubmit({ bomb_run: myRunPayload });
    if (res?.ok) setScoreSaved(true);
    else autoSubmittedRef.current = false;
  }, [isParticipant, locked, myRunPayload, onSubmit, submitting]);

  useEffect(() => {
    if (roomState.phase !== 'GAME_OVER') {
      autoSubmittedRef.current = false;
      return;
    }
    const t = window.setTimeout(() => {
      void submitMatch();
    }, usesSharedClock ? 0 : 5500);
    return () => window.clearTimeout(t);
  }, [roomState.phase, submitMatch, usesSharedClock]);

  // Actions from local UI (either handle directly as Host or send over channel)
  const submitChallengeAction = useCallback(
    (challengeId: string, answer: unknown) => {
      if (isHostRef.current) {
        handleChallengeSubmitHost(myId, challengeId, answer);
      } else if (channelRef.current) {
        void channelRef.current.send({
          type: 'broadcast',
          event: 'player_action',
          payload: { kind: 'challenge', connectionId, challengeId, answer },
        });
      }
    },
    [connectionId, handleChallengeSubmitHost, myId]
  );

  const reportWrongAnswer = useCallback(
    (challengeId: string) => {
      if (isHostRef.current) {
        registerWrongAnswerHost(myId, challengeId);
      } else if (channelRef.current) {
        void channelRef.current.send({
          type: 'broadcast',
          event: 'player_action',
          payload: { kind: 'wrong', connectionId, challengeId },
        });
      }
    },
    [connectionId, myId, registerWrongAnswerHost]
  );

  const passBombAction = useCallback(
    (targetPlayerId: string) => {
      if (isHostRef.current) {
        executeTransfer(myId, targetPlayerId);
      } else if (channelRef.current) {
        void channelRef.current.send({
          type: 'broadcast',
          event: 'player_action',
          payload: { kind: 'pass', connectionId, targetId: targetPlayerId },
        });
      }
    },
    [connectionId, executeTransfer, myId]
  );

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    onFs();
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      // The browser can deny fullscreen in an embedded page.
    }
  };

  const holder = roomState.players.find((p) => p.id === roomState.bombHolderId) ?? null;
  const isHolding = connection === 'connected' && phase === 'PLAYING' && bombHolderId === myId && !isPassing;
  const opponents = roomState.players.filter((p) => !p.isEliminated && p.id !== myId && onlineIds.has(p.id));

  const getPlayerPose = (p: BombPlayer): BombCharacterPose => {
    if (roomState.phase === 'GAME_OVER') {
      if (p.id === roomState.winnerId) return 'victory';
      return p.isEliminated ? 'eliminated' : 'idle';
    }
    if (roomState.phase === 'EXPLOSION') {
      if (roomState.roundSummary?.loserId === p.id) return 'exploded';
      return p.isEliminated ? 'eliminated' : 'waiting';
    }
    if (p.isEliminated) return 'eliminated';
    if (roomState.isPassing && roomState.passingTransfer?.fromId === p.id) return 'passing';
    if (justReceivedId === p.id) return 'receiving';
    if (roomState.bombHolderId === p.id && !roomState.isPassing) {
      return roomState.tensionLevel >= 2 ? 'nervous' : 'holding';
    }
    return 'waiting';
  };

  const secLeft = sharedSecondsLeft ?? roomState.stageSecondsLeft;
  const stageClockStr = `${String(Math.floor(secLeft / 60)).padStart(2, '0')}:${String(
    secLeft % 60
  ).padStart(2, '0')}`;

  const survivors = roomState.players.filter((player) => !player.isEliminated);
  const knockout = roomState.roundSummary;
  const showingKnockout = phase === 'EXPLOSION' && knockout;
  const knockedOutId = showingKnockout ? knockout.loserId : null;
  const arenaPlayers = roomState.players.filter((player) => !player.isEliminated || player.id === knockedOutId);
  const eliminated = roomState.players.filter((player) => player.isEliminated);
  const ranked = matchFinished ? rankPlayers(roomState.players) : [];
  const winner = ranked.find((player) => player.id === roomState.winnerId);
  const transfer = roomState.passingTransfer;
  const canChooseTarget = isHolding && roomState.challengeCompleted && !locked;

  const waitingTitle = connection === 'offline' ? 'Connection interrupted'
    : connection === 'connecting' ? 'Connecting to the room'
    : roomState.players.length < 2 ? 'Waiting for another team'
    : 'Ready for the bomb';

  const statusTitle = connection !== 'connected' ? 'Reconnecting to the arena'
    : locked ? 'Arena paused'
    : transfer ? `Bomb on its way to ${transfer.toName}`
    : me?.isEliminated || !me ? 'You’re spectating'
    : `${holder?.name ?? 'A team'} has the bomb`;

  const [fuseNow, setFuseNow] = useState(() => Date.now());
  useEffect(() => {
    if (phase !== 'PLAYING') return;
    const id = window.setInterval(() => setFuseNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [phase]);
  const fusePct = phase === 'PLAYING' && roomState.fuseDurationMs > 0
    ? Math.max(0, Math.min(100, ((roomState.fuseEndsAt - fuseNow) / roomState.fuseDurationMs) * 100))
    : 100;
  const fuseSec = phase === 'PLAYING'
    ? Math.max(0, Math.ceil((roomState.fuseEndsAt - fuseNow) / 1000))
    : 0;

  return (
    <div className={`bomb-pass fixed inset-0 z-10 flex h-dvh w-screen flex-col overflow-hidden ${starLapRemainingSec > 0 ? 'star-lap-pulse' : ''}`}>
      <header className="bp-header">
        <div className="bp-header-inner">
          <div className="bp-brand">
            <span className="bp-brand-icon"><Bomb size={22} aria-hidden="true" /></span>
            <div>
              <h1>Bomb Pass</h1>
              <p>Hard · Game 1{practiceCode && ' · Practice'}</p>
            </div>
          </div>

          <div className="bp-hud">
            <div className="bp-stat">
              <span>Round</span>
              <strong>{roomState.roundNumber}</strong>
            </div>
            <div className="bp-stat">
              <span>Remaining</span>
              <strong>{survivors.length} / {roomState.players.length}</strong>
            </div>
            <div className="bp-stat bp-clock">
              <span>{secLeft === 0 ? 'Overtime' : 'Stage time'}</span>
              <strong aria-label="Stage time remaining">{stageClockStr}</strong>
            </div>
            {!practiceCode && (
              <div className="bp-stat bp-race-clock">
                <span>Race time</span>
                <strong>{clockFormatted}</strong>
              </div>
            )}
          </div>

          <div className="bp-tools">
            {hasShield && <Shield size={16} aria-label="Shield active" />}
            {team.pending_glitch_cards > 0 && onOpenGlitchModal && (
              <button type="button" className="bp-tool" onClick={onOpenGlitchModal} aria-label="Open glitch cards">
                <Zap size={16} /> {team.pending_glitch_cards}
              </button>
            )}
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(event) => setVolume(Number(event.target.value))}
              aria-label="Master volume"
              className="bp-volume"
            />
            <button
              type="button"
              className="bp-tool"
              aria-label="Arcade music"
              aria-pressed={musicEnabled && !muted}
              onClick={() => setMusicEnabled((enabled) => !enabled)}
            >
              <Music size={16} />
            </button>
            {onToggleMute && (
              <button type="button" className="bp-tool" onClick={onToggleMute} aria-label={muted ? 'Unmute audio' : 'Mute audio'}>
                {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
            )}
            {document.fullscreenEnabled && (
              <button type="button" className="bp-tool bp-fullscreen" onClick={toggleFullscreen} aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}>
                {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              </button>
            )}
            {onLeave && (
              <button type="button" className="bp-tool" onClick={onLeave} aria-label="Leave practice">
                <LogOut size={16} />
              </button>
            )}
          </div>
        </div>
      </header>

      {inLobby ? (
        <main className="bp-main">
          <section className="bp-arena" aria-labelledby="bp-lobby-teams">
            <div className="bp-arena-heading">
              <h2 id="bp-lobby-teams">Teams in the room</h2>
              <span>{roomState.players.length} connected</span>
            </div>
            <ul className="bp-lobby-teams">
              {roomState.players.map((player) => (
                <li key={player.id}>
                  <span className="bp-color" style={{ backgroundColor: player.avatarColor }} />
                  <strong>{player.name}</strong>
                  {player.id === myId && <span>You</span>}
                </li>
              ))}
            </ul>
          </section>
          <section className="bp-status bp-lobby" aria-label="Match lobby">
            <BombGraphic size="md" />
            <h2>{waitingTitle}</h2>
            <p>
              {connection === 'offline' ? 'Check your connection. The game will resume syncing when you reconnect.'
                : practiceCode ? 'Share the invite so your opponents can join.'
                : 'The match starts once two teams are ready.'}
            </p>
            {practiceCode && (
              <>
                <div className="bp-invite">
                  <span>Room code</span>
                  <strong>{practiceCode}</strong>
                  {navigator.clipboard && <button type="button" className="bp-secondary" onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(window.location.href);
                      setInviteCopied(true);
                    } catch {
                      setInviteCopied(false);
                    }
                  }}>
                    <Clipboard size={16} /> {inviteCopied ? 'Invite copied' : 'Copy invite'}
                  </button>}
                </div>
                {isHost ? (
                  <button type="button" className="bp-primary" onClick={startMatch} disabled={connection !== 'connected' || roomState.players.length < 2}>
                    Start match
                  </button>
                ) : roomState.players.length >= 2 && <p>Waiting for the host to start.</p>}
              </>
            )}
          </section>
        </main>
      ) : matchFinished ? (
        <main className="bp-result">
          <section className="bp-champion">
            <span className="bp-result-icon"><Trophy size={22} aria-hidden="true" /></span>
            {winner && <CartoonCharacter characterId={winner.characterId} pose="victory" size="lg" />}
            <p className="bp-champion-kicker">LAST TEAM STANDING · MATCH WINNER</p>
            <h2>{winner?.name ?? 'Match complete'}</h2>
            <p className="bp-projector-callout">
              Final stage complete! Check the Race Leaderboard below or watch the Projector for the official podium.
            </p>
            {isParticipant && (
              <button type="button" className="bp-primary" disabled={submitting || locked || scoreSaved} onClick={() => void submitMatch()}>
                {scoreSaved ? 'Score saved — Opening Leaderboard…' : submitting ? 'Saving score…' : `Claim ${projectedPts} points & View Leaderboard`}
              </button>
            )}
            {onLeave && <button type="button" className="bp-secondary" onClick={onLeave}>Back to rooms</button>}
            {!isParticipant && !practiceCode && <p>Waiting for the next match.</p>}
          </section>
          <section className="bp-standings">
            <h2>Bomb Pass &amp; Race Leaderboard</h2>
            <ol>
              {ranked.map((player, index) => (
                <li key={player.id}>
                  <span className="bp-place">{index + 1}</span>
                  <span className="bp-color" style={{ backgroundColor: player.avatarColor }} />
                  <div className="bp-standing-name">
                    <strong>{player.name}{player.id === myId ? ' (You)' : ''}</strong>
                    <span>{player.challengesSolved} solved · {player.passesCompleted} passes · {player.lives} {player.lives === 1 ? 'life' : 'lives'}</span>
                  </div>
                  <span className="bp-standing-status">
                    {player.id === roomState.winnerId ? 'WINNER' : player.isEliminated ? 'OUT' : `${player.roundsSurvived} RNDS`}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </main>
      ) : (
        <main className="bp-main">
          <section
            className={`bp-arena ${showingKnockout && knockout.reason === 'fuse' ? 'animate-screen-shake' : ''}`}
            ref={arenaRef}
            aria-label="Arena"
          >
            {explosionFlash && <div className="bp-impact" aria-hidden="true" />}
            <div className="bp-arena-heading">
              <h2>In the arena</h2>
              <span>{roomState.roundPasses} {roomState.roundPasses === 1 ? 'pass' : 'passes'} this round</span>
            </div>
            <div className="bp-players" data-compact={arenaPlayers.length > 8}>
              {arenaPlayers.map((player) => {
                const hasBomb = phase === 'PLAYING' && bombHolderId === player.id && !isPassing;
                const canTarget = canChooseTarget && player.id !== myId && !player.isEliminated && onlineIds.has(player.id);
                const selected = selectedTargetId === player.id;
                const card = (
                  <>
                    <span className="bp-player-status">
                      {player.isEliminated ? 'OUT' : !onlineIds.has(player.id) ? 'OFFLINE' : hasBomb ? 'BOMB' : selected ? 'TARGET' : player.id === myId ? 'YOU' : 'SAFE'}
                    </span>
                    <div className="bp-avatar">
                      <CartoonCharacter
                        characterId={player.characterId}
                        pose={getPlayerPose(player)}
                        tension={roomState.tensionLevel}
                        showBombInHands={hasBomb}
                        size="md"
                        handAnchorRef={(element) => { handAnchorRefs.current[player.id] = element; }}
                      />
                    </div>
                    <span className="bp-player-name" title={player.name}>
                      <span>{player.name}</span>
                    </span>
                    <span className="bp-player-lives" aria-label={`${player.lives} lives`}>
                      {'♥'.repeat(Math.max(0, player.lives))}{'♡'.repeat(Math.max(0, 3 - player.lives))}
                    </span>
                  </>
                );
                const classes = `bp-player ${hasBomb ? 'bp-player-holder' : ''} ${selected ? 'bp-player-target' : ''}`;

                return canTarget ? (
                  <button
                    key={player.id}
                    type="button"
                    className={classes}
                    aria-label={`Target ${player.name}`}
                    aria-pressed={selected}
                    onClick={() => {
                      bombPassSound.playTap();
                      setSelectedTargetId(player.id);
                    }}
                  >
                    {card}
                  </button>
                ) : <div key={player.id} className={classes}>{card}</div>;
              })}
            </div>
            {isPassing && flightPos && (
              <div className="bp-flight" aria-hidden="true">
                {flightPos.trail.map((point, index) => (
                  <div key={index} className="bp-flight-trail" style={{ left: point.x, top: point.y, opacity: point.opacity }} />
                ))}
                <div className="bp-projectile" style={{ left: flightPos.x, top: flightPos.y }}>
                  <BombGraphic tension={roomState.tensionLevel} size="hand" />
                </div>
              </div>
            )}
            {eliminated.length > 0 && (
              <div className="bp-out-list">
                <h3>Eliminated</h3>
                <ul>
                  {eliminated.map((player) => (
                    <li key={player.id}><Skull size={14} aria-hidden="true" /> {player.name}{player.id === myId ? ' (You)' : ''}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section className="bp-control" aria-label="Play">
            {showingKnockout ? (
              <div className="bp-status bp-knockout" role="status">
                {knockout.reason === 'fuse' ? <BombGraphic exploded size="md" /> : <Skull size={32} aria-hidden="true" />}
                {(() => {
                  const lostPlayer = roomState.players.find((p) => p.id === knockout.loserId);
                  const stillAlive = Boolean(lostPlayer && lostPlayer.lives > 0);
                  return (
                    <>
                      <h2>
                        {stillAlive
                          ? `${knockout.loserId === myId ? 'You' : knockout.loserName} lost 1 life! (${lostPlayer?.lives} ♥ left)`
                          : knockout.loserId === myId ? 'You’re eliminated' : `${knockout.loserName} is eliminated`}
                      </h2>
                      <p>{knockout.reason === 'wrong_answer' ? 'Out of lives on wrong answer' : knockout.reason === 'fuse' ? 'The fuse ran out' : 'The team disconnected'}</p>
                    </>
                  );
                })()}
              </div>
            ) : phase === 'COUNTDOWN' ? (
              <div className="bp-status" role="status">
                <span className="bp-count">{countdownValue}</span>
                <h2>{me?.isEliminated ? 'You’re spectating' : `Round ${roomState.roundNumber} starts soon`}</h2>
                <p>{roomState.roundNumber === 1 ? '3 lives per team — solve fast and pass the bomb!' : 'The bomb goes to a surviving team.'}</p>
              </div>
            ) : isHolding && !locked ? (
              <>
                <div className="bp-turn" data-urgent={roomState.tensionLevel >= 2}>
                  <div><Bomb size={16} aria-hidden="true" /> {roomState.challengeCompleted ? 'Solved — Pick a rival & pass!' : 'You have the bomb!'}</div>
                  <span>{fuseSec}s fuse · {me?.lives ?? 3} ♥ · Wrong = -2s · Pass +5s under 5s</span>
                  <div className="bp-fuse-track" aria-hidden="true">
                    <div className="bp-fuse-fill" style={{ width: `${fusePct}%` }} data-urgent={roomState.tensionLevel >= 2} />
                  </div>
                </div>
                <ChallengePanel
                  key={roomState.activeChallenge?.id}
                  challenge={roomState.activeChallenge}
                  challengeCompleted={roomState.challengeCompleted}
                  opponents={opponents}
                  selectedTargetId={selectedTargetId}
                  onSelectTarget={setSelectedTargetId}
                  onSubmitChallenge={submitChallengeAction}
                  onWrongAnswer={reportWrongAnswer}
                  onPassBomb={passBombAction}
                />
              </>
            ) : (
              <div className="bp-status" role="status">
                {transfer ? <Send size={28} aria-hidden="true" /> : <BombGraphic tension={roomState.tensionLevel} size="md" />}
                <h2>{statusTitle}</h2>
                {phase === 'PLAYING' && (
                  <div className="bp-fuse-track w-full max-w-xs" aria-hidden="true">
                    <div className="bp-fuse-fill" style={{ width: `${fusePct}%` }} data-urgent={roomState.tensionLevel >= 2} />
                  </div>
                )}
                <p>
                  {connection !== 'connected' ? 'Waiting for the room connection.'
                    : locked ? 'Play resumes when the arena unlocks.'
                    : transfer?.toId === myId ? 'Get ready for your challenge.'
                    : me?.eliminatedBy === 'wrong_answer' ? 'Your answer was incorrect. The remaining teams are still playing.'
                    : me?.eliminatedBy === 'fuse' ? 'Your fuse ran out. The remaining teams are still playing.'
                    : me?.eliminatedBy === 'left_room' ? 'You disconnected from the room. The remaining teams are still playing.'
                    : !me ? 'This match has already started.'
                    : roomState.challengeCompleted ? 'They’re choosing who gets it next.'
                    : roomState.holderChallengeLabel}
                </p>
              </div>
            )}
            {secLeft === 0 && <p className="bp-overtime"><Clock3 size={16} aria-hidden="true" /> Shorter fuses until one team remains</p>}
          </section>
        </main>
      )}
    </div>
  );
};
