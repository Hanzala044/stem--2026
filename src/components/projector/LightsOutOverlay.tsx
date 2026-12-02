import React, { useEffect, useRef, useState } from 'react';
import { soundEngine } from '../../lib/soundEngine';

interface LightsOutOverlayProps {
  startsAtIso: string | null;
  serverNowIso: string | null;
  playAudio?: boolean;
}

/**
 * Iconic Formula 1 Five-Red-Lights Countdown Overlay.
 * Synchronized to batch.starts_at across the Projector and all 20 lab PCs.
 */
export const LightsOutOverlay: React.FC<LightsOutOverlayProps> = ({
  startsAtIso,
  serverNowIso,
  playAudio = true,
}) => {
  const [litCount, setLitCount] = useState(0);
  const [lightsOut, setLightsOut] = useState(false);
  const lastBeepRef = useRef<number>(0);

  useEffect(() => {
    const offset = serverNowIso ? Date.parse(serverNowIso) - Date.now() : 0;
    const targetMs = startsAtIso ? Date.parse(startsAtIso) : Date.now() + offset + 5000;

    const update = () => {
      const now = Date.now() + offset;
      const remainingMs = targetMs - now;

      if (remainingMs <= 0) {
        setLitCount(0);
        setLightsOut(true);
        if (playAudio && lastBeepRef.current !== 6) {
          lastBeepRef.current = 6;
          soundEngine.playCountdownLight(6);
        }
        return;
      }

      const elapsedSec = Math.max(0, 5 - remainingMs / 1000);
      const nextLit = Math.min(5, Math.max(1, Math.ceil(elapsedSec)));
      setLitCount(nextLit);
      setLightsOut(false);

      if (playAudio && nextLit > lastBeepRef.current) {
        lastBeepRef.current = nextLit;
        soundEngine.playCountdownLight(nextLit);
      }
    };

    update();
    const id = window.setInterval(update, 80);
    return () => window.clearInterval(id);
  }, [startsAtIso, serverNowIso, playAudio]);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/92 backdrop-blur-sm"
      role="dialog"
      aria-label="Formula 1 Race Start Countdown"
    >
      <p className="font-mono text-sm font-bold tracking-[0.28em] text-slate-300">
        CODE HEIST GRAND PRIX
      </p>

      {/* F1 Overhead Starting Gantry */}
      <div className="mt-6 flex items-center gap-4 rounded-2xl border-4 border-slate-700 bg-slate-900 px-8 py-6 shadow-2xl sm:gap-6 sm:px-10">
        {[1, 2, 3, 4, 5].map((light) => {
          const isOn = !lightsOut && litCount >= light;
          return (
            <div
              key={light}
              className="flex flex-col items-center gap-3 rounded-xl bg-slate-950 p-3 border border-slate-800"
            >
              <div
                className={`h-12 w-12 rounded-full transition-all duration-100 sm:h-16 sm:w-16 ${
                  isOn
                    ? 'bg-red-500 shadow-[0_0_32px_#ef4444,inset_0_0_12px_#fecaca]'
                    : lightsOut
                      ? 'bg-emerald-500 shadow-[0_0_30px_#10b981]'
                      : 'bg-slate-800'
                }`}
              />
              <div
                className={`h-12 w-12 rounded-full transition-all duration-100 sm:h-16 sm:w-16 ${
                  isOn
                    ? 'bg-red-500 shadow-[0_0_32px_#ef4444,inset_0_0_12px_#fecaca]'
                    : lightsOut
                      ? 'bg-emerald-500 shadow-[0_0_30px_#10b981]'
                      : 'bg-slate-800'
                }`}
              />
            </div>
          );
        })}
      </div>

      <h2
        className={`mt-8 font-display text-6xl font-black italic tracking-wide sm:text-7xl ${
          lightsOut ? 'text-emerald-400' : 'text-white'
        }`}
        style={{ fontFamily: 'var(--font-display)' }}
      >
        {lightsOut ? 'LIGHTS OUT — GO!' : `GET READY... ${litCount} / 5`}
      </h2>
    </div>
  );
};
