import React from 'react';
import { Flame, Megaphone, Shield, Sparkles, Star, Trophy, Zap } from 'lucide-react';
import type { RaceEvent } from '../../types/game';

interface BroadcastBannerProps {
  event: RaceEvent | null;
}

/**
 * 2.8-Second Center Broadcast Toast Banner for /projector.
 * Fires on 1st-to-Unlock Vault bonuses, Glitch Card attacks, Shield Blocks,
 * Star Lap activation, and Race Director announcements.
 */
export const BroadcastBanner: React.FC<BroadcastBannerProps> = ({ event }) => {
  if (!event) return null;

  const getStyle = () => {
    switch (event.event_type) {
      case 'VAULT_UNLOCK':
        return {
          bg: 'from-emerald-600 to-teal-700 border-emerald-300',
          label: 'VAULT BREACHED',
          Icon: Trophy,
        };
      case 'RED_SHELL':
        return {
          bg: 'from-rose-600 to-red-700 border-rose-300',
          label: 'RED SHELL DIRECT HIT',
          Icon: Flame,
        };
      case 'CODE_GLITCH':
        return {
          bg: 'from-violet-600 to-purple-800 border-violet-300',
          label: 'CODE GLITCH SABOTAGE',
          Icon: Zap,
        };
      case 'SHIELD_BLOCK':
        return {
          bg: 'from-sky-600 to-blue-700 border-sky-300',
          label: 'SHIELD DEFLECTION',
          Icon: Shield,
        };
      case 'STAR_LAP':
        return {
          bg: 'from-amber-500 to-yellow-600 border-yellow-200',
          label: 'GOLD STAR LAP ACTIVE',
          Icon: Star,
        };
      case 'NITRO':
        return {
          bg: 'from-cyan-600 to-sky-700 border-cyan-300',
          label: 'DRS NITRO BOOST',
          Icon: Sparkles,
        };
      default:
        return {
          bg: 'from-slate-800 to-slate-950 border-amber-400',
          label: 'RACE CONTROL',
          Icon: Megaphone,
        };
    }
  };

  const { bg, label, Icon } = getStyle();

  return (
    <div className="pointer-events-none fixed inset-x-0 top-20 z-40 flex justify-center px-6">
      <div
        className={`flex max-w-3xl items-center gap-4 rounded-2xl border-2 bg-gradient-to-r px-7 py-4 text-white shadow-[0_24px_60px_rgba(0,0,0,0.55)] ${bg}`}
      >
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-black/25">
          <Icon className="h-7 w-7 text-white" />
        </div>
        <div>
          <p className="font-mono text-xs font-black tracking-[0.22em] text-white/85">
            {label}
          </p>
          <p
            className="font-display text-3xl font-black italic leading-tight tracking-wide"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {event.message}
          </p>
        </div>
      </div>
    </div>
  );
};
