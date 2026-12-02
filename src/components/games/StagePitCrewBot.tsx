import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  KeyRound,
  Loader2,
  Lock,
  Play,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { PlayerPuzzle, SubmitAnswerResponse } from '../../types/game';

interface GridPos {
  x: number;
  y: number;
}

interface BotTraceStep {
  x: number;
  y: number;
  dir: 'N' | 'E' | 'S' | 'W';
  action: string;
  hasKey: boolean;
  vaultOpened: boolean;
  crashed: boolean;
}

type BotBlock = string | { op: string; times?: number; body?: string[] };

const BLOCK_LABELS: Record<string, { label: string; color: string }> = {
  MOVE: { label: 'MOVE FORWARD', color: 'bg-sky-600 text-white' },
  TURN_LEFT: { label: 'TURN LEFT ↺', color: 'bg-indigo-600 text-white' },
  TURN_RIGHT: { label: 'TURN RIGHT ↻', color: 'bg-indigo-600 text-white' },
  COLLECT_KEY: { label: 'COLLECT KEY', color: 'bg-amber-500 text-slate-950' },
  OPEN_VAULT: { label: 'OPEN VAULT', color: 'bg-emerald-600 text-white' },
  IF_OBSTACLE_TURN_RIGHT: { label: 'IF WALL → TURN RIGHT', color: 'bg-violet-600 text-white' },
  IF_OBSTACLE_TURN_LEFT: { label: 'IF WALL → TURN LEFT', color: 'bg-violet-600 text-white' },
  REPEAT_2_MOVE: { label: 'REPEAT 2× MOVE', color: 'bg-rose-600 text-white' },
  REPEAT_3_MOVE: { label: 'REPEAT 3× MOVE', color: 'bg-rose-600 text-white' },
};

function normalizeStarterBlocks(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw as BotBlock[]) {
    if (typeof item === 'string') {
      out.push(item);
    } else if (item && typeof item === 'object') {
      if (item.op === 'REPEAT') {
        out.push(item.times === 3 ? 'REPEAT_3_MOVE' : 'REPEAT_2_MOVE');
      } else if (item.op) {
        out.push(item.op);
      }
    }
  }
  return out;
}

function serializeBlocksForRpc(blocks: string[]): BotBlock[] {
  return blocks.map((b) => {
    if (b === 'REPEAT_2_MOVE') return { op: 'REPEAT', times: 2, body: ['MOVE'] };
    if (b === 'REPEAT_3_MOVE') return { op: 'REPEAT', times: 3, body: ['MOVE'] };
    return b;
  });
}

const DIR_ROTATION: Record<string, string> = {
  N: '-rotate-90',
  E: 'rotate-0',
  S: 'rotate-90',
  W: 'rotate-180',
};

interface StagePitCrewBotProps {
  puzzle: PlayerPuzzle;
  submitting: boolean;
  onSubmit: (answer: Record<string, unknown>) => Promise<SubmitAnswerResponse | null>;
}

/**
 * Vault 2B — Pit Crew Bot Block-Coding Debugger.
 * Reorder or add visual instruction blocks, hit RUN, and watch the authoritative
 * PostgreSQL AST simulation trace play step-by-step on the grid.
 */
