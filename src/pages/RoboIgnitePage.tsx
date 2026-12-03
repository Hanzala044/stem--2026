import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { StageRoboIgnite } from '../components/games/StageRoboIgnite';
import { soundEngine } from '../lib/soundEngine';
import type {
  PlayerPuzzle,
  RivalSummary,
  SubmitAnswerResponse,
  TeamPublic,
} from '../types/game';

const LB_STORAGE_KEY = 'robo_ignite_leaderboard_v1';
const LB_TEAM_KEY = 'robo_ignite_team_name_v1';

interface LocalLeaderboardEntry {
  name: string;
  score: number;
  circuits: number;
  updatedAt: number;
}

const CIRCUITS: Array<{
  id: string;
  maxPoints: number;
  payload: Record<string, unknown>;
}> = [
  {
    id: 'robo_circuit_1',
    maxPoints: 150,
    payload: {
      title: 'GAME MAP • BLUEPRINT CIRCUIT',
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
      guide_path: [
        { x: 0, y: 3 },
        { x: 1, y: 3 },
        { x: 2, y: 3 },
        { x: 2, y: 2 },
        { x: 3, y: 2 },
        { x: 4, y: 2 },
        { x: 5, y: 2 },
      ],
      starter_program: ['START', 'POWER_ON', 'MOVE_FORWARD'],
      optimal_blocks: 10,
    },
  },
  {
    id: 'robo_circuit_2',
    maxPoints: 200,
    payload: {
      title: 'GAME MAP • STAR CHICANE',
      subtitle: 'Hop over the Orange Cone, grab both Stars, launch off the Ramp & reach GOAL!',
      cols: 6,
      rows: 5,
      start: { x: 0, y: 4, dir: 3 },
      goal: { x: 5, y: 0 },
      stars: [
        { x: 0, y: 1 },
        { x: 4, y: 1 },
      ],
      crates: [
        { x: 1, y: 3 },
        { x: 1, y: 2 },
        { x: 2, y: 0 },
        { x: 5, y: 1 },
      ],
      barriers: [
        { x: 2, y: 2 },
        { x: 3, y: 2 },
        { x: 4, y: 2 },
      ],
      cones: [{ x: 0, y: 2 }],
      ramps: [{ x: 3, y: 1, dir: 0 }],
      guide_path: [
        { x: 0, y: 4 },
        { x: 0, y: 3 },
        { x: 0, y: 2 },
        { x: 0, y: 1 },
        { x: 1, y: 1 },
        { x: 2, y: 1 },
        { x: 3, y: 1 },
        { x: 4, y: 1 },
        { x: 4, y: 0 },
        { x: 5, y: 0 },
      ],
      starter_program: ['START', 'POWER_ON'],
      optimal_blocks: 13,
    },
  },
  {
    id: 'robo_circuit_3',
    maxPoints: 250,
    payload: {
      title: 'GAME MAP • GRAND CYBER ARENA',
      subtitle: 'Triple-jump master challenge! Chain turns and jumps through the full arena.',
      cols: 6,
      rows: 5,
      start: { x: 0, y: 1, dir: 1 },
      goal: { x: 5, y: 3 },
      stars: [
        { x: 0, y: 3 },
        { x: 2, y: 1 },
      ],
      crates: [
        { x: 1, y: 1 },
        { x: 1, y: 2 },
        { x: 5, y: 1 },
        { x: 5, y: 2 },
      ],
      barriers: [
        { x: 3, y: 2 },
        { x: 3, y: 3 },
        { x: 2, y: 4 },
      ],
      cones: [{ x: 1, y: 3 }],
      ramps: [
        { x: 3, y: 1, dir: 0 },
        { x: 4, y: 2, dir: 1 },
      ],
      guide_path: [
        { x: 0, y: 1 },
        { x: 0, y: 2 },
        { x: 0, y: 3 },
        { x: 1, y: 3 },
        { x: 2, y: 3 },
        { x: 2, y: 2 },
        { x: 2, y: 1 },
        { x: 3, y: 1 },
        { x: 4, y: 1 },
        { x: 4, y: 2 },
        { x: 4, y: 3 },
        { x: 5, y: 3 },
      ],
      starter_program: ['START', 'POWER_ON'],
      optimal_blocks: 16,
    },
  },
];

