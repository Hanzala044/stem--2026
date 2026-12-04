import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { StageSlopShift } from '../components/games/StageSlopShift';
import {
  buildStageStandings,
  practiceKeyFragments,
  StageContinue,
  StageResult,
} from '../components/player/VaultOneKey';
import { usePracticeRace } from '../lib/practiceRace';
import { soundEngine } from '../lib/soundEngine';

const STAGE_MAX_POINTS = 75;

export function SlopShiftPage() {
  const navigate = useNavigate();
  const [muted] = useState(() => soundEngine.isMuted());
  const { team, rivals, results, rank, record } = usePracticeRace();
  const earned = results.slop_shift;

  if (earned !== undefined) {
    return (
      <StageResult
        title="Slop Shift"
        earned={earned}
        total={team.score}
        rank={rank}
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
    <StageSlopShift
      team={team}
      maxPoints={STAGE_MAX_POINTS}
      locked={false}
      muted={muted}
      onSubmit={async (answer) => {
        const run = answer.slop_run as { delivered?: boolean; raw_score?: number } | undefined;
        if (!run?.delivered) {
          return { ok: true, is_correct: false, feedback: 'Shift failed — retry!' };
        }
        const raw = Number(run.raw_score ?? 1000);
        const pts = Math.min(STAGE_MAX_POINTS, Math.max(35, 35 + Math.floor((raw / 2350) * (STAGE_MAX_POINTS - 35))));
        const saved = record('slop_shift', pts, 'Slop Shift');
        soundEngine.playGameCue('lander-finish');
        return { ok: true, is_correct: true, points_delta: saved };
      }}
    />
  );
}
