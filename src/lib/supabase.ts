import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { Batch, RaceEvent, TeamPublic } from '../types/game';

const isLocal = import.meta.env.MODE === 'offline';
const supabaseUrl = isLocal
  ? new URL('/supabase', window.location.origin).href
  : ((import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '');
const supabaseAnonKey = isLocal
  ? ((window as Window & { codeHeistAnonKey?: string }).codeHeistAnonKey ?? '')
  : ((import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '');

export const isSupabaseConfigured =
  Boolean(supabaseUrl) &&
  Boolean(supabaseAnonKey) &&
  !supabaseUrl.includes('YOUR_PROJECT_REF') &&
  !supabaseAnonKey.includes('YOUR_SUPABASE_ANON_KEY');

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
      realtime: {
        params: {
          eventsPerSecond: 20,
        },
      },
    })
  : null;

export interface BatchRealtimeHandlers {
  onBatchChange?: (batch: Batch) => void;
  onTeamChange?: (team: TeamPublic) => void;
  onRaceEvent?: (event: RaceEvent) => void;
  onStatusChange?: (status: string) => void;
}

/**
 * Subscribes to live Supabase Realtime Postgres changes for a specific batch.
 * Used by /play, /projector, and /admin for sub-150ms synchronization.
 */
export function subscribeToBatchRealtime(
  batchId: string,
  handlers: BatchRealtimeHandlers
): RealtimeChannel | null {
  if (!supabase || !batchId) return null;

  const channel = supabase
    .channel(`code-heist-batch-${batchId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'batches',
        filter: `id=eq.${batchId}`,
      },
      (payload) => {
        if (payload.new && handlers.onBatchChange) {
          handlers.onBatchChange(payload.new as Batch);
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'teams',
        filter: `batch_id=eq.${batchId}`,
      },
      (payload) => {
        if (payload.new && handlers.onTeamChange) {
          const raw = payload.new as Record<string, unknown>;
          // Strip sensitive keys defensively on the client side as well
          const safe: Record<string, unknown> = { ...raw };
          delete safe.join_code;
          delete safe.session_token;
          handlers.onTeamChange(safe as unknown as TeamPublic);
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'race_events',
        filter: `batch_id=eq.${batchId}`,
      },
      (payload) => {
        if (payload.new && handlers.onRaceEvent) {
          handlers.onRaceEvent(payload.new as RaceEvent);
        }
      }
    )
    .subscribe((status) => {
      handlers.onStatusChange?.(status);
    });

  return channel;
}

export function unsubscribeChannel(channel: RealtimeChannel | null) {
  if (supabase && channel) {
    void supabase.removeChannel(channel);
  }
}
