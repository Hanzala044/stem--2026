import React, { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, CheckCircle2, Clock, Copy, Download, RefreshCw } from 'lucide-react';
import { downloadF1PassPng } from '../lib/downloadPassCard';
import { formatSeatCode } from '../lib/liveries';
import type { TeamRegistration } from '../types/game';

interface F1TicketCardProps {
  registration: TeamRegistration;
  onRefresh?: () => void;
  refreshing?: boolean;
  notchBgColor?: string;
}

export const F1TicketCard: React.FC<F1TicketCardProps> = ({
  registration,
  onRefresh,
  refreshing = false,
  notchBgColor = '#ffffff',
}) => {
  const [flipped, setFlipped] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'ref' | 'code' | null>(null);
  const stampUid = useId().replace(/:/g, '_');

  const isApproved = Boolean(
    registration.is_paid && registration.status === 'APPROVED' && registration.join_code
  );

  const formattedJoinCode = registration.join_code
    ? `${registration.join_code.slice(0, 3)}-${registration.join_code.slice(3)}`
    : null;

  const mascotLabels = registration.player2_name ? ['P01', 'P02'] : ['P01'];

  const handleCopy = async (e: React.MouseEvent, value: string, key: 'ref' | 'code') => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard blocked in iframe
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setFlipped((prev) => !prev);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-bold ${
            isApproved
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              : 'bg-amber-400/15 text-amber-300 border border-amber-400/30'
          }`}
        >
          {isApproved ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
          <span>{isApproved ? 'PAYMENT APPROVED' : 'PENDING PAYMENT APPROVAL'}</span>
        </span>

        {isApproved && (
          <button
            type="button"
            onClick={() => downloadF1PassPng(registration)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 font-bold text-white hover:bg-white/20 transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download Pass</span>
          </button>
        )}
      </div>

      {/* 3D Flip Ticket */}
      <div
        role="button"
        tabIndex={0}
        aria-pressed={flipped}
        aria-label="F1 Team Pass — click to flip and reveal code"
        onClick={() => setFlipped((prev) => !prev)}
        onKeyDown={handleKeyDown}
        className="ticket-flip-scene cursor-pointer select-none focus:outline-none"
      >
        <div className={`ticket-flip-inner ${flipped ? 'is-flipped' : ''}`}>
          {/* FRONT FACE — Exact F1 Scratch Pass Design */}
          <article
            aria-hidden={flipped}
            className="ticket-face ticket-face-front relative rounded-[24px] overflow-hidden shadow-xl ticket-paper-texture border border-slate-200/80"
          >
            {/* Semicircular Ticket Tear Notches */}
            <div
              className="absolute top-[33.5%] -left-3 w-6 h-6 rounded-full -translate-y-1/2 z-20"
              style={{ backgroundColor: notchBgColor }}
            />
            <div
              className="absolute top-[33.5%] -right-3 w-6 h-6 rounded-full -translate-y-1/2 z-20"
              style={{ backgroundColor: notchBgColor }}
            />

            {/* Top Header Section (Off-White Paper Background) */}
            <div className="bg-[#f3f2ee] px-6 pt-4 pb-3.5 flex items-center justify-between relative">
              <h2 className="font-ticket-display text-2xl sm:text-3xl text-[#181a1f] uppercase leading-none tracking-tight pr-2 truncate">
                {registration.team_name}
              </h2>

              {/* Circular F1 FIA Pass Stamp */}
              <div className="flex-shrink-0">
                <svg viewBox="0 0 90 90" className="w-14 h-14 text-[#181a1f] -rotate-6">
                  <defs>
                    <path id={`stamp_${stampUid}`} d="M 14,45 A 31,31 0 1,1 76,45" />
                  </defs>
                  <text
                    fontSize="8.2"
                    fontWeight="900"
                    fill="currentColor"
                    letterSpacing="0.8"
                    fontFamily="Inter, sans-serif"
                  >
                    <textPath href={`#stamp_${stampUid}`} startOffset="50%" textAnchor="middle">
                      Formula 1 • FIA Pass!
                    </textPath>
                  </text>
                  <circle cx="45" cy="48" r="23" fill="none" stroke="currentColor" strokeWidth="3.2" />
                  <circle cx="45" cy="48" r="17.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
                  <path
                    d="M33 53 L39 42 H51 L48 46 H41 L39 49 H47 L45 53 Z M52 42 H57 L51 53 H46 Z"
                    fill="currentColor"
                  />
                </svg>
              </div>
            </div>

            {/* Perforated Dotted Tear Line */}
            <div className="relative h-0 z-10 flex items-center justify-between px-4">
              <div className="w-full border-b-[5px] border-dotted border-[#181a1f] -mt-[2px]" />
            </div>

            {/* Bottom Main Body (Racing Red with Sharp Yellow Lightning Shards) */}
            <div className="relative bg-[#e11d48] px-6 pt-5 pb-4 overflow-hidden">
              <svg
                viewBox="0 0 500 220"
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full pointer-events-none"
              >
                <polygon points="0,120 135,195 160,220 0,220" fill="#e5f230" />
                <polygon
                  points="355,0 445,0 485,180 500,170 500,220 355,220 385,155 340,175 375,115"
                  fill="#e5f230"
                />
              </svg>

              {/* Center Silver Foil Scratch-Off Strip */}
              <div className="relative z-10 my-1">
                <div className="scratch-foil relative w-[82%] max-w-[300px] h-20 mx-auto flex items-center justify-center px-3">
                  <span className="w-2.5 h-2.5 rounded-full border-[2.5px] border-[#7d7468] mr-2 -mt-6 flex-shrink-0" />
                  <span className="w-2 h-2 rounded-full border-[2px] border-[#7d7468] -ml-3 mt-5 mr-2 flex-shrink-0" />

                  <div className="flex items-center justify-center">
                    {mascotLabels.map((label, i) => (
                      <div
                        key={label}
                        className={`relative flex-shrink-0 ${i > 0 ? '-ml-3' : ''}`}
                        style={{ zIndex: 10 + i }}
                      >
                        <svg
                          viewBox="0 0 92 78"
                          className="w-18 h-16 drop-shadow-[0_1px_1px_rgba(255,255,255,0.4)]"
                        >
                          <path
                            d="M16 48 C16 24, 30 14, 48 14 C66 14, 76 26, 76 46 C76 60, 68 68, 46 68 L24 68 C18 68, 16 60, 16 48 Z"
                            fill="#e8e6df"
                            stroke="#7d7468"
                            strokeWidth="4.5"
                            strokeLinejoin="round"
                          />
                          <path
                            d="M27 19 L23 8 L35 15 Z"
                            fill="#e8e6df"
                            stroke="#7d7468"
                            strokeWidth="3.8"
                            strokeLinejoin="round"
                          />
                          <path
                            d="M55 15 L65 8 L62 20 Z"
                            fill="#e8e6df"
                            stroke="#7d7468"
                            strokeWidth="3.8"
                            strokeLinejoin="round"
                          />
                          <rect
                            x="29"
                            y="29"
                            width="42"
                            height="17"
                            rx="8.5"
                            fill="#d4d1c7"
                            stroke="#7d7468"
                            strokeWidth="3.5"
                          />
                          <path
                            d="M38 38 Q41 34 44 38"
                            fill="none"
                            stroke="#7d7468"
                            strokeWidth="3"
                            strokeLinecap="round"
                          />
                          <path
                            d="M54 38 Q57 34 60 38"
                            fill="none"
                            stroke="#7d7468"
                            strokeWidth="3"
                            strokeLinecap="round"
                          />
                          <text
                            x="46"
                            y="61"
                            textAnchor="middle"
                            fontSize="13.5"
                            fontWeight="900"
                            fill="#7d7468"
                            letterSpacing="0.5"
                            fontFamily="Inter, sans-serif"
                          >
                            {label}
                          </text>
                        </svg>
                      </div>
                    ))}
                  </div>

                  <span className="w-3 h-3 rounded-full border-[2.5px] border-[#7d7468] ml-2.5 mt-1 flex-shrink-0" />
                </div>
              </div>

              {/* Bottom Row: College Name + Three Stars */}
              <div className="relative z-10 mt-5 flex items-center justify-between gap-3">
                <div className="text-[#181a1f] font-extrabold text-sm sm:text-base tracking-tight leading-none truncate">
                  {registration.college_name}
                </div>
                <div className="flex items-center gap-1 text-[#181a1f] shrink-0">
                  {[0, 1, 2].map((s) => (
                    <svg key={s} className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                      <path d="M12 2l2.9 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l7.1-1.01L12 2z" />
                    </svg>
                  ))}
                </div>
              </div>
            </div>
          </article>

          {/* BACK FACE — Revealed Code & Pit Lane Details */}
          <article
            aria-hidden={!flipped}
            className="ticket-face ticket-face-back rounded-[24px] overflow-hidden shadow-xl bg-[#16181d] text-white border border-white/10 flex flex-col justify-between"
          >
            {/* Semicircular Notches */}
            <div
              className="absolute top-[33.5%] -left-3 w-6 h-6 rounded-full -translate-y-1/2 z-20"
              style={{ backgroundColor: notchBgColor }}
            />
            <div
              className="absolute top-[33.5%] -right-3 w-6 h-6 rounded-full -translate-y-1/2 z-20"
              style={{ backgroundColor: notchBgColor }}
            />

            {/* Back Top Strip */}
            <div className="bg-[#1e2028] px-6 pt-4 pb-3 flex items-center justify-between border-b border-dashed border-white/20">
              <div className="min-w-0">
                <p className="text-[10px] font-mono font-bold uppercase tracking-widest text-rose-400">
                  {isApproved ? 'Official Pit Lane Pass' : 'Encrypted Desk Ticket'}
                </p>
                <p className="text-sm font-extrabold text-white truncate">
                  {registration.team_name}
                </p>
              </div>
              <span className="text-[11px] font-mono font-bold text-slate-400 shrink-0">
                {registration.player1_name}
                {registration.player2_name ? ` & ${registration.player2_name}` : ''}
              </span>
            </div>

            {/* Back Main Body */}
            <div className="px-6 py-4 flex-1 flex flex-col items-center justify-center text-center">
              {isApproved && formattedJoinCode ? (
                <>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    6-Digit Pit Lane Join Code
                  </p>
                  <p className="mt-1 font-mono text-3xl sm:text-4xl font-black tracking-[0.2em] text-rose-400 tabular-nums">
                    {formattedJoinCode}
                  </p>
                  <p className="mt-1.5 text-xs font-semibold text-slate-300">
                    {registration.seat_no ? `Seat ${formatSeatCode(registration.seat_no)}` : 'Seat Assigned'}
                    {registration.batch_label ? ` · ${registration.batch_label}` : ''}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-amber-400">
                    Encrypted Reference Code
                  </p>
                  <p className="mt-1 font-mono text-lg sm:text-xl font-black tracking-wider text-white">
                    {registration.encrypted_ref}
                  </p>
                  <p className="mt-1.5 text-[11px] text-slate-400 max-w-xs">
                    Waiting for Admin payment approval. Once paid, your 6-digit Join Code unlocks here.
                  </p>
                </>
              )}
            </div>

            {/* Back Footer Actions */}
            <div className="px-6 pb-4 flex items-center gap-2">
              {isApproved && formattedJoinCode ? (
                <>
                  <button
                    type="button"
                    onClick={(e) => void handleCopy(e, formattedJoinCode, 'code')}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20"
                  >
                    {copiedKey === 'code' ? (
                      <Check className="h-3.5 w-3.5 text-rose-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedKey === 'code' ? 'Copied!' : 'Copy Code'}</span>
                  </button>
                  <Link
                    to="/play"
                    onClick={(e) => e.stopPropagation()}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-extrabold text-white hover:bg-rose-500"
                  >
                    <span>Player Kiosk</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={(e) => void handleCopy(e, registration.encrypted_ref, 'ref')}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20"
                  >
                    {copiedKey === 'ref' ? (
                      <Check className="h-3.5 w-3.5 text-rose-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedKey === 'ref' ? 'Copied!' : 'Copy Ref'}</span>
                  </button>
                  {onRefresh && (
                    <button
                      type="button"
                      disabled={refreshing}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRefresh();
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-400 px-3 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                      <span>Refresh Status</span>
                    </button>
                  )}
                </>
              )}
            </div>
          </article>
        </div>
      </div>

      <p className="text-center text-xs font-medium text-slate-400">
        Click on the card to flip
      </p>
    </div>
  );
};
