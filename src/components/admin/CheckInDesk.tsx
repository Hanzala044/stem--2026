import React, { useState } from 'react';
import {
  Check,
  Copy,
  Loader2,
  Plus,
  Printer,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatSeatCode, getLivery } from '../../lib/liveries';
import type { Batch, TeamAdmin } from '../../types/game';

interface CheckInDeskProps {
  batches: Batch[];
  activeBatch: Batch | null;
  onSelectBatch: (batchId: string) => void;
  onBatchCreated: (batch: Batch) => void;
  onTeamRegistered: () => void;
  teamCount: number;
}

export const CheckInDesk: React.FC<CheckInDeskProps> = ({
  batches,
  activeBatch,
  onSelectBatch,
  onBatchCreated,
  onTeamRegistered,
  teamCount,
}) => {
  // Create Batch form
  const [newBatchLabel, setNewBatchLabel] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(35);
  const [creatingBatch, setCreatingBatch] = useState(false);

  // Team Check-In form
  const [teamName, setTeamName] = useState('');
  const [player1, setPlayer1] = useState('');
  const [player2, setPlayer2] = useState('');
  const [college, setCollege] = useState('');
  const [phone, setPhone] = useState('');
  const [paymentAmount, setPaymentAmount] = useState<number>(30);
  const [registering, setRegistering] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const [lastIssuedTeam, setLastIssuedTeam] = useState<TeamAdmin | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !newBatchLabel.trim()) return;
    setCreatingBatch(true);
    setFeedback(null);
    const safeDurationMinutes = Math.max(10, Math.min(120, Math.round(durationMinutes || 35)));
    try {
      const { data, error } = await supabase
        .from('batches')
        .insert({
          label: newBatchLabel.trim(),
          status: 'LOBBY',
          max_seats: 20,
          duration_sec: safeDurationMinutes * 60,
        })
        .select('*')
        .single();

      if (error) throw error;
      const created = data as Batch;
      setNewBatchLabel('');
      onBatchCreated(created);
      setFeedback({ type: 'ok', text: `Created batch "${created.label}" in LOBBY status (${safeDurationMinutes} min).` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to create batch.',
      });
    } finally {
      setCreatingBatch(false);
    }
  };

  const handleRegisterTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !activeBatch) return;
    setRegistering(true);
    setFeedback(null);
    try {
      const { data, error } = await supabase.rpc('rpc_admin_register_team', {
        p_batch_id: activeBatch.id,
        p_team_name: teamName.trim(),
        p_player1_name: player1.trim(),
        p_player2_name: player2.trim() || null,
        p_college_name: college.trim() || null,
        p_phone_number: phone.trim(),
        p_payment_amount: paymentAmount,
      });

      if (error) throw error;
      const res = data as { ok: boolean; error?: string; team?: TeamAdmin };
      if (!res.ok || !res.team) {
        setFeedback({ type: 'err', text: res.error ?? 'Could not check in team.' });
        return;
      }

      setLastIssuedTeam(res.team);
      setTeamName('');
      setPlayer1('');
      setPlayer2('');
      setPhone('');
      setFeedback({
        type: 'ok',
        text: `Assigned ${res.team.team_name} to ${formatSeatCode(res.team.seat_no)} with code ${res.team.join_code}.`,
      });
      onTeamRegistered();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Check-in failed.',
      });
    } finally {
      setRegistering(false);
    }
  };

  const handleSeedDemoTeams = async () => {
    if (!supabase || !activeBatch) return;
    setSeeding(true);
    setFeedback(null);
    try {
      const remaining = Math.max(0, activeBatch.max_seats - teamCount);
      if (remaining === 0) {
        setFeedback({ type: 'err', text: 'All 20 seats in this batch are already assigned.' });
        return;
      }
      const { data, error } = await supabase.rpc('rpc_admin_seed_demo_teams', {
        p_batch_id: activeBatch.id,
        p_count: remaining,
      });
      if (error) throw error;
      const res = data as { ok: boolean; created?: number; error?: string };
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error ?? 'Failed to seed demo teams.' });
        return;
      }
      setFeedback({
        type: 'ok',
        text: `Seeded ${res.created ?? 0} demo teams with unique 6-digit codes and randomized puzzles.`,
      });
      onTeamRegistered();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Demo seeder failed.',
      });
    } finally {
      setSeeding(false);
    }
  };

  const handleCopySlip = async (team: TeamAdmin) => {
    const formatted = `${team.join_code.slice(0, 3)}-${team.join_code.slice(3)}`;
    const text = `CODE HEIST SEAT SLIP\nTeam: ${team.team_name}\nSeat: ${formatSeatCode(team.seat_no)}\nCode: ${formatted}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard blocked in iframe; user can copy directly from code display
    }
  };

  return (
    <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Batch Selector & Creator */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">
        <h2 className="text-base font-bold text-slate-900">1. Active Batch</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Select an existing DS Lab batch or open a fresh 20-seat Lobby.
        </p>

        <div className="mt-4">
          <label htmlFor="batch-select" className="block text-xs font-bold text-slate-700">
            Current Batch
          </label>
          <select
            id="batch-select"
            value={activeBatch?.id ?? ''}
            onChange={(e) => onSelectBatch(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-rose-600 focus:outline-none"
          >
            {batches.length === 0 && <option value="">No batches created yet</option>}
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label} ({b.status})
              </option>
            ))}
          </select>
        </div>

        <form onSubmit={handleCreateBatch} className="mt-5 space-y-3 border-t border-slate-100 pt-5">
          <label htmlFor="new-batch-label" className="block text-xs font-bold text-slate-700">
            Create New Batch
          </label>
          <div className="flex gap-2">
            <input
              id="new-batch-label"
              type="text"
              required
              value={newBatchLabel}
              onChange={(e) => setNewBatchLabel(e.target.value)}
              placeholder="e.g. Batch 1 — 10:00 AM"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-rose-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={creatingBatch}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {creatingBatch ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              <span>Create</span>
            </button>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="new-batch-duration" className="text-xs font-semibold text-slate-600">
              Race duration
            </label>
            <input
              id="new-batch-duration"
              type="number"
              min={10}
              max={120}
              step={1}
              required
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
              className="w-20 rounded-lg border border-slate-300 px-2 py-1.5 text-center font-mono text-sm font-bold tabular-nums focus:border-rose-600 focus:outline-none"
            />
            <span className="text-xs text-slate-500">minutes (10–120)</span>
          </div>
          <p className="text-[11px] text-slate-500">
            A live race runs for {Math.max(10, Math.min(120, Math.round(durationMinutes || 35)))} minutes, plus check-in and the podium.
          </p>
        </form>

        {/* 1-Click Rehearsal Demo Seeder */}
        {activeBatch && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={seeding || teamCount >= activeBatch.max_seats}
              onClick={() => void handleSeedDemoTeams()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
            >
              {seeding ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4 text-amber-600" />
              )}
              <span>Seed Remaining Demo Teams ({20 - teamCount} Open Seats)</span>
            </button>
          </div>
        )}
      </div>

      {/* Desk Check-In Form & 6-Digit Seat Code Issuer */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">2. Desk Check-In &amp; Code Generator</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Atomically allocates the next open PC, unique F1 livery, 6-digit join code, and randomized puzzles.
            </p>
          </div>
          <span className="font-mono text-xs font-bold tabular-nums text-slate-500">
            {teamCount} / {activeBatch?.max_seats ?? 20} Assigned
          </span>
        </div>

        <form onSubmit={handleRegisterTeam} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-bold text-slate-700">Team Name *</label>
            <input
              type="text"
              required
              disabled={!activeBatch}
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              placeholder="Apex Compilers"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-rose-600 focus:outline-none disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700">College / School</label>
            <input
              type="text"
              disabled={!activeBatch}
              value={college}
              onChange={(e) => setCollege(e.target.value)}
              placeholder="AITM / II PUC"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-rose-600 focus:outline-none disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700">Player 1 (Driver) *</label>
            <input
              type="text"
              required
              disabled={!activeBatch}
              value={player1}
              onChange={(e) => setPlayer1(e.target.value)}
              placeholder="Full name"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-rose-600 focus:outline-none disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700">Player 2 (Spotter, optional)</label>
            <input
              type="text"
              disabled={!activeBatch}
              value={player2}
              onChange={(e) => setPlayer2(e.target.value)}
              placeholder="Optional teammate"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-rose-600 focus:outline-none disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700">Contact Phone (Admin-Only) *</label>
            <input
              type="tel"
              required
              disabled={!activeBatch}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="10-digit mobile"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-rose-600 focus:outline-none disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700">Entry Fee Paid (₹)</label>
            <div className="mt-1 flex items-center gap-2">
              {[20, 30].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setPaymentAmount(amt)}
                  className={`flex-1 rounded-lg border py-2 font-mono text-sm font-bold transition-colors ${
                    paymentAmount === amt
                      ? 'border-rose-600 bg-rose-50 text-rose-700'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  ₹{amt}
                </button>
              ))}
            </div>
          </div>

          <div className="sm:col-span-2 pt-1">
            <button
              type="submit"
              disabled={!activeBatch || registering || teamCount >= (activeBatch?.max_seats ?? 20)}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-rose-600 px-5 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-45 whitespace-nowrap"
            >
              {registering ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
              <span>Check In Team &amp; Issue 6-Digit Seat Code</span>
            </button>
          </div>
        </form>

        {feedback && (
          <p
            className={`mt-3 text-xs font-semibold ${
              feedback.type === 'ok' ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {feedback.text}
          </p>
        )}

        {/* Latest Issued Seat Slip */}
        {lastIssuedTeam && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-300 bg-emerald-50/70 px-4 py-3.5">
            <div>
              <p className="text-xs font-bold text-emerald-800">
                Seat Issued · {formatSeatCode(lastIssuedTeam.seat_no)} ·{' '}
                {getLivery(lastIssuedTeam.livery_index).noseSymbol} {lastIssuedTeam.team_name}
              </p>
              <p className="mt-0.5 font-mono text-2xl font-black tracking-widest tabular-nums text-slate-900">
                {lastIssuedTeam.join_code.slice(0, 3)}-{lastIssuedTeam.join_code.slice(3)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopySlip(lastIssuedTeam)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedCode ? 'Copied' : 'Copy Slip'}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
