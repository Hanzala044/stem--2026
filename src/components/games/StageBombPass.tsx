import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Flag,
  Heart,
  Maximize2,
  Minimize2,
  Music,
  Shield,
  Skull,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  BOMB_CHARACTER_CYCLE,
  BOMB_STAGE_DURATION_SEC,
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
import { formatSeatCode, getLivery } from '../../lib/liveries';
import { soundEngine } from '../../lib/soundEngine';
import { supabase } from '../../lib/supabase';
import type { PlayerPuzzle, RivalSummary, SubmitAnswerResponse, TeamPublic } from '../../types/game';
import { BombGraphic } from './bombpass/BombGraphic';
import { CartoonCharacter } from './bombpass/CartoonCharacter';
import { ChallengePanel } from './bombpass/ChallengePanel';
import './StageBombPass.css';

export interface StageBombPassProps {
  puzzle?: PlayerPuzzle;
  team: TeamPublic;
  rivals: RivalSummary[];
  batchId?: string;
  clockFormatted: string;
  starLapRemainingSec?: number;
  locked?: boolean;
  muted?: boolean;
  onToggleMute?: () => void;
  hasShield?: boolean;
  onOpenGlitchModal?: () => void;
  submitting: boolean;
  onSubmit: (answer: Record<string, unknown>) => Promise<SubmitAnswerResponse | null>;
}

const TOTAL_ROUNDS = 5;
const STARTING_LIVES = 3;
const TRANSFER_DURATION_MS = 720;

const BOT_PROFILES = [
  { id: 'bot-zappy', name: 'Zappy AI', seatNo: 91, charIdx: 1 },
  { id: 'bot-sprout', name: 'Sprout AI', seatNo: 92, charIdx: 2 },
  { id: 'bot-mochi', name: 'Mochi AI', seatNo: 93, charIdx: 3 },
];

function createPlayerEntry(
  id: string,
  name: string,
  seatNo: number,
  isBot = false
): BombPlayer {
  const charMeta = BOMB_CHARACTER_CYCLE[Math.abs(seatNo - 1) % BOMB_CHARACTER_CYCLE.length];
  return {
    id,
    name,
    seatNo,
    characterId: charMeta.id,
    avatarColor: charMeta.color,
    isBot,
    lives: STARTING_LIVES,
    penaltyPoints: 0,
    isEliminated: false,
    roundsSurvived: 0,
    timesHeldBomb: 0,
    passesCompleted: 0,
    challengesSolved: 0,
    fastestChallengeMs: null,
  };
}

