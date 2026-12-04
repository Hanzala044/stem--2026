import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import {
  AlertCircle,
  Database,
  Loader2,
  Lock,
  LogOut,
  MonitorPlay,
  ShieldCheck,
} from 'lucide-react';
import { CheckInDesk } from '../components/admin/CheckInDesk';
import { PendingRegistrations } from '../components/admin/PendingRegistrations';
import { SeatGridMonitor } from '../components/admin/SeatGridMonitor';
import { RaceDirectorBar } from '../components/admin/RaceDirectorBar';
import { GameTestBench } from '../components/admin/GameTestBench';
import {
  isSupabaseConfigured,
  subscribeToBatchRealtime,
  supabase,
  unsubscribeChannel,
} from '../lib/supabase';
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
  const [serverNow, setServerNow] = useState<string | null>(null);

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

  const loadBatches = useCallback(async () => {
    if (!supabase || !session) return;
    const { data } = await supabase
      .from('batches')
      .select('*')
      .order('created_at', { ascending: false });

    const rows = (data as Batch[]) ?? [];
    setBatches(rows);
    setServerNow(new Date().toISOString());
    if (rows.length > 0) {
      setActiveBatchId((curr) => (curr && rows.some((r) => r.id === curr) ? curr : rows[0].id));
    }
  }, [session]);

  const loadTeams = useCallback(async () => {
    if (!supabase || !session || !activeBatchId) {
      setTeams([]);
      return;
    }
    const { data } = await supabase
      .from('teams')
      .select('*')
      .eq('batch_id', activeBatchId)
      .order('seat_no', { ascending: true });

    setTeams((data as TeamAdmin[]) ?? []);
  }, [session, activeBatchId]);

  useEffect(() => {
    if (session) {
      void loadBatches();
    }
  }, [session, loadBatches]);

  useEffect(() => {
    if (session && activeBatchId) {
      void loadTeams();
    }
  }, [session, activeBatchId, loadTeams]);

  // Live Realtime updates on active batch so 20-seat grid & telemetry stay instant
  useEffect(() => {
    if (!session || !activeBatchId || !isSupabaseConfigured) return;

    const channel = subscribeToBatchRealtime(activeBatchId, {
      onBatchChange: (updated) => {
        setBatches((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
        setServerNow(new Date().toISOString());
      },
      onTeamChange: () => {
        void loadTeams();
      },
    });

    return () => unsubscribeChannel(channel);
  }, [session, activeBatchId, loadTeams]);

  const activeBatch = useMemo(
    () => batches.find((b) => b.id === activeBatchId) ?? null,
    [batches, activeBatchId]
  );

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
      if (error) setAuthError(error.message);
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
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-slate-200 bg-white px-4 py-4 sm:px-6">
        <span
          className="font-display text-2xl font-black italic tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          CODE <span className="text-rose-600">HEIST</span> Race Control
        </span>

        <nav className="order-last flex w-full flex-wrap items-center gap-x-4 gap-y-2 text-sm xl:order-none xl:w-auto xl:gap-x-6 font-semibold text-slate-600">
          <Link to="/register" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Team Registration
          </Link>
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

      <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-8">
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
                Sign in with your organizer Supabase Email &amp; Password to manage batches, check in teams, and direct the race.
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

            <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                  <Database className="h-5 w-5 shrink-0 text-sky-600" />
                  <span>Supabase setup</span>
                </h2>
                <span className={`text-xs font-bold ${isSupabaseConfigured ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {isSupabaseConfigured ? 'Client configured' : 'Environment keys required'}
                </span>
              </div>

              <ol className="mt-5 list-decimal space-y-4 pl-5 text-sm text-slate-600">
                <li>
                  For a new database, run <code className="font-mono text-xs wrap-anywhere">supabase/ALL_MIGRATIONS.sql</code>.
                  Apply pending migrations in order when updating an existing database.
                </li>
                <li>Create organizer accounts in Supabase Auth and disable public sign-ups for the project.</li>
                <li>Sign in to configure the race batch, approve registrations, and check in teams.</li>
              </ol>
            </section>

            {/* Quick Game Test Bench (accessible for QA even before login) */}
            <div className="lg:col-span-12">
              <GameTestBench />
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1
                  className="font-display text-4xl font-extrabold tracking-tight text-slate-900"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  DS Lab Race Director Console
                </h1>
                <p className="mt-0.5 text-sm text-slate-600">
                  Signed in as <span className="font-semibold text-slate-900">{session.user.email}</span>
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
                <ShieldCheck className="h-4 w-4" />
                <span>Authenticated Organizer Session</span>
              </div>
            </div>

            {/* 1. Batch Manager & Desk Check-In */}
            <CheckInDesk
              batches={batches}
              activeBatch={activeBatch}
              onSelectBatch={setActiveBatchId}
              onBatchCreated={(created) => {
                setBatches((prev) => [created, ...prev]);
                setActiveBatchId(created.id);
              }}
              onTeamRegistered={() => void loadTeams()}
              teamCount={teams.length}
            />

            {/* 2. Self-Service Registrations & Payment Approvals */}
            <PendingRegistrations
              activeBatch={activeBatch}
              onApproved={() => void loadTeams()}
            />

            {/* 3. Race Director Master Controls, Telemetry & CSV Export */}
            <RaceDirectorBar
              batch={activeBatch}
              teams={teams}
              serverNow={serverNow}
              onRefresh={() => {
                void loadBatches();
                void loadTeams();
              }}
            />

            {/* 4. Live 20-Seat Readiness Grid */}
            <SeatGridMonitor
              teams={teams}
              maxSeats={activeBatch?.max_seats ?? 20}
              onRefresh={() => void loadTeams()}
            />

            {/* 5. QA Game Test Bench */}
            <GameTestBench />
          </div>
        )}
      </main>
    </div>
  );
};