function loadEntries(): LocalLeaderboardEntry[] {
  try {
    const raw = window.localStorage.getItem(LB_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveEntries(entries: LocalLeaderboardEntry[]) {
  try {
    window.localStorage.setItem(LB_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // ignore storage errors
  }
}

export const RoboIgnitePage: React.FC = () => {
  const navigate = useNavigate();
  const [circuitIdx, setCircuitIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [timeLeftSec, setTimeLeftSec] = useState(300);
  const [muted, setMuted] = useState(false);
  const [game1CompleteModal, setGame1CompleteModal] = useState<{
    earned: number;
    totalScore: number;
    rank: number;
    totalTeams: number;
  } | null>(null);
  const [teamName] = useState(() => {
    try {
      const existing = window.localStorage.getItem(LB_TEAM_KEY);
      if (existing) return existing;
      const gen = `TEAM-${Math.floor(100 + Math.random() * 900)}`;
      window.localStorage.setItem(LB_TEAM_KEY, gen);
      return gen;
    } catch {
      return 'TEAM-01';
    }
  });
  const [entries, setEntries] = useState<LocalLeaderboardEntry[]>(() => loadEntries());

  const channel = useMemo(
    () =>
      typeof BroadcastChannel !== 'undefined'
        ? new BroadcastChannel('robo_ignite_leaderboard')
        : null,
    []
  );

  // Sync local leaderboard across tabs
  const syncBoard = useCallback(
    (nextScore: number, clearedCount: number): LocalLeaderboardEntry[] => {
      const current = loadEntries();
      const idx = current.findIndex((e) => e.name === teamName);
      const record: LocalLeaderboardEntry = {
        name: teamName,
        score: nextScore,
        circuits: clearedCount,
        updatedAt: Date.now(),
      };
      if (idx >= 0) current[idx] = record;
      else current.push(record);
      current.sort((a, b) => b.score - a.score || b.circuits - a.circuits);
      saveEntries(current);
      setEntries(current);
      channel?.postMessage({ type: 'SYNC', entries: current });
      return current;
    },
    [channel, teamName]
  );

  useEffect(() => {
    syncBoard(score, circuitIdx);
  }, [score, circuitIdx, syncBoard]);

  useEffect(() => {
    if (!channel) return;
    channel.onmessage = (ev) => {
      if (ev.data?.type === 'SYNC' && Array.isArray(ev.data.entries)) {
        setEntries(ev.data.entries);
      }
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === LB_STORAGE_KEY) {
        setEntries(loadEntries());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      channel.close();
    };
  }, [channel]);

  // 5-minute countdown
  useEffect(() => {
    const id = window.setInterval(() => {
      setTimeLeftSec((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const clockFormatted = `${String(Math.floor(timeLeftSec / 60)).padStart(2, '0')}:${String(
    timeLeftSec % 60
  ).padStart(2, '0')}`;

  const currentCircuit = CIRCUITS[circuitIdx] ?? CIRCUITS[0];

  const puzzle: PlayerPuzzle = {
    question_id: currentCircuit.id,
    vault: 1,
    stage: circuitIdx,
    order_index: circuitIdx,
    puzzle_type: 'robo_ignite',
    public_payload: currentCircuit.payload,
    max_points: currentCircuit.maxPoints,
    max_attempts: 3,
    attempts: 0,
    best_points: 0,
    status: 'OPEN',
  };

  const selfTeam: TeamPublic = {
    id: 'local-self',
    batch_id: 'local',
    seat_no: 1,
    team_name: teamName,
    player1_name: teamName,
    player2_name: null,
    college_name: 'AITM DS Lab',
    livery_index: 0,
    puzzle_seed: 1,
    status: 'RACING',
    current_vault: circuitIdx + 1,
    current_stage: 0,
    score,
    streak: 0,
    breakdowns: 0,
    shield_until_vault: 0,
    pending_glitch_cards: 0,
    nitro_active: false,
    frozen_until: null,
    freeze_reason: null,
    freeze_by: null,
    glitch_until: null,
    immunity_until: null,
    finished_at: null,
    last_seen: null,
  };

  const rivals: RivalSummary[] = entries
    .filter((e) => e.name !== teamName)
    .map((e, idx) => ({
      id: `local-${e.name}-${idx}`,
      seat_no: idx + 2,
      team_name: e.name,
      livery_index: (idx + 1) % 10,
      score: e.score,
      current_vault: (e.circuits ?? 0) + 1,
      status: 'RACING',
      shielded: false,
      immune: false,
      frozen: false,
    }));

  const handleSubmit = async (
    answer: Record<string, unknown>
  ): Promise<SubmitAnswerResponse | null> => {
    const stars = Number(answer.stars_collected ?? 0);
    const earned = currentCircuit.maxPoints + stars * 50;
    const nextScore = score + earned;
    setScore(nextScore);

    const updatedBoard = syncBoard(nextScore, circuitIdx + 1);
    const rank = Math.max(1, updatedBoard.findIndex((e) => e.name === teamName) + 1);
    const totalTeams = Math.max(1, updatedBoard.length);

    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel('code_heist_projector_sync');
        bc.postMessage({
          type: 'STAGE_CLEAR',
          teamName,
          seatNo: 1,
          score: nextScore,
          pointsDelta: earned,
          gameName: 'ROBO-IGNITE: POWER-UP',
          rank,
        });
        bc.close();
      }
    } catch {
      // ignore broadcast errors
    }

    if (circuitIdx < CIRCUITS.length - 1) {
      setGame1CompleteModal({
        earned,
        totalScore: nextScore,
        rank,
        totalTeams,
      });
    } else {
      setGame1CompleteModal({
        earned,
        totalScore: nextScore,
        rank,
        totalTeams,
      });
    }
    return {
      ok: true,
      is_correct: true,
      points_delta: earned,
      feedback: `Circuit cleared! +${earned} pts`,
    };
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden">
      <StageRoboIgnite
        puzzle={puzzle}
        team={selfTeam}
        rivals={rivals}
        clockFormatted={clockFormatted}
        latestTicker="ROBO-IGNITE • Mini-Game 01 • Live Synced Leaderboard"
        muted={muted}
        onToggleMute={() => {
          const next = !muted;
          soundEngine.setMuted(next);
          setMuted(next);
        }}
        submitting={false}
        onSubmit={handleSubmit}
      />

      {game1CompleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4">
          <div className="w-full max-w-lg rounded-2xl border-2 border-slate-900 bg-white text-slate-900 shadow-2xl overflow-hidden">
            <div className="h-2.5 w-full f1-kerb-stripe" />
            <div className="p-6 text-center space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full bg-amber-100 border border-amber-300 px-3 py-1 text-xs font-black uppercase tracking-widest text-amber-800">
                🏁 GAME 01 COMPLETE • ROBO-IGNITE
              </div>
              <h2 className="font-racing text-3xl font-black uppercase tracking-wide text-slate-950">
                All Circuits Powered Up!
              </h2>

              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Final Circuit
                  </div>
                  <div className="font-racing text-2xl font-black text-emerald-600">
                    +{game1CompleteModal.earned}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Total Score
                  </div>
                  <div className="font-racing text-2xl font-black text-slate-900">
                    {game1CompleteModal.totalScore}
                  </div>
                </div>
                <div className="rounded-xl bg-amber-50 border border-amber-300 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                    Track Position
                  </div>
                  <div className="font-racing text-2xl font-black text-amber-700">
                    P{game1CompleteModal.rank}
                    <span className="text-xs font-bold text-amber-600">
                      /{game1CompleteModal.totalTeams}
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-slate-950 text-white p-3 text-left">
                <div className="flex justify-between text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1.5">
                  <span>Grand Prix Sector 1</span>
                  <span className="text-cyan-400">Next: Gravity Rush</span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-400" />
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <button
                  onClick={() => navigate('/gravity-rush')}
                  className="w-full rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-racing text-xl font-extrabold uppercase tracking-wider py-3.5 shadow-lg transition cursor-pointer"
                >
                  CONTINUE TO NEXT GAME: GRAVITY RUSH ▶
                </button>
                {circuitIdx < CIRCUITS.length - 1 && (
                  <button
                    onClick={() => {
                      setGame1CompleteModal(null);
                      setCircuitIdx((i) => Math.min(CIRCUITS.length - 1, i + 1));
                    }}
                    className="w-full rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs uppercase tracking-wider py-2.5 border border-slate-300 transition cursor-pointer"
                  >
                    OR PLAY BONUS CIRCUIT ({circuitIdx + 2}/{CIRCUITS.length})
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
