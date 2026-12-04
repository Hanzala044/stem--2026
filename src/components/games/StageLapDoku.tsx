import { useCallback, useEffect, useMemo, useRef } from 'react';
import { buildStageStandings } from '../player/VaultOneKey';
import { formatSeatCode } from '../../lib/liveries';
import { soundEngine } from '../../lib/soundEngine';
import type { RivalSummary, SubmitAnswerResponse, TeamPublic } from '../../types/game';

interface StageLapDokuProps {
  boards?: string;
  maxPoints: number;
  locked: boolean;
  submitting?: boolean;
  team?: TeamPublic;
  rivals?: RivalSummary[];
  clockFormatted?: string;
  starLapRemainingSec?: number;
  muted?: boolean;
  onToggleMute?: () => void;
  hasShield?: boolean;
  onOpenGlitchModal?: () => void;
  onSubmit: (answer: Record<string, unknown>) => Promise<SubmitAnswerResponse | null>;
}

export function StageLapDoku({
  boards,
  maxPoints,
  locked,
  submitting = false,
  team,
  rivals = [],
  clockFormatted,
  starLapRemainingSec = 0,
  muted = false,
  onSubmit,
}: StageLapDokuProps) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const submittedRef = useRef(false);

  const seatCode = team ? formatSeatCode(team.seat_no) : 'PC-01';
  const teamName = team?.team_name ?? 'Grand Prix Racer';

  const iframeSrc = useMemo(() => {
    const params = new URLSearchParams();
    if (boards) params.set('boards', boards);
    params.set('team', teamName);
    params.set('seat', seatCode);
    params.set('race', '1');
    params.set('maxpts', String(maxPoints));
    if (muted) params.set('muted', '1');
    return `/games/lapdoku.html#${params.toString()}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boards, teamName, seatCode, maxPoints]);

  const handleBank = useCallback(
    async (laptops: string) => {
      if (locked || submitting || submittedRef.current) return;
      submittedRef.current = true;
      soundEngine.playGameCue('lander-finish');
      const res = await onSubmit({ laptops });
      if (!res?.ok) {
        submittedRef.current = false;
      }
    },
    [locked, onSubmit, submitting]
  );

  useEffect(() => {
    function receiveMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== frameRef.current?.contentWindow) {
        return;
      }
      const result = event.data;
      if (
        result?.type === 'lapdoku-submit' &&
        typeof result.choice === 'string' &&
        /^[0-4]{5}\/[0-5]{6}\/[0-6]{7}$/.test(result.choice)
      ) {
        void handleBank(result.choice);
      } else if (result?.type === 'lapdoku-breakdown') {
        void onSubmit({ laptops: 'failed', stage_timeout: true });
      } else if (result?.type === 'lapdoku-finished') {
        soundEngine.playGameCue('lander-finish');
      }
    }
    window.addEventListener('message', receiveMessage);
    return () => window.removeEventListener('message', receiveMessage);
  }, [handleBank, onSubmit]);

  const liveStandings = useMemo(() => {
    if (!team) return [];
    return buildStageStandings(team, rivals).map((row) => ({
      team_name: row.team_name,
      seat_code: formatSeatCode(row.seat_no),
      score: row.score,
      isSelf: Boolean(row.isSelf),
    }));
  }, [team, rivals]);

  const syncToFrame = useCallback(() => {
    frameRef.current?.contentWindow?.postMessage(
      {
        type: 'lapdoku-race-sync',
        muted,
        clock: clockFormatted,
        score: team?.score,
        starLap: starLapRemainingSec > 0,
        standings: liveStandings,
      },
      window.location.origin
    );
  }, [muted, clockFormatted, team?.score, starLapRemainingSec, liveStandings]);

  useEffect(() => {
    syncToFrame();
  }, [syncToFrame]);

  return (
    <div
      className={`fixed inset-0 z-10 h-dvh w-screen overflow-hidden bg-sky-200 ${
        starLapRemainingSec > 0 ? 'star-lap-pulse' : ''
      }`}
    >
      <iframe
        ref={frameRef}
        title="LapDoku — Code Heist Edition"
        src={iframeSrc}
        onLoad={syncToFrame}
        allowFullScreen
        className="block h-full w-full border-0"
      />
    </div>
  );
}
