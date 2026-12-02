import React from 'react';
import { Flame, LogOut, Shield, Zap } from 'lucide-react';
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
    <main className="min-h-screen w-full gp-sky-backdrop flex flex-col">
      <div className="f1-kerb-stripe h-3 w-full shrink-0" aria-hidden="true" />

      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-6 px-6 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <CodeHeistLogo size="sm" />
          <div className="flex items-center gap-4 text-sm font-semibold text-slate-800">
            <span>{batch.label}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono font-extrabold tabular-nums text-emerald-700">
              {seatedCount} / {maxSeats} SEATS READY
            </span>
            <button
              type="button"
              onClick={onSwitchSeat}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Switch Seat</span>
            </button>
          </div>
        </div>

        <section className="rounded-2xl border-2 border-slate-900/15 bg-white p-8 shadow-xl">
          <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-12">
            <div className="md:col-span-7">
              <div className="flex flex-wrap items-center gap-2.5 text-sm font-bold text-slate-500">
                <span className="font-mono text-rose-600">{formatSeatCode(team.seat_no)}</span>
                <span aria-hidden="true">·</span>
                <span>{livery.name}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-slate-900">Emblem {livery.noseSymbol}</span>
              </div>

              <h1
                className="mt-2 font-display text-5xl font-black italic tracking-tight text-slate-900 sm:text-6xl"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {team.team_name}
              </h1>

              <p className="mt-2 text-sm text-slate-600">
                Drivers: <span className="font-bold text-slate-900">{team.player1_name}</span>
                {team.player2_name ? ` & ${team.player2_name}` : ''}
                {team.college_name ? ` · ${team.college_name}` : ''}
              </p>

              <div className="mt-6 rounded-xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm font-bold text-amber-950">
                WAITING FOR RACE DIRECTOR TO START... Keep eyes on the Projector for the 5 Red Lights!
              </div>
            </div>

            <div className="flex flex-col items-center justify-center rounded-xl bg-slate-900 p-7 md:col-span-5">
              <div className="animate-car-idle">
                <F1CarSvg liveryIndex={team.livery_index} width={228} />
              </div>
              <span className="mt-4 font-mono text-xs font-bold tracking-wider text-slate-300">
                GRID POSITION #{team.seat_no} · NOSE {livery.noseSymbol}
              </span>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-5 border-t border-slate-200 pt-6 sm:grid-cols-3">
            <div className="flex items-start gap-3">
              <Zap className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">3 Vaults to the Castle</h2>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  Race through Vault 1 Easy (250 pts), Vault 2 Medium (350 pts), and Vault 3 Castle Hard (400 pts) plus Speed Bonus.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Shield className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">Glitch Cards &amp; Shields</h2>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  First to unlock Vault 1 or 2 earns a Glitch Card + Shield. Land 4 correct in a row for a ? Item Box!
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Flame className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">10-Second Breakdown</h2>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  Wrong answers trigger a Piranha ambush and lock inputs for 10 seconds. Precision beats guessing!
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>

      <div className="f1-kerb-stripe h-3 w-full shrink-0" aria-hidden="true" />
    </main>
  );
};
