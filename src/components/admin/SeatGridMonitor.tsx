import React, { useState } from 'react';
import { Copy, RotateCcw, Users } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatSeatCode, getLivery } from '../../lib/liveries';
import type { TeamAdmin } from '../../types/game';

interface SeatGridMonitorProps {
  teams: TeamAdmin[];
  maxSeats: number;
  onRefresh: () => void;
}

export const SeatGridMonitor: React.FC<SeatGridMonitorProps> = ({
  teams,
  maxSeats,
  onRefresh,
}) => {
  const [busyTeamId, setBusyTeamId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const seatedCount = teams.filter((t) => t.status !== 'REGISTERED').length;

  const handleResetSeat = async (team: TeamAdmin) => {
    if (!supabase) return;
    setBusyTeamId(team.id);
    setNotice(null);
    try {
      const { data, error } = await supabase.rpc('rpc_admin_reset_seat', {
        p_team_id: team.id,
        p_new_seat_no: null,
      });
      if (error) throw error;
      const res = data as { ok: boolean; error?: string };
      if (!res.ok) {
        setNotice(res.error ?? 'Failed to reset seat.');
      } else {
        setNotice(`Session cleared for ${team.team_name} (${formatSeatCode(team.seat_no)}). They can rejoin using code ${team.join_code}.`);
        onRefresh();
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Seat reset failed.');
    } finally {
      setBusyTeamId(null);
    }
  };

  const handleCopyCode = async (team: TeamAdmin) => {
    try {
      await navigator.clipboard.writeText(team.join_code);
      setCopiedId(team.id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Ignore if clipboard blocked
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Users className="h-4 w-4 text-rose-600" />
            <span>20-Seat Live Starting Grid</span>
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Seats turn emerald automatically as students enter their 6-digit code on lab PCs.
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs font-bold tabular-nums">
          <span className="text-emerald-700">{seatedCount} Seated / Racing</span>
          <span aria-hidden="true">·</span>
          <span className="text-amber-700">{teams.length - seatedCount} Awaiting Login</span>
          <span aria-hidden="true">·</span>
          <span className="text-slate-500">{maxSeats - teams.length} Open</span>
        </div>
      </div>

      {notice && (
        <p className="mt-3 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-semibold text-sky-900">
          {notice}
        </p>
      )}

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
        {Array.from({ length: maxSeats }, (_, idx) => {
          const seatNo = idx + 1;
          const team = teams.find((t) => t.seat_no === seatNo);
          const livery = team ? getLivery(team.livery_index) : null;
          const isActive = team && team.status !== 'REGISTERED';

          return (
            <div
              key={seatNo}
              className={`flex flex-col justify-between rounded-xl border p-3.5 transition-colors ${
                team?.status === 'FINISHED'
                  ? 'border-sky-300 bg-sky-50/70'
                  : isActive
                    ? 'border-emerald-300 bg-emerald-50/70'
                    : team
                      ? 'border-amber-200 bg-amber-50/50'
                      : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-xs font-extrabold text-slate-900">
                    {formatSeatCode(seatNo)}
                  </span>
                  <span
                    className={`font-mono text-[10px] font-bold ${
                      isActive ? 'text-emerald-700' : team ? 'text-amber-700' : 'text-slate-400'
                    }`}
                  >
                    {team ? team.status : 'OPEN'}
                  </span>
                </div>

                {team && livery ? (
                  <>
                    <div className="mt-2 flex items-center gap-1.5">
                      <span
                        className="h-3.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: livery.primary }}
                        aria-hidden="true"
                      />
                      <p className="truncate text-xs font-bold text-slate-900" title={team.team_name}>
                        {team.team_name}
                      </p>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-600">
                      <span className="font-mono font-bold tabular-nums">
                        {team.join_code.slice(0, 3)}-{team.join_code.slice(3)}
                      </span>
                      <span className="font-mono font-bold tabular-nums text-slate-900">
                        {team.score} pts
                      </span>
                    </div>
                  </>
                ) : (
                  <p className="mt-2.5 text-xs text-slate-400">Unassigned</p>
                )}
              </div>

              {team && (
                <div className="mt-3 flex items-center gap-1.5 border-t border-slate-200/70 pt-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyCode(team)}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Copy className="h-3 w-3" />
                    <span>{copiedId === team.id ? 'Copied' : 'Code'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyTeamId === team.id}
                    onClick={() => void handleResetSeat(team)}
                    title="Clear PC lock so team can log in on another PC"
                    className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-45 whitespace-nowrap"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
