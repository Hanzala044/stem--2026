import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { StageApexFormula } from '../components/games/StageApexFormula';
import {
  buildStageStandings,
  practiceKeyFragments,
  StageContinue,
  StageResult,
} from '../components/player/VaultOneKey';
import { usePracticeRace } from '../lib/practiceRace';
import { soundEngine } from '../lib/soundEngine';

const STAGE_MAX_POINTS = 75;

export function ApexFormulaPage() {
  const navigate = useNavigate();
  const [muted] = useState(() => soundEngine.isMuted());
  const { team, rivals, results, rank, record } = usePracticeRace();
  const earned = results.apex_formula;

  if (earned !== undefined) {
    return (
      <StageResult
        title="Apex Formula GP"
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
    <StageApexFormula
      team={team}
      rivals={rivals}
      maxPoints={STAGE_MAX_POINTS}
      locked={false}
      muted={muted}
      onSubmit={async (answer) => {
        const run = answer.apex_run as
          | { finished?: boolean; rank?: number; race_time_sec?: number; kos?: number; deflects?: number }
          | undefined;
        if (!run?.finished) {
          return { ok: true, is_correct: false, feedback: 'Time expired — restart GP!' };
        }
        const posPts = [45, 38, 32, 26, 20, 15][(run.rank ?? 6) - 1] ?? 15;
        const combatPts = Math.min(
          30,
          (run.kos ?? 0) * 5 + (run.deflects ?? 0) * 3 + ((run.race_time_sec ?? 420) <= 210 ? 6 : 0)
        );
        const pts = Math.min(STAGE_MAX_POINTS, Math.max(35, posPts + combatPts));
        const saved = record('apex_formula', pts, 'Apex Formula GP');
        soundEngine.playGameCue('lander-finish');
        return { ok: true, is_correct: true, points_delta: saved };
      }}
    />
  );
}
