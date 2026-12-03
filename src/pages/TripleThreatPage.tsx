import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { StageTripleThreat } from '../components/games/StageTripleThreat';
import {
  buildStageStandings,
  practiceKeyFragments,
  StageContinue,
  StageResult,
} from '../components/player/VaultOneKey';
import { usePracticeRace } from '../lib/practiceRace';
import { soundEngine } from '../lib/soundEngine';
import {
  DEFAULT_REBUS_ORDER,
  evaluateTripleThreatRun,
  type TripleThreatRunPayload,
} from '../lib/tripleThreat';
import type { PlayerPuzzle } from '../types/game';

const puzzle: PlayerPuzzle = {
  question_id: 'standalone_triple_threat',
  vault: 1,
  stage: 4,
  order_index: 4,
  puzzle_type: 'triple_threat',
  public_payload: {
    title: 'Triple Threat',
    rebus_ids: [...DEFAULT_REBUS_ORDER],
  },
  max_points: 75,
  max_attempts: 3,
  attempts: 0,
  best_points: 0,
  status: 'OPEN',
};

export function TripleThreatPage() {
  const navigate = useNavigate();
  const [muted, setMuted] = useState(() => soundEngine.isMuted());
  const { team, rivals, rank, record, results } = usePracticeRace();
  const earned = results.triple_threat;

  if (earned !== undefined) {
    return (
      <StageResult
        title="Triple Threat"
        earned={earned}
        total={team.score}
        rank={rank}
        earnedIndex={4}
        teamName={team.team_name}
        seatNo={team.seat_no}
        liveryIndex={team.livery_index}
        standings={buildStageStandings(team, rivals)}
        fragments={practiceKeyFragments(results)}
      >
        <StageContinue onClick={() => navigate('/play')}>Go to live race</StageContinue>
      </StageResult>
    );
  }

  return (
    <StageTripleThreat
      puzzle={puzzle}
      team={team}
      rivals={rivals}
      clockFormatted="Practice"
      muted={muted}
      onToggleMute={() => {
        soundEngine.setMuted(!muted);
        setMuted(!muted);
      }}
      submitting={false}
      onSubmit={async (answer) => {
        const run = answer.triple_run as TripleThreatRunPayload | undefined;
        if (!run) return { ok: false, error: 'Missing Triple Threat run payload.' };
        const res = evaluateTripleThreatRun(run, DEFAULT_REBUS_ORDER, puzzle.max_points);
        if (res.points <= 0) {
          return { ok: false, error: 'Complete Memory Matrix (5 rounds) before banking telemetry.' };
        }
        const saved = record('triple_threat', res.points, 'Triple Threat');
        soundEngine.playGameCue('lander-finish');
        return { ok: true, is_correct: true, points_delta: saved };
      }}
    />
  );
}
