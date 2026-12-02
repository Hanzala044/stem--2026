import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  KeyRound,
  Loader2,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import type { PlayerPuzzle, SubmitAnswerResponse } from '../../types/game';

interface SafetyMessage {
  sender: string;
  subject: string;
  body: string;
}

interface KnapsackModule {
  id: string;
  name: string;
  cost: number;
  energy: number;
  processing: number;
}

interface StageCastleLocksProps {
  puzzle: PlayerPuzzle;
  submitting: boolean;
  onSubmit: (answer: Record<string, unknown>) => Promise<SubmitAnswerResponse | null>;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

/**
 * Vault 3B — The 4 Castle Locks:
 * 1. Cipher Terminal (Caesar Shift Wheel)
 * 2. Cyber Safety Desk (3 Campus/Tech Dispatches)
 * 3. Turbo Resource Allocation (0/1 Knapsack)
 * 4. Master Vault Key Assembly (Precedence Logic Ordering)
 */
export const StageCastleLocks: React.FC<StageCastleLocksProps> = ({
  puzzle,
  submitting,
  onSubmit,
}) => {
  const payload = puzzle.public_payload;

  // Lock 1: Cipher
  const [cipherInput, setCipherInput] = useState('');
  // Lock 2: Cyber Safety
  const [classifications, setClassifications] = useState<Array<'SAFE' | 'SUSPICIOUS' | null>>([
    null,
    null,
    null,
  ]);
  // Lock 3: Resource Knapsack
  const [selectedModules, setSelectedModules] = useState<string[]>([]);
  // Lock 4: Vault Key Order
  const [orderedTokens, setOrderedTokens] = useState<string[]>([]);

  useEffect(() => {
    setCipherInput('');
    setClassifications([null, null, null]);
    setSelectedModules([]);
    setOrderedTokens([]);
  }, [puzzle.question_id]);

  // 1. Cipher Terminal
  if (puzzle.puzzle_type === 'cipher_terminal') {
    const ciphertext = String(payload.ciphertext ?? '');
    const shift = Number(payload.shift ?? 3);

    return (
      <div className="space-y-6">
        <div>
          <p className="text-xs font-bold tracking-wider text-rose-700 uppercase">
            Vault 3B · Castle Lock 1: Cipher Terminal · {puzzle.max_points} pts
          </p>
          <h2 className="mt-1 text-2xl font-extrabold text-slate-900">
            {String(payload.title ?? 'Cipher Terminal')}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{String(payload.prompt ?? '')}</p>
        </div>

        {/* Intercepted Ciphertext */}
        <div className="flex flex-col items-center rounded-2xl border-2 border-slate-900 bg-slate-950 p-6 text-white">
          <span className="font-mono text-xs font-bold tracking-widest text-slate-400">
            ENCRYPTED SIGNAL (SHIFT +{shift} → DECODE BY -{shift})
          </span>
          <div className="mt-3 flex gap-2.5">
            {ciphertext.split('').map((ch, idx) => (
              <div
                key={idx}
                className="flex h-16 w-14 items-center justify-center rounded-xl border-2 border-rose-500 bg-slate-900 font-mono text-3xl font-black text-rose-400"
              >
                {ch}
              </div>
            ))}
          </div>

          {/* Interactive Caesar Shift Reference Strip */}
          <div className="mt-5 w-full overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/90 p-3">
            <p className="mb-2 text-center font-mono text-[11px] font-bold text-slate-400">
              CAESAR SHIFT REFERENCE (TOP = CIPHER · BOTTOM = DECODED -{shift})
            </p>
            <div className="grid grid-cols-13 gap-1 text-center font-mono text-[11px]">
              {ALPHABET.map((letter, idx) => {
                const decoded = ALPHABET[(idx - shift + 26) % 26];
                const isUsed = ciphertext.includes(letter);
                return (
                  <div
                    key={letter}
                    className={`rounded px-1 py-1 ${
                      isUsed
                        ? 'bg-amber-400/20 border border-amber-400/60 text-amber-200'
                        : 'bg-slate-950 text-slate-500'
                    }`}
                  >
                    <div className="font-bold">{letter}</div>
                    <div className="text-[10px] text-emerald-400">{decoded}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (cipherInput.trim().length >= 5) {
              void onSubmit({ text: cipherInput.trim().toUpperCase() });
            }
          }}
          className="flex flex-wrap items-center justify-between gap-4"
        >
          <input
            type="text"
            maxLength={10}
            value={cipherInput}
            onChange={(e) => setCipherInput(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
            placeholder="TYPE 5-LETTER PASSWORD"
            className="h-12 flex-1 rounded-xl border-2 border-slate-300 bg-white px-4 font-mono text-xl font-black tracking-[0.25em] text-slate-900 uppercase focus:border-rose-600 focus:outline-none"
          />
          <button
            type="submit"
            disabled={cipherInput.trim().length < 5 || submitting}
            className="inline-flex h-12 items-center gap-2 rounded-xl bg-rose-600 px-7 text-sm font-extrabold text-white shadow-sm hover:bg-rose-700 disabled:opacity-45 whitespace-nowrap"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
            <span>Decrypt Lock 1</span>
          </button>
        </form>
      </div>
    );
  }

  // 2. Cyber Safety Desk
  if (puzzle.puzzle_type === 'cyber_safety') {
    const messages = (payload.messages as SafetyMessage[]) ?? [];
    const allChosen =
      messages.length > 0 &&
      classifications.slice(0, messages.length).every((c) => c !== null);

    const setDecision = (idx: number, val: 'SAFE' | 'SUSPICIOUS') => {
      setClassifications((prev) => {
        const next = [...prev];
        next[idx] = val;
        return next;
      });
    };

    return (
      <div className="space-y-5">
        <div>
          <p className="text-xs font-bold tracking-wider text-rose-700 uppercase">
            Vault 3B · Castle Lock 2: Cyber Safety Desk · {puzzle.max_points} pts
          </p>
          <h2 className="mt-1 text-2xl font-extrabold text-slate-900">
            {String(payload.title ?? 'Cyber Safety Desk')}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{String(payload.prompt ?? '')}</p>
        </div>

        <div className="space-y-3">
          {messages.map((msg, idx) => {
            const pick = classifications[idx];
            return (
              <div
                key={idx}
                className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-xs font-bold text-slate-500">From: {msg.sender}</p>
                  <p className="mt-0.5 text-sm font-extrabold text-slate-900">{msg.subject}</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-700">{msg.body}</p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setDecision(idx, 'SAFE')}
                    className={`inline-flex h-10 items-center gap-1.5 rounded-lg border-2 px-3.5 text-xs font-extrabold transition-colors whitespace-nowrap ${
                      pick === 'SAFE'
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:border-emerald-400'
                    }`}
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span>SAFE</span>
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setDecision(idx, 'SUSPICIOUS')}
                    className={`inline-flex h-10 items-center gap-1.5 rounded-lg border-2 px-3.5 text-xs font-extrabold transition-colors whitespace-nowrap ${
                      pick === 'SUSPICIOUS'
                        ? 'border-rose-600 bg-rose-600 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:border-rose-400'
                    }`}
                  >
                    <ShieldAlert className="h-4 w-4" />
                    <span>SUSPICIOUS</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={!allChosen || submitting}
            onClick={() =>
              void onSubmit({
                classifications: classifications.slice(0, messages.length),
              })
            }
            className="inline-flex h-12 items-center gap-2 rounded-xl bg-rose-600 px-7 text-sm font-extrabold text-white shadow-sm hover:bg-rose-700 disabled:opacity-45 whitespace-nowrap"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            <span>Verify Dispatches</span>
          </button>
        </div>
      </div>
    );
  }

  // 3. Turbo Resource Allocation (0/1 Knapsack)
  if (puzzle.puzzle_type === 'resource_knapsack') {
    const budget = Number(payload.budget ?? 10);
    const minEnergy = Number(payload.min_energy ?? 12);
    const minProcessing = Number(payload.min_processing ?? 11);
    const modules = (payload.modules as KnapsackModule[]) ?? [];

    const toggleModule = (id: string) => {
      setSelectedModules((prev) =>
        prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
      );
    };

    const totals = modules
      .filter((m) => selectedModules.includes(m.id))
      .reduce(
        (acc, m) => ({
          cost: acc.cost + m.cost,
          energy: acc.energy + m.energy,
          processing: acc.processing + m.processing,
        }),
        { cost: 0, energy: 0, processing: 0 }
      );

    const overBudget = totals.cost > budget;

    return (
      <div className="space-y-5">
        <div>
          <p className="text-xs font-bold tracking-wider text-rose-700 uppercase">
            Vault 3B · Castle Lock 3: Turbo Resource Allocation · {puzzle.max_points} pts
          </p>
          <h2 className="mt-1 text-2xl font-extrabold text-slate-900">
            {String(payload.title ?? 'Turbo Loadout')}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{String(payload.prompt ?? '')}</p>
        </div>

        {/* Live Telemetry Meters */}
        <div className="grid grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-slate-950 p-4 text-white">
          <div>
            <span className="text-[11px] font-bold text-slate-400">CREDITS BUDGET</span>
            <p
              className={`mt-0.5 font-mono text-2xl font-black tabular-nums ${
                overBudget ? 'text-rose-400' : 'text-white'
              }`}
            >
              {totals.cost} / {budget} Cr
            </p>
          </div>
          <div>
            <span className="flex items-center gap-1 text-[11px] font-bold text-slate-400">
              <Zap className="h-3.5 w-3.5 text-amber-400" />
              <span>ENERGY TARGET</span>
            </span>
            <p
              className={`mt-0.5 font-mono text-2xl font-black tabular-nums ${
                totals.energy >= minEnergy ? 'text-emerald-400' : 'text-amber-300'
              }`}
            >
              {totals.energy} / {minEnergy}
            </p>
          </div>
          <div>
            <span className="flex items-center gap-1 text-[11px] font-bold text-slate-400">
              <Cpu className="h-3.5 w-3.5 text-sky-400" />
              <span>CPU TARGET</span>
            </span>
            <p
              className={`mt-0.5 font-mono text-2xl font-black tabular-nums ${
                totals.processing >= minProcessing ? 'text-emerald-400' : 'text-sky-300'
              }`}
            >
              {totals.processing} / {minProcessing}
            </p>
          </div>
        </div>

        {/* Hardware Module Toggle Cards */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {modules.map((mod) => {
            const active = selectedModules.includes(mod.id);
            return (
              <button
                key={mod.id}
                type="button"
                disabled={submitting}
                onClick={() => toggleModule(mod.id)}
                className={`flex flex-col justify-between rounded-xl border-2 p-4 text-left transition-all ${
                  active
                    ? 'border-emerald-600 bg-emerald-50 shadow-sm'
                    : 'border-slate-200 bg-white hover:border-slate-400'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-slate-500">{mod.id}</span>
                  <span className="font-mono text-sm font-black tabular-nums text-rose-700">
                    {mod.cost} Cr
                  </span>
                </div>
                <p className="mt-1.5 text-sm font-extrabold text-slate-900">{mod.name}</p>
                <div className="mt-3 flex items-center gap-3 font-mono text-xs font-bold text-slate-700">
                  <span>Energy +{mod.energy}</span>
                  <span aria-hidden="true">·</span>
                  <span>CPU +{mod.processing}</span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={selectedModules.length === 0 || submitting}
            onClick={() => void onSubmit({ selected: selectedModules })}
            className="inline-flex h-12 items-center gap-2 rounded-xl bg-rose-600 px-7 text-sm font-extrabold text-white shadow-sm hover:bg-rose-700 disabled:opacity-45 whitespace-nowrap"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            <span>Install Loadout</span>
          </button>
        </div>
      </div>
    );
  }

  // 4. Master Vault Key Assembly (Precedence Token Ordering)
  const tokens = (payload.tokens as string[]) ?? [];
  const clues = (payload.clues as string[]) ?? [];
  const remainingTokens = tokens.filter((t) => !orderedTokens.includes(t));

  const appendToken = (tok: string) => {
    if (orderedTokens.includes(tok)) return;
    setOrderedTokens((prev) => [...prev, tok]);
  };

  const removeAtSlot = (idx: number) => {
    setOrderedTokens((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-bold tracking-wider text-rose-700 uppercase">
          Vault 3B · Final Castle Lock 4: Master Vault Key · {puzzle.max_points} pts
        </p>
        <h2 className="mt-1 text-2xl font-extrabold text-slate-900">
          {String(payload.title ?? 'Master Vault Key Assembly')}
        </h2>
        <p className="mt-1 text-sm text-slate-600">{String(payload.prompt ?? '')}</p>
      </div>

      {/* Logical Precedence Clues */}
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
        <p className="text-xs font-extrabold tracking-wider text-amber-900 uppercase">
          Vault Precedence Clues
        </p>
        <ul className="mt-2 space-y-1.5 text-sm font-semibold text-amber-950">
          {clues.map((clue, idx) => (
            <li key={idx}>{clue}</li>
          ))}
        </ul>
      </div>

      {/* 5 Master Key Slots */}
      <div>
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold text-slate-700">
            Assembled Key Sequence (Click a filled slot to remove it)
          </p>
          <button
            type="button"
            disabled={orderedTokens.length === 0 || submitting}
            onClick={() => setOrderedTokens([])}
            className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 hover:text-slate-900"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Clear Slots</span>
          </button>
        </div>

        <div className="mt-2 grid grid-cols-5 gap-2.5">
          {tokens.map((_, idx) => {
            const placed = orderedTokens[idx];
            return (
              <button
                key={idx}
                type="button"
                disabled={!placed || submitting}
                onClick={() => removeAtSlot(idx)}
                className={`flex h-16 flex-col items-center justify-center rounded-xl border-2 font-mono transition-all ${
                  placed
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-900 hover:border-rose-400'
                    : 'border-dashed border-slate-300 bg-slate-50 text-slate-400'
                }`}
              >
                <span className="text-[10px] font-bold">SLOT {idx + 1}</span>
                <span className="mt-0.5 text-sm font-black">{placed ?? '—'}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Available Token Bank */}
      <div className="flex flex-wrap items-center gap-2.5">
        {remainingTokens.map((tok) => (
          <button
            key={tok}
            type="button"
            disabled={submitting}
            onClick={() => appendToken(tok)}
            className="rounded-xl border-2 border-slate-900 bg-slate-900 px-4 py-2.5 font-mono text-sm font-black text-white shadow-xs transition-transform hover:-translate-y-0.5 hover:bg-slate-800"
          >
            {tok}
          </button>
        ))}
        {remainingTokens.length === 0 && (
          <span className="text-xs font-bold text-emerald-700">
            All 5 Vault Tokens placed — ready to breach the Castle Gate!
          </span>
        )}
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          disabled={orderedTokens.length !== tokens.length || submitting}
          onClick={() => void onSubmit({ order: orderedTokens })}
          className="inline-flex h-12 items-center gap-2 rounded-xl bg-gradient-to-b from-rose-500 to-red-600 px-8 text-sm font-extrabold text-white shadow-md hover:from-rose-400 hover:to-red-500 disabled:opacity-45 whitespace-nowrap"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
          <span>BREACH CASTLE GATE</span>
        </button>
      </div>
    </div>
  );
};
