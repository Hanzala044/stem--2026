import React from 'react';
import { getLivery } from '../../lib/liveries';

interface F1CarSvgProps {
  liveryIndex: number;
  width?: number;
  shielded?: boolean;
  nitro?: boolean;
  frozen?: boolean;
  className?: string;
}

/**
 * Crisp horizontal top-down Formula 1 car SVG facing right (east),
 * displaying custom team livery colors and the signature coding nose symbol.
 */
export const F1CarSvg: React.FC<F1CarSvgProps> = ({
  liveryIndex,
  width = 112,
  shielded = false,
  nitro = false,
  frozen = false,
  className = '',
}) => {
  const livery = getLivery(liveryIndex);
  const height = Math.round(width * 0.46);

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 140 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label={`${livery.name} F1 Car (${livery.noseSymbol})`}
    >
      {/* DRS Nitro Blue Exhaust Flame */}
      {nitro && (
        <g>
          <path
            d="M14 25 L-10 32 L14 39 Z"
            fill="#0EA5E9"
            opacity="0.92"
          />
          <path
            d="M14 28 L-2 32 L14 36 Z"
            fill="#E0F2FE"
          />
        </g>
      )}

      {/* Rear Tires */}
      <rect x="16" y="7" width="22" height="11" rx="3.5" fill="#0F172A" />
      <rect x="16" y="46" width="22" height="11" rx="3.5" fill="#0F172A" />
      <line x1="21" y1="9" x2="33" y2="9" stroke="#475569" strokeWidth="1.5" />
      <line x1="21" y1="55" x2="33" y2="55" stroke="#475569" strokeWidth="1.5" />

      {/* Front Tires */}
      <rect x="86" y="9" width="20" height="10" rx="3.5" fill="#0F172A" />
      <rect x="86" y="45" width="20" height="10" rx="3.5" fill="#0F172A" />
      <line x1="90" y1="11" x2="101" y2="11" stroke="#475569" strokeWidth="1.5" />
      <line x1="90" y1="53" x2="101" y2="53" stroke="#475569" strokeWidth="1.5" />

      {/* Suspension Struts */}
      <line x1="96" y1="19" x2="96" y2="45" stroke="#334155" strokeWidth="3" />
      <line x1="28" y1="18" x2="28" y2="46" stroke="#334155" strokeWidth="3" />

      {/* Rear DRS Wing */}
      <rect x="8" y="13" width="11" height="38" rx="2.5" fill={livery.accent} />
      <rect x="10" y="15" width="4" height="34" rx="1" fill={livery.secondary} />

      {/* Main Chassis & Sidepods */}
      <path
        d="M20 22 L46 16 L84 21 L126 27 C131 28 133 30 133 32 C133 34 131 36 126 37 L84 43 L46 48 L20 42 Z"
        fill={livery.primary}
        stroke="#0F172A"
        strokeWidth="2"
      />

      {/* Racing Aero Stripes */}
      <path
        d="M36 20 L78 23 L78 27 L36 25 Z"
        fill={livery.secondary}
      />
      <path
        d="M36 44 L78 41 L78 37 L36 39 Z"
        fill={livery.secondary}
      />

      {/* Front Wing */}
      <path
        d="M118 11 L131 14 L134 32 L131 50 L118 53 L121 32 Z"
        fill={livery.secondary}
        stroke="#0F172A"
        strokeWidth="1.8"
      />

      {/* Cockpit & Driver Helmet */}
      <ellipse cx="62" cy="32" rx="14" ry="8" fill="#0F172A" />
      <circle cx="60" cy="32" r="5.5" fill={livery.accent} stroke="#FFFFFF" strokeWidth="1.4" />
      <path d="M62 29 A4 4 0 0 1 62 35" stroke="#38BDF8" strokeWidth="2" strokeLinecap="round" />

      {/* Coding Nose Symbol */}
      <text
        x="98"
        y="35.5"
        textAnchor="middle"
        fill={livery.textColor}
        fontSize="10.5"
        fontWeight="800"
        fontFamily="JetBrains Mono, monospace"
      >
        {livery.noseSymbol}
      </text>

      {/* Active Shield Bubble */}
      {shielded && (
        <ellipse
          cx="70"
          cy="32"
          rx="66"
          ry="29"
          fill="rgba(56, 189, 248, 0.16)"
          stroke="#0EA5E9"
          strokeWidth="2.5"
          strokeDasharray="6 3"
        />
      )}

      {/* Breakdown / Frozen Smoke Ring */}
      {frozen && (
        <g opacity="0.9">
          <circle cx="32" cy="20" r="8" fill="#CBD5E1" stroke="#64748B" strokeWidth="1.5" />
          <circle cx="22" cy="34" r="10" fill="#E2E8F0" stroke="#64748B" strokeWidth="1.5" />
          <circle cx="40" cy="44" r="7" fill="#94A3B8" />
        </g>
      )}
    </svg>
  );
};
