import { useEffect, useState } from 'react';
import type { RivalSummary, TeamPublic } from '../types/game';

const BOARD_KEY = 'robo_ignite_leaderboard_v1';
const TEAM_KEY = 'robo_ignite_team_name_v1';

interface PracticeEntry {
  name: string;
  score: number;
  circuits: number;
  updatedAt: number;
  results?: Record<string, number>;
}

function loadBoard(): PracticeEntry[] {
  try {
    const entries = JSON.parse(localStorage.getItem(BOARD_KEY) ?? '[]');
    return Array.isArray(entries) ? entries : [];
  } catch {
    return [];
  }
}

function loadTeamName() {
  try {
    const name = localStorage.getItem(TEAM_KEY) ?? `TEAM-${Math.floor(100 + Math.random() * 900)}`;
    localStorage.setItem(TEAM_KEY, name);
    return name;
  } catch {
    return 'TEAM-01';
  }
}

export function usePracticeRace() {
  const [teamName] = useState(loadTeamName);
  const [board, setBoard] = useState(loadBoard);

  useEffect(() => {
    const update = (event: StorageEvent) => {
      if (event.key === BOARD_KEY) setBoard(loadBoard());
    };
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, []);

  const entry = board.find((row) => row.name === teamName);
  const score = entry?.score ?? 0;
  const results = entry?.results ?? {};
  const rank = Math.max(1, board.findIndex((row) => row.name === teamName) + 1);

  const record = (gameId: string, earned: number, label: string) => {
    const latest = loadBoard();
    const previous = latest.find((row) => row.name === teamName) ?? entry;
    const saved = previous?.results?.[gameId];
    if (saved !== undefined) {
      setBoard(latest);
      return saved;
    }

    const nextResults = { ...previous?.results, [gameId]: earned };
    const next = {
      name: teamName,
      score: (previous?.score ?? 0) + earned,
      circuits: Object.keys(nextResults).length,
      updatedAt: Date.now(),
      results: nextResults,
    };
    const nextBoard = [...latest.filter((row) => row.name !== teamName), next]
      .sort((a, b) => b.score - a.score || b.circuits - a.circuits);
    try {
      localStorage.setItem(BOARD_KEY, JSON.stringify(nextBoard));
    } catch {
      // Keep the result for the lifetime of this screen if storage is unavailable.
    }
    setBoard(nextBoard);

    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel('code_heist_projector_sync');
      channel.postMessage({
        type: 'STAGE_CLEAR',
        teamName,
        seatNo: 1,
        score: next.score,
        pointsDelta: earned,
        gameName: label,
        rank: nextBoard.indexOf(next) + 1,
      });
      channel.close();
    }
    return earned;
  };

  const team: TeamPublic = {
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
    current_stage:
      results.robo_circuit_1 === undefined
        ? 0
        : results.gravity_rush === undefined
          ? 1
          : results.mars_rover_crew === undefined
            ? 2
            : results.lapdoku === undefined
              ? 3
              : results.triple_threat === undefined
                ? 4
                : 5,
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

  const rivals: RivalSummary[] = board.filter((row) => row.name !== teamName).map((row, index) => ({
    id: `local-${row.name}`,
    seat_no: index + 2,
    team_name: row.name,
    livery_index: (index + 1) % 10,
    score: row.score,
    current_vault: 1,
    status: 'RACING',
    shielded: false,
    immune: false,
    frozen: false,
  }));

  return { team, rivals, results, rank, record };
}
