import React from 'react';
import { LogOut } from 'lucide-react';
import { CodeHeistLogo } from '../shared/CodeHeistLogo';
import { F1CarSvg } from '../shared/F1CarSvg';
import { formatSeatCode, getLivery } from '../../lib/liveries';
import type { Batch, TeamPublic } from '../../types/game';

interface WaitingLobbyProps {
  batch: Batch;
  team: TeamPublic;
  seatedCount: number;
  maxSeats: number;
  onSwitchSeat: () => void;
}

export const WaitingLobby: React.FC<WaitingLobbyProps> = ({
  batch,
  team,
  seatedCount,
  maxSeats,
  onSwitchSeat,
}) => {
  const livery = getLivery(team.livery_index);

  return (
    <main className="min-h-dvh bg-[#11161d] text-slate-100">
      <div className="f1-kerb-stripe h-2" aria-hidden="true" />
      <div className="mx-auto max-w-6xl px-6 py-6 sm:px-8">
        <header className="flex flex-wrap items-center justify-between gap-4 pb-6">
          <CodeHeistLogo size="sm" darkBg />
          <button
            type="button"
            onClick={onSwitchSeat}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/15 px-4 text-sm text-slate-200 hover:bg-white/10"
          >
            <LogOut size={16} aria-hidden="true" />
            Switch seat
          </button>
        </header>

        <section className="grid items-center gap-8 rounded-2xl border border-white/10 bg-[#1b222c] p-6 sm:p-8 md:grid-cols-2" aria-labelledby="grid-title">
          <div>
            <p className="font-mono text-sm text-amber-300">{formatSeatCode(team.seat_no)} · {batch.label}</p>
            <h1 id="grid-title" className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">{team.team_name}</h1>
            <p className="mt-3 text-slate-300">
              {team.player1_name}{team.player2_name ? ` & ${team.player2_name}` : ''}
            </p>
            <p className="mt-6 border-l-2 border-amber-400 pl-4 text-sm leading-6 text-slate-200" role="status">
              <strong className="block text-white">Waiting for the green flag</strong>
              {seatedCount} of {maxSeats} seats ready. The Race Director starts the first round for everyone.
            </p>
          </div>

          <figure className="grid min-h-52 content-center justify-items-center gap-6 rounded-xl border border-white/10 bg-[#11161d] px-4 py-6">
            <F1CarSvg liveryIndex={team.livery_index} width={248} />
            <figcaption className="font-mono text-xs text-slate-300">{livery.name} · {livery.noseSymbol}</figcaption>
          </figure>
        </section>

        <dl className="mt-6 grid gap-3 sm:grid-cols-3">
          {[
            ['Easy', '5 games and the vault key'],
            ['Medium', 'Slop Shift and Apex Formula GP'],
            ['Hard', 'Bomb Pass Arena'],
          ].map(([label, detail]) => (
            <div className="rounded-lg border border-white/10 px-4 py-3" key={label}>
              <dt className="text-sm font-semibold">{label}</dt>
              <dd className="mt-1 text-sm text-slate-300">{detail}</dd>
            </div>
          ))}
        </dl>
      </div>
    </main>
  );
};
