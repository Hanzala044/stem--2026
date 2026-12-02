import { useEffect, useMemo, useState } from 'react';
import type { BatchStatus } from '../types/game';

export interface ServerClockState {
  nowMs: number;
  remainingMs: number;
  remainingSec: number;
  formatted: string;
  secondsUntil: (iso: string | null | undefined) => number;
}

/**
 * Keeps a server-offset synchronized clock so client system-clock drift
 * or manual clock tampering never desyncs countdowns or 10s freeze locks.
 */
export function useServerClock(
  serverNowIso: string | null | undefined,
  endsAtIso: string | null | undefined,
  status: BatchStatus | undefined,
  pausedAtIso?: string | null
): ServerClockState {
  const offsetMs = useMemo(() => {
    if (!serverNowIso) return 0;
    const parsed = Date.parse(serverNowIso);
    if (Number.isNaN(parsed)) return 0;
    return parsed - Date.now();
  }, [serverNowIso]);

  const [tickNow, setTickNow] = useState<number>(() => Date.now() + offsetMs);

  useEffect(() => {
    setTickNow(Date.now() + offsetMs);
    const id = window.setInterval(() => {
      setTickNow(Date.now() + offsetMs);
    }, 200);
    return () => window.clearInterval(id);
  }, [offsetMs]);

  const effectiveNow = useMemo(() => {
    if (status === 'PAUSED' && pausedAtIso) {
      const paused = Date.parse(pausedAtIso);
      if (!Number.isNaN(paused)) return paused;
    }
    return tickNow;
  }, [status, pausedAtIso, tickNow]);

  const remainingMs = useMemo(() => {
    if (!endsAtIso) return 0;
    const end = Date.parse(endsAtIso);
    if (Number.isNaN(end)) return 0;
    return Math.max(0, end - effectiveNow);
  }, [endsAtIso, effectiveNow]);

  const remainingSec = Math.ceil(remainingMs / 1000);
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const secondsUntil = (iso: string | null | undefined): number => {
    if (!iso) return 0;
    const target = Date.parse(iso);
    if (Number.isNaN(target)) return 0;
    return Math.max(0, Math.ceil((target - tickNow) / 1000));
  };

  return {
    nowMs: tickNow,
    remainingMs,
    remainingSec,
    formatted,
    secondsUntil,
  };
}
