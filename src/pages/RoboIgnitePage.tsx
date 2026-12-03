import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { StageRoboIgnite } from '../components/games/StageRoboIgnite';
import { buildStageStandings, PREVIEW_KEY_FRAGMENTS, StageContinue, StageResult } from '../components/player/VaultOneKey';
import { usePracticeRace } from '../lib/practiceRace';
import { soundEngine } from '../lib/soundEngine';
import type { PlayerPuzzle } from '../types/game';

const CIRCUITS: Array<{
  id: string;
  maxPoints: number;
  payload: Record<string, unknown>;
}> = [
  {
    id: 'robo_circuit_1',
    maxPoints: 50,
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
    maxPoints: 50,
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
    maxPoints: 50,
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

export function RoboIgnitePage() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const [replaying, setReplaying] = useState(state?.replay === true);
  const [circuitIdx, setCircuitIdx] = useState(0);
  const [muted, setMuted] = useState(() => soundEngine.isMuted());
  const { team, rivals, results, rank, record } = usePracticeRace();
  const currentCircuit = CIRCUITS[circuitIdx];
  const earned = results[currentCircuit.id];
  const nextBonus = CIRCUITS.findIndex((circuit, index) => index > 0 && results[circuit.id] === undefined);
  const puzzle: PlayerPuzzle = {
    question_id: currentCircuit.id,
    vault: 1,
    stage: 0,
    order_index: 0,
    puzzle_type: 'robo_ignite',
    public_payload: currentCircuit.payload,
    max_points: currentCircuit.maxPoints,
    max_attempts: 3,
    attempts: 0,
    best_points: 0,
    status: 'OPEN',
  };

  if (earned !== undefined && !replaying) {
    const standings = buildStageStandings(team, rivals);

    return (
      <StageResult
        title={circuitIdx === 0 ? 'Robo-Ignite Power-Up' : 'Bonus circuit cleared'}
        earned={earned}
        total={team.score}
        rank={rank}
        earnedIndex={circuitIdx === 0 ? 0 : undefined}
        fragments={[PREVIEW_KEY_FRAGMENTS[0], results.gravity_rush !== undefined ? PREVIEW_KEY_FRAGMENTS[1] : null]}
        seatNo={team.seat_no}
        teamName={team.team_name}
        liveryIndex={team.livery_index}
        standings={standings}
      >
        <StageContinue onClick={() => navigate('/gravity-rush')}>Continue to Gravity Rush</StageContinue>
        {nextBonus > 0 && (
          <button
            type="button"
            className="min-h-10 rounded-xl border border-slate-300 px-4 text-sm font-semibold"
            onClick={() => setCircuitIdx(nextBonus)}
          >
            Play bonus circuit {nextBonus + 1}
          </button>
        )}
      </StageResult>
    );
  }

  return (
    <StageRoboIgnite key={puzzle.question_id} puzzle={puzzle} team={team} rivals={rivals}
      clockFormatted="Practice" latestTicker="Vault 1 practice" muted={muted}
      onToggleMute={() => { soundEngine.setMuted(!muted); setMuted(!muted); }}
      submitting={false}
      onSubmit={async (answer) => {
        const points = Math.min(currentCircuit.maxPoints, 35 + Number(answer.stars_collected ?? 0) * 10);
        const saved = record(currentCircuit.id, points, 'Robo-Ignite Power-Up');
        setReplaying(false);
        soundEngine.playGameCue('robot-finish');
        return { ok: true, is_correct: true, points_delta: saved };
      }}
    />
  );
}
