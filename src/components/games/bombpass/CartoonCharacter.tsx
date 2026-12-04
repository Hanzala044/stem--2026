import type { BombCharacterId, BombCharacterPose, BombTensionLevel } from '../../../lib/bombPass';
import { BombGraphic } from './BombGraphic';

interface CartoonCharacterProps {
  characterId: BombCharacterId;
  pose: BombCharacterPose;
  showBombInHands?: boolean;
  tension?: BombTensionLevel;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  handAnchorRef?: (el: HTMLDivElement | null) => void;
}

const CHARACTER_THEMES: Record<
  BombCharacterId,
  {
    topColor: string;
    midColor: string;
    shadowColor: string;
    limbColor: string;
    cheekColor: string;
    accentColor: string;
  }
> = {
  spuddy: {
    topColor: '#FB923C',
    midColor: '#EA580C',
    shadowColor: '#9A3412',
    limbColor: '#FDBA74',
    cheekColor: '#FCA5A5',
    accentColor: '#22C55E',
  },
  zappy: {
    topColor: '#60A5FA',
    midColor: '#2563EB',
    shadowColor: '#1E3A8A',
    limbColor: '#93C5FD',
    cheekColor: '#FDE047',
    accentColor: '#FACC15',
  },
  sprout: {
    topColor: '#34D399',
    midColor: '#059669',
    shadowColor: '#064E3B',
    limbColor: '#6EE7B7',
    cheekColor: '#FDA4AF',
    accentColor: '#A7F3D0',
  },
  mochi: {
    topColor: '#F472B6',
    midColor: '#DB2777',
    shadowColor: '#831843',
    limbColor: '#F9A8D4',
    cheekColor: '#FECDD3',
    accentColor: '#FDE047',
  },
};

