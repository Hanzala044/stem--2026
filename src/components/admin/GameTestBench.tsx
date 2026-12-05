import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Gamepad2,
  RotateCcw,
} from 'lucide-react';

interface TestGameSpec {
  id: string;
  practiceKey: string;
  title: string;
  vault: 1 | 2 | 3;
  stageLabel: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  durationLabel: string;
  route: string;
  description: string;
}

const TEST_GAMES: TestGameSpec[] = [
  {
    id: 'robo_ignite',
    practiceKey: 'robo_circuit_1',
    title: 'Robo Ignite',
    vault: 1,
    stageLabel: 'Vault 1 · Stage 1',
    difficulty: 'Easy',
    durationLabel: '5:00',
    route: '/robo-ignite',
    description: 'Circuit logic routing & ignition sequence.',
  },
  {
    id: 'gravity_rush',
    practiceKey: 'gravity_rush',
    title: 'Gravity Rush',
    vault: 1,
    stageLabel: 'Vault 1 · Stage 2',
    difficulty: 'Easy',
    durationLabel: '5:00',
    route: '/gravity-rush',
    description: 'Lunar lander thrust & safe touchdown telemetry.',
  },
  {
    id: 'mars_rover_crew',
    practiceKey: 'mars_rover_crew',
    title: 'Mars Rover Crew',
    vault: 1,
    stageLabel: 'Vault 1 · Stage 3',
    difficulty: 'Easy',
    durationLabel: '5:00',
    route: '/mars-rover-crew',
    description: 'Co-op pathfinding & hazard avoidance.',
  },
  {
    id: 'lapdoku',
    practiceKey: 'lapdoku',
    title: 'LapDoku',
    vault: 1,
    stageLabel: 'Vault 1 · Stage 4',
    difficulty: 'Easy',
    durationLabel: '5:00',
    route: '/lapdoku',
    description: '5×5, 6×6, and 7×7 color-zone laptop logic grids.',
  },
  {
    id: 'triple_threat',
    practiceKey: 'triple_threat',
    title: 'Triple Threat',
    vault: 1,
    stageLabel: 'Vault 1 · Stage 5',
    difficulty: 'Easy',
    durationLabel: '5:00',
    route: '/triple-threat',
    description: 'Memory Matrix, Phrase Hunter & Word Ninja gauntlet.',
  },
  {
    id: 'slop_shift',
    practiceKey: 'slop_shift',
    title: 'Slop Shift',
    vault: 2,
    stageLabel: 'Vault 2 · Stage 1',
    difficulty: 'Medium',
    durationLabel: '7:00',
    route: '/slop-shift',
    description: 'Solo factory hauling — deliver two buckets one at a time.',
  },
  {
    id: 'apex_formula',
    practiceKey: 'apex_formula',
    title: 'Apex Formula',
    vault: 2,
    stageLabel: 'Vault 2 · Stage 2',
    difficulty: 'Medium',
    durationLabel: '7:00',
    route: '/apex-formula',
    description: 'Co-op combat Grand Prix racing & drift boosts.',
  },
  {
    id: 'bomb_pass',
    practiceKey: 'bomb_pass',
    title: 'Bomb Pass Arena',
    vault: 3,
    stageLabel: 'Vault 3 · Game 1',
    difficulty: 'Hard',
    durationLabel: '15:00',
    route: '/bomb-pass',
    description: 'Solve, pass, and stay alive. The last team standing wins.',
  },
];

const BOARD_KEY = 'robo_ignite_leaderboard_v1';
const TEAM_KEY = 'robo_ignite_team_name_v1';

function readPracticeResults(): Record<string, number> {
  try {
    const teamName = localStorage.getItem(TEAM_KEY);
    if (!teamName) return {};
    const raw = JSON.parse(localStorage.getItem(BOARD_KEY) ?? '[]');
    if (!Array.isArray(raw)) return {};
    const entry = raw.find((r: { name?: string }) => r?.name === teamName) as
      | { results?: Record<string, number> }
      | undefined;
    return entry?.results ?? {};
  } catch {
    return {};
  }
}

