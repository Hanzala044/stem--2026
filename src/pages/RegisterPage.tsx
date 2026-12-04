import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  KeyRound,
  Loader2,
  Mail,
  Phone,
  UserPlus,
} from 'lucide-react';
import { F1TicketCard } from '../components/F1TicketCard';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { TeamRegistration } from '../types/game';

type Mode = 'register' | 'login';

export const RegisterPage: React.FC = () => {
  const [mode, setMode] = useState<Mode>('register');

  // Registration form fields
  const [teamName, setTeamName] = useState('');
  const [collegeName, setCollegeName] = useState('');
  const [player1Name, setPlayer1Name] = useState('');
  const [player2Name, setPlayer2Name] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');

  // Seat passes are retrieved with the registration reference.
  const [lookupEmail, setLookupEmail] = useState('');
  const [lookupReference, setLookupReference] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [registration, setRegistration] = useState<TeamRegistration | null>(null);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!supabase || !isSupabaseConfigured) {
      setErrorMsg('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error } = await supabase.rpc('rpc_public_register_team', {
        p_email: email.trim(),
        p_phone_number: phoneNumber.trim(),
        p_team_name: teamName.trim(),
        p_college_name: collegeName.trim(),
        p_player1_name: player1Name.trim(),
        p_player2_name: player2Name.trim() || null,
      });

      if (error) throw error;
      const res = data as { ok: boolean; error?: string; registration?: TeamRegistration };
      if (!res.ok || !res.registration) {
        setErrorMsg(res.error?.startsWith('This email is already registered.')
          ? 'This email is already registered. Use Check Status with your email and team-pass reference.'
          : res.error ?? 'Registration failed.');
        return;
      }

      setRegistration(res.registration);
      setLookupEmail(res.registration.email);
      setLookupReference(res.registration.encrypted_ref);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const runLookup = async (targetEmail: string, reference: string) => {
    setErrorMsg(null);
    if (!supabase || !isSupabaseConfigured) {
      setErrorMsg('Supabase is not configured.');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error } = await supabase.rpc('rpc_public_lookup_registration', {
        p_email: targetEmail.trim(),
        p_reference: reference.trim(),
      });
      if (error) throw error;
      const res = data as { ok: boolean; error?: string; registration?: TeamRegistration };
      if (!res.ok || !res.registration) {
        setRegistration(null);
        setErrorMsg(res.error ?? 'No registration matches those details.');
        return;
      }

      setRegistration(res.registration);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not check registration status.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runLookup(lookupEmail, lookupReference);
  };

  return (
    <div className="min-h-screen bg-[#16181d] text-slate-100 flex flex-col justify-center px-4 py-10 sm:px-6">
      <main className="mx-auto w-full max-w-xl">
        {/* Compact Brand Title */}
        <div className="mb-8 text-center">
          <span
            className="font-display text-3xl sm:text-4xl font-black italic tracking-tight text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            CODE <span className="text-rose-500">HEIST</span> — TEAM PASS
          </span>
        </div>

        {registration ? (
          <section className="rounded-2xl border border-white/10 bg-[#1e2028] p-6 shadow-2xl space-y-5">
            <F1TicketCard
              registration={registration}
              refreshing={submitting}
              onRefresh={() => void runLookup(registration.email, registration.encrypted_ref)}
              notchBgColor="#1e2028"
            />

            <div className="pt-2 border-t border-white/10 text-center">
              <button
                type="button"
                onClick={() => {
                  setRegistration(null);
                  setMode('login');
                  setLookupReference('');
                  setErrorMsg(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Check another registration</span>
              </button>
            </div>
          </section>
        ) : (
          <section className="rounded-2xl border border-white/10 bg-[#1e2028] p-7 shadow-2xl">
            <div className="flex items-center gap-2 rounded-xl bg-[#121419] p-1 border border-white/5">
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setErrorMsg(null);
                }}
                className={`flex-1 inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition-all ${
                  mode === 'register'
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Register Team</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg(null);
                }}
                className={`flex-1 inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition-all ${
                  mode === 'login'
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Check Status</span>
              </button>
            </div>

            {mode === 'register' ? (
              <form onSubmit={handleRegister} className="mt-6 space-y-4">
                <div>
                  <h1
                    className="font-display text-3xl font-extrabold tracking-tight text-white"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Register Your Squad
                  </h1>
                  <p className="mt-1 text-xs text-slate-400">
                    Each email can register only once. After submitting, you will receive an encrypted F1 pass until Admin approves your payment.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="reg-team" className="block text-xs font-bold text-slate-300">
                      Team Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="reg-team"
                      type="text"
                      required
                      value={teamName}
                      onChange={(e) => setTeamName(e.target.value)}
                      placeholder="e.g. Null Pointers"
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#121419] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-college" className="block text-xs font-bold text-slate-300">
                      College Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="reg-college"
                      type="text"
                      required
                      value={collegeName}
                      onChange={(e) => setCollegeName(e.target.value)}
                      placeholder="e.g. AITM Bhatkal"
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#121419] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="reg-p1" className="block text-xs font-bold text-slate-300">
                      Player 1 Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="reg-p1"
                      type="text"
                      required
                      value={player1Name}
                      onChange={(e) => setPlayer1Name(e.target.value)}
                      placeholder="Required"
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#121419] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-p2" className="block text-xs font-bold text-slate-300">
                      Player 2 Name <span className="text-slate-500 font-normal">(Optional)</span>
                    </label>
                    <input
                      id="reg-p2"
                      type="text"
                      value={player2Name}
                      onChange={(e) => setPlayer2Name(e.target.value)}
                      placeholder="Solo or Duo"
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#121419] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="reg-email" className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
                      <Mail className="h-3.5 w-3.5 text-slate-400" />
                      <span>Email Address <span className="text-rose-500">*</span></span>
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="leader@college.edu"
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#121419] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-phone" className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
                      <Phone className="h-3.5 w-3.5 text-slate-400" />
                      <span>Phone Number <span className="text-rose-500">*</span></span>
                    </label>
                    <input
                      id="reg-phone"
                      type="tel"
                      required
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      placeholder="10-digit mobile number"
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#121419] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                    />
                  </div>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-300"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-rose-600 px-5 text-sm font-extrabold text-white shadow-lg shadow-rose-600/20 transition-colors hover:bg-rose-500 disabled:opacity-50"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Submitting Registration...</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-4 w-4" />
                      <span>Register &amp; Get F1 Pass</span>
                    </>
                  )}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLookupSubmit} className="mt-6 space-y-4">
                <div>
                  <h1
                    className="font-display text-3xl font-extrabold tracking-tight text-white"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Check your team pass
                  </h1>
                  <p className="mt-1 text-xs text-slate-400">
                    Enter your registered email and the reference on your original team pass. After approval, your pass shows your 6-digit seat code.
                  </p>
                </div>

                <div>
                  <label htmlFor="lookup-email" className="block text-xs font-bold text-slate-300">
                    Registered Email Address
                  </label>
                  <input
                    id="lookup-email"
                    type="email"
                    required
                    value={lookupEmail}
                    onChange={(e) => setLookupEmail(e.target.value)}
                    placeholder="leader@college.edu"
                    className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#121419] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                  />
                </div>

                <div>
                  <label htmlFor="lookup-reference" className="block text-xs font-bold text-slate-300">
                    Team-pass reference
                  </label>
                  <input
                    id="lookup-reference"
                    type="text"
                    required
                    autoCapitalize="characters"
                    spellCheck={false}
                    maxLength={18}
                    value={lookupReference}
                    onChange={(event) => setLookupReference(event.target.value)}
                    placeholder="CH-XXXX-XXXX-XXXX"
                    className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#121419] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                  />
                  <p className="mt-2 text-xs text-slate-400">If you lost your reference, contact the check-in desk.</p>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-300"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-rose-600 px-5 text-sm font-extrabold text-white shadow-lg shadow-rose-600/20 transition-colors hover:bg-rose-500 disabled:opacity-50"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Checking Status...</span>
                    </>
                  ) : (
                    <>
                      <KeyRound className="h-4 w-4" />
                      <span>Check Payment &amp; Show Card</span>
                    </>
                  )}
                </button>
              </form>
            )}
          </section>
        )}
      </main>
    </div>
  );
};
