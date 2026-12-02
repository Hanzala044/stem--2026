import React, { useEffect, useState } from 'react';
import { Flame, Snowflake } from 'lucide-react';

interface BreakdownOverlayProps {
  remainingSec: number;
  reason: 'BREAKDOWN' | 'RED_SHELL' | null;
  attackerName: string | null;
}

/**
 * Screen D — 10-Second Engine Breakdown (Piranha Ambush) OR Red Shell EMP Freeze Modal.
 * Strictly honors the authoritative server frozen_until countdown (cannot be bypassed),
 * while offering a tactile "MASH SPACEBAR TO COOL ENGINE" hype gauge for teammates.
 */
export const BreakdownOverlay: React.FC<BreakdownOverlayProps> = ({
  remainingSec,
  reason,
  attackerName,
}) => {
  const [coolProgress, setCoolProgress] = useState(0);

  useEffect(() => {
    setCoolProgress(0);
  }, [reason, attackerName]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        setCoolProgress((p) => Math.min(100, p + 8));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (remainingSec <= 0) return null;

  const isRedShell = reason === 'RED_SHELL';
  const progressPct = Math.min(100, Math.max(0, (remainingSec / 10) * 100));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/88 p-6 backdrop-blur-sm"
      role="alertdialog"
      aria-modal="true"
      aria-label={isRedShell ? 'Frozen by Red Shell' : 'Engine Breakdown'}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border-4 border-rose-500 bg-slate-900 text-center text-white shadow-2xl">
        <div className="f1-kerb-stripe h-3 w-full" aria-hidden="true" />

        <div className="p-8">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-600/20 border-2 border-rose-500">
            {isRedShell ? (
              <Snowflake className="h-9 w-9 text-sky-400" />
            ) : (
              <Flame className="h-9 w-9 text-rose-400" />
            )}
          </div>

          <h2
            className="mt-4 font-display text-5xl font-black italic tracking-tight text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {isRedShell
              ? `FROZEN BY ${attackerName ? attackerName.toUpperCase() : 'RIVAL'}!`
              : 'PIRANHA ENGINE BREAKDOWN!'}
          </h2>

          <p className="mt-2 text-sm text-slate-300">
            {isRedShell
              ? 'Direct Red Shell EMP impact! Pit crew rebooting controls...'
              : 'Wrong answer tripped the trackside Piranha trap! Controls locked for 10 seconds.'}
          </p>

          {/* Authoritative Server Countdown Ring */}
          <div className="mt-6 flex flex-col items-center">
            <div className="font-mono text-6xl font-black tabular-nums text-rose-400">
              {remainingSec}s
            </div>
            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-rose-500 transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Tactile Hype Bar (Purely fun feedback — never bypasses server lock) */}
          <div className="mt-6 rounded-xl border border-slate-700 bg-slate-950 p-4">
            <div className="flex items-center justify-between text-xs font-bold text-slate-300">
              <span>MASH SPACEBAR TO COOL ENGINE!</span>
              <span className="font-mono tabular-nums text-sky-400">{coolProgress}%</span>
            </div>
            <div className="mt-2 h-3 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all duration-100"
                style={{ width: `${coolProgress}%` }}
              />
            </div>
            <button
              type="button"
              onClick={() => setCoolProgress((p) => Math.min(100, p + 10))}
              className="mt-3 w-full rounded-lg border border-slate-700 bg-slate-900 py-2 font-mono text-xs font-bold text-slate-200 hover:bg-slate-800 active:scale-[0.99]"
            >
              TAP OR PRESS SPACEBAR
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
