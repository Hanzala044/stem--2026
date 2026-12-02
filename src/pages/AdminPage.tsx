import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Loader2,
  Lock,
  LogOut,
  MonitorPlay,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { formatSeatCode } from '../lib/liveries';
import type { Batch, TeamAdmin } from '../types/game';

export const AdminPage: React.FC = () => {
  const [session, setSession] = useState<Session | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(isSupabaseConfigured);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [batches, setBatches] = useState<Batch[]>([]);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const [teams, setTeams] = useState<TeamAdmin[]>([]);

  useEffect(() => {
    if (!supabase || !isSupabaseConfigured) {
      setCheckingAuth(false);
      return;
    }

    let mounted = true;

    void supabase.auth.getSession().then(({ data }) => {
      if (mounted) {
        setSession(data.session ?? null);
        setCheckingAuth(false);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!supabase || !session) return;
    const client = supabase;

    const loadBatches = async () => {
      const { data } = await client
        .from('batches')
        .select('*')
        .order('created_at', { ascending: false });

      const rows = (data as Batch[]) ?? [];
      setBatches(rows);
      if (rows.length > 0 && !activeBatchId) {
        setActiveBatchId(rows[0].id);
      }
    };

    void loadBatches();
  }, [session, activeBatchId]);

  useEffect(() => {
    if (!supabase || !session || !activeBatchId) {
      setTeams([]);
      return;
    }
    const client = supabase;

    const loadTeams = async () => {
      const { data } = await client
        .from('teams')
        .select('*')
        .eq('batch_id', activeBatchId)
        .order('seat_no', { ascending: true });

      setTeams((data as TeamAdmin[]) ?? []);
    };

    void loadTeams();
  }, [session, activeBatchId]);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (!supabase || !isSupabaseConfigured) {
      setAuthError('Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY before signing in.');
      return;
    }

    setAuthLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        setAuthError(error.message);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="flex items-center justify-between gap-8 border-b border-slate-200 bg-white px-6 py-4">
        <span
          className="font-display text-2xl font-black italic tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          CODE <span className="text-rose-600">HEIST</span> Race Control
        </span>

        <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-slate-600">
          <Link to="/play" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Player Kiosk
          </Link>
          <Link to="/projector" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Projector Track
          </Link>
          <Link to="/admin" className="text-rose-600 whitespace-nowrap shrink-0">
            Admin Console
          </Link>
        </nav>

        <div className="flex items-center shrink-0">
          {session ? (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          ) : (
            <Link
              to="/projector"
              className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 whitespace-nowrap shrink-0"
            >
              <MonitorPlay className="h-3.5 w-3.5" />
              <span>Open Projector</span>
            </Link>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-10">
        {checkingAuth ? (
          <div className="flex h-64 items-center justify-center gap-2 text-sm font-medium text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-rose-600" />
            <span>Checking Race Director session...</span>
          </div>
        ) : !session ? (
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
            {/* Race Director Auth Form */}
            <section className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm lg:col-span-5">
              <div className="flex items-center gap-2.5 text-rose-600">
                <Lock className="h-5 w-5" />
                <span className="text-xs font-bold tracking-wider uppercase">Supabase Auth Gate</span>
              </div>
              <h1
                className="mt-2 font-display text-4xl font-extrabold tracking-tight text-slate-900"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Admin Command Login
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Sign in with your organizer Supabase Email & Password to manage batches, check in teams, and direct the race.
              </p>

              <form onSubmit={handleSignIn} className="mt-6 space-y-4">
                <div>
                  <label htmlFor="admin-email" className="block text-xs font-bold text-slate-700">
                    Organizer Email
                  </label>
                  <input
                    id="admin-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="director@aitm.edu.in"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-rose-600 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                  />
                </div>

                <div>
                  <label htmlFor="admin-password" className="block text-xs font-bold text-slate-700">
                    Password
                  </label>
                  <input
                    id="admin-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter organizer password"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-rose-600 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                  />
                </div>

                {authError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                    <span>{authError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authLoading}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 text-sm font-bold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                >
                  {authLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Signing In...</span>
                    </>
                  ) : (
                    <span>Sign In to Race Control</span>
                  )}
                </button>
              </form>
            </section>

            {/* Phase 1 Supabase Provisioning & Migration Checklist */}
            <section className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm lg:col-span-7">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                  <Database className="h-5 w-5 text-sky-600" />
                  <span>Supabase Backend Checklist</span>
                </h2>
                <span
                  className={`text-xs font-bold ${
                    isSupabaseConfigured ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {isSupabaseConfigured ? 'Client Connected' : 'Awaiting Env Keys'}
                </span>
              </div>

              <p className="mt-2 text-sm text-slate-600">
                All game rules, answer validation, 10s breakdowns, Glitch Cards, and Vault bonuses execute inside{' '}
                <code className="font-mono text-xs font-bold text-slate-900">SECURITY DEFINER</code> PostgreSQL RPCs.
              </p>

              <ol className="mt-6 space-y-4">
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      01. Run <code className="font-mono text-xs">supabase/migrations/001_schema_and_rls.sql</code>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Creates all 7 tables, the <code className="font-mono">teams_public</code> view, strict RLS denying client reads on{' '}
                      <code className="font-mono">question_bank</code> and <code className="font-mono">team_contacts</code>, and enables Realtime on{' '}
                      <code className="font-mono">batches</code>, <code className="font-mono">teams</code>, and <code className="font-mono">race_events</code>.
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      02. Run <code className="font-mono text-xs">supabase/migrations/002_game_engine_rpcs.sql</code>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Installs all 5 authoritative game engine RPCs (<code className="font-mono">rpc_join_seat</code>,{' '}
                      <code className="font-mono">rpc_get_player_state</code>, <code className="font-mono">rpc_submit_answer</code>,{' '}
                      <code className="font-mono">rpc_use_glitch_card</code>, <code className="font-mono">rpc_admin_batch_action</code>) plus Admin Check-In helpers.
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      03. Run <code className="font-mono text-xs">supabase/migrations/003_seed_question_bank.sql</code> &amp; Create Admin User
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Seeds 136 pre-validated puzzles (8 equivalent variants per stage across Vaults 1–3) and create 1 organizer Email/Password user in Supabase Auth.
                    </p>
                  </div>
                </li>
              </ol>
            </section>
          </div>
        ) : (
          <div className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1
                  className="font-display text-4xl font-extrabold tracking-tight text-slate-900"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  DS Lab Race Director Console
                </h1>
                <p className="mt-1 text-sm text-slate-600">
                  Signed in as <span className="font-semibold text-slate-900">{session.user.email}</span> · {batches.length} batch(es) found.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
                <ShieldCheck className="h-4 w-4" />
                <span>Authenticated Admin Session</span>
              </div>
            </div>

            {/* 20-Seat Live Grid Preview (Wired to Full Check-In & Lights Out in Phase 2) */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <Users className="h-4 w-4 text-rose-600" />
                  <span>20-Seat DS Lab Starting Grid</span>
                </h2>
                <span className="font-mono text-xs font-bold tabular-nums text-slate-500">
                  {teams.filter((t) => t.status !== 'REGISTERED').length} / 20 SEATED
                </span>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
                {Array.from({ length: 20 }, (_, i) => {
                  const seatNo = i + 1;
                  const team = teams.find((t) => t.seat_no === seatNo);
                  const isSeated = team && team.status !== 'REGISTERED';

                  return (
                    <div
                      key={seatNo}
                      className={`rounded-xl border p-3.5 transition-colors ${
                        isSeated
                          ? 'border-emerald-300 bg-emerald-50/70'
                          : team
                            ? 'border-amber-200 bg-amber-50/50'
                            : 'border-slate-200 bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-extrabold text-slate-900">
                          {formatSeatCode(seatNo)}
                        </span>
                        <span className="font-mono text-[11px] font-bold text-slate-500">
                          {team ? team.status : 'OPEN'}
                        </span>
                      </div>
                      <p className="mt-2 truncate text-xs font-bold text-slate-800">
                        {team ? team.team_name : 'Unassigned'}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
                        {team ? `Code: ${team.join_code}` : 'Ready for check-in'}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
};
