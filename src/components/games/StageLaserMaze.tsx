import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Flag,
  KeyRound,
  RotateCcw,
  Zap,
} from 'lucide-react';
import type { PlayerPuzzle, SubmitAnswerResponse } from '../../types/game';

interface GridPos {
  x: number;
  y: number;
}

interface StageLaserMazeProps {
  puzzle: PlayerPuzzle;
  submitting: boolean;
  locked: boolean;
  onSubmit: (answer: Record<string, unknown>) => Promise<SubmitAnswerResponse | null>;
}

/**
 * Vault 3A — Laser Chicane Mazes (5x5 1-key & 6x6 2-key).
 * Keyboard Arrow/WASD + clickable D-Pad. Wall bumps reject softly without penalty.
 * Reaching the exit (with all keys), hitting a laser, or exhausting the move budget
 * submits the full move trace to rpc_submit_answer for authoritative server scoring.
 */
export const StageLaserMaze: React.FC<StageLaserMazeProps> = ({
  puzzle,
  submitting,
  locked,
  onSubmit,
}) => {
  const payload = puzzle.public_payload;
  const width = Number(payload.width ?? 5);
  const height = Number(payload.height ?? 5);
  const moveBudget = Number(payload.move_budget ?? 14);
  const start = (payload.start as GridPos) ?? { x: 0, y: 0 };
  const exitPos = (payload.exit as GridPos) ?? { x: width - 1, y: height - 1 };
  const keys = (payload.keys as GridPos[]) ?? [];
  const walls = (payload.walls as GridPos[]) ?? [];
  const lasers = (payload.lasers as GridPos[]) ?? [];

  const [pos, setPos] = useState<GridPos>(start);
  const [moves, setMoves] = useState<string[]>([]);
  const [collectedKeys, setCollectedKeys] = useState<string[]>([]);
  const [wallBounce, setWallBounce] = useState(false);

  const resetMaze = useCallback(() => {
    setPos(start);
    setMoves([]);
    setCollectedKeys([]);
    setWallBounce(false);
  }, [start.x, start.y]);

  useEffect(() => {
    resetMaze();
  }, [puzzle.question_id, resetMaze]);

  const tryMove = useCallback(
    (dir: 'U' | 'D' | 'L' | 'R') => {
      if (submitting || locked) return;
      const nx = pos.x + (dir === 'R' ? 1 : dir === 'L' ? -1 : 0);
      const ny = pos.y + (dir === 'D' ? 1 : dir === 'U' ? -1 : 0);

      // Wall or boundary bump: reject cleanly with ZERO penalty & no move spent
      const hitWall =
        nx < 0 ||
        nx >= width ||
        ny < 0 ||
        ny >= height ||
        walls.some((w) => w.x === nx && w.y === ny);

      if (hitWall) {
        setWallBounce(true);
        window.setTimeout(() => setWallBounce(false), 160);
        return;
      }

      const nextMoves = [...moves, dir];
      const cellKey = `${nx},${ny}`;
      const isKeyCell = keys.some((k) => k.x === nx && k.y === ny);
      const nextKeys =
        isKeyCell && !collectedKeys.includes(cellKey)
          ? [...collectedKeys, cellKey]
          : collectedKeys;

      setPos({ x: nx, y: ny });
      setMoves(nextMoves);
      setCollectedKeys(nextKeys);

      const hitLaser = lasers.some((l) => l.x === nx && l.y === ny);
      const allKeysCollected = nextKeys.length >= keys.length;
      const reachedExit = nx === exitPos.x && ny === exitPos.y && allKeysCollected;
      const outOfMoves = nextMoves.length >= moveBudget && !reachedExit;

      if (hitLaser || reachedExit || outOfMoves) {
        void onSubmit({ moves: nextMoves }).then((res) => {
          if (res && !res.is_correct) {
            // Reset board for next attempt once breakdown finishes
            resetMaze();
          }
        });
      }
    },
    [
      submitting,
      locked,
      pos,
      width,
      height,
      walls,
      moves,
      keys,
      collectedKeys,
      lasers,
      exitPos,
      moveBudget,
      onSubmit,
      resetMaze,
    ]
  );

  // Keyboard Arrow Keys & WASD Support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (locked || submitting) return;
      if (['ArrowUp', 'w', 'W'].includes(e.key)) {
        e.preventDefault();
        tryMove('U');
      } else if (['ArrowDown', 's', 'S'].includes(e.key)) {
        e.preventDefault();
        tryMove('D');
      } else if (['ArrowLeft', 'a', 'A'].includes(e.key)) {
        e.preventDefault();
        tryMove('L');
      } else if (['ArrowRight', 'd', 'D'].includes(e.key)) {
        e.preventDefault();
        tryMove('R');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tryMove, locked, submitting]);

  const remainingMoves = Math.max(0, moveBudget - moves.length);
  const exitUnlocked = collectedKeys.length >= keys.length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-wider text-rose-700 uppercase">
            Vault 3A · Laser Chicane Maze ({width}×{height}) · {puzzle.max_points} pts
          </p>
          <h2 className="mt-1 text-2xl font-extrabold text-slate-900">
            {String(payload.title ?? 'Laser Chicane Maze')}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{String(payload.prompt ?? '')}</p>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold">
          <div>
            <span className="block text-[10px] text-slate-500">MOVES LEFT</span>
            <span
              className={`font-mono text-xl font-black tabular-nums ${
                remainingMoves <= 3 ? 'text-rose-600' : 'text-slate-900'
              }`}
            >
              {remainingMoves} / {moveBudget}
            </span>
          </div>
          <div className="border-l border-slate-200 pl-4">
            <span className="block text-[10px] text-slate-500">KEYS</span>
            <span className="font-mono text-xl font-black tabular-nums text-amber-600">
              {collectedKeys.length} / {keys.length}
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
        {/* Maze Board */}
        <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-slate-900 bg-slate-950 p-5 lg:col-span-7">
          <div
            className={`grid gap-1.5 transition-transform duration-100 ${
              wallBounce ? 'translate-x-1' : ''
            }`}
            style={{ gridTemplateColumns: `repeat(${width}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: width * height }, (_, idx) => {
              const x = idx % width;
              const y = Math.floor(idx / width);
              const cellKey = `${x},${y}`;
              const isPlayer = pos.x === x && pos.y === y;
              const isWall = walls.some((w) => w.x === x && w.y === y);
              const isLaser = lasers.some((l) => l.x === x && l.y === y);
              const isKey =
                keys.some((k) => k.x === x && k.y === y) && !collectedKeys.includes(cellKey);
              const isExit = exitPos.x === x && exitPos.y === y;

              return (
                <div
                  key={cellKey}
                  className={`flex items-center justify-center rounded-lg border font-mono text-xs font-bold ${
                    width === 6 ? 'h-12 w-12 sm:h-13 sm:w-13' : 'h-14 w-14 sm:h-15 sm:w-15'
                  } ${
                    isWall
                      ? 'border-slate-600 bg-slate-700 text-slate-400'
                      : isLaser
                        ? 'border-rose-500 bg-rose-600/30 text-rose-300 shadow-[inset_0_0_12px_rgba(244,63,94,0.6)]'
                        : isExit
                          ? exitUnlocked
                            ? 'border-emerald-400 bg-emerald-500/30 text-emerald-200'
                            : 'border-amber-500/60 bg-amber-950/50 text-amber-300'
                          : 'border-slate-800 bg-slate-900 text-slate-600'
                  }`}
                >
                  {isPlayer ? (
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-400 font-mono text-sm font-black text-slate-950 shadow-lg">
                      F1
                    </span>
                  ) : isLaser ? (
                    <Zap className="h-5 w-5 text-rose-400" />
                  ) : isKey ? (
                    <KeyRound className="h-5 w-5 text-amber-400" />
                  ) : isExit ? (
                    <Flag className={`h-5 w-5 ${exitUnlocked ? 'text-emerald-300' : 'text-amber-500/70'}`} />
                  ) : isWall ? (
                    '▓'
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>

        {/* On-Screen D-Pad & Legend */}
        <div className="flex flex-col items-center justify-center gap-5 rounded-2xl border border-slate-200 bg-slate-50 p-6 lg:col-span-5">
          <p className="text-xs font-bold text-slate-600">
            Use Keyboard Arrows / WASD or Tap D-Pad
          </p>

          <div className="grid grid-cols-3 gap-2">
            <div />
            <button
              type="button"
              disabled={locked || submitting}
              onClick={() => tryMove('U')}
              aria-label="Move Up"
              className="flex h-14 w-14 items-center justify-center rounded-xl border-2 border-slate-300 bg-white text-slate-900 shadow-xs hover:border-slate-900 active:bg-slate-100"
            >
              <ArrowUp className="h-6 w-6" />
            </button>
            <div />
            <button
              type="button"
              disabled={locked || submitting}
              onClick={() => tryMove('L')}
              aria-label="Move Left"
              className="flex h-14 w-14 items-center justify-center rounded-xl border-2 border-slate-300 bg-white text-slate-900 shadow-xs hover:border-slate-900 active:bg-slate-100"
            >
              <ArrowLeft className="h-6 w-6" />
            </button>
            <button
              type="button"
              disabled={locked || submitting}
              onClick={() => tryMove('D')}
              aria-label="Move Down"
              className="flex h-14 w-14 items-center justify-center rounded-xl border-2 border-slate-300 bg-white text-slate-900 shadow-xs hover:border-slate-900 active:bg-slate-100"
            >
              <ArrowDown className="h-6 w-6" />
            </button>
            <button
              type="button"
              disabled={locked || submitting}
              onClick={() => tryMove('R')}
              aria-label="Move Right"
              className="flex h-14 w-14 items-center justify-center rounded-xl border-2 border-slate-300 bg-white text-slate-900 shadow-xs hover:border-slate-900 active:bg-slate-100"
            >
              <ArrowRight className="h-6 w-6" />
            </button>
          </div>

          <button
            type="button"
            disabled={moves.length === 0 || locked || submitting}
            onClick={resetMaze}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-45 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Restart Run</span>
          </button>

          <div className="w-full space-y-1.5 border-t border-slate-200 pt-3 text-xs text-slate-600">
            <p>
              <strong className="text-slate-900">Wall Bump:</strong> Safe (no penalty, no move lost).
            </p>
            <p>
              <strong className="text-rose-700">Red Laser Trap:</strong> Instant 10s Breakdown!
            </p>
            <p>
              <strong className="text-emerald-700">Efficiency Bonus:</strong> Fewer moves = up to +20 bonus pts.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
