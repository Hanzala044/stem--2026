import React, { useRef, useState } from 'react';
import { AlertCircle, ArrowRight, Loader2 } from 'lucide-react';
import { CodeHeistLogo } from '../shared/CodeHeistLogo';
import { F1CarSvg } from '../shared/F1CarSvg';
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
    <main className="min-h-dvh bg-[#11161d] text-slate-100 flex flex-col">
      <div className="f1-kerb-stripe h-2 shrink-0" aria-hidden="true" />

      <div className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-8 px-6 py-8 md:grid-cols-2 md:px-8">
        <section className="order-2 hidden min-h-80 content-center justify-items-center gap-8 rounded-2xl border border-white/10 bg-[#1b222c] p-8 md:grid">
          <F1CarSvg liveryIndex={0} width={320} />
          <p className="font-mono text-sm text-slate-300">Code Heist Grand Prix · DS Lab</p>
        </section>

        <section className="w-full max-w-lg justify-self-center md:order-1">
          <CodeHeistLogo size="sm" darkBg />
          <h1 className="mt-6 text-4xl font-semibold tracking-tight sm:text-5xl">Join the starting grid</h1>
          <p className="mt-3 text-sm leading-6 text-slate-300">Enter the six-digit seat code from your check-in slip.</p>

          <form onSubmit={handleSubmit} className="mt-6 flex flex-col items-start">
            {/* 6-Digit Monospace Code Slots (_ _ _ - _ _ _) */}
            <div
              className="flex w-full max-w-[26rem] items-center gap-2"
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
                    className="h-14 min-w-0 flex-1 rounded-lg border border-white/20 bg-[#1b222c] text-center font-mono text-2xl font-semibold tabular-nums text-white placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-amber-300"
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
              <p className="mt-5 text-center text-xs font-medium text-amber-200">
                Supabase environment variables are not configured yet — add{' '}
                <code className="font-mono font-bold">VITE_SUPABASE_URL</code> and{' '}
                <code className="font-mono font-bold">VITE_SUPABASE_ANON_KEY</code> to enable live seat validation.
              </p>
            )}

            {/* Single Dominant Primary CTA */}
            <button
              type="submit"
              disabled={!isComplete || loading}
              className="mt-6 inline-flex min-h-12 w-full max-w-[26rem] items-center justify-center gap-2 rounded-lg bg-amber-300 px-6 text-base font-semibold text-slate-950 hover:bg-amber-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300 disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="h-6 w-6 animate-spin" />
                  <span>Checking seat…</span>
                </>
              ) : (
                <>
                  <span>Join seat</span>
                  <ArrowRight className="h-6 w-6" />
                </>
              )}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
};