export function CartoonCharacter({
  characterId,
  pose,
  showBombInHands = false,
  tension = 0,
  size = 'md',
  handAnchorRef,
}: CartoonCharacterProps) {
  const theme = CHARACTER_THEMES[characterId];
  const gradId = `charGrad-${characterId}-${size}`;

  const sizeClass =
    size === 'xs'
      ? 'w-16 h-16 sm:w-20 sm:h-20'
      : size === 'sm'
        ? 'w-24 h-24'
        : size === 'lg'
          ? 'w-44 h-44 sm:w-52 sm:h-52'
          : 'w-32 h-32 sm:w-40 sm:h-40';

  const poseAnimClass =
    pose === 'nervous'
      ? 'animate-char-nervous'
      : pose === 'holding'
        ? 'animate-char-holding'
        : pose === 'passing'
          ? 'animate-char-passing'
          : pose === 'receiving'
            ? 'animate-char-receiving'
            : pose === 'exploded'
              ? 'animate-char-exploded'
              : pose === 'victory'
                ? 'animate-char-victory'
                : pose === 'waiting'
                  ? 'animate-char-waiting'
                  : pose === 'eliminated'
                    ? 'opacity-45 grayscale'
                    : 'animate-char-idle';

  const isHoldingPose = pose === 'holding' || pose === 'nervous';
  const isNervous = pose === 'nervous' || (isHoldingPose && tension >= 2);

  return (
    <div className={`relative flex items-center justify-center select-none ${sizeClass}`}>
      {/* Invisible Anchor right where the character's hands hold the bomb */}
      <div
        ref={handAnchorRef}
        className="pointer-events-none absolute left-1/2 top-[63%] w-4 h-4 -translate-x-1/2 -translate-y-1/2"
      />

      <div className={`relative w-full h-full ${poseAnimClass}`}>
        <svg viewBox="0 0 220 220" className="w-full h-full overflow-visible">
          <defs>
            <radialGradient id={gradId} cx="36%" cy="28%" r="72%">
              <stop offset="0%" stopColor={theme.topColor} />
              <stop offset="65%" stopColor={theme.midColor} />
              <stop offset="100%" stopColor={theme.shadowColor} />
            </radialGradient>
          </defs>

          {/* Ground Contact Shadow */}
          <ellipse cx="110" cy="196" rx="52" ry="11" fill="#000000" opacity="0.38" />

          {/* Stubby Cartoon Feet */}
          <ellipse cx="86" cy="184" rx="16" ry="10" fill={theme.shadowColor} />
          <ellipse cx="134" cy="184" rx="16" ry="10" fill={theme.shadowColor} />

          {/* Top Head Accessories (unique silhouette per character) */}
          {characterId === 'spuddy' && (
            <g transform="translate(110, 42)">
              <path d="M0 12 Q-2 -8 -16 -14 Q-2 -18 4 -2" fill={theme.accentColor} />
              <path d="M0 12 Q4 -10 18 -12 Q10 -2 0 12" fill="#4ADE80" />
              <path d="M0 14 L0 -2" stroke="#15803D" strokeWidth="3.5" strokeLinecap="round" />
            </g>
          )}
          {characterId === 'zappy' && (
            <g transform="translate(110, 42)">
              <path d="M0 14 L0 -8" stroke="#93C5FD" strokeWidth="5" strokeLinecap="round" />
              <circle cx="0" cy="-12" r="9" fill={theme.accentColor} stroke="#FEF08A" strokeWidth="2.5" />
            </g>
          )}
          {characterId === 'sprout' && (
            <g transform="translate(110, 46)">
              <path d="M-24 14 L-16 -4 L-4 10 Z" fill={theme.accentColor} />
              <path d="M-4 10 L8 -8 L18 12 Z" fill={theme.accentColor} />
            </g>
          )}
          {characterId === 'mochi' && (
            <g>
              <ellipse
                cx="76"
                cy="48"
                rx="14"
                ry="26"
                transform="rotate(-20 76 48)"
                fill={theme.midColor}
                stroke={theme.topColor}
                strokeWidth="3"
              />
              <ellipse
                cx="144"
                cy="48"
                rx="14"
                ry="26"
                transform="rotate(20 144 48)"
                fill={theme.midColor}
                stroke={theme.topColor}
                strokeWidth="3"
              />
              <ellipse cx="76" cy="50" rx="7" ry="15" transform="rotate(-20 76 50)" fill="#FBCFE8" />
              <ellipse cx="144" cy="50" rx="7" ry="15" transform="rotate(20 144 50)" fill="#FBCFE8" />
            </g>
          )}

          {/* Main 3D Rounded Character Body */}
          <rect
            x="48"
            y="48"
            width="124"
            height="136"
            rx="58"
            fill={`url(#${gradId})`}
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="3"
          />

          {/* Soft Belly Highlight */}
          <ellipse cx="110" cy="145" rx="38" ry="26" fill="#FFFFFF" opacity="0.14" />

          {/* Top Glossy Rim */}
          <ellipse
            cx="84"
            cy="70"
            rx="22"
            ry="10"
            transform="rotate(-20 84 70)"
            fill="#FFFFFF"
            opacity="0.24"
          />

          {/* Cheek Blush */}
          <ellipse cx="72" cy="116" rx="10" ry="6" fill={theme.cheekColor} opacity="0.65" />
          <ellipse cx="148" cy="116" rx="10" ry="6" fill={theme.cheekColor} opacity="0.65" />

          {/* Expressive Eyes based on Pose */}
          {pose === 'exploded' ? (
            <g stroke="#111318" strokeWidth="4" strokeLinecap="round" fill="none">
              <circle cx="86" cy="96" r="12" fill="#FEF08A" stroke="#111318" strokeWidth="3" />
              <path d="M81 91 L91 101 M91 91 L81 101" />
              <circle cx="134" cy="96" r="12" fill="#FEF08A" stroke="#111318" strokeWidth="3" />
              <path d="M129 91 L139 101 M139 91 L129 101" />
            </g>
          ) : pose === 'victory' ? (
            <g stroke="#111318" strokeWidth="4.5" strokeLinecap="round" fill="none">
              <path d="M74 98 Q86 84 98 98" />
              <path d="M122 98 Q134 84 146 98" />
            </g>
          ) : pose === 'eliminated' ? (
            <g stroke="#111318" strokeWidth="4" strokeLinecap="round">
              <path d="M76 96 L96 96" />
              <path d="M124 96 L144 96" />
            </g>
          ) : isNervous ? (
            <g>
              {/* Wide panicked eyes */}
              <circle cx="86" cy="94" r="14" fill="#FFFFFF" stroke="#111318" strokeWidth="2.5" />
              <circle cx="88" cy="95" r="4.5" fill="#111318" />
              <circle cx="134" cy="94" r="14" fill="#FFFFFF" stroke="#111318" strokeWidth="2.5" />
              <circle cx="132" cy="95" r="4.5" fill="#111318" />
              {/* Worried eyebrows */}
              <path d="M72 78 L96 82" stroke="#111318" strokeWidth="3.5" strokeLinecap="round" />
              <path d="M148 78 L124 82" stroke="#111318" strokeWidth="3.5" strokeLinecap="round" />
            </g>
          ) : (
            <g>
              {/* Cute bright glossy cartoon eyes */}
              <circle cx="86" cy="95" r="12" fill="#FFFFFF" />
              <circle cx="88" cy="96" r="6.5" fill="#111318" />
              <circle cx="90" cy="93" r="2.5" fill="#FFFFFF" />

              <circle cx="134" cy="95" r="12" fill="#FFFFFF" />
              <circle cx="132" cy="96" r="6.5" fill="#111318" />
              <circle cx="134" cy="93" r="2.5" fill="#FFFFFF" />
            </g>
          )}

          {/* Expressive Mouth */}
          {pose === 'exploded' ? (
            <path
              d="M90 124 Q96 116 102 124 Q108 132 114 124 Q120 116 126 124"
              fill="none"
              stroke="#111318"
              strokeWidth="4"
              strokeLinecap="round"
            />
          ) : isNervous ? (
            <path
              d="M92 124 Q98 117 104 124 Q110 131 116 124 Q122 117 128 124"
              fill="none"
              stroke="#111318"
              strokeWidth="4"
              strokeLinecap="round"
            />
          ) : pose === 'victory' ? (
            <path
              d="M88 114 Q110 138 132 114 Z"
              fill="#7F1D1D"
              stroke="#111318"
              strokeWidth="3.5"
              strokeLinejoin="round"
            />
          ) : pose === 'passing' ? (
            <ellipse cx="110" cy="121" rx="10" ry="12" fill="#7F1D1D" stroke="#111318" strokeWidth="3" />
          ) : (
            <path
              d="M94 116 Q110 128 126 116"
              fill="none"
              stroke="#111318"
              strokeWidth="4"
              strokeLinecap="round"
            />
          )}

          {/* Sweat Drop when Nervous */}
          {isNervous && (
            <path
              d="M162 72 Q170 84 162 92 Q154 84 162 72 Z"
              fill="#38BDF8"
              stroke="#E0F2FE"
              strokeWidth="1.5"
              className="animate-sweat"
            />
          )}

          {/* Soot Smudges when Exploded */}
          {pose === 'exploded' && (
            <g fill="#1E293B" opacity="0.55">
              <circle cx="72" cy="70" r="10" />
              <circle cx="145" cy="134" r="12" />
              <circle cx="122" cy="64" r="7" />
            </g>
          )}

          {/* Back / Idle / Victory / Passing / Receiving Arms (when NOT holding bomb) */}
          {!isHoldingPose && pose === 'victory' && (
            <g stroke={theme.shadowColor} strokeWidth="3" fill={theme.limbColor}>
              <path d="M52 122 Q26 90 36 58" strokeWidth="16" stroke={theme.midColor} strokeLinecap="round" fill="none" />
              <circle cx="36" cy="56" r="12" />
              <path d="M168 122 Q194 90 184 58" strokeWidth="16" stroke={theme.midColor} strokeLinecap="round" fill="none" />
              <circle cx="184" cy="56" r="12" />
            </g>
          )}

          {!isHoldingPose && pose === 'passing' && (
            <g stroke={theme.shadowColor} strokeWidth="3" fill={theme.limbColor}>
              {/* Arms thrust forward throwing! */}
              <path d="M54 128 Q64 96 86 84" strokeWidth="16" stroke={theme.midColor} strokeLinecap="round" fill="none" />
              <circle cx="88" cy="82" r="12" />
              <path d="M166 128 Q156 96 134 84" strokeWidth="16" stroke={theme.midColor} strokeLinecap="round" fill="none" />
              <circle cx="132" cy="82" r="12" />
            </g>
          )}

          {!isHoldingPose && pose === 'receiving' && (
            <g stroke={theme.shadowColor} strokeWidth="3" fill={theme.limbColor}>
              {/* Arms open wide ready to catch! */}
              <path d="M50 128 Q22 114 26 90" strokeWidth="16" stroke={theme.midColor} strokeLinecap="round" fill="none" />
              <circle cx="26" cy="88" r="12" />
              <path d="M170 128 Q198 114 194 90" strokeWidth="16" stroke={theme.midColor} strokeLinecap="round" fill="none" />
              <circle cx="194" cy="88" r="12" />
            </g>
          )}

          {!isHoldingPose && pose !== 'victory' && pose !== 'passing' && pose !== 'receiving' && (
            <g stroke={theme.shadowColor} strokeWidth="3" fill={theme.limbColor}>
              {/* Relaxed arms at sides */}
              <path d="M50 124 Q30 140 36 160" strokeWidth="15" stroke={theme.midColor} strokeLinecap="round" fill="none" />
              <circle cx="37" cy="162" r="11" />
              <path d="M170 124 Q190 140 184 160" strokeWidth="15" stroke={theme.midColor} strokeLinecap="round" fill="none" />
              <circle cx="183" cy="162" r="11" />
            </g>
          )}

          {/* Arms reaching inward when HOLDING the bomb */}
          {isHoldingPose && (
            <g>
              <path
                d="M48 128 Q44 152 74 148"
                stroke={theme.midColor}
                strokeWidth="16"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M172 128 Q176 152 146 148"
                stroke={theme.midColor}
                strokeWidth="16"
                strokeLinecap="round"
                fill="none"
              />
            </g>
          )}
        </svg>

        {/* Physical Bomb Held Between Both Hands */}
        {isHoldingPose && showBombInHands && (
          <div className="pointer-events-none absolute left-1/2 top-[60%] -translate-x-1/2 -translate-y-1/2 z-10">
            <BombGraphic
              tension={tension}
              size={size === 'xs' ? 'xs' : size === 'sm' ? 'sm' : 'hand'}
            />
          </div>
        )}

        {/* Foreground Gripping Mitten Hands overlapping Bomb sides */}
        {isHoldingPose && (
          <svg
            viewBox="0 0 220 220"
            className="pointer-events-none absolute inset-0 w-full h-full z-20 overflow-visible"
          >
            <circle
              cx="76"
              cy="146"
              r="13"
              fill={theme.limbColor}
              stroke={theme.shadowColor}
              strokeWidth="3"
            />
            <circle
              cx="144"
              cy="146"
              r="13"
              fill={theme.limbColor}
              stroke={theme.shadowColor}
              strokeWidth="3"
            />
          </svg>
        )}
      </div>
    </div>
  );
}