export const GameTestBench: React.FC = () => {
  const [results, setResults] = useState<Record<string, number>>(() => readPracticeResults());
  const [vaultFilter, setVaultFilter] = useState<'all' | TestGameSpec['vault']>('all');
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setResults(readPracticeResults());
    window.addEventListener('storage', sync);
    window.addEventListener('focus', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('focus', sync);
    };
  }, []);

  const handleResetAll = () => {
    try {
      localStorage.removeItem(BOARD_KEY);
    } catch {
      // Ignore storage errors
    }
    setResults({});
    setResetNotice('Cleared local test runs — all games are ready to replay from scratch.');
    window.setTimeout(() => setResetNotice(null), 3500);
  };

  const handleResetSingle = (practiceKey: string, title: string) => {
    try {
      const teamName = localStorage.getItem(TEAM_KEY);
      const raw = JSON.parse(localStorage.getItem(BOARD_KEY) ?? '[]');
      if (teamName && Array.isArray(raw)) {
        const updated = raw.map((row: { name?: string; results?: Record<string, number>; score?: number; circuits?: number }) => {
          if (row?.name !== teamName || !row.results) return row;
          const nextResults = { ...row.results };
          const removedPts = nextResults[practiceKey] ?? 0;
          delete nextResults[practiceKey];
          return {
            ...row,
            score: Math.max(0, (row.score ?? 0) - removedPts),
            circuits: Object.keys(nextResults).length,
            results: nextResults,
          };
        });
        localStorage.setItem(BOARD_KEY, JSON.stringify(updated));
      }
    } catch {
      // Ignore storage errors
    }
    setResults(readPracticeResults());
    setResetNotice(`Reset test state for ${title}.`);
    window.setTimeout(() => setResetNotice(null), 3000);
  };

  const visibleGames = TEST_GAMES.filter((g) => vaultFilter === 'all' || g.vault === vaultFilter);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2 text-rose-600">
            <Gamepad2 className="h-4 w-4" />
            <span className="text-xs font-bold tracking-wider uppercase">QA &amp; Stage Launcher</span>
          </div>
          <h2 className="mt-1 text-xl font-extrabold tracking-tight text-slate-900">
            Game Test Bench
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Launch any individual game directly in a new tab without running a full batch or unlocking earlier stages.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setVaultFilter('all')}
              className={`rounded-md px-3 py-1.5 transition-colors ${
                vaultFilter === 'all' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All ({TEST_GAMES.length})
            </button>
            <button
              type="button"
              onClick={() => setVaultFilter(1)}
              className={`rounded-md px-3 py-1.5 transition-colors ${
                vaultFilter === 1 ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Vault 1 · Easy
            </button>
            <button
              type="button"
              onClick={() => setVaultFilter(2)}
              className={`rounded-md px-3 py-1.5 transition-colors ${
                vaultFilter === 2 ? 'bg-amber-600 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Vault 2 · Medium ({TEST_GAMES.filter((game) => game.vault === 2).length})
            </button>
            <button
              type="button"
              onClick={() => setVaultFilter(3)}
              className={`rounded-md px-3 py-1.5 transition-colors ${
                vaultFilter === 3 ? 'bg-rose-600 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Vault 3 · Hard ({TEST_GAMES.filter((game) => game.vault === 3).length})
            </button>
          </div>

          <button
            type="button"
            onClick={handleResetAll}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset All Test Runs</span>
          </button>
        </div>
      </div>

      {resetNotice && (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{resetNotice}</span>
        </div>
      )}

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {visibleGames.map((game) => {
          const testedScore = results[game.practiceKey];
          const difficultyStyle = {
            Easy: 'bg-emerald-100 text-emerald-800',
            Medium: 'bg-amber-100 text-amber-800',
            Hard: 'bg-rose-100 text-rose-800',
          }[game.difficulty];

          return (
            <div
              key={game.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-4 transition-colors hover:border-slate-300 hover:bg-white"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold ${
                      difficultyStyle
                    }`}
                  >
                    {game.difficulty}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                    <Clock className="h-3 w-3" />
                    {game.durationLabel}
                  </span>
                </div>

                <p className="mt-2 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                  {game.stageLabel}
                </p>
                <h3 className="mt-0.5 text-base font-extrabold text-slate-900">{game.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{game.description}</p>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-200/70">
                {testedScore !== undefined && (
                  <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-emerald-700">
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Last test: +{testedScore} pts
                    </span>
                    <button
                      type="button"
                      onClick={() => handleResetSingle(game.practiceKey, game.title)}
                      className="text-slate-500 underline hover:text-slate-800"
                    >
                      Clear
                    </button>
                  </div>
                )}

                <a
                  href={game.route}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-rose-600"
                >
                  <span>Test {game.title}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
