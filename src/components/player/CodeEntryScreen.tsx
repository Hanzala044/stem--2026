import React, { useRef, useState } from 'react';
import { AlertCircle, ArrowRight, Loader2 } from 'lucide-react';
import { CodeHeistLogo } from '../shared/CodeHeistLogo';
import { isSupabaseConfigured } from '../../lib/supabase';

interface CodeEntryScreenProps {
  onJoinSeat: (code: string) => Promise<void>;
  loading: boolean;
  error: string | null;
}

/**
 * Screen A — Locked 6-Digit Code Entry (/play initial view).
 * Strictly displays ONLY the CODE HEIST logo, 6-digit numeric seat code
 * input (_ _ _ - _ _ _), and a single JOIN SEAT button per Build Plan Section 3.
 */
export const CodeEntryScreen: React.FC<CodeEntryScreenProps> = ({
  onJoinSeat,
  loading,
  error,
}) => {
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [posterFailed, setPosterFailed] = useState(false);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const fullCode = digits.join('');
  const isComplete = fullCode.length === 6;

  const updateDigit = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const next = [...digits];
      next[index] = '';
      setDigits(next);
      return;
    }

    // Handle multi-digit paste across slots
    if (cleaned.length > 1) {
      const next = [...digits];
      const start = cleaned.length >= 6 ? 0 : index;
      for (let i = start; i < Math.min(6, start + cleaned.length); i++) {
        next[i] = cleaned[i - start];
      }
      setDigits(next);
      const focusIdx = Math.min(start + cleaned.length, 5);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    setDigits(next);
    if (index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      const next = [...digits];
      next[index - 1] = '';
      setDigits(next);
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isComplete && !loading) {
      void onJoinSeat(fullCode);
    }
  };

  return (
    <main className="relative min-h-screen w-full overflow-hidden gp-sky-backdrop flex flex-col">
      {/* Top Formula 1 Red-and-White Kerb Border */}
      <div className="f1-kerb-stripe h-3 w-full shrink-0" aria-hidden="true" />

      {/* Main Split Grand Prix Stage (Optimized for 1366x768 & 1440px Lab Monitors) */}
      <div className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 items-stretch gap-8 px-4 py-8 sm:px-6 lg:grid-cols-12 lg:py-10">
        {/* Left Hero Artwork Frame — Official CODE HEIST F1 × Mario Kart Poster */}
        <section className="relative hidden overflow-hidden rounded-2xl border-4 border-slate-900 bg-sky-600 shadow-2xl lg:col-span-5 lg:flex lg:flex-col">
          {!posterFailed ? (
            <img
              src="/assets/aistudio/image_ce90a195.png"
              alt="CODE HEIST Grand Prix F1 race cars speeding toward the Castle Finish Line past Piranha Plants"
              referrerPolicy="no-referrer"
              onError={() => setPosterFailed(true)}
              className="h-full w-full object-cover object-center"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-b from-sky-500 via-sky-300 to-emerald-500 p-8 text-center">
              <CodeHeistLogo size="md" darkBg />
            </div>
          )}
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-transparent"
            aria-hidden="true"
          />
          <div className="absolute inset-x-5 bottom-4 flex items-center justify-between text-xs font-semibold text-white">
            <span>3 Vaults · 20 Seats · 36 Min Race</span>
            <span className="font-mono tabular-nums text-amber-300">DS LAB</span>
          </div>
        </section>

        {/* Right Cockpit Card — Strictly Logo + 6-Digit Input + JOIN SEAT Button */}
        <section className="flex flex-col items-center justify-center lg:col-span-7">
          <div className="w-full max-w-xl rounded-2xl border-2 border-slate-900/15 bg-white p-4 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22)] sm:p-10">
            <div className="flex flex-col items-center text-center">
              <CodeHeistLogo size="lg" showVenue />

              <h1
                className="mt-7 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl"
                style={{ textWrap: 'balance' }}
              >
                Enter Your 6-Digit Seat Code
              </h1>
              <p className="mt-1.5 text-sm text-slate-600">
                Type the code printed on your check-in slip to lock your F1 seat on the starting grid.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-8 flex flex-col items-center">
              {/* 6-Digit Monospace Code Slots (_ _ _ - _ _ _) */}
              <div
                className="flex w-full max-w-[26rem] items-center justify-center gap-1.5 sm:gap-2.5"
                role="group"
                aria-label="6-digit numeric seat code"
              >
                {digits.map((digit, idx) => (
                  <React.Fragment key={idx}>
                    {idx === 3 && (
                      <span
                        className="shrink-0 font-mono text-2xl sm:px-1 sm:text-3xl font-extrabold text-slate-400 select-none"
                        aria-hidden="true"
                      >
                        -
                      </span>
                    )}
                    <input
                      ref={(el) => {
                        inputRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                      maxLength={6}
                      value={digit}
                      disabled={loading}
                      aria-label={`Seat code digit ${idx + 1}`}
                      onChange={(e) => updateDigit(idx, e.target.value)}
                      onPaste={(e) => {
                        const code = e.clipboardData.getData('text').replace(/\D/g, '');
                        if (!code) return;
                        e.preventDefault();
                        updateDigit(idx, code);
                      }}
                      onKeyDown={(e) => handleKeyDown(idx, e)}
                      onFocus={(e) => e.target.select()}
                      placeholder="_"
                      className="h-14 min-w-0 max-w-15 flex-1 rounded-xl border-2 border-slate-300 bg-slate-50 text-center font-mono text-2xl font-extrabold tabular-nums text-slate-900 transition-all duration-150 placeholder:text-slate-300 hover:border-slate-400 focus:border-rose-600 focus:bg-white focus:outline-none focus:ring-4 focus:ring-rose-500/20 sm:h-20 sm:text-4xl"
                    />
                  </React.Fragment>
                ))}
              </div>

              {/* Error Feedback */}
              {error && (
                <div
                  role="alert"
                  className="mt-5 flex w-full items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-left text-sm font-medium text-rose-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{error}</span>
                </div>
              )}

              {!isSupabaseConfigured && !error && (
                <p className="mt-5 text-center text-xs font-medium text-amber-700">
                  Supabase environment variables are not configured yet — add{' '}
                  <code className="font-mono font-bold">VITE_SUPABASE_URL</code> and{' '}
                  <code className="font-mono font-bold">VITE_SUPABASE_ANON_KEY</code> to enable live seat validation.
                </p>
              )}

              {/* Single Dominant Primary CTA */}
              <button
                type="submit"
                disabled={!isComplete || loading}
                className="mt-7 inline-flex h-14 w-full items-center justify-center gap-2.5 rounded-xl bg-gradient-to-b from-rose-500 to-red-600 px-8 font-display text-2xl font-extrabold tracking-wide text-white shadow-[0_6px_0_#9f1239] transition-all duration-150 hover:from-rose-400 hover:to-red-500 active:translate-y-1 active:shadow-[0_2px_0_#9f1239] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-rose-500/40 disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none whitespace-nowrap"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {loading ? (
                  <>
                    <Loader2 className="h-6 w-6 animate-spin" />
                    <span>VALIDATING SEAT...</span>
                  </>
                ) : (
                  <>
                    <span>JOIN SEAT</span>
                    <ArrowRight className="h-6 w-6" />
                  </>
                )}
              </button>
            </form>
          </div>
        </section>
      </div>

      {/* Bottom Formula 1 Red-and-White Kerb Border */}
      <div className="f1-kerb-stripe h-3 w-full shrink-0" aria-hidden="true" />
    </main>
  );
};
