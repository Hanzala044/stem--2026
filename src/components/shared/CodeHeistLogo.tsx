import React from 'react';

interface CodeHeistLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showVenue?: boolean;
  darkBg?: boolean;
}

export const CodeHeistLogo: React.FC<CodeHeistLogoProps> = ({
  size = 'lg',
  showVenue = false,
  darkBg = false,
}) => {
  const codeSize =
    size === 'lg'
      ? 'text-6xl sm:text-7xl'
      : size === 'md'
        ? 'text-4xl sm:text-5xl'
        : 'text-2xl';

  const heistSize =
    size === 'lg'
      ? 'text-7xl sm:text-8xl -mt-3'
      : size === 'md'
        ? 'text-5xl sm:text-6xl -mt-2'
        : 'text-3xl -mt-1';

  return (
    <div className="inline-flex flex-col items-center select-none">
      <div className="relative flex items-center gap-3 px-4 py-1">
        {/* Left Checkered Wing + Bracket */}
        <div className="flex items-center gap-1.5" aria-hidden="true">
          <div className="h-10 w-2.5 -skew-x-12 border-l-2 border-t-2 border-b-2 border-rose-500/80" />
          <div className="checkered-flag h-5 w-7 -skew-x-12 rounded-xs shadow-sm" />
        </div>

        {/* Stacked Metallic CODE + Crimson HEIST */}
        <div className="flex flex-col items-center leading-[0.86]">
          <span
            className={`font-display font-black italic tracking-tight ${codeSize} ${
              darkBg
                ? 'bg-gradient-to-b from-white via-slate-100 to-slate-300 bg-clip-text text-transparent drop-shadow-[0_3px_0_rgba(15,23,42,0.95)]'
                : 'bg-gradient-to-b from-slate-800 via-slate-900 to-slate-700 bg-clip-text text-transparent drop-shadow-[0_2px_0_rgba(255,255,255,0.9)]'
            }`}
            style={{ fontFamily: 'var(--font-display)' }}
          >
            CODE
          </span>
          <span
            className={`font-display font-black italic tracking-tight ${heistSize} bg-gradient-to-b from-rose-500 via-red-600 to-rose-700 bg-clip-text text-transparent drop-shadow-[0_4px_0_rgba(15,23,42,0.28)]`}
            style={{ fontFamily: 'var(--font-display)' }}
          >
            HEIST
          </span>
        </div>

        {/* Right Checkered Wing + Bracket */}
        <div className="flex items-center gap-1.5" aria-hidden="true">
          <div className="checkered-flag h-5 w-7 -skew-x-12 rounded-xs shadow-sm" />
          <div className="h-10 w-2.5 -skew-x-12 border-r-2 border-t-2 border-b-2 border-rose-500/80" />
        </div>
      </div>

      {showVenue && (
        <div
          className={`mt-2.5 flex items-center gap-2 text-xs font-semibold tracking-wider ${
            darkBg ? 'text-slate-200' : 'text-slate-600'
          }`}
        >
          <span>Anjuman Institute of Technology and Management</span>
          <span aria-hidden="true">·</span>
          <span className="font-bold text-rose-600">DS Lab Grand Prix</span>
        </div>
      )}
    </div>
  );
};
