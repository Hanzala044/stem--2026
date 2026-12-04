import type { BombTensionLevel } from '../../../lib/bombPass';

interface BombGraphicProps {
  tension?: BombTensionLevel;
  exploded?: boolean;
  size?: 'xs' | 'sm' | 'hand' | 'md' | 'lg';
  className?: string;
}

export function BombGraphic({
  tension = 0,
  exploded = false,
  size = 'lg',
  className = '',
}: BombGraphicProps) {
  const dimensions =
    size === 'xs'
      ? 'w-10 h-10'
      : size === 'sm'
        ? 'w-14 h-14'
        : size === 'hand'
          ? 'w-20 h-20'
          : size === 'md'
            ? 'w-28 h-28'
            : 'w-44 h-44 sm:w-48 sm:h-48';

  if (exploded) {
    return (
      <div className={`relative flex items-center justify-center ${dimensions} ${className}`}>
        <svg viewBox="0 0 200 200" className="w-full h-full drop-shadow-[0_0_32px_rgba(239,68,68,0.8)]">
          <defs>
            <radialGradient id="blastCore" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="45%" stopColor="#F97316" />
              <stop offset="100%" stopColor="#DC2626" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="100" cy="100" r="92" fill="url(#blastCore)" />
          <path
            d="M100 10 L120 56 L170 32 L146 80 L194 100 L146 120 L170 168 L120 144 L100 190 L80 144 L30 168 L54 120 L6 100 L54 80 L30 32 L80 56 Z"
            fill="#F97316"
            stroke="#FEF08A"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <path
            d="M100 40 L113 75 L148 60 L131 94 L164 105 L127 119 L142 152 L109 133 L96 166 L83 131 L50 148 L67 115 L34 100 L69 85 L55 52 L88 69 Z"
            fill="#FEF08A"
          />
        </svg>
      </div>
    );
  }

  const animClass =
    tension === 3
      ? 'animate-bomb-3'
      : tension === 2
        ? 'animate-bomb-2'
        : tension === 1
          ? 'animate-bomb-1'
          : 'animate-bomb-0';

  const glowColor =
    tension === 3
      ? 'rgba(239, 68, 68, 0.7)'
      : tension === 2
        ? 'rgba(249, 115, 22, 0.55)'
        : tension === 1
          ? 'rgba(245, 158, 11, 0.35)'
          : 'rgba(249, 115, 22, 0.2)';

  const fusePath =
    tension === 3
      ? 'M108 56 Q113 42 120 38'
      : tension === 2
        ? 'M108 56 Q118 36 134 32'
        : tension === 1
          ? 'M108 56 Q124 30 148 28'
          : 'M108 56 Q128 24 160 28';

  const sparkX = tension === 3 ? 120 : tension === 2 ? 134 : tension === 1 ? 148 : 160;
  const sparkY = tension === 3 ? 38 : tension === 2 ? 32 : tension === 1 ? 28 : 28;

  const rimColor =
    tension === 3
      ? '#EF4444'
      : tension === 2
        ? '#F97316'
        : tension === 1
          ? '#F59E0B'
          : '#64748B';

  return (
    <div
      className={`relative flex items-center justify-center select-none ${dimensions} ${animClass} ${className}`}
      style={{ filter: `drop-shadow(0 0 ${tension >= 2 ? 22 : 12}px ${glowColor})` }}
    >
      <svg viewBox="0 0 200 200" className="w-full h-full overflow-visible">
        <defs>
          <radialGradient id={`bombBody-${size}-${tension}`} cx="36%" cy="32%" r="65%">
            <stop offset="0%" stopColor={tension >= 2 ? '#9A3412' : '#475569'} />
            <stop offset="48%" stopColor={tension === 3 ? '#450A0A' : '#1E2430'} />
            <stop offset="100%" stopColor="#090B10" />
          </radialGradient>
        </defs>

        {/* Warning Glow Ring */}
        {tension >= 2 && (
          <circle
            cx="100"
            cy="122"
            r={tension === 3 ? 72 : 66}
            fill="none"
            stroke={tension === 3 ? '#EF4444' : '#F97316'}
            strokeWidth={tension === 3 ? 4 : 2.5}
            opacity={tension === 3 ? 0.65 : 0.4}
          />
        )}

        {/* Fuse Neck Cap */}
        <rect
          x="84"
          y="50"
          width="32"
          height="18"
          rx="6"
          fill="#334155"
          stroke={rimColor}
          strokeWidth="3"
          transform="rotate(8 100 59)"
        />

        {/* Burning Fuse Cord */}
        <path
          d={fusePath}
          fill="none"
          stroke="#D6B37C"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path
          d={fusePath}
          fill="none"
          stroke="#926C39"
          strokeWidth="2.5"
          strokeDasharray="4 4"
          strokeLinecap="round"
        />

        {/* Smoke Particles rising from Fuse Tip */}
        <g transform={`translate(${sparkX}, ${sparkY})`}>
          <circle cx="-4" cy="-8" r="7" fill="#94A3B8" className="animate-smoke-1" />
          <circle cx="6" cy="-10" r="5.5" fill="#CBD5E1" className="animate-smoke-2" />
        </g>

        {/* Animated Fuse Spark */}
        <g transform={`translate(${sparkX}, ${sparkY})`}>
          <circle
            cx="0"
            cy="0"
            r={tension >= 2 ? 19 : 14}
            fill={tension === 3 ? '#EF4444' : '#F97316'}
            opacity="0.38"
          />
          <path
            className="animate-spark"
            d="M0 -16 L4 -4 L16 0 L4 4 L0 16 L-4 4 L-16 0 L-4 -4 Z"
            fill="#FACC15"
            stroke="#F97316"
            strokeWidth="1.5"
          />
          <circle cx="0" cy="0" r="4.5" fill="#FFFFFF" />
        </g>

        {/* Round Dark Bomb Body */}
        <circle
          cx="100"
          cy="122"
          r="56"
          fill={`url(#bombBody-${size}-${tension})`}
          stroke={rimColor}
          strokeWidth="4"
        />

        {/* Specular 3D Highlight */}
        <ellipse
          cx="77"
          cy="97"
          rx="16"
          ry="9"
          transform="rotate(-28 77 97)"
          fill="#FFFFFF"
          opacity="0.2"
        />

        {/* Warning Heat Cracks */}
        {tension >= 2 && (
          <g
            stroke={tension === 3 ? '#FCA5A5' : '#FB923C'}
            strokeWidth="3"
            strokeLinecap="round"
            fill="none"
            opacity={tension === 3 ? 0.95 : 0.7}
          >
            <path d="M58 128 L72 135 L68 148" />
            <path d="M138 110 L124 118 L131 132" />
            {tension === 3 && <path d="M96 154 L104 166 L94 174" />}
          </g>
        )}

        {/* Cartoon Warning Emblem / Face */}
        {tension >= 2 ? (
          <g transform="translate(0, 4)">
            <circle cx="80" cy="116" r="8" fill="#FEF08A" />
            <circle cx="81" cy="116" r="3" fill="#111318" />
            <circle cx="120" cy="116" r="8" fill="#FEF08A" />
            <circle cx="119" cy="116" r="3" fill="#111318" />
            <path d="M68 103 L88 109" stroke="#F8FAFC" strokeWidth="3.5" strokeLinecap="round" />
            <path d="M132 103 L112 109" stroke="#F8FAFC" strokeWidth="3.5" strokeLinecap="round" />
            <ellipse cx="100" cy="140" rx="12" ry="8" fill="#111318" stroke="#FCA5A5" strokeWidth="2" />
          </g>
        ) : (
          <g transform="translate(0, 4)">
            <circle cx="81" cy="117" r="6" fill="#F8FAFC" />
            <circle cx="82" cy="117" r="2.6" fill="#111318" />
            <circle cx="119" cy="117" r="6" fill="#F8FAFC" />
            <circle cx="120" cy="117" r="2.6" fill="#111318" />
            <path d="M88 136 Q100 144 112 136" fill="none" stroke="#F8FAFC" strokeWidth="3" strokeLinecap="round" />
          </g>
        )}
      </svg>
    </div>
  );
}
