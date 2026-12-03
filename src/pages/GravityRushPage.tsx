import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { StageGravityRush } from '../components/games/StageGravityRush';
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

export const GravityRushPage: React.FC = () => {
  const navigate = useNavigate();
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
  const existingEntry = entries.find((e) => e.name === teamName);
  const [score, setScore] = useState<number>(() => existingEntry?.score ?? 0);
  const [timeLeftSec, setTimeLeftSec] = useState(300);
  const [muted, setMuted] = useState(false);
  const [completionInfo, setCompletionInfo] = useState<{
    earned: number;
    totalScore: number;
    rank: number;
    totalTeams: number;
  } | null>(null);

  const channel = useMemo(
    () =>
      typeof BroadcastChannel !== 'undefined'
        ? new BroadcastChannel('robo_ignite_leaderboard')
        : null,
    []
  );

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

  useEffect(() => {
    const id = window.setInterval(() => {
      setTimeLeftSec((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const clockFormatted = `${String(Math.floor(timeLeftSec / 60)).padStart(2, '0')}:${String(
    timeLeftSec % 60
  ).padStart(2, '0')}`;

  const puzzle: PlayerPuzzle = useMemo(
    () => ({
      question_id: 'standalone_gravity_rush',
      vault: 1,
      stage: 1,
      order_index: 1,
      puzzle_type: 'gravity_rush',
      public_payload: {
        missions: [
          { planet_id: 'earth', pad_x: 960, pad_radius: 58, obstacles: [] },
          {
            planet_id: 'mars',
            pad_x: 1030,
            pad_radius: 54,
            obstacles: [
              { x: 485, width: 82, height: 155 },
              { x: 695, width: 64, height: 112 },
            ],
          },
        ],
      },
      max_points: 75,
      max_attempts: 3,
      attempts: 0,
      best_points: 0,
      status: 'OPEN',
    }),
    []
  );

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
    current_vault: 1,
    current_stage: 1,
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
    const landings = Array.isArray(answer.landings)
      ? (answer.landings as Array<{ quiz_bonus?: boolean; retries?: number }>)
      : [];
    const quizHits = landings.filter((l) => Boolean(l.quiz_bonus)).length;
    const retries = landings.reduce((sum, l) => sum + Number(l.retries ?? 0), 0);
    const earned = Math.max(40, Math.min(75, 55 + quizHits * 10 - retries * 4));
    const nextScore = score + earned;
    setScore(nextScore);

    const updatedBoard = syncBoard(nextScore, 4);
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
          gameName: 'GRAVITY RUSH',
          rank,
        });
        bc.close();
      }
    } catch {
      // ignore broadcast errors
    }

    setCompletionInfo({
      earned,
      totalScore: nextScore,
      rank,
      totalTeams,
    });

    return {
      ok: true,
      is_correct: true,
      points_delta: earned,
      feedback: `GRAVITY RUSH Missions Cleared! +${earned} pts`,
    };
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden">
      <StageGravityRush
        puzzle={puzzle}
        team={selfTeam}
        rivals={rivals}
        clockFormatted={clockFormatted}
        muted={muted}
        onToggleMute={() => {
          const next = !muted;
          soundEngine.setMuted(next);
          setMuted(next);
        }}
        submitting={false}
        onSubmit={handleSubmit}
      />

      {completionInfo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4">
          <div className="w-full max-w-lg rounded-2xl border-2 border-slate-900 bg-white text-slate-900 shadow-2xl overflow-hidden">
            <div className="h-2.5 w-full f1-kerb-stripe" />
            <div className="p-6 text-center space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full bg-emerald-100 border border-emerald-300 px-3 py-1 text-xs font-black uppercase tracking-widest text-emerald-700">
                🏁 GAME 02 CLEARED • GRAVITY RUSH
              </div>
              <h2 className="font-racing text-3xl font-black uppercase tracking-wide text-slate-950">
                Orbital Sectors Secured!
              </h2>

              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Stage Points
                  </div>
                  <div className="font-racing text-2xl font-black text-emerald-600">
                    +{completionInfo.earned}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Total Score
                  </div>
                  <div className="font-racing text-2xl font-black text-slate-900">
                    {completionInfo.totalScore}
                  </div>
                </div>
                <div className="rounded-xl bg-amber-50 border border-amber-300 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                    Track Position
                  </div>
                  <div className="font-racing text-2xl font-black text-amber-700">
                    P{completionInfo.rank}
                    <span className="text-xs font-bold text-amber-600">
                      /{completionInfo.totalTeams}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <button
                  onClick={() => navigate('/play')}
                  className="flex-1 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-racing text-lg font-extrabold uppercase tracking-wider py-3 shadow-lg transition cursor-pointer"
                >
                  ENTER LIVE RACE COCKPIT ▶
                </button>
                <button
                  onClick={() => navigate('/robo-ignite')}
                  className="rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs uppercase tracking-wider px-4 py-3 border border-slate-300 transition cursor-pointer"
                >
                  Replay Game 01
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
