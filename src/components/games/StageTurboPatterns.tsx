import React, { useEffect, useState } from 'react';
import { Check, Cpu, Loader2, Send, Zap } from 'lucide-react';
import type { PlayerPuzzle, SubmitAnswerResponse } from '../../types/game';

interface StageTurboPatternsProps {
  puzzle: PlayerPuzzle;
  submitting: boolean;
  onSubmit: (answer: Record<string, unknown>) => Promise<SubmitAnswerResponse | null>;
}

/**
 * Vault 1A — Turbo Patterns (4 Unique Puzzles: Sequence, Binary Injector, Logic Gate, Symbol Matrix).
 * Never evaluates answers client-side; sends player's input cleanly to rpc_submit_answer.
 */
export const StageTurboPatterns: React.FC<StageTurboPatternsProps> = ({
  puzzle,
  submitting,
  onSubmit,
}) => {
  const payload = puzzle.public_payload;

  // Choice state (sequence & matrix)
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  // 5-bit binary injector switches [16, 8, 4, 2, 1]
  const [bits, setBits] = useState<number[]>([0, 0, 0, 0, 0]);
  // Logic gate switches A, B, optional C
  const [switches, setSwitches] = useState<{ a: number; b: number; c: number }>({
    a: 0,
    b: 0,
    c: 0,
  });

  useEffect(() => {
    setSelectedChoice(null);
    setBits([0, 0, 0, 0, 0]);
    setSwitches({ a: 0, b: 0, c: 0 });
  }, [puzzle.question_id]);

  // 1. Telemetry Number Sequence
  if (puzzle.puzzle_type === 'number_sequence') {
    const sequence = (payload.sequence as Array<number | string>) ?? [];
    const options = (payload.options as string[]) ?? [];

    return (
      <div className="space-y-6">
        <div>
          <p className="text-xs font-bold tracking-wider text-emerald-700 uppercase">
            Vault 1A · Telemetry Sequence · {puzzle.max_points} pts
          </p>
          <h2 className="mt-1 text-2xl font-extrabold text-slate-900">
            {String(payload.title ?? 'Telemetry Sequence')}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{String(payload.prompt ?? '')}</p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-6">
          {sequence.map((item, idx) => {
            const isMissing = item === '?';
            return (
              <div
                key={idx}
                className={`flex h-16 min-w-16 items-center justify-center rounded-xl border-2 px-4 font-mono text-2xl font-black tabular-nums ${
                  isMissing
                    ? 'border-rose-500 bg-rose-50 text-rose-600'
                    : 'border-slate-300 bg-white text-slate-900'
                }`}
              >
                {String(item)}
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {options.map((opt) => {
            const active = selectedChoice === opt;
            return (
              <button
                key={opt}
                type="button"
                disabled={submitting}
                onClick={() => setSelectedChoice(opt)}
                className={`h-16 rounded-xl border-2 font-mono text-2xl font-extrabold tabular-nums transition-all ${
                  active
                    ? 'border-rose-600 bg-rose-600 text-white shadow-md'
                    : 'border-slate-300 bg-white text-slate-900 hover:border-slate-400 hover:bg-slate-50'
                }`}
              >
                {opt}
              </button>
            );
          })}
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={!selectedChoice || submitting}
            onClick={() => selectedChoice && void onSubmit({ choice: selectedChoice })}
            className="inline-flex h-12 items-center gap-2 rounded-xl bg-emerald-600 px-7 text-sm font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-45 whitespace-nowrap"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            <span>Lock Answer</span>
          </button>
        </div>
      </div>
    );
  }

  // 2. Binary Fuel Injector (5 interactive bit toggles)
  if (puzzle.puzzle_type === 'binary_injector') {
    const weights = (payload.bit_weights as number[]) ?? [16, 8, 4, 2, 1];
    const target = Number(payload.target ?? 0);
    const currentSum = bits.reduce((acc, bit, idx) => acc + bit * (weights[idx] ?? 0), 0);

    const toggleBit = (idx: number) => {
      setBits((prev) => prev.map((b, i) => (i === idx ? (b === 1 ? 0 : 1) : b)));
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold tracking-wider text-emerald-700 uppercase">
              Vault 1A · Binary Fuel Injector · {puzzle.max_points} pts
            </p>
            <h2 className="mt-1 text-2xl font-extrabold text-slate-900">
              {String(payload.title ?? 'Binary Fuel Injector')}
            </h2>
            <p className="mt-1 text-sm text-slate-600">{String(payload.prompt ?? '')}</p>
          </div>
          <div className="rounded-xl border-2 border-slate-900 bg-slate-900 px-5 py-3 text-right text-white">
            <span className="block font-mono text-[11px] font-bold text-slate-400">TARGET PRESSURE</span>
            <span className="font-mono text-3xl font-black tabular-nums text-amber-400">{target}</span>
          </div>
        </div>

        <div className="grid grid-cols-5 gap-3 rounded-xl border border-slate-200 bg-slate-950 p-6">
          {weights.map((weight, idx) => {
            const isOn = bits[idx] === 1;
            return (
              <button
                key={weight}
                type="button"
                disabled={submitting}
                onClick={() => toggleBit(idx)}
                className={`flex flex-col items-center justify-between rounded-xl border-2 p-4 transition-all ${
                  isOn
                    ? 'border-emerald-400 bg-emerald-500/20 text-white shadow-[0_0_18px_rgba(16,185,129,0.35)]'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500'
                }`}
              >
                <span className="font-mono text-xs font-bold text-slate-400">BIT {weight}</span>
                <span className="my-3 font-mono text-4xl font-black tabular-nums">
                  {isOn ? '1' : '0'}
                </span>
                <span
                  className={`font-mono text-[11px] font-extrabold ${
                    isOn ? 'text-emerald-300' : 'text-slate-500'
                  }`}
                >
                  {isOn ? `+${weight}` : 'OFF'}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm font-bold text-slate-700">
            <span>Binary:</span>
            <span className="font-mono text-base font-black tracking-widest text-slate-900">
              {bits.join('')}
            </span>
            <span aria-hidden="true">·</span>
            <span>Current Mix:</span>
            <span className="font-mono text-lg font-black tabular-nums text-sky-700">
              {currentSum}
            </span>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={() => void onSubmit({ bits })}
            className="inline-flex h-12 items-center gap-2 rounded-xl bg-emerald-600 px-7 text-sm font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-45 whitespace-nowrap"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
            <span>Inject Fuel Mix</span>
          </button>
        </div>
      </div>
    );
  }

  // 3. Logic Gate Circuit Switchboard
  if (puzzle.puzzle_type === 'logic_gate') {
    const inputs = (payload.inputs as string[]) ?? ['A', 'B'];
    const expression = String(payload.expression ?? 'A AND B');
    const hint = String(payload.hint ?? '');

    const toggleInput = (label: string) => {
      const key = label.toLowerCase() as 'a' | 'b' | 'c';
      setSwitches((prev) => ({ ...prev, [key]: prev[key] === 1 ? 0 : 1 }));
    };

    const handleSubmitGate = () => {
      const answer: Record<string, number> = { a: switches.a, b: switches.b };
      if (inputs.includes('C')) answer.c = switches.c;
      void onSubmit(answer);
    };

    return (
      <div className="space-y-6">
        <div>
          <p className="text-xs font-bold tracking-wider text-emerald-700 uppercase">
            Vault 1A · Logic Gate Switchboard · {puzzle.max_points} pts
          </p>
          <h2 className="mt-1 text-2xl font-extrabold text-slate-900">
            {String(payload.title ?? 'Pit Lamp Switchboard')}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{String(payload.prompt ?? '')}</p>
        </div>

        <div className="grid grid-cols-1 items-center gap-6 rounded-xl border border-slate-200 bg-slate-950 p-6 text-white md:grid-cols-12">
          {/* Input Switches */}
          <div className="flex flex-col gap-3 md:col-span-4">
            {inputs.map((label) => {
              const key = label.toLowerCase() as 'a' | 'b' | 'c';
              const isOn = switches[key] === 1;
              return (
                <button
                  key={label}
                  type="button"
                  disabled={submitting}
                  onClick={() => toggleInput(label)}
                  className={`flex items-center justify-between rounded-xl border-2 px-4 py-3.5 font-mono text-sm font-extrabold transition-all ${
                    isOn
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                      : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500'
                  }`}
                >
                  <span>SWITCH {label}</span>
                  <span className="text-lg tabular-nums">{isOn ? '1 (ON)' : '0 (OFF)'}</span>
                </button>
              );
            })}
          </div>

          {/* Gate Expression Core */}
          <div className="flex flex-col items-center justify-center rounded-xl border border-slate-700 bg-slate-900 p-6 text-center md:col-span-5">
            <Cpu className="h-8 w-8 text-sky-400" />
            <span className="mt-2 font-mono text-xs font-bold text-slate-400">GATE CIRCUIT</span>
            <p className="mt-1 font-mono text-xl font-black text-amber-300">{expression}</p>
            {hint && <p className="mt-2 text-xs text-slate-400">{hint}</p>}
          </div>

          {/* Pit Lamp Target */}
          <div className="flex flex-col items-center justify-center md:col-span-3">
            <div className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-amber-400/60 bg-slate-900 font-mono text-xs font-extrabold text-amber-300">
              LAMP = 1
            </div>
            <span className="mt-2 text-xs font-semibold text-slate-400">Target Output</span>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmitGate}
            className="inline-flex h-12 items-center gap-2 rounded-xl bg-emerald-600 px-7 text-sm font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-45 whitespace-nowrap"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            <span>Test Pit Lamp Circuit</span>
          </button>
        </div>
      </div>
    );
  }

  // 4. Pit Lane Symbol Matrix (3x3)
  const grid = (payload.grid as string[][]) ?? [];
  const options = (payload.options as string[]) ?? [];

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-bold tracking-wider text-emerald-700 uppercase">
          Vault 1A · Pit Lane Symbol Matrix · {puzzle.max_points} pts
        </p>
        <h2 className="mt-1 text-2xl font-extrabold text-slate-900">
          {String(payload.title ?? 'Pit Lane Symbol Matrix')}
        </h2>
        <p className="mt-1 text-sm text-slate-600">{String(payload.prompt ?? '')}</p>
      </div>

      <div className="flex flex-col items-center gap-6 md:flex-row md:justify-center md:gap-12">
        <div className="grid grid-cols-3 gap-2.5 rounded-2xl border border-slate-200 bg-slate-100 p-4">
          {grid.flat().map((cell, idx) => {
            const isMissing = cell === '?';
            return (
              <div
                key={idx}
                className={`flex h-18 w-18 items-center justify-center rounded-xl border-2 text-3xl font-black ${
                  isMissing
                    ? 'border-rose-500 bg-rose-50 text-rose-600'
                    : 'border-slate-300 bg-white text-slate-900'
                }`}
              >
                {isMissing && selectedChoice ? selectedChoice : cell}
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-3">
          {options.map((sym) => {
            const active = selectedChoice === sym;
            return (
              <button
                key={sym}
                type="button"
                disabled={submitting}
                onClick={() => setSelectedChoice(sym)}
                className={`flex h-18 w-22 items-center justify-center rounded-xl border-2 text-3xl font-black transition-all ${
                  active
                    ? 'border-rose-600 bg-rose-600 text-white shadow-md'
                    : 'border-slate-300 bg-white text-slate-900 hover:border-slate-400 hover:bg-slate-50'
                }`}
              >
                {sym}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          disabled={!selectedChoice || submitting}
          onClick={() => selectedChoice && void onSubmit({ choice: selectedChoice })}
          className="inline-flex h-12 items-center gap-2 rounded-xl bg-emerald-600 px-7 text-sm font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-45 whitespace-nowrap"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          <span>Submit Missing Tile</span>
        </button>
      </div>
    </div>
  );
};
