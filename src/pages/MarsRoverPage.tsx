import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { StageMarsRover } from '../components/games/StageMarsRover';
import { buildStageStandings, PREVIEW_KEY_FRAGMENTS, StageContinue, StageResult } from '../components/player/VaultOneKey';
import { createRover, roverScore, stepRover } from '../lib/marsRover';
import { usePracticeRace } from '../lib/practiceRace';
import { soundEngine } from '../lib/soundEngine';

export function MarsRoverPage() {
  const navigate = useNavigate();
  const [muted, setMuted] = useState(() => soundEngine.isMuted());
  const { team, rivals, rank, record, results } = usePracticeRace();
  const earned = results.mars_rover_crew;

  if (earned !== undefined) {
    return (
      <StageResult title="Mars Rover Crew" earned={earned} total={team.score} rank={rank} earnedIndex={2}
        teamName={team.team_name} seatNo={team.seat_no} liveryIndex={team.livery_index}
        standings={buildStageStandings(team, rivals)}
        fragments={[
          results.robo_circuit_1 === undefined ? null : PREVIEW_KEY_FRAGMENTS[0],
          results.gravity_rush === undefined ? null : PREVIEW_KEY_FRAGMENTS[1],
          PREVIEW_KEY_FRAGMENTS[2],
        ]}>
        <StageContinue onClick={() => navigate('/play')}>Go to live race</StageContinue>
      </StageResult>
    );
  }

  return (
    <StageMarsRover team={team} rivals={rivals} muted={muted}
      onToggleMute={() => { soundEngine.setMuted(!muted); setMuted(!muted); }}
      submitting={false}
      onSubmit={async ({ rover_run, claimed_mask = 0 }) => {
        const rover = createRover(team.seat_no);
        for (const [mask, ticks] of rover_run) {
          for (let tick = 0; tick < ticks; tick++) stepRover(rover, mask, claimed_mask);
        }
        const points = roverScore(rover);
        if (points <= 0) return { ok: false, error: 'Extract at least 1 lunar core before banking.' };
        const saved = record('mars_rover_crew', points, 'Lunar Rover Crew');
        soundEngine.playGameCue('lander-finish');
        return { ok: true, is_correct: true, points_delta: saved };
      }}
    />
  );
}
