import React, { useState } from 'react';
import {
  Crosshair,
  Flame,
  Loader2,
  Shield,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { formatTeamTag, getLivery } from '../../lib/liveries';
import type { GlitchPower, RivalSummary } from '../../types/game';

interface GlitchCardModalProps {
  open: boolean;
  rivals: RivalSummary[];
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onDeploy: (power: GlitchPower, targetTeamId: string | null) => Promise<void>;
}

/**
 * Glitch Card Picker Modal — Triggered when a team unlocks a Vault 1st
 * or lands a 4-answer Hot-Streak ? Item Box.
 */
export const GlitchCardModal: React.FC<GlitchCardModalProps> = ({
  open,
  rivals,
  busy,
  error,
  onClose,
  onDeploy,
}) => {
  const [selectedPower, setSelectedPower] = useState<GlitchPower>('RED_SHELL');
  const [targetId, setTargetId] = useState<string>('');

  if (!open) return null;

  const needsTarget = selectedPower === 'RED_SHELL' || selectedPower === 'CODE_GLITCH';
  const activeRivals = rivals.filter((r) => r.status === 'RACING');

  const canDeploy = !busy && (!needsTarget || activeRivals.some((rival) => rival.id === targetId && !rival.immune));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Deploy Glitch Card Power"
    >
      <div className="w-full max-w-2xl max-h-[calc(100dvh-32px)] overflow-y-auto rounded-2xl border border-slate-300 bg-white text-slate-900 shadow-xl">
        <div className="flex items-center justify-between bg-slate-950 px-6 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-amber-400" />
            <h2
              className="font-display text-3xl font-black italic tracking-wide"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Use a glitch card
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Hold Glitch Card for later"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* 3 Power Choices */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => setSelectedPower('RED_SHELL')}
              className={`rounded-xl border-2 p-4 text-left transition-all ${
                selectedPower === 'RED_SHELL'
                  ? 'border-rose-600 bg-rose-50 shadow-sm'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <Crosshair className="h-6 w-6 text-rose-600" />
              <p className="mt-2 text-sm font-extrabold text-slate-900">Red Shell</p>
              <p className="mt-1 text-xs text-slate-600">
                EMP freezes a rival&apos;s controls for 10 seconds.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setSelectedPower('CODE_GLITCH')}
              className={`rounded-xl border-2 p-4 text-left transition-all ${
                selectedPower === 'CODE_GLITCH'
                  ? 'border-violet-600 bg-violet-50 shadow-sm'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <Zap className="h-6 w-6 text-violet-600" />
              <p className="mt-2 text-sm font-extrabold text-slate-900">Code Glitch</p>
              <p className="mt-1 text-xs text-slate-600">
                Flips a rival&apos;s game screen for 15 seconds.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setSelectedPower('NITRO')}
              className={`rounded-xl border-2 p-4 text-left transition-all ${
                selectedPower === 'NITRO'
                  ? 'border-sky-600 bg-sky-50 shadow-sm'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <Flame className="h-6 w-6 text-sky-600" />
              <p className="mt-2 text-sm font-extrabold text-slate-900">DRS Nitro</p>
              <p className="mt-1 text-xs text-slate-600">
                Adds 50% to the points from your next correct answer.
              </p>
            </button>
          </div>

          {/* Rival Selector for Targeted Attacks */}
          {needsTarget && (
            <div>
              <p className="text-xs font-extrabold tracking-wider text-slate-600 uppercase">
                Choose a rival
              </p>
              <div className="mt-2 max-h-52 space-y-2 overflow-y-auto pr-1">
                {activeRivals.length === 0 ? (
                  <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
                    No active rivals. You can use DRS Nitro or hold your card.
                  </p>
                ) : (
                  activeRivals.map((rival) => {
                    const liv = getLivery(rival.livery_index);
                    const disabled = rival.immune;
                    const active = targetId === rival.id;

                    return (
                      <button
                        key={rival.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => setTargetId(rival.id)}
                        className={`flex w-full items-center justify-between rounded-xl border-2 px-4 py-2.5 text-left transition-all ${
                          disabled
                            ? 'cursor-not-allowed border-slate-200 bg-slate-100 opacity-55'
                            : active
                              ? 'border-rose-600 bg-rose-50'
                              : 'border-slate-200 bg-white hover:border-slate-400'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className="h-6 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: liv.primary }}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-slate-900">
                              {formatTeamTag(rival.seat_no)} · {rival.team_name}
                            </p>
                            <p className="text-xs text-slate-500">
                              Vault {Math.min(rival.current_vault, 3)}
                              {rival.shielded ? ' · Shield Active (will absorb hit)' : ''}
                              {rival.immune ? ' · 45s Immunity Cooldown' : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {rival.shielded && <Shield className="h-4 w-4 text-sky-600" />}
                          <span className="font-mono text-sm font-black tabular-nums text-slate-900">
                            {rival.score} pts
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-800">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Hold card
            </button>
            <button
              type="button"
              disabled={!canDeploy}
              onClick={() => void onDeploy(selectedPower, needsTarget ? targetId : null)}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-rose-600 px-6 text-sm font-extrabold text-white shadow-sm hover:bg-rose-700 disabled:opacity-45 whitespace-nowrap"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              <span>
                {selectedPower === 'NITRO'
                  ? 'Activate DRS Nitro'
                  : selectedPower === 'RED_SHELL'
                    ? 'Fire Red Shell'
                    : 'Deploy Code Glitch'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
