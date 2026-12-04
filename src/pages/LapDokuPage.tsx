import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { StageLapDoku } from '../components/games/StageLapDoku';
import {
  buildStageStandings,
  practiceKeyFragments,
  StageContinue,
  StageResult,
} from '../components/player/VaultOneKey';
import { usePracticeRace } from '../lib/practiceRace';
import { soundEngine } from '../lib/soundEngine';

const STAGE_POINTS = 35;

export function LapDokuPage() {
  const navigate = useNavigate();
  const [muted, setMuted] = useState(() => soundEngine.isMuted());
  const { team, rivals, results, rank, record } = usePracticeRace();
  const earned = results.lapdoku;

  if (earned !== undefined) {
    return (
      <StageResult
        title="LapDoku"
        earned={earned}
        total={team.score}
        rank={rank}
        earnedIndex={3}
        teamName={team.team_name}
        seatNo={team.seat_no}
        liveryIndex={team.livery_index}
        standings={buildStageStandings(team, rivals)}
        fragments={practiceKeyFragments(results)}
      >
        <StageContinue onClick={() => navigate('/triple-threat')}>
          Continue to Triple Threat
        </StageContinue>
      </StageResult>
    );
  }

  return (
    <StageLapDoku
      team={team}
      rivals={rivals}
      clockFormatted="Practice"
      maxPoints={STAGE_POINTS}
      locked={false}
      muted={muted}
      onToggleMute={() => {
        soundEngine.setMuted(!muted);
        setMuted(!muted);
      }}
      onSubmit={async (answer) => {
        const laptops = String(answer.laptops ?? '');
        if (!/^[0-4]{5}\/[0-5]{6}\/[0-6]{7}$/.test(laptops)) {
          return { ok: true, is_correct: false, feedback: '3 lives lost — retry grid!' };
        }
        const points = record('lapdoku', STAGE_POINTS, 'LapDoku');
        soundEngine.playGameCue('lander-finish');
        return { ok: true, is_correct: true, points_delta: points };
      }}
    />
  );
}
