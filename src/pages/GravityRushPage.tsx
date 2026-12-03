import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { StageGravityRush } from '../components/games/StageGravityRush';
import { buildStageStandings, PREVIEW_KEY_FRAGMENTS, StageContinue, StageResult } from '../components/player/VaultOneKey';
import { usePracticeRace } from '../lib/practiceRace';
import { soundEngine } from '../lib/soundEngine';
import type { PlayerPuzzle } from '../types/game';

const puzzle: PlayerPuzzle = {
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
};

export function GravityRushPage() {
  const navigate = useNavigate();
  const [muted, setMuted] = useState(() => soundEngine.isMuted());
  const { team, rivals, results, rank, record } = usePracticeRace();
  const earned = results.gravity_rush;
  const hasFirstFragment = results.robo_circuit_1 !== undefined;

  if (earned !== undefined) {
    const standings = buildStageStandings(team, rivals);

    return (
      <StageResult
        title="Gravity Rush"
        earned={earned}
        total={team.score}
        rank={rank}
        earnedIndex={1}
        fragments={[hasFirstFragment ? PREVIEW_KEY_FRAGMENTS[0] : null, PREVIEW_KEY_FRAGMENTS[1]]}
        seatNo={team.seat_no}
        teamName={team.team_name}
        liveryIndex={team.livery_index}
        standings={standings}
      >
        <p className="race-result-notice">Games 3–5 are pending in this practice route.</p>
        <StageContinue onClick={() => navigate(hasFirstFragment ? '/play' : '/robo-ignite')}>
          {hasFirstFragment ? 'Go to live race' : 'Play Robo-Ignite'}
        </StageContinue>
        {hasFirstFragment && (
          <button
            type="button"
            className="min-h-10 rounded-xl border border-slate-300 px-4 text-sm font-semibold"
            onClick={() => navigate('/robo-ignite', { state: { replay: true } })}
          >
            Replay Robo-Ignite
          </button>
        )}
      </StageResult>
    );
  }

  return (
    <StageGravityRush puzzle={puzzle} team={team} rivals={rivals} clockFormatted="Practice" muted={muted}
      onToggleMute={() => { soundEngine.setMuted(!muted); setMuted(!muted); }}
      submitting={false}
      onSubmit={async (answer) => {
        const points = Math.min(puzzle.max_points, Number(answer.mission_points));
        const saved = record('gravity_rush', points, 'Gravity Rush');
        soundEngine.playGameCue('lander-finish');
        return { ok: true, is_correct: true, points_delta: saved };
      }}
    />
  );
}
