import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { StageBombPass } from '../components/games/StageBombPass';
import {
  buildStageStandings,
  practiceKeyFragments,
  StageContinue,
  StageResult,
} from '../components/player/VaultOneKey';
import { evaluateBombPassRun, type BombRunPayload } from '../lib/bombPass';
import { usePracticeRace } from '../lib/practiceRace';
import { soundEngine } from '../lib/soundEngine';

const STAGE_MAX_POINTS = 75;

export function BombPassPage() {
  const navigate = useNavigate();
  const [muted, setMuted] = useState(() => soundEngine.isMuted());
  const { team, rivals, results, rank, record } = usePracticeRace();
  const earned = results.bomb_pass;

  if (earned !== undefined) {
    return (
      <StageResult
        title="Bomb Pass Arena"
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
    <StageBombPass
      team={team}
      rivals={rivals}
      batchId="local"
      clockFormatted="Practice"
      muted={muted}
      onToggleMute={() => {
        soundEngine.setMuted(!muted);
        setMuted(!muted);
      }}
      submitting={false}
      onSubmit={async (answer) => {
        const run = answer.bomb_run as BombRunPayload | undefined;
        if (!run?.completed) return { ok: false, error: 'Complete the Bomb Pass match first.' };
        const pts = evaluateBombPassRun(run, STAGE_MAX_POINTS);
        const saved = record('bomb_pass', pts, 'Bomb Pass Arena');
        soundEngine.playGameCue('lander-finish');
        return { ok: true, is_correct: true, points_delta: saved };
      }}
    />
  );
}
