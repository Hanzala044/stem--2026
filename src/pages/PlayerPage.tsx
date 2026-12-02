import React, { useCallback, useEffect, useState } from 'react';
import { Shield, Flame, Zap, LogOut } from 'lucide-react';
import { CodeEntryScreen } from '../components/player/CodeEntryScreen';
import { F1CarSvg } from '../components/shared/F1CarSvg';
import { CodeHeistLogo } from '../components/shared/CodeHeistLogo';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { formatSeatCode, getLivery } from '../lib/liveries';
import { soundEngine } from '../lib/soundEngine';
import type {
  Batch,
  JoinSeatResponse,
  PlayerStateResponse,
  TeamPublic,
} from '../types/game';

const SESSION_STORAGE_KEY = 'code_heist_session_token';

export const PlayerPage: React.FC = () => {
  const [sessionToken, setSessionToken] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(SESSION_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [team, setTeam] = useState<TeamPublic | null>(null);
  const [batch, setBatch] = useState<Batch | null>(null);
  const [seatedCount, setSeatedCount] = useState<number>(0);
  const [maxSeats, setMaxSeats] = useState<number>(20);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hydrateFromSession = useCallback(async (token: string) => {
    if (!supabase) return;
    setLoading(true);
    try {
      const { data, error: rpcError } = await supabase.rpc('rpc_get_player_state', {
        p_session_token: token,
      });
      if (rpcError) throw rpcError;
      const res = data as PlayerStateResponse;
      if (!res?.ok || !res.team || !res.batch) {
        if (res?.session_invalid) {
          window.localStorage.removeItem(SESSION_STORAGE_KEY);
          setSessionToken(null);
          setTeam(null);
          setBatch(null);
        }
        setError(res?.error ?? 'Could not restore seat session.');
        return;
      }
      setTeam(res.team);
      setBatch(res.batch);
      setSeatedCount(res.lobby?.seated_count ?? 1);
      setMaxSeats(res.lobby?.max_seats ?? res.batch.max_seats ?? 20);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach game server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (sessionToken && isSupabaseConfigured) {
      void hydrateFromSession(sessionToken);
    }
  }, [sessionToken, hydrateFromSession]);

  const handleJoinSeat = async (code: string) => {
    soundEngine.unlock();
    setError(null);

    if (!supabase || !isSupabaseConfigured) {
      setError(
        'Supabase is not connected yet. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment, then run the 3 SQL migrations.'
      );
      return;
    }

    setLoading(true);
    try {
      const { data, error: rpcError } = await supabase.rpc('rpc_join_seat', {
        p_join_code: code,
      });

      if (rpcError) {
        setError(rpcError.message);
        return;
      }

      const res = data as JoinSeatResponse;
      if (!res?.ok || !res.session_token || !res.team || !res.batch) {
        setError(res?.error ?? 'Invalid 6-digit seat code.');
        return;
      }

      soundEngine.playSeatJoined();
      window.localStorage.setItem(SESSION_STORAGE_KEY, res.session_token);
      setSessionToken(res.session_token);
      setTeam(res.team);
      setBatch(res.batch);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to validate seat code.');
    } finally {
      setLoading(false);
    }
  };

  const handleLeaveLocal = () => {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    setSessionToken(null);
    setTeam(null);
    setBatch(null);
    setError(null);
  };

  // Screen A — Locked 6-Digit Code Entry
  if (!team || !batch) {
    return (
      <CodeEntryScreen
        onJoinSeat={handleJoinSeat}
        loading={loading}
        error={error}
      />
    );
  }

  // Screen B — Starting Grid Waiting Lobby (Expanded with live Realtime + Lights Out in Phase 2)
  const livery = getLivery(team.livery_index);

  return (
    <main className="min-h-screen w-full gp-sky-backdrop flex flex-col">
      <div className="f1-kerb-stripe h-3 w-full shrink-0" aria-hidden="true" />

      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-6 px-6 py-8">
        <div className="flex items-center justify-between">
          <CodeHeistLogo size="sm" />
          <div className="flex items-center gap-4 text-sm font-semibold text-slate-700">
            <span>{batch.label}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono font-bold tabular-nums text-emerald-700">
              {seatedCount} / {maxSeats} SEATS READY
            </span>
            <button
              type="button"
              onClick={handleLeaveLocal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Switch Seat</span>
            </button>
          </div>
        </div>

        <div className="rounded-2xl border-2 border-slate-900/15 bg-white p-8 shadow-xl">
          <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-12">
            <div className="md:col-span-7">
              <div className="flex items-center gap-3 text-sm font-bold text-slate-500">
                <span className="font-mono text-rose-600">{formatSeatCode(team.seat_no)}</span>
                <span aria-hidden="true">·</span>
                <span>{livery.name}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-slate-800">{livery.noseSymbol}</span>
              </div>
              <h1
                className="mt-2 font-display text-5xl font-black italic tracking-tight text-slate-900"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {team.team_name}
              </h1>
              <p className="mt-2 text-sm text-slate-600">
                Drivers: <span className="font-semibold text-slate-900">{team.player1_name}</span>
                {team.player2_name ? ` & ${team.player2_name}` : ''}
                {team.college_name ? ` · ${team.college_name}` : ''}
              </p>

              <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm font-semibold text-amber-900">
                WAITING FOR RACE DIRECTOR TO START — Keep eyes on the Projector for the 5 Red Lights!
              </div>
            </div>

            <div className="flex flex-col items-center justify-center rounded-xl bg-slate-900 p-6 md:col-span-5">
              <div className="animate-car-idle">
                <F1CarSvg liveryIndex={team.livery_index} width={220} />
              </div>
              <span className="mt-4 font-mono text-xs font-bold tracking-wider text-slate-300">
                NOSE EMBLEM {livery.noseSymbol} · GRID POSITION #{team.seat_no}
              </span>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 border-t border-slate-200 pt-6 sm:grid-cols-3">
            <div className="flex items-start gap-3">
              <Zap className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">3 Vaults to the Castle</h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Clear Easy (250 pts), Medium (350 pts), and Hard (400 pts) plus Speed Bonus.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Shield className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">1st-Unlock Vault Bonus</h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  First team out of Vault 1 or 2 earns a Glitch Card plus a protective Shield.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Flame className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">10-Second Breakdown</h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Wrong answers lock your engine for 10 seconds — think fast, never spam-guess.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="f1-kerb-stripe h-3 w-full shrink-0" aria-hidden="true" />
    </main>
  );
};