export const StagePitCrewBot: React.FC<StagePitCrewBotProps> = ({
  puzzle,
  submitting,
  onSubmit,
}) => {
  const payload = puzzle.public_payload;
  const width = Number(payload.width ?? 5);
  const height = Number(payload.height ?? 4);
  const start = (payload.start as { x: number; y: number; dir: 'N' | 'E' | 'S' | 'W' }) ?? {
    x: 0,
    y: 0,
    dir: 'E',
  };
  const keyPos = (payload.key as GridPos) ?? { x: 2, y: 1 };
  const vaultPos = (payload.vault as GridPos) ?? { x: 4, y: 1 };
  const walls = (payload.walls as GridPos[]) ?? [];
  const rawPalette = (payload.palette as string[]) ?? [
    'MOVE',
    'TURN_LEFT',
    'TURN_RIGHT',
    'COLLECT_KEY',
    'OPEN_VAULT',
  ];

  const palette = rawPalette.flatMap((op) =>
    op === 'REPEAT' ? ['REPEAT_2_MOVE', 'REPEAT_3_MOVE'] : [op]
  );

  const [blocks, setBlocks] = useState<string[]>(() =>
    normalizeStarterBlocks(payload.starter_blocks)
  );
  const [botState, setBotState] = useState<BotTraceStep>({
    x: start.x,
    y: start.y,
    dir: start.dir,
    action: 'START',
    hasKey: false,
    vaultOpened: false,
    crashed: false,
  });
  const [animating, setAnimating] = useState(false);

  useEffect(() => {
    setBlocks(normalizeStarterBlocks(payload.starter_blocks));
    setBotState({
      x: start.x,
      y: start.y,
      dir: start.dir,
      action: 'START',
      hasKey: false,
      vaultOpened: false,
      crashed: false,
    });
    setAnimating(false);
  }, [puzzle.question_id]);

  const moveBlock = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= blocks.length) return;
    setBlocks((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[nextIdx];
      copy[nextIdx] = temp;
      return copy;
    });
  };

  const removeBlock = (index: number) => {
    setBlocks((prev) => prev.filter((_, idx) => idx !== index));
  };

  const addBlock = (op: string) => {
    if (blocks.length >= 24) return;
    setBlocks((prev) => [...prev, op]);
  };

  const handleRunProgram = async () => {
    if (blocks.length === 0 || submitting || animating) return;
    const res = await onSubmit({ blocks: serializeBlocksForRpc(blocks) });
    const trace = (res?.extra?.trace as BotTraceStep[] | undefined) ?? [];

    if (trace.length > 0) {
      setAnimating(true);
      for (let i = 0; i < trace.length; i++) {
        setBotState(trace[i]);
        await new Promise((resolve) => window.setTimeout(resolve, 210));
      }
      setAnimating(false);
    }
  };

  const isWall = (x: number, y: number) => walls.some((w) => w.x === x && w.y === y);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-wider text-amber-700 uppercase">
            Vault 2B · Pit Crew Bot · {puzzle.max_points} pts · Runs {puzzle.attempts}/
            {puzzle.max_attempts}
          </p>
          <h2 className="mt-1 text-2xl font-extrabold text-slate-900">
            {String(payload.title ?? 'Pit Crew Bot Mission')}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{String(payload.prompt ?? '')}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Top-Down Pit Lane Grid */}
        <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-slate-900 bg-slate-950 p-5 lg:col-span-6">
          <div
            className="grid gap-1.5"
            style={{ gridTemplateColumns: `repeat(${width}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: width * height }, (_, idx) => {
              const x = idx % width;
              const y = Math.floor(idx / width);
              const wall = isWall(x, y);
              const hasKeyHere = keyPos.x === x && keyPos.y === y && !botState.hasKey;
              const isVault = vaultPos.x === x && vaultPos.y === y;
              const isBot = botState.x === x && botState.y === y;

              return (
                <div
                  key={`${x}-${y}`}
                  className={`relative flex h-14 w-14 items-center justify-center rounded-lg border text-xs font-bold sm:h-16 sm:w-16 ${
                    wall
                      ? 'border-rose-500/50 bg-rose-950/90 text-rose-300'
                      : isVault
                        ? botState.vaultOpened
                          ? 'border-emerald-400 bg-emerald-500/30 text-emerald-200'
                          : 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-slate-700 bg-slate-900 text-slate-500'
                  }`}
                >
                  {wall && <span className="font-mono text-base font-black">▓</span>}
                  {!wall && hasKeyHere && !isBot && (
                    <KeyRound className="h-6 w-6 text-amber-400 drop-shadow" />
                  )}
                  {!wall && isVault && !isBot && (
                    <Lock className="h-6 w-6 text-emerald-400" />
                  )}
                  {isBot && (
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-lg font-mono text-lg font-black shadow-lg transition-transform duration-150 ${
                        botState.crashed
                          ? 'bg-rose-600 text-white'
                          : 'bg-sky-400 text-slate-950'
                      } ${DIR_ROTATION[botState.dir] ?? ''}`}
                    >
                      ➤
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-4 flex items-center gap-4 text-xs font-semibold text-slate-300">
            <span>Bot: {botState.dir}</span>
            <span aria-hidden="true">·</span>
            <span className={botState.hasKey ? 'text-amber-300' : 'text-slate-400'}>
              Key: {botState.hasKey ? 'COLLECTED' : 'MISSING'}
            </span>
            <span aria-hidden="true">·</span>
            <span className={botState.vaultOpened ? 'text-emerald-400' : 'text-slate-400'}>
              Vault: {botState.vaultOpened ? 'OPEN' : 'LOCKED'}
            </span>
          </div>
        </div>

        {/* Right: Block Code Editor */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50 p-4 lg:col-span-6">
          <div>
            <p className="text-xs font-bold text-slate-700">Add Instruction Block</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {palette.map((op) => {
                const meta = BLOCK_LABELS[op] ?? {
                  label: op,
                  color: 'bg-slate-700 text-white',
                };
                return (
                  <button
                    key={op}
                    type="button"
                    disabled={submitting || animating}
                    onClick={() => addBlock(op)}
                    className={`rounded-lg px-2.5 py-1.5 font-mono text-[11px] font-extrabold shadow-xs transition-opacity hover:opacity-90 disabled:opacity-45 ${meta.color}`}
                  >
                    + {meta.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex items-center justify-between">
              <p className="text-xs font-bold text-slate-700">
                Program Sequence ({blocks.length} blocks)
              </p>
              <button
                type="button"
                disabled={submitting || animating}
                onClick={() => setBlocks(normalizeStarterBlocks(payload.starter_blocks))}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Starter</span>
              </button>
            </div>

            <ol className="mt-2 max-h-56 space-y-1.5 overflow-y-auto pr-1">
              {blocks.length === 0 && (
                <li className="rounded-lg border border-dashed border-slate-300 py-5 text-center text-xs text-slate-400">
                  Click blocks above to build your Pit Crew Bot program.
                </li>
              )}
              {blocks.map((op, idx) => {
                const meta = BLOCK_LABELS[op] ?? {
                  label: op,
                  color: 'bg-slate-800 text-white',
                };
                return (
                  <li
                    key={`${op}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 font-mono text-[11px] font-bold tabular-nums text-slate-400">
                        {idx + 1}.
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[11px] font-extrabold ${meta.color}`}
                      >
                        {meta.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0 || submitting || animating}
                        onClick={() => moveBlock(idx, -1)}
                        className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                        aria-label="Move block up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === blocks.length - 1 || submitting || animating}
                        onClick={() => moveBlock(idx, 1)}
                        className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                        aria-label="Move block down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={submitting || animating}
                        onClick={() => removeBlock(idx)}
                        className="rounded p-1 text-rose-500 hover:bg-rose-50 disabled:opacity-30"
                        aria-label="Remove block"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="mt-4 flex justify-end border-t border-slate-200 pt-3">
            <button
              type="button"
              disabled={blocks.length === 0 || submitting || animating}
              onClick={() => void handleRunProgram()}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-45 whitespace-nowrap"
            >
              {submitting || animating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              <span>{animating ? 'Running Bot...' : 'RUN PROGRAM'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
