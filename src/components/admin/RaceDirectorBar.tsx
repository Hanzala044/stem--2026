import React, { useEffect, useState } from 'react';
import {
  Download,
  Flag,
  Loader2,
  Megaphone,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Star,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatSeatCode } from '../../lib/liveries';
import { useServerClock } from '../../lib/clockSync';
import type { Batch, TeamAdmin } from '../../types/game';

interface RaceDirectorBarProps {
  batch: Batch | null;
  teams: TeamAdmin[];
  serverNow: string | null;
  onRefresh: () => void;
}

export const RaceDirectorBar: React.FC<RaceDirectorBarProps> = ({
  batch,
  teams,
  serverNow,
  onRefresh,
}) => {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [durationMinutes, setDurationMinutes] = useState(35);

  useEffect(() => {
    if (!batch) return;
    setDurationMinutes(Math.max(10, Math.min(120, Math.round(batch.duration_sec / 60))));
  }, [batch?.id, batch?.duration_sec]);

  // Steward score ruling controls
  const [adjustTeamId, setAdjustTeamId] = useState<string>('');
  const [adjustDelta, setAdjustDelta] = useState<number>(25);
  const [adjustReason, setAdjustReason] = useState('');

  const clock = useServerClock(serverNow, batch?.ends_at, batch?.status, batch?.paused_at);
  const seatedCount = teams.filter((t) => t.status !== 'REGISTERED').length;

  const invokeBatchAction = async (action: string, meta: Record<string, unknown> = {}) => {
    if (!supabase || !batch) return;
    setBusyAction(action);
    setStatusMsg(null);
    try {
      const { data, error } = await supabase.rpc('rpc_admin_batch_action', {
        p_batch_id: batch.id,
        p_action: action,
        p_meta: meta,
      });
      if (error) throw error;
      const res = data as { ok: boolean; error?: string; batch?: Batch };
      if (!res.ok) {
        setStatusMsg(res.error ?? `Action ${action} failed.`);
        return;
      }

      // When START_COUNTDOWN is triggered, automatically flip to RUNNING after 5 seconds
      if (action === 'START_COUNTDOWN') {
        setStatusMsg('5 Red Lights sequence live across Projector and all seated PCs!');
        window.setTimeout(() => {
          if (!supabase) return;
          void supabase
            .rpc('rpc_admin_batch_action', {
              p_batch_id: batch.id,
              p_action: 'START_RUNNING',
              p_meta: { countdown_started_at: res.batch?.starts_at },
            })
            .then(() => onRefresh());
        }, 5100);
      } else {
        setStatusMsg(`Executed ${action.replace('_', ' ')} successfully.`);
      }
      onRefresh();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Batch action failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!announcement.trim()) return;
    await invokeBatchAction('ANNOUNCE', { message: announcement.trim() });
    setAnnouncement('');
  };

  const handleSetDuration = async (e: React.FormEvent) => {
    e.preventDefault();
    const safeMinutes = Math.max(10, Math.min(120, Math.round(durationMinutes || 35)));
    await invokeBatchAction('SET_DURATION', { duration_minutes: safeMinutes });
  };

  const handleAdjustScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !adjustTeamId || !adjustDelta) return;
    setBusyAction('ADJUST');
    setStatusMsg(null);
    try {
      const { data, error } = await supabase.rpc('rpc_admin_adjust_score', {
        p_team_id: adjustTeamId,
        p_delta: adjustDelta,
        p_reason: adjustReason.trim() || 'Race Director steward ruling',
      });
      if (error) throw error;
      const res = data as { ok: boolean; error?: string; batch?: Batch };
      if (!res.ok) {
        setStatusMsg(res.error ?? 'Score adjustment failed.');
      } else {
        setStatusMsg('Audited steward score adjustment logged to race feed.');
        setAdjustReason('');
        onRefresh();
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Score adjustment failed.');
    } finally {
      setBusyAction(null);
    }
  };

  // Export Results CSV — strictly strips private phone numbers!
  const handleExportCsv = () => {
    if (!batch) return;
    const sorted = [...teams].sort(
      (a, b) =>
        b.score - a.score ||
        a.breakdowns - b.breakdowns ||
        (a.finished_at ?? '9999').localeCompare(b.finished_at ?? '9999')
    );

    const headers = [
      'Rank',
      'Seat',
      'Team Name',
      'Player 1',
      'Player 2',
      'College',
      'Status',
      'Vault',
      'Score',
      'Breakdowns',
      'Finished At',
    ];

    const escapeCsv = (val: string | number | null | undefined) => {
      const s = String(val ?? '');
      return `"${s.replace(/"/g, '""')}"`;
    };

    const rows = sorted.map((t, idx) =>
      [
        idx + 1,
        formatSeatCode(t.seat_no),
        t.team_name,
        t.player1_name,
        t.player2_name ?? '',
        t.college_name ?? '',
        t.status,
        t.current_vault > 3 ? 'FINISHED' : `Vault ${t.current_vault}`,
        t.score,
        t.breakdowns,
        t.finished_at ?? '',
      ]
        .map(escapeCsv)
        .join(',')
    );

    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `code-heist-${batch.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-results.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!batch) return null;

  const isRunning = batch.status === 'RUNNING';
  const isCountdown = batch.status === 'COUNTDOWN';
  const isPaused = batch.status === 'PAUSED';
  const canStart = batch.status === 'LOBBY' || batch.status === 'DRAFT';

  const rankedTeams = [...teams].sort(
    (a, b) => b.score - a.score || a.breakdowns - b.breakdowns || a.seat_no - b.seat_no
  );

  return (
    <div className="space-y-6">
      {/* Race Director Master Control Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Race Director Controls</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Batch Status: <span className="font-mono font-bold text-slate-900">{batch.status}</span>
              {' · '}
              Clock:{' '}
              <span className="font-mono font-bold tabular-nums text-rose-600">
                {batch.ends_at ? clock.formatted : `${Math.floor(batch.duration_sec / 60)}:00`}
              </span>
              {!canStart && !isCountdown && (
                <>
                  {' · '}
                  <span className="font-semibold text-slate-400">Duration locked</span>
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {canStart && (
              <>
                <button
                  type="button"
                  disabled={busyAction !== null || teams.length === 0}
                  onClick={() => void invokeBatchAction('START_COUNTDOWN')}
                  className="inline-flex h-11 items-center gap-2 rounded-lg bg-emerald-600 px-5 text-sm font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-45 whitespace-nowrap"
                >
                  {busyAction === 'START_COUNTDOWN' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                  <span>START RACE (LIGHTS OUT)</span>
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null || teams.length === 0}
                  onClick={() => void invokeBatchAction('START_RUNNING')}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-4 text-xs font-bold text-emerald-900 hover:bg-emerald-100 disabled:opacity-45 whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Start Immediately</span>
                </button>
              </>
            )}

            {isCountdown && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void invokeBatchAction('START_RUNNING')}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Start Race Now</span>
              </button>
            )}

            {(isRunning || isCountdown) && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void invokeBatchAction('PAUSE')}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 text-xs font-bold text-amber-900 hover:bg-amber-100 whitespace-nowrap"
              >
                <Pause className="h-3.5 w-3.5" />
                <span>Pause Game</span>
              </button>
            )}

            {isPaused && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void invokeBatchAction('RESUME')}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Start / Resume Game</span>
              </button>
            )}

            {(isRunning || isPaused) && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void invokeBatchAction('TRIGGER_STAR_LAP')}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-amber-400 bg-amber-400/20 px-4 text-xs font-bold text-amber-900 hover:bg-amber-400/30 whitespace-nowrap"
              >
                <Star className="h-3.5 w-3.5 text-amber-600" />
                <span>Trigger Star Lap (3m)</span>
              </button>
            )}

            {batch.status !== 'FINISHED' && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void invokeBatchAction('FINALIZE')}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-4 text-xs font-bold text-rose-800 hover:bg-rose-100 whitespace-nowrap"
              >
                <Flag className="h-3.5 w-3.5" />
                <span>End &amp; Finalize Batch</span>
              </button>
            )}

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => setConfirmReset((prev) => !prev)}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Game</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={teams.length === 0}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {(canStart || isCountdown) && (
          <form
            onSubmit={handleSetDuration}
            className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3"
          >
            <div>
              <label htmlFor="race-duration" className="block text-xs font-bold text-slate-700">
                Race Duration (minutes)
              </label>
              <input
                id="race-duration"
                type="number"
                min={10}
                max={120}
                step={1}
                required
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="mt-1 w-24 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-center font-mono text-sm font-bold tabular-nums focus:border-rose-600 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={busyAction !== null}
              className="inline-flex h-9 items-center rounded-lg bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-45 whitespace-nowrap"
            >
              {busyAction === 'SET_DURATION' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                'Set Duration'
              )}
            </button>
            <p className="pb-1 text-[11px] font-medium text-slate-500">
              Default 35 min. Locked once the race starts.
            </p>
          </form>
        )}

        {confirmReset && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/70 px-4 py-3">
            <p className="text-xs font-semibold text-rose-900">
              Reset <span className="font-bold">{batch.label}</span> back to LOBBY? All scores, progress, timers, and race events will be cleared.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => {
                  setConfirmReset(false);
                  void invokeBatchAction('RESET_BATCH', { wipe_teams: false });
                }}
                className="inline-flex h-8 items-center rounded-lg bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-45 whitespace-nowrap"
              >
                Reset (Keep Teams)
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => {
                  setConfirmReset(false);
                  void invokeBatchAction('RESET_BATCH', { wipe_teams: true });
                }}
                className="inline-flex h-8 items-center rounded-lg bg-rose-600 px-3 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-45 whitespace-nowrap"
              >
                Reset &amp; Wipe Teams
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => setConfirmReset(false)}
                className="inline-flex h-8 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {canStart && seatedCount === 0 && teams.length > 0 && (
          <p className="mt-3 text-xs font-semibold text-amber-700">
            Heads up: {teams.length} team(s) registered, 0 seated yet — students can also join mid-race if needed.
          </p>
        )}

        {/* Custom Projector Announcement Bar */}
        <form onSubmit={handleSendAnnouncement} className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          <input
            type="text"
            value={announcement}
            onChange={(e) => setAnnouncement(e.target.value)}
            placeholder="Broadcast custom announcement banner to Projector & all 20 PCs..."
            className="min-w-[240px] flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-rose-600 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!announcement.trim() || busyAction !== null}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-45 whitespace-nowrap"
          >
            <Megaphone className="h-3.5 w-3.5" />
            <span>Send Banner</span>
          </button>
        </form>

        {statusMsg && (
          <p className="mt-3 text-xs font-semibold text-sky-800">{statusMsg}</p>
        )}
      </section>

      {/* Live 20-Team Telemetry Table + Audited Score Adjustment */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-base font-bold text-slate-900">Live Telemetry &amp; Standings</h2>
          <span className="text-xs text-slate-500">
            CSV export automatically omits private student contact numbers.
          </span>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 pr-3 font-bold">Rank</th>
                <th className="py-2.5 pr-3 font-bold">Seat</th>
                <th className="py-2.5 pr-3 font-bold">Team</th>
                <th className="py-2.5 pr-3 font-bold">Vault / Stage</th>
                <th className="py-2.5 pr-3 font-bold text-right">Score</th>
                <th className="py-2.5 pr-3 font-bold text-right">Breakdowns</th>
                <th className="py-2.5 pr-3 font-bold">Status / FX</th>
                <th className="py-2.5 font-bold text-right">Heartbeat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rankedTeams.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-slate-400">
                    No teams checked into this batch yet.
                  </td>
                </tr>
              ) : (
                rankedTeams.map((t, idx) => {
                  const isFrozen = Boolean(t.frozen_until && clock.secondsUntil(t.frozen_until) > 0);
                  const isShielded = t.current_vault < t.shield_until_vault;
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-3 font-mono font-extrabold tabular-nums text-slate-700">
                        P{idx + 1}
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-bold tabular-nums text-slate-900">
                        {formatSeatCode(t.seat_no)}
                      </td>
                      <td className="py-2.5 pr-3">
                        <p className="font-bold text-slate-900">{t.team_name}</p>
                        <p className="text-[11px] text-slate-500">
                          {t.player1_name}
                          {t.player2_name ? ` & ${t.player2_name}` : ''}
                        </p>
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-semibold tabular-nums text-slate-700">
                        {t.current_vault > 3 ? 'CASTLE DONE' : `V${t.current_vault} · S${t.current_stage + 1}`}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono text-sm font-extrabold tabular-nums text-slate-900">
                        {t.score}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-rose-700">
                        {t.breakdowns}
                      </td>
                      <td className="py-2.5 pr-3 text-[11px] font-semibold text-slate-600">
                        <span>{t.status}</span>
                        {isShielded && <span className="ml-1.5 text-sky-700">· Shield</span>}
                        {t.nitro_active && <span className="ml-1.5 text-amber-700">· Nitro</span>}
                        {isFrozen && <span className="ml-1.5 text-rose-700">· Frozen</span>}
                      </td>
                      <td className="py-2.5 text-right font-mono text-[11px] tabular-nums text-slate-500">
                        {t.last_seen
                          ? new Date(t.last_seen).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })
                          : '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Audited Steward Score Adjustment */}
        {teams.length > 0 && (
          <form
            onSubmit={handleAdjustScore}
            className="mt-6 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-5"
          >
            <div className="min-w-[180px] flex-1">
              <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <SlidersHorizontal className="h-3.5 w-3.5 text-slate-500" />
                <span>Audited Steward Score Ruling</span>
              </label>
              <select
                value={adjustTeamId}
                onChange={(e) => setAdjustTeamId(e.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
              >
                <option value="">Select team...</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {formatSeatCode(t.seat_no)} — {t.team_name} ({t.score} pts)
                  </option>
                ))}
              </select>
            </div>
            <div className="w-28">
              <label className="block text-xs font-bold text-slate-700">Points (+/-)</label>
              <input
                type="number"
                value={adjustDelta}
                onChange={(e) => setAdjustDelta(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs font-bold tabular-nums"
              />
            </div>
            <div className="min-w-[200px] flex-1">
              <label className="block text-xs font-bold text-slate-700">Reason</label>
              <input
                type="text"
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                placeholder="e.g. PC hardware swap compensation"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={!adjustTeamId || busyAction !== null}
              className="inline-flex h-9 items-center rounded-lg bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-45 whitespace-nowrap"
            >
              Apply Ruling
            </button>
          </form>
        )}
      </section>
    </div>
  );
};
