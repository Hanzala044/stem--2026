import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatSeatCode } from '../../lib/liveries';
import type { Batch, TeamAdmin, TeamRegistration } from '../../types/game';

interface PendingRegistrationsProps {
  activeBatch: Batch | null;
  onApproved: () => void;
}

export const PendingRegistrations: React.FC<PendingRegistrationsProps> = ({
  activeBatch,
  onApproved,
}) => {
  const [registrations, setRegistrations] = useState<TeamRegistration[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [paymentAmount, setPaymentAmount] = useState<number>(30);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadRegistrations = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('team_registrations')
        .select('*')
        .neq('status', 'REJECTED')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setRegistrations((data as TeamRegistration[]) ?? []);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to load registrations (run migration 004).',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRegistrations();
  }, [loadRegistrations]);

  const handleApprove = async (reg: TeamRegistration) => {
    if (!supabase || !activeBatch) {
      setNotice({ type: 'err', text: 'Select or create an Active Batch first before approving.' });
      return;
    }
    setBusyId(reg.id);
    setNotice(null);
    try {
      const { data, error } = await supabase.rpc('rpc_admin_approve_registration', {
        p_registration_id: reg.id,
        p_batch_id: activeBatch.id,
        p_payment_amount: paymentAmount,
      });
      if (error) throw error;
      const res = data as { ok: boolean; error?: string; team?: TeamAdmin };
      if (!res.ok || !res.team) {
        setNotice({ type: 'err', text: res.error ?? 'Could not approve registration.' });
        return;
      }

      setNotice({
        type: 'ok',
        text: `Approved ${reg.team_name} -> ${formatSeatCode(res.team.seat_no)} (Code: ${res.team.join_code}). Team can now view their code via email login.`,
      });
      await loadRegistrations();
      onApproved();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Approval failed.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (reg: TeamRegistration) => {
    if (!supabase) return;
    setBusyId(reg.id);
    setNotice(null);
    try {
      const { data, error } = await supabase.rpc('rpc_admin_reject_registration', {
        p_registration_id: reg.id,
      });
      if (error) throw error;
      const res = data as { ok: boolean; error?: string };
      if (!res.ok) {
        setNotice({ type: 'err', text: res.error ?? 'Could not reject registration.' });
        return;
      }
      setNotice({ type: 'ok', text: `Rejected registration for ${reg.team_name}.` });
      await loadRegistrations();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Rejection failed.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const pendingCount = registrations.filter((r) => r.status === 'PENDING').length;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <ShieldCheck className="h-4 w-4 text-rose-600" />
            <span>Self-Service Registrations &amp; Payment Approvals</span>
            {pendingCount > 0 && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                {pendingCount} Pending
              </span>
            )}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Verify payment using the team&apos;s encrypted reference (<code className="font-mono">CH-...</code>), then approve to assign a seat in{' '}
            <span className="font-semibold text-slate-800">{activeBatch ? activeBatch.label : 'active batch'}</span> and unlock their 6-digit code.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <label htmlFor="reg-fee" className="text-xs font-bold text-slate-600">
              Fee (₹):
            </label>
            <input
              id="reg-fee"
              type="number"
              min={0}
              value={paymentAmount}
              onChange={(e) => setPaymentAmount(Number(e.target.value))}
              className="w-16 rounded-lg border border-slate-300 px-2 py-1.5 font-mono text-xs font-bold text-slate-900"
            />
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadRegistrations()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`mt-4 rounded-lg border px-3.5 py-2.5 text-xs font-semibold ${
            notice.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500">
              <th className="py-2.5 pr-3 font-bold">Encrypted Ref</th>
              <th className="py-2.5 pr-3 font-bold">Team / College</th>
              <th className="py-2.5 pr-3 font-bold">Players</th>
              <th className="py-2.5 pr-3 font-bold">Email / Phone</th>
              <th className="py-2.5 pr-3 font-bold">Status</th>
              <th className="py-2.5 font-bold text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {registrations.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-6 text-center text-slate-400">
                  {loading ? 'Loading registrations...' : 'No online registrations yet.'}
                </td>
              </tr>
            ) : (
              registrations.map((reg) => {
                const isPending = reg.status === 'PENDING';
                return (
                  <tr key={reg.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                      {reg.encrypted_ref}
                    </td>
                    <td className="py-2.5 pr-3">
                      <p className="font-bold text-slate-900">{reg.team_name}</p>
                      <p className="text-[11px] text-slate-500">{reg.college_name}</p>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700">
                      {reg.player1_name}
                      {reg.player2_name ? ` & ${reg.player2_name}` : ''}
                    </td>
                    <td className="py-2.5 pr-3">
                      <p className="font-medium text-slate-800">{reg.email}</p>
                      <p className="font-mono text-[11px] text-slate-500">{reg.phone_number}</p>
                    </td>
                    <td className="py-2.5 pr-3">
                      {isPending ? (
                        <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                          PENDING PAYMENT
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
                          <span>PAID &amp; APPROVED</span>
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      {isPending ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyId !== null || !activeBatch}
                            onClick={() => void handleApprove(reg)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-45"
                          >
                            {busyId === reg.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <CheckCircle2 className="h-3 w-3" />
                            )}
                            <span>Approve &amp; Mark Paid</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyId !== null}
                            onClick={() => void handleReject(reg)}
                            title="Reject registration"
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-45"
                          >
                            <XCircle className="h-3 w-3" />
                            <span>Reject</span>
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] font-semibold text-slate-400">Code Unlocked</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
