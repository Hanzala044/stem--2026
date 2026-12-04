import { useCallback, useEffect, useMemo, useRef } from 'react';
import { formatSeatCode } from '../../lib/liveries';
import { soundEngine } from '../../lib/soundEngine';
import type { SubmitAnswerResponse, TeamPublic } from '../../types/game';

interface StageSlopShiftProps {
  maxPoints: number;
  locked: boolean;
  submitting?: boolean;
  team?: TeamPublic;
  clockFormatted?: string;
  sharedSecondsLeft?: number;
  paused?: boolean;
  starLapRemainingSec?: number;
  muted?: boolean;
  onSubmit: (answer: Record<string, unknown>) => Promise<SubmitAnswerResponse | null>;
}

export function StageSlopShift({
  maxPoints,
  locked,
  submitting = false,
  team,
  clockFormatted,
  sharedSecondsLeft,
  paused = false,
  starLapRemainingSec = 0,
  muted = false,
  onSubmit,
}: StageSlopShiftProps) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const submittedRef = useRef(false);

  const seatCode = team ? formatSeatCode(team.seat_no) : 'PC-01';
  const teamName = team?.team_name ?? 'Grand Prix Crew';

  const iframeSrc = useMemo(() => {
    const params = new URLSearchParams();
    params.set('team', teamName);
    params.set('seat', seatCode);
    params.set('race', '1');
    params.set('maxpts', String(maxPoints));
    if (muted) params.set('muted', '1');
    return `/games/slop-shift.html#${params.toString()}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamName, seatCode, maxPoints]);

  const handleBank = useCallback(
    async (payload: Record<string, unknown>) => {
      if (locked || submitting || submittedRef.current) return;
      submittedRef.current = true;
      soundEngine.playGameCue('lander-finish');
      const res = await onSubmit({ slop_run: payload });
      if (!res?.is_correct) {
        submittedRef.current = false;
        frameRef.current?.contentWindow?.postMessage({ type: 'slop-shift-retry-submit' }, window.location.origin);
      }
    },
    [locked, onSubmit, submitting]
  );

  useEffect(() => {
    function receiveMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== frameRef.current?.contentWindow) {
        return;
      }
      const msg = event.data;
      if (msg?.type === 'slop-shift-submit' && msg.payload && typeof msg.payload === 'object') {
        void handleBank(msg.payload as Record<string, unknown>);
      } else if (msg?.type === 'slop-shift-breakdown') {
        void onSubmit({ slop_run: { delivered: false, timed_out: true }, stage_timeout: true });
      }
    }
    window.addEventListener('message', receiveMessage);
    return () => window.removeEventListener('message', receiveMessage);
  }, [handleBank, onSubmit]);

  const syncToFrame = useCallback(() => {
    frameRef.current?.contentWindow?.postMessage(
      { type: 'slop-shift-race-sync', muted, paused, seconds: sharedSecondsLeft },
      window.location.origin
    );
  }, [muted, paused, sharedSecondsLeft]);

  useEffect(syncToFrame, [syncToFrame]);

  return (
    <div
      className={`fixed inset-0 z-10 h-dvh w-screen overflow-hidden bg-[#070d09] ${
        starLapRemainingSec > 0 ? 'star-lap-pulse' : ''
      }`}
    >
      {clockFormatted && (
        <div className="pointer-events-none fixed top-2.5 left-1/2 -translate-x-1/2 z-30 rounded-full border border-white/20 bg-slate-950/85 px-3 py-1 font-mono text-[11px] font-bold tracking-wider text-amber-300 shadow-lg backdrop-blur-sm">
          {sharedSecondsLeft === undefined ? 'Race' : 'Round'} {clockFormatted}
        </div>
      )}
      <iframe
        ref={frameRef}
        title="Slop Shift — Goblin Industrial Logistics"
        src={iframeSrc}
        onLoad={syncToFrame}
        allowFullScreen
        className="block h-full w-full border-0"
      />
    </div>
  );
}
