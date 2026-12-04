import React from 'react';
import { Link } from 'react-router-dom';
import { Bug, Play } from 'lucide-react';
import { GameTestBench } from '../components/admin/GameTestBench';

export const TestingPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-slate-200 bg-white px-4 py-4 sm:px-6">
        <span
          className="font-display text-2xl font-black italic tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          CODE <span className="text-rose-600">HEIST</span> QA Bench
        </span>

        <nav className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm font-semibold text-slate-600">
          <Link to="/play" className="inline-flex items-center gap-1.5 hover:text-slate-900 transition-colors whitespace-nowrap">
            <Play className="h-3.5 w-3.5 text-emerald-600" />
            <span>Player Kiosk</span>
          </Link>
          <Link to="/admin" className="hover:text-slate-900 transition-colors whitespace-nowrap">
            Admin Console
          </Link>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-8 space-y-6">
        <div className="rounded-2xl border border-sky-200 bg-sky-50/70 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Bug className="h-5 w-5 text-sky-600 shrink-0 mt-0.5" />
            <div>
              <h1 className="text-sm font-extrabold text-slate-900">
                Individual Game Testing Mode
              </h1>
              <p className="text-xs text-slate-600 mt-0.5">
                Launch a game from any vault to test controls, audio, timers, and gameplay. Use <strong>Reset All Test Runs</strong> anytime to replay from scratch.
              </p>
            </div>
          </div>
        </div>

        <GameTestBench />
      </main>
    </div>
  );
};
