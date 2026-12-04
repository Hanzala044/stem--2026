import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatSeatCode } from '../../lib/liveries';
import { soundEngine } from '../../lib/soundEngine';
import { supabase } from '../../lib/supabase';
import type { RivalSummary, SubmitAnswerResponse, TeamPublic } from '../../types/game';

interface StageApexFormulaProps {
  maxPoints: number;
  locked: boolean;
  submitting?: boolean;
  team?: TeamPublic;
  batchId?: string;
  rivals?: RivalSummary[];
  clockFormatted?: string;
  sharedSecondsLeft?: number;
  paused?: boolean;
  starLapRemainingSec?: number;
  muted?: boolean;
  onSubmit: (answer: Record<string, unknown>) => Promise<SubmitAnswerResponse | null>;
}

export interface ApexPeerTelemetry {
  teamId: string;
  teamName: string;
  seatNo: number;
  liveryIndex: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  lap: number;
  totalProgress: number;
  shieldActive: boolean;
  wreckTimer: number;
  phase: string;
  finishTime?: number;
  updatedAt: number;
}

export function StageApexFormula({
  maxPoints,
  locked,
  submitting = false,
  team,
  batchId,
  rivals = [],
  clockFormatted,
  sharedSecondsLeft,
  paused = false,
  starLapRemainingSec = 0,
  muted = false,
  onSubmit,
}: StageApexFormulaProps) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const submittedRef = useRef(false);
  const channelRef = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);
  const localBcRef = useRef<BroadcastChannel | null>(null);
  const peersRef = useRef<Record<string, ApexPeerTelemetry>>({});
  const lastBroadcastRef = useRef(0);
  const rivalsRef = useRef(rivals);
  rivalsRef.current = rivals;

  const [practiceId] = useState(() => `practice-${Math.random().toString(36).slice(2)}`);
  const myTeamId = batchId && batchId !== 'local' ? team?.id ?? practiceId : practiceId;
  const seatCode = team ? formatSeatCode(team.seat_no) : 'PC-01';
  const teamName = team?.team_name ?? 'APEX DUO';
  const liveryIndex = team?.livery_index ?? 0;

  const iframeSrc = useMemo(() => {
    const params = new URLSearchParams();
    params.set('team', teamName);
    params.set('seat', seatCode);
    params.set('livery', String(liveryIndex));
    params.set('race', '1');
    if (batchId && batchId !== 'local') params.set('live', '1');
    params.set('maxpts', String(maxPoints));
    if (muted) params.set('muted', '1');
    return `/games/apex-formula.html#${params.toString()}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamName, seatCode, liveryIndex, maxPoints, batchId]);

  const pushMpStateToFrame = useCallback(() => {
    const win = frameRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      {
        type: 'apex-formula-mp-state',
        myTeamId,
        peers: Object.values(peersRef.current),
        batchRivals: (batchId && batchId !== 'local' ? rivalsRef.current.filter((r) => r.status === 'RACING' || r.status === 'SEATED' || r.status === 'FINISHED') : []).map((r) => ({
          id: r.id,
          teamName: r.team_name,
          seatNo: r.seat_no,
          liveryIndex: r.livery_index,
          status: r.status,
        })),
      },
      window.location.origin
    );
  }, [batchId, myTeamId]);

  // Supabase Realtime multiplayer channel (apex-gp-${batchId}) or local multi-tab BroadcastChannel
  useEffect(() => {
    const client = supabase;
    if (!client && batchId && batchId !== 'local') return;
    if (!batchId || batchId === 'local') {
      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel('apex_formula_local_mp');
        localBcRef.current = bc;
        bc.onmessage = (ev) => {
          const msg = ev.data as
            | { kind: 'telemetry'; payload: ApexPeerTelemetry }
            | { kind: 'attack'; payload: { targetTeamId?: string; fromName?: string; weaponId?: string } }
            | undefined;
          if (!msg) return;
          if (msg.kind === 'telemetry' && msg.payload?.teamId && msg.payload.teamId !== myTeamId) {
            peersRef.current[msg.payload.teamId] = { ...msg.payload, updatedAt: Date.now() };
            pushMpStateToFrame();
          } else if (msg.kind === 'attack' && msg.payload?.targetTeamId === myTeamId) {
            frameRef.current?.contentWindow?.postMessage(
              { type: 'apex-formula-mp-attack', attack: msg.payload },
              window.location.origin
            );
          }
        };
        bc.postMessage({
          kind: 'telemetry',
          payload: {
            teamId: myTeamId,
            teamName,
            seatNo: team?.seat_no ?? 1,
            liveryIndex,
            x: 0,
            y: 0,
            z: 0,
            heading: 0,
            speed: 0,
            lap: 1,
            totalProgress: 0,
            shieldActive: false,
            wreckTimer: 0,
            phase: 'menu',
            updatedAt: Date.now(),
          },
        });
      }
      pushMpStateToFrame();
      return () => {
        localBcRef.current?.close();
        localBcRef.current = null;
      };
    }

    if (!client) return;
    const ch = client.channel(`apex-gp-${batchId}`, {
      config: { presence: { key: myTeamId } },
    });
    channelRef.current = ch;

    ch.on('presence', { event: 'sync' }, () => {
      const state = ch.presenceState<{
        teamId: string;
        teamName: string;
        seatNo: number;
        liveryIndex: number;
      }>();
      const activeIds = new Set<string>();
      for (const entries of Object.values(state)) {
        const first = entries[0];
        if (!first?.teamId || first.teamId === myTeamId) continue;
        activeIds.add(first.teamId);
        if (!peersRef.current[first.teamId]) {
          peersRef.current[first.teamId] = {
            teamId: first.teamId,
            teamName: first.teamName,
            seatNo: first.seatNo,
            liveryIndex: first.liveryIndex,
            x: 0,
            y: 0,
            z: 0,
            heading: 0,
            speed: 0,
            lap: 1,
            totalProgress: 0,
            shieldActive: false,
            wreckTimer: 0,
            phase: 'menu',
            updatedAt: 0,
          };
        }
      }
      for (const id of Object.keys(peersRef.current)) {
        if (!activeIds.has(id) && peersRef.current[id].phase !== 'finished') {
          delete peersRef.current[id];
        }
      }
      pushMpStateToFrame();
    });

    ch.on('broadcast', { event: 'telemetry' }, ({ payload }) => {
      const t = payload as ApexPeerTelemetry | undefined;
      if (!t?.teamId || t.teamId === myTeamId) return;
      peersRef.current[t.teamId] = { ...t, updatedAt: Date.now() };
      pushMpStateToFrame();
    });

    ch.on('broadcast', { event: 'attack' }, ({ payload }) => {
      const atk = payload as { targetTeamId?: string; fromName?: string; weaponId?: string } | undefined;
      if (!atk || atk.targetTeamId !== myTeamId) return;
      frameRef.current?.contentWindow?.postMessage(
        { type: 'apex-formula-mp-attack', attack: atk },
        window.location.origin
      );
    });

    ch.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        void ch.track({
          teamId: myTeamId,
          teamName,
          seatNo: team?.seat_no ?? 1,
          liveryIndex,
        });
      }
    });

    return () => {
      channelRef.current = null;
      void client.removeChannel(ch);
    };
  }, [batchId, liveryIndex, myTeamId, pushMpStateToFrame, team?.seat_no, teamName]);

  useEffect(() => {
    pushMpStateToFrame();
  }, [pushMpStateToFrame, rivals]);

  const handleBank = useCallback(
    async (payload: Record<string, unknown>) => {
      if (locked || submitting || submittedRef.current) return;
      submittedRef.current = true;
      soundEngine.playGameCue('lander-finish');
      const res = await onSubmit({ apex_run: payload });
      if (!res?.is_correct) {
        submittedRef.current = false;
        frameRef.current?.contentWindow?.postMessage({ type: 'apex-formula-retry-submit' }, window.location.origin);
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
      if (msg?.type === 'apex-formula-submit' && msg.payload && typeof msg.payload === 'object') {
        void handleBank(msg.payload as Record<string, unknown>);
      } else if (msg?.type === 'apex-formula-breakdown') {
        void onSubmit({ apex_run: { finished: false, timed_out: true }, stage_timeout: true });
      } else if (msg?.type === 'apex-formula-telemetry' && msg.payload) {
        const now = Date.now();
        if (msg.payload.phase === 'finished' || now - lastBroadcastRef.current >= 95) {
          lastBroadcastRef.current = now;
          const fullPayload = {
            ...(msg.payload as Record<string, unknown>),
            teamId: myTeamId,
            teamName,
            seatNo: team?.seat_no ?? 1,
            liveryIndex,
          };
          if (channelRef.current) {
            void channelRef.current.send({
              type: 'broadcast',
              event: 'telemetry',
              payload: fullPayload,
            });
          } else if (localBcRef.current) {
            localBcRef.current.postMessage({ kind: 'telemetry', payload: fullPayload });
          }
        }
      } else if (msg?.type === 'apex-formula-attack' && msg.payload && !locked && !submittedRef.current) {
        const fullAttack = {
          ...(msg.payload as Record<string, unknown>),
          fromName: teamName,
        };
        if (channelRef.current) {
          void channelRef.current.send({
            type: 'broadcast',
            event: 'attack',
            payload: fullAttack,
          });
        } else if (localBcRef.current) {
          localBcRef.current.postMessage({ kind: 'attack', payload: fullAttack });
        }
      }
    }
    window.addEventListener('message', receiveMessage);
    return () => window.removeEventListener('message', receiveMessage);
  }, [handleBank, liveryIndex, locked, myTeamId, onSubmit, team?.seat_no, teamName]);

  const syncToFrame = useCallback(() => {
    frameRef.current?.contentWindow?.postMessage(
      { type: 'apex-formula-race-sync', muted, paused, seconds: sharedSecondsLeft },
      window.location.origin
    );
  }, [muted, paused, sharedSecondsLeft]);

  useEffect(syncToFrame, [syncToFrame]);

  return (
    <div
      className={`fixed inset-0 z-10 h-dvh w-screen overflow-hidden bg-slate-950 ${
        starLapRemainingSec > 0 ? 'star-lap-pulse' : ''
      }`}
    >
      {clockFormatted && (
        <div className="pointer-events-none fixed top-2.5 left-4 z-30 rounded-full border border-white/20 bg-slate-950/85 px-3 py-1 font-mono text-[11px] font-bold tracking-wider text-amber-300 shadow-lg backdrop-blur-sm">
          {sharedSecondsLeft === undefined ? 'Race' : 'Round'} {clockFormatted}
        </div>
      )}
      <iframe
        ref={frameRef}
        title="Apex Formula — Co-Op Combat GP"
        src={iframeSrc}
        onLoad={() => { pushMpStateToFrame(); syncToFrame(); }}
        allowFullScreen
        className="block h-full w-full border-0"
      />
    </div>
  );
}
