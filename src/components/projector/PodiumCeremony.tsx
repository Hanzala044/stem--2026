import React from 'react';
import { Crown, Trophy } from 'lucide-react';
import { F1CarSvg } from '../shared/F1CarSvg';
import { CodeHeistLogo } from '../shared/CodeHeistLogo';
import { formatSeatCode } from '../../lib/liveries';
import type { TeamPublic } from '../../types/game';

interface PodiumCeremonyProps {
  batchLabel: string;
  teams: TeamPublic[];
}

/**
 * End-of-Race Checkered Flag & Top-3 Grand Prix Podium Reveal for /projector.
 */
export const PodiumCeremony: React.FC<PodiumCeremonyProps> = ({
  batchLabel,
  teams,
}) => {
  const ranked = [...teams].sort(
    (a, b) =>
      b.score - a.score ||
      a.breakdowns - b.breakdowns ||
      (a.finished_at ?? '9999').localeCompare(b.finished_at ?? '9999')
  );

  const first = ranked[0];
  const second = ranked[1];
  const third = ranked[2];

  const renderPodiumSpot = (
    team: TeamPublic | undefined,
    rank: 1 | 2 | 3,
    heightClass: string,
    accentClass: string
  ) => {
    if (!team) return <div className="flex-1" />;
    return (
      <div className="flex flex-1 flex-col items-center justify-end">
        {rank === 1 && <Crown className="mb-2 h-10 w-10 text-amber-400 drop-shadow-lg" />}
        <div className="mb-3 animate-car-idle">
          <F1CarSvg liveryIndex={team.livery_index} width={rank === 1 ? 190 : 155} />
        </div>
        <p
          className="text-center font-display text-3xl font-black italic text-white"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {team.team_name}
        </p>
        <p className="text-xs font-semibold text-slate-300">
          {formatSeatCode(team.seat_no)} · {team.player1_name}
          {team.player2_name ? ` & ${team.player2_name}` : ''}
        </p>
        <div
          className={`mt-4 flex w-full flex-col items-center justify-center rounded-t-2xl border-t-4 px-4 ${heightClass} ${accentClass}`}
        >
          <span
            className="font-display text-5xl font-black italic"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            #{rank}
          </span>
          <span className="mt-1 font-mono text-2xl font-black tabular-nums">
            {team.score} PTS
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white">
      <div className="checkered-flag h-4 w-full shrink-0" aria-hidden="true" />

      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-between px-8 py-8">
        <div className="flex items-center justify-between">
          <CodeHeistLogo size="sm" darkBg />
          <div className="flex items-center gap-2 text-amber-300">
            <Trophy className="h-5 w-5" />
            <span className="font-mono text-sm font-extrabold tracking-widest">
              OFFICIAL PODIUM · {batchLabel.toUpperCase()}
            </span>
          </div>
        </div>

        <div className="mt-4 text-center">
          <h1
            className="font-display text-6xl font-black italic tracking-wide text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            CHECKERED FLAG — CASTLE CHAMPIONS!
          </h1>
        </div>

        {/* Classic 2nd - 1st - 3rd Grand Prix Podium */}
        <div className="mx-auto mt-6 flex w-full max-w-4xl items-end gap-6">
          {renderPodiumSpot(
            second,
            2,
            'h-36',
            'border-slate-300 bg-gradient-to-b from-slate-700 to-slate-800 text-white'
          )}
          {renderPodiumSpot(
            first,
            1,
            'h-48',
            'border-amber-300 bg-gradient-to-b from-amber-500 to-amber-700 text-slate-950'
          )}
          {renderPodiumSpot(
            third,
            3,
            'h-28',
            'border-orange-300 bg-gradient-to-b from-orange-700 to-orange-900 text-white'
          )}
        </div>
      </div>

      <div className="checkered-flag h-4 w-full shrink-0" aria-hidden="true" />
    </div>
  );
};