export const StageBombPass: React.FC<StageBombPassProps> = ({
  puzzle,
  team,
  rivals,
  batchId = 'local',
  clockFormatted,
  starLapRemainingSec = 0,
  locked = false,
  muted = false,
  onToggleMute,
  hasShield = false,
  onOpenGlitchModal,
  submitting,
  onSubmit,
}) => {
  const myId = team.id;
  const maxPoints = puzzle?.max_points ?? 75;
  const livery = getLivery(team.livery_index);

  const [musicEnabled, setMusicEnabled] = useState(true);
  const [volume, setVolume] = useState(0.65);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [justReceivedId, setJustReceivedId] = useState<string | null>(null);
  const [explosionFlash, setExplosionFlash] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message?: string; seq: number } | null>(
    null
  );
  const [flightPos, setFlightPos] = useState<{
    x: number;
    y: number;
    trail: Array<{ x: number; y: number; opacity: number }>;
  } | null>(null);

  const [onlinePeers, setOnlinePeers] = useState<
    Array<{ id: string; name: string; seatNo: number }>
  >(() => [{ id: team.id, name: team.team_name, seatNo: team.seat_no }]);

  const [roomState, setRoomState] = useState<BombRoomState>(() => {
    const initialPlayers = [
      createPlayerEntry(team.id, team.team_name, team.seat_no, false),
      ...BOT_PROFILES.map((b) => createPlayerEntry(b.id, b.name, b.seatNo, true)),
    ];
    return {
      phase: 'COUNTDOWN',
      players: initialPlayers,
      roundNumber: 1,
      totalRounds: TOTAL_ROUNDS,
      countdownValue: 3,
      bombHolderId: null,
      isPassing: false,
      passingTransfer: null,
      challengeCompleted: false,
      activeChallenge: null,
      holderChallengeLabel: null,
      tensionLevel: 0,
      roundPasses: 0,
      roundSummary: null,
      winnerId: null,
      stageSecondsLeft: BOMB_STAGE_DURATION_SEC,
    };
  });

  const stateRef = useRef<BombRoomState>(roomState);
  stateRef.current = roomState;

  const isHost = useMemo(() => {
    if (onlinePeers.length === 0) return true;
    const sorted = [...onlinePeers].sort((a, b) => a.seatNo - b.seatNo);
    return sorted[0]?.id === myId;
  }, [myId, onlinePeers]);

  const isHostRef = useRef(isHost);
  isHostRef.current = isHost;

  const channelRef = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const handAnchorRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const fuseEndRef = useRef<number>(0);
  const fuseDurationRef = useRef<number>(18000);
  const challengeStartRef = useRef<number>(0);
  const lastChallengeTypeRef = useRef<BombChallengeType | null>(null);
  const autoSubmittedRef = useRef(false);

  const prevPhaseRef = useRef(roomState.phase);
  const prevCountdownRef = useRef(roomState.countdownValue);
  const prevTransferIdRef = useRef<string | null>(null);
  const prevHolderRef = useRef<string | null>(roomState.bombHolderId);
  const prevCompletedRef = useRef(roomState.challengeCompleted);

  const broadcastState = useCallback((next: BombRoomState) => {
    stateRef.current = next;
    setRoomState(next);
    if (channelRef.current && isHostRef.current) {
      void channelRef.current.send({
        type: 'broadcast',
        event: 'state_sync',
        payload: next,
      });
    }
  }, []);

  // =========================================================================
  // SUPABASE REALTIME MULTIPLAYER CHANNEL (bomb-pass-${batchId})
  // =========================================================================
  useEffect(() => {
    const client = supabase;
    if (!client || !batchId || batchId === 'local') return;

    const ch = client.channel(`bomb-pass-${batchId}`, {
      config: { presence: { key: myId } },
    });
    channelRef.current = ch;

    ch.on('presence', { event: 'sync' }, () => {
      const state = ch.presenceState<{ id: string; name: string; seatNo: number }>();
      const peers: Array<{ id: string; name: string; seatNo: number }> = [];
      for (const entries of Object.values(state)) {
        const first = entries[0];
        if (first?.id) peers.push(first);
      }
      if (!peers.some((p) => p.id === myId)) {
        peers.push({ id: myId, name: team.team_name, seatNo: team.seat_no });
      }
      peers.sort((a, b) => a.seatNo - b.seatNo);
      setOnlinePeers(peers);

      // Merge newly joined live teams into roomState if host
      const cur = stateRef.current;
      const humans = peers.map((p) => {
        const existing = cur.players.find((ep) => ep.id === p.id);
        return existing ?? createPlayerEntry(p.id, p.name, p.seatNo, false);
      });
      const botsNeeded = Math.max(0, 4 - humans.length);
      const bots = BOT_PROFILES.slice(0, botsNeeded).map((b) => {
        const existing = cur.players.find((ep) => ep.id === b.id);
        return existing ?? createPlayerEntry(b.id, b.name, b.seatNo, true);
      });
      const merged = [...humans, ...bots];
      const changed =
        merged.length !== cur.players.length ||
        merged.some((p, i) => cur.players[i]?.id !== p.id);
      if (changed) {
        const next: BombRoomState = { ...cur, players: merged };
        stateRef.current = next;
        setRoomState(next);
      }
    });

    ch.on('broadcast', { event: 'state_sync' }, ({ payload }) => {
      if (isHostRef.current) return;
      const incoming = payload as BombRoomState;
      if (incoming && Array.isArray(incoming.players)) {
        stateRef.current = incoming;
        setRoomState(incoming);
      }
    });

    ch.on('broadcast', { event: 'feedback' }, ({ payload }) => {
      const fb = payload as { targetPlayerId: string; ok: boolean; message?: string };
      if (fb.targetPlayerId === myId) {
        setFeedback({ ok: fb.ok, message: fb.message, seq: Date.now() });
      }
    });

    ch.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await ch.track({
          id: myId,
          name: team.team_name,
          seatNo: team.seat_no,
        });
      }
    });

    return () => {
      channelRef.current = null;
      void client.removeChannel(ch);
    };
  }, [batchId, myId, team.seat_no, team.team_name]);

  // =========================================================================
  // HOST AUTHORITATIVE ROUND, FUSE, CHALLENGE & PASS ENGINE
  // =========================================================================
  const assignChallengeForHolder = useCallback((state: BombRoomState, holderId: string) => {
    const holder = state.players.find((p) => p.id === holderId);
    if (!holder || holder.isBot) {
      const label = getChallengeShortLabel(
        (['QUICK_MATH', 'COLOR_CONFUSION', 'ODD_ONE_OUT', 'SEQUENCE_SNAP'] as BombChallengeType[])[
          Math.floor(Math.random() * 4)
        ]
      );
      return { activeChallenge: null, holderChallengeLabel: label };
    }
    const tier = state.roundNumber >= 4 || state.roundPasses >= 6 ? 3 : state.roundNumber >= 2 ? 2 : 1;
    const ch = generateBombChallenge(lastChallengeTypeRef.current, tier);
    lastChallengeTypeRef.current = ch.type;
    challengeStartRef.current = Date.now();
    return { activeChallenge: ch, holderChallengeLabel: getChallengeShortLabel(ch.type) };
  }, []);

  const executeTransfer = useCallback(
    (senderId: string, targetId: string) => {
      const cur = stateRef.current;
      if (!cur || cur.phase !== 'PLAYING' || cur.isPassing) return;
      const sender = cur.players.find((p) => p.id === senderId);
      const target = cur.players.find((p) => p.id === targetId && !p.isEliminated && p.id !== senderId);
      if (!sender || !target) return;

      fuseEndRef.current += TRANSFER_DURATION_MS;
      const transfer: BombPassingTransfer = {
        id: `xfer_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        fromId: sender.id,
        fromName: sender.name,
        toId: target.id,
        toName: target.name,
        startedAt: Date.now(),
        durationMs: TRANSFER_DURATION_MS,
      };

      const next: BombRoomState = {
        ...cur,
        players: cur.players.map((p) =>
          p.id === sender.id ? { ...p, passesCompleted: p.passesCompleted + 1 } : p
        ),
        isPassing: true,
        passingTransfer: transfer,
        roundPasses: cur.roundPasses + 1,
      };
      broadcastState(next);

      window.setTimeout(() => {
        const after = stateRef.current;
        if (!after || after.phase !== 'PLAYING' || after.passingTransfer?.id !== transfer.id) return;
        const aliveTarget =
          after.players.find((p) => p.id === target.id && !p.isEliminated) ??
          after.players.find((p) => !p.isEliminated);
        if (!aliveTarget) return;

        const chInfo = assignChallengeForHolder(after, aliveTarget.id);
        broadcastState({
          ...after,
          players: after.players.map((p) =>
            p.id === aliveTarget.id ? { ...p, timesHeldBomb: p.timesHeldBomb + 1 } : p
          ),
          bombHolderId: aliveTarget.id,
          isPassing: false,
          passingTransfer: null,
          challengeCompleted: false,
          activeChallenge: chInfo.activeChallenge,
          holderChallengeLabel: chInfo.holderChallengeLabel,
        });
      }, TRANSFER_DURATION_MS);
    },
    [assignChallengeForHolder, broadcastState]
  );

  const handleChallengeSubmitHost = useCallback(
    (playerId: string, challengeId: string, answer: unknown) => {
      const cur = stateRef.current;
      if (!cur || cur.phase !== 'PLAYING' || cur.isPassing) return;
      if (cur.bombHolderId !== playerId || !cur.activeChallenge || cur.activeChallenge.id !== challengeId) {
        return;
      }
      if (cur.challengeCompleted) return;

      const { solved } = validateBombChallenge(cur.activeChallenge, answer);
      if (solved) {
        const solveMs = Math.max(150, Date.now() - challengeStartRef.current);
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
        if (playerId === myId) {
          setFeedback({ ok: true, message: 'Defused! Pick a target & PASS!', seq: Date.now() });
        } else if (channelRef.current) {
          void channelRef.current.send({
            type: 'broadcast',
            event: 'feedback',
            payload: { targetPlayerId: playerId, ok: true, message: 'Defused! Pick a target & PASS!' },
          });
        }
      } else {
        const chInfo = assignChallengeForHolder(cur, playerId);
        broadcastState({
          ...cur,
          activeChallenge: chInfo.activeChallenge,
          holderChallengeLabel: chInfo.holderChallengeLabel,
        });
        if (playerId === myId) {
          setFeedback({ ok: false, message: 'Wrong! New challenge!', seq: Date.now() });
        } else if (channelRef.current) {
          void channelRef.current.send({
            type: 'broadcast',
            event: 'feedback',
            payload: { targetPlayerId: playerId, ok: false, message: 'Wrong! New challenge!' },
          });
        }
      }
    },
    [assignChallengeForHolder, broadcastState, myId]
  );

  // Listen for guest challenge/pass actions when Host
  useEffect(() => {
    const ch = channelRef.current;
    if (!ch) return;
    ch.on('broadcast', { event: 'player_action' }, ({ payload }) => {
      if (!isHostRef.current) return;
      const act = payload as
        | { kind: 'challenge'; playerId: string; challengeId: string; answer: unknown }
        | { kind: 'pass'; playerId: string; targetId: string };
      if (act.kind === 'challenge') {
        handleChallengeSubmitHost(act.playerId, act.challengeId, act.answer);
      } else if (act.kind === 'pass') {
        const cur = stateRef.current;
        if (cur.phase === 'PLAYING' && cur.bombHolderId === act.playerId && cur.challengeCompleted) {
          executeTransfer(act.playerId, act.targetId);
        }
      }
    });
  }, [executeTransfer, handleChallengeSubmitHost]);

  // Host main game loop (Countdown -> Fuse -> Explosion -> Next Round -> Game Over + 7:00 limit)
  useEffect(() => {
    const stageTick = window.setInterval(() => {
      if (locked) return;
      setRoomState((prev) => {
        if (prev.phase === 'GAME_OVER') return prev;
        const nextSec = Math.max(0, prev.stageSecondsLeft - 1);
        if (nextSec === 0 && isHostRef.current) {
          const alive = prev.players.filter((p) => !p.isEliminated);
          const sorted = [...(alive.length > 0 ? alive : prev.players)].sort(
            (a, b) => b.lives - a.lives || b.challengesSolved - a.challengesSolved
          );
          const finished: BombRoomState = {
            ...prev,
            phase: 'GAME_OVER',
            stageSecondsLeft: 0,
            winnerId: sorted[0]?.id ?? null,
          };
          broadcastState(finished);
          return finished;
        }
        return { ...prev, stageSecondsLeft: nextSec };
      });
    }, 1000);
    return () => window.clearInterval(stageTick);
  }, [broadcastState, locked]);

  useEffect(() => {
    if (!isHost || locked) return;
    const cur = roomState;

    if (cur.phase === 'COUNTDOWN') {
      const t = window.setTimeout(() => {
        const latest = stateRef.current;
        if (latest.phase !== 'COUNTDOWN') return;
        if (latest.countdownValue > 1) {
          broadcastState({ ...latest, countdownValue: latest.countdownValue - 1 });
        } else {
          const alive = latest.players.filter((p) => !p.isEliminated);
          const firstHolder = alive[Math.floor(Math.random() * alive.length)] ?? latest.players[0];
          const fuseMs = 15000 + Math.floor(Math.random() * 8000);
          fuseDurationRef.current = fuseMs;
          fuseEndRef.current = Date.now() + fuseMs;
          const chInfo = assignChallengeForHolder(latest, firstHolder.id);
          broadcastState({
            ...latest,
            phase: 'PLAYING',
            countdownValue: 0,
            bombHolderId: firstHolder.id,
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
      }, 900);
      return () => window.clearTimeout(t);
    }

    if (cur.phase === 'PLAYING') {
      const iv = window.setInterval(() => {
        const latest = stateRef.current;
        if (latest.phase !== 'PLAYING') return;
        if (latest.isPassing) return;

        const remaining = fuseEndRef.current - Date.now();
        const progress = 1 - Math.max(0, remaining) / Math.max(1, fuseDurationRef.current);
        const tension: BombTensionLevel =
          progress >= 0.78 ? 3 : progress >= 0.52 ? 2 : progress >= 0.28 ? 1 : 0;

        if (remaining <= 0) {
          const holder = latest.players.find((p) => p.id === latest.bombHolderId);
          if (!holder) return;
          const updatedPlayers = latest.players.map((p) => {
            if (p.id === holder.id) {
              const nextLives = Math.max(0, p.lives - 1);
              return {
                ...p,
                lives: nextLives,
                penaltyPoints: p.penaltyPoints + 1,
                isEliminated: nextLives <= 0,
              };
            }
            return p.isEliminated ? p : { ...p, roundsSurvived: p.roundsSurvived + 1 };
          });
          const updatedHolder = updatedPlayers.find((p) => p.id === holder.id)!;
          const aliveAfter = updatedPlayers.filter((p) => !p.isEliminated);
          broadcastState({
            ...latest,
            phase: 'EXPLOSION',
            players: updatedPlayers,
            activeChallenge: null,
            challengeCompleted: false,
            tensionLevel: 3,
            roundSummary: {
              roundNumber: latest.roundNumber,
              loserId: holder.id,
              loserName: holder.name,
              loserEliminated: updatedHolder.isEliminated,
              loserRemainingLives: updatedHolder.lives,
              totalPasses: latest.roundPasses,
              survivingCount: aliveAfter.length,
            },
          });
          return;
        }

        if (tension !== latest.tensionLevel) {
          broadcastState({ ...latest, tensionLevel: tension });
        }
      }, 220);
      return () => window.clearInterval(iv);
    }

    if (cur.phase === 'EXPLOSION') {
      const t = window.setTimeout(() => {
        const latest = stateRef.current;
        if (latest.phase !== 'EXPLOSION') return;
        const alive = latest.players.filter((p) => !p.isEliminated);
        if (alive.length <= 1 || latest.roundNumber >= latest.totalRounds) {
          const sorted = [...(alive.length > 0 ? alive : latest.players)].sort(
            (a, b) => b.lives - a.lives || b.challengesSolved - a.challengesSolved
          );
          broadcastState({
            ...latest,
            phase: 'GAME_OVER',
            winnerId: sorted[0]?.id ?? null,
          });
        } else {
          broadcastState({
            ...latest,
            phase: 'COUNTDOWN',
            roundNumber: latest.roundNumber + 1,
            countdownValue: 3,
            bombHolderId: null,
            tensionLevel: 0,
          });
        }
      }, 2700);
      return () => window.clearTimeout(t);
    }
  }, [assignChallengeForHolder, broadcastState, isHost, locked, roomState]);

  // Bot AI solver when a bot holds the bomb
  useEffect(() => {
    if (!isHost || locked || roomState.phase !== 'PLAYING' || roomState.isPassing) return;
    const holder = roomState.players.find((p) => p.id === roomState.bombHolderId);
    if (!holder?.isBot) return;

    const delay = 2400 + Math.floor(Math.random() * 1900);
    const t = window.setTimeout(() => {
      const latest = stateRef.current;
      if (latest.phase !== 'PLAYING' || latest.isPassing || latest.bombHolderId !== holder.id) return;
      const targets = latest.players.filter((p) => !p.isEliminated && p.id !== holder.id);
      if (targets.length === 0) return;
      const target = targets[Math.floor(Math.random() * targets.length)];
      executeTransfer(holder.id, target.id);
    }, delay);
    return () => window.clearTimeout(t);
  }, [executeTransfer, isHost, locked, roomState.bombHolderId, roomState.isPassing, roomState.phase, roomState.players]);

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
      bombPassSound.playExplosion();
      setExplosionFlash(true);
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
  }, [roomState.countdownValue, roomState.phase]);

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
    if (roomState.phase !== 'PLAYING' || roomState.isPassing) return;
    const intervals = [950, 620, 400, 240];
    const id = window.setInterval(() => {
      bombPassSound.playTick(roomState.tensionLevel);
    }, intervals[roomState.tensionLevel]);
    return () => window.clearInterval(id);
  }, [roomState.isPassing, roomState.phase, roomState.tensionLevel]);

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
      const elapsed = Date.now() - transfer.startedAt;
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
  }, [roomState.isPassing, roomState.passingTransfer]);

  // Auto-submit on GAME_OVER
  const me = roomState.players.find((p) => p.id === myId) ?? roomState.players[0];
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
    if (autoSubmittedRef.current || submitting || locked) return;
    autoSubmittedRef.current = true;
    soundEngine.playGameCue('lander-finish');
    const res = await onSubmit({ bomb_run: myRunPayload });
    if (res && !res.ok) {
      autoSubmittedRef.current = false;
    }
  }, [locked, myRunPayload, onSubmit, submitting]);

  useEffect(() => {
    if (roomState.phase !== 'GAME_OVER') {
      autoSubmittedRef.current = false;
      return;
    }
    const t = window.setTimeout(() => {
      void submitMatch();
    }, 1800);
    return () => window.clearTimeout(t);
  }, [roomState.phase, submitMatch]);

  // Actions from local UI (either handle directly as Host or send over channel)
  const submitChallengeAction = useCallback(
    (challengeId: string, answer: unknown) => {
      if (isHostRef.current) {
        handleChallengeSubmitHost(myId, challengeId, answer);
      } else if (channelRef.current) {
        void channelRef.current.send({
          type: 'broadcast',
          event: 'player_action',
          payload: { kind: 'challenge', playerId: myId, challengeId, answer },
        });
      }
    },
    [handleChallengeSubmitHost, myId]
  );

  const passBombAction = useCallback(
    (targetPlayerId: string) => {
      if (isHostRef.current) {
        executeTransfer(myId, targetPlayerId);
      } else if (channelRef.current) {
        void channelRef.current.send({
          type: 'broadcast',
          event: 'player_action',
          payload: { kind: 'pass', playerId: myId, targetId: targetPlayerId },
        });
      }
    },
    [executeTransfer, myId]
  );

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = () => {
    try {
      if (!document.fullscreenElement) {
        void document.documentElement.requestFullscreen();
      } else {
        void document.exitFullscreen();
      }
    } catch {
      // ignore
    }
  };

  const holder = roomState.players.find((p) => p.id === roomState.bombHolderId) ?? null;
  const isHolding = roomState.bombHolderId === myId && roomState.phase === 'PLAYING';
  const opponents = roomState.players.filter((p) => !p.isEliminated && p.id !== myId);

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

  const secLeft = roomState.stageSecondsLeft;
  const stageClockStr = `${String(Math.floor(secLeft / 60)).padStart(2, '0')}:${String(
    secLeft % 60
  ).padStart(2, '0')}`;

  return (
    <div
      className={`fixed inset-0 z-10 flex h-dvh w-screen flex-col overflow-hidden bg-[#0a0c12] text-slate-100 select-none ${
        roomState.phase === 'EXPLOSION' ? 'animate-screen-shake' : ''
      } ${starLapRemainingSec > 0 ? 'star-lap-pulse' : ''}`}
    >
      {/* Flash */}
      {explosionFlash && (
        <div className="pointer-events-none fixed inset-0 z-50 bg-orange-500/35 transition-opacity" />
      )}

      {/* Top F1 Kerb */}
      <div className="f1-kerb-stripe h-1.5 w-full shrink-0" aria-hidden="true" />

      {/* Code Heist Telemetry Header */}
      <header className="relative z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-950/95 px-3 py-2 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-rose-600 px-2.5 py-1 font-display text-xs font-extrabold italic tracking-wide text-white">
            <Flag size={12} />
            <span>CODE HEIST</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-2 py-0.5 font-mono text-xs font-bold">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: livery.primary }} />
            <span>{formatSeatCode(team.seat_no)}</span>
          </span>
          <span className="truncate text-sm font-bold text-white">{team.team_name}</span>
          <span className="hidden text-xs font-mono font-bold text-amber-400 md:inline">
            · VAULT 2 GAME 3 · BOMB PASS · R{roomState.roundNumber}/{roomState.totalRounds}
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <span className="hidden items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 font-mono text-[11px] font-bold text-emerald-300 sm:inline-flex">
            <Users size={12} />
            <span>{onlinePeers.length} LIVE</span>
          </span>

          <div className="text-right">
            <span className="block text-[9px] font-bold text-slate-400">7:00 STAGE</span>
            <span
              className={`font-mono text-base font-black tabular-nums ${
                secLeft <= 30 ? 'text-rose-400 animate-pulse' : 'text-white'
              }`}
            >
              {stageClockStr}
            </span>
          </div>

          {clockFormatted !== 'Practice' && (
            <div className="hidden text-right sm:block">
              <span className="block text-[9px] font-bold text-slate-400">RACE</span>
              <span className="font-mono text-sm font-black tabular-nums text-slate-300">
                {clockFormatted}
              </span>
            </div>
          )}

          <div className="hidden text-right sm:block">
            <span className="block text-[9px] font-bold text-slate-400">SCORE</span>
            <span className="font-mono text-base font-black tabular-nums text-emerald-400">
              {team.score}
            </span>
          </div>

          {hasShield && (
            <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/50 bg-amber-400/10 px-2 py-1 font-mono text-[11px] font-bold text-amber-300">
              <Shield size={13} />
            </span>
          )}

          {team.pending_glitch_cards > 0 && onOpenGlitchModal && (
            <button
              type="button"
              onClick={onOpenGlitchModal}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-rose-500 bg-rose-500/20 px-2 py-1 font-mono text-[11px] font-bold text-rose-300"
            >
              <Zap size={13} />
              <span>{team.pending_glitch_cards}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMusicEnabled((v) => !v)}
            title="Toggle Arcade Music"
            className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border ${
              musicEnabled && !muted
                ? 'border-orange-500/50 bg-orange-500/15 text-orange-300'
                : 'border-white/15 bg-white/5 text-slate-400'
            }`}
          >
            <Music size={14} />
          </button>

          {onToggleMute && (
            <button
              type="button"
              onClick={onToggleMute}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
            >
              {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            </button>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        </div>
      </header>

      {/* Main Arena */}
      <main className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-4 overflow-y-auto p-3 sm:p-5 lg:grid-cols-12">
        {/* Left/Center: Multiplayer Ring & Flying Bomb */}
        <section
          ref={arenaRef}
          className="relative flex flex-col justify-between rounded-2xl border border-white/10 bg-[#141720] p-4 sm:p-6 lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-rose-400">
                HOT POTATO CHALLENGE ARENA
              </span>
              <h2 className="font-display text-xl font-black tracking-tight text-white">
                {roomState.phase === 'COUNTDOWN'
                  ? `ROUND ${roomState.roundNumber} STARTING IN ${roomState.countdownValue}…`
                  : roomState.phase === 'EXPLOSION'
                    ? 'BOOM! ROUND DETONATION!'
                    : roomState.phase === 'GAME_OVER'
                      ? 'ARENA COMPLETE!'
                      : isHolding
                        ? 'YOU HAVE THE BOMB — DEFUSE & PASS!'
                        : `${holder?.name ?? 'PLAYER'} HOLDS THE BOMB`}
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <span className="rounded-lg border border-white/10 bg-black/40 px-2.5 py-1 font-mono text-xs font-bold text-slate-300">
                PASSES: {roomState.roundPasses}
              </span>
              {me && (
                <span className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 font-mono text-xs font-bold text-rose-300">
                  {Array.from({ length: STARTING_LIVES }, (_, i) => (
                    <Heart
                      key={i}
                      size={13}
                      className={i < me.lives ? 'fill-rose-500 text-rose-500' : 'text-slate-600'}
                    />
                  ))}
                </span>
              )}
            </div>
          </div>

          {/* Players Grid */}
          <div className="relative my-auto grid grid-cols-2 gap-3 py-4 sm:grid-cols-2 md:gap-4">
            {roomState.players.map((p) => {
              const isSelf = p.id === myId;
              const hasBomb =
                roomState.bombHolderId === p.id &&
                !roomState.isPassing &&
                roomState.phase === 'PLAYING';
              const isSelectedTarget = selectedTargetId === p.id;
              const canTarget =
                isHolding && roomState.challengeCompleted && !p.isEliminated && p.id !== myId;

              return (
                <div
                  key={p.id}
                  onClick={() => {
                    if (canTarget) setSelectedTargetId(p.id);
                  }}
                  className={`relative flex flex-col items-center rounded-2xl border-2 p-3 transition-all ${
                    p.isEliminated
                      ? 'border-white/5 bg-black/30 opacity-45'
                      : hasBomb
                        ? 'border-orange-500 bg-orange-500/12 shadow-[0_0_28px_rgba(249,115,22,0.3)]'
                        : isSelectedTarget
                          ? 'border-emerald-400 bg-emerald-500/15 scale-[1.02] cursor-pointer'
                          : canTarget
                            ? 'border-amber-400/60 bg-[#1B1E27] hover:border-amber-300 cursor-pointer'
                            : isSelf
                              ? 'border-sky-400/40 bg-[#181C26]'
                              : 'border-white/10 bg-[#181C26]'
                  }`}
                >
                  {/* Targetable badge */}
                  {canTarget && (
                    <span className="absolute -top-2.5 right-3 rounded-full bg-amber-400 px-2 py-0.5 font-mono text-[10px] font-black text-slate-950">
                      {isSelectedTarget ? 'TARGET LOCKED' : 'CLICK TO PASS'}
                    </span>
                  )}

                  <div
                    ref={(el) => {
                      handAnchorRefs.current[p.id] = el;
                    }}
                    className="relative flex h-24 w-24 items-center justify-center sm:h-28 sm:w-28"
                  >
                    <CartoonCharacter
                      characterId={p.characterId}
                      pose={getPlayerPose(p)}
                    />
                    {hasBomb && (
                      <div className="absolute -right-4 -top-2">
                        <BombGraphic tension={roomState.tensionLevel} size="sm" />
                      </div>
                    )}
                    {roomState.phase === 'EXPLOSION' && roomState.roundSummary?.loserId === p.id && (
                      <div className="absolute inset-0 flex items-center justify-center">
                        <BombGraphic exploded size="md" />
                      </div>
                    )}
                  </div>

                  <div className="mt-1 flex w-full items-center justify-between gap-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {p.isBot && <Bot size={13} className="shrink-0 text-sky-400" />}
                      <span className="truncate text-xs font-extrabold text-white sm:text-sm">
                        {p.name}
                      </span>
                      {isSelf && (
                        <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-sky-300">
                          YOU
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-0.5">
                      {p.isEliminated ? (
                        <Skull size={14} className="text-slate-500" />
                      ) : (
                        Array.from({ length: STARTING_LIVES }, (_, i) => (
                          <Heart
                            key={i}
                            size={12}
                            className={
                              i < p.lives ? 'fill-rose-500 text-rose-500' : 'text-slate-700'
                            }
                          />
                        ))
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Flying Bomb Projectile + Trail */}
            {flightPos && (
              <>
                {flightPos.trail.map((pt, idx) => (
                  <div
                    key={idx}
                    style={{
                      left: pt.x,
                      top: pt.y,
                      opacity: pt.opacity,
                      transform: 'translate(-50%, -50%)',
                    }}
                    className="pointer-events-none absolute z-30 h-5 w-5 rounded-full bg-orange-400 blur-[2px]"
                  />
                ))}
                <div
                  style={{
                    left: flightPos.x,
                    top: flightPos.y,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className="pointer-events-none absolute z-40"
                >
                  <BombGraphic tension={roomState.tensionLevel} size="sm" />
                </div>
              </>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-white/10 pt-3 font-mono text-[11px] text-slate-400">
            <span>SOLVED: {me?.challengesSolved ?? 0}</span>
            <span>PASSES: {me?.passesCompleted ?? 0}</span>
            <span>ROUNDS SURVIVED: {me?.roundsSurvived ?? 0}</span>
            <span className="text-emerald-400 font-bold">STAGE EST: +{projectedPts} PTS</span>
          </div>
        </section>

        {/* Right: Challenge Panel / Status / Podium */}
        <section className="flex flex-col gap-4 lg:col-span-5">
          {roomState.phase === 'GAME_OVER' ? (
            <div className="flex flex-1 flex-col justify-between rounded-2xl border border-amber-400/40 bg-[#181B23] p-6 text-center space-y-4">
              <div className="space-y-2">
                <Trophy className="mx-auto h-12 w-12 text-amber-400" />
                <h3 className="font-display text-2xl font-black text-white">
                  BOMB PASS COMPLETE!
                </h3>
                <p className="text-sm text-slate-300">
                  {roomState.winnerId === myId
                    ? 'You survived at the top of the arena!'
                    : `${roomState.players.find((p) => p.id === roomState.winnerId)?.name ?? 'Arena Leader'} took 1st place.`}
                </p>
              </div>

              <div className="space-y-2 rounded-xl border border-white/10 bg-black/40 p-4 text-left font-mono text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Challenges Defused</span>
                  <span className="font-bold text-white">{me?.challengesSolved ?? 0}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Rounds Survived</span>
                  <span className="font-bold text-white">{me?.roundsSurvived ?? 0}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Lives Remaining</span>
                  <span className="font-bold text-rose-400">{me?.lives ?? 0}</span>
                </div>
                <div className="flex justify-between border-t border-white/10 pt-2 text-sm">
                  <span className="text-emerald-300 font-bold">VAULT 2 POINTS</span>
                  <span className="font-black text-emerald-400">+{projectedPts} PTS</span>
                </div>
              </div>

              <button
                type="button"
                disabled={submitting || locked}
                onClick={() => void submitMatch()}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3.5 font-display text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                <Sparkles size={16} />
                <span>{submitting ? 'SUBMITTING TELEMETRY…' : `CLAIM +${projectedPts} PTS`}</span>
              </button>
            </div>
          ) : roomState.phase === 'EXPLOSION' && roomState.roundSummary ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-rose-500/40 bg-rose-950/25 p-6 text-center space-y-3">
              <BombGraphic exploded size="md" />
              <h3 className="font-display text-2xl font-black text-rose-400">
                {roomState.roundSummary.loserName} TOOK THE BLAST!
              </h3>
              <p className="text-sm text-slate-300">
                {roomState.roundSummary.loserEliminated
                  ? `${roomState.roundSummary.loserName} was eliminated!`
                  : `${roomState.roundSummary.loserRemainingLives} lives left — next round starting…`}
              </p>
            </div>
          ) : roomState.phase === 'PLAYING' && isHolding ? (
            <ChallengePanel
              challenge={roomState.activeChallenge}
              challengeCompleted={roomState.challengeCompleted}
              isPassing={roomState.isPassing}
              opponents={opponents}
              selectedTargetId={selectedTargetId}
              onSelectTarget={setSelectedTargetId}
              feedback={feedback}
              onSubmitChallenge={submitChallengeAction}
              onPassBomb={passBombAction}
            />
          ) : (
            <div className="flex flex-1 flex-col justify-between rounded-2xl border border-white/10 bg-[#181B23] p-5 space-y-4">
              <div className="text-center space-y-2 py-4">
                {roomState.isPassing && roomState.passingTransfer ? (
                  <>
                    <p className="font-display text-xl font-bold text-orange-400">
                      {roomState.passingTransfer.fromName} threw the bomb to{' '}
                      {roomState.passingTransfer.toName}!
                    </p>
                    <p className="text-xs text-slate-400">
                      {roomState.passingTransfer.toId === myId
                        ? 'Get ready to catch and defuse!'
                        : 'Watch the fuse…'}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-display text-lg font-bold text-white">
                      {roomState.phase === 'COUNTDOWN'
                        ? 'Brace for the Bomb Drop!'
                        : roomState.challengeCompleted
                          ? `${holder?.name ?? 'Player'} solved it — incoming throw!`
                          : `${holder?.name ?? 'Player'} is solving: ${
                              roomState.holderChallengeLabel ?? 'Challenge'
                            }`}
                    </p>
                    <p className="text-xs text-slate-400">
                      Solve challenges fast when the bomb lands on your seat, then pass it to a rival!
                    </p>
                  </>
                )}
              </div>

              <div className="rounded-xl border border-white/10 bg-black/35 p-3.5 space-y-2">
                <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  LIVE ARENA STANDINGS
                </div>
                {roomState.players.map((p) => (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs ${
                      p.id === myId ? 'bg-sky-500/15 text-white font-bold' : 'text-slate-300'
                    }`}
                  >
                    <span className="truncate">
                      {p.name} {p.isEliminated ? '(OUT)' : ''}
                    </span>
                    <span className="font-mono text-[11px] text-amber-300">
                      {p.challengesSolved} defused · {p.lives}♥
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
