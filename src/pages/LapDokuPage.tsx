import { useNavigate } from 'react-router-dom';
import { StageLapDoku } from '../components/games/StageLapDoku';
import { buildStageStandings, practiceKeyFragments, StageContinue, StageResult } from '../components/player/VaultOneKey';
import { usePracticeRace } from '../lib/practiceRace';

const STAGE_POINTS = 35;

export function LapDokuPage() {
  const navigate = useNavigate();
  const { team, rivals, results, rank, record } = usePracticeRace();
  const earned = results.lapdoku;

  if (earned !== undefined) {
    return (
      <StageResult title="LapDoku" earned={earned} total={team.score} rank={rank} earnedIndex={3}
        teamName={team.team_name} seatNo={team.seat_no} liveryIndex={team.livery_index}
        standings={buildStageStandings(team, rivals)} fragments={practiceKeyFragments(results)}>
        <StageContinue onClick={() => navigate('/play')}>Go to live race</StageContinue>
      </StageResult>
    );
  }

  return (
    <main className="mx-auto max-w-6xl p-3 sm:p-5">
      <StageLapDoku maxPoints={STAGE_POINTS} locked={false} onSubmit={async () => {
        const points = record('lapdoku', STAGE_POINTS, 'LapDoku');
        return { ok: true, is_correct: true, points_delta: points };
      }} />
    </main>
  );
}
