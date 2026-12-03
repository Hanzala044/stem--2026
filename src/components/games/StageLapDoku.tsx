import { useEffect, useRef, useState } from 'react';
import type { SubmitAnswerResponse } from '../../types/game';

interface Props {
  boards?: string;
  maxPoints: number;
  locked: boolean;
  onSubmit: (answer: Record<string, unknown>) => Promise<SubmitAnswerResponse | null>;
}

export function StageLapDoku({ boards, maxPoints, locked, onSubmit }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [choice, setChoice] = useState('');

  useEffect(() => {
    function receiveFinish(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow) return;
      const result = event.data;
      if (result?.type === 'lapdoku-finished' && typeof result.choice === 'string' &&
          /^[0-4]{5}\/[0-5]{6}\/[0-6]{7}$/.test(result.choice)) {
        setChoice(result.choice);
      }
    }
    window.addEventListener('message', receiveFinish);
    return () => window.removeEventListener('message', receiveFinish);
  }, []);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black">LapDoku</h2>
          <p className="text-sm font-semibold text-slate-600">
            Clear the three timed laptop grids to earn {maxPoints} race points.
          </p>
        </div>
        {choice && (
          <button type="button" disabled={locked} onClick={() => onSubmit({ laptops: choice })}
            className="rounded-xl bg-emerald-700 px-5 py-3 font-bold text-white disabled:opacity-50">
            Submit and continue
          </button>
        )}
      </div>
      <iframe ref={frame} title="LapDoku — Code Heist Edition"
        src={boards ? `/games/lapdoku.html#boards=${encodeURIComponent(boards)}` : '/games/lapdoku.html'}
        className="block h-[82dvh] min-h-96 w-full rounded-xl border border-sky-200" />
    </div>
  );
}
