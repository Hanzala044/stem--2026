-- ============================================================================
-- CODE HEIST — Migration 001: Core Schema, Views, Indexes, RLS & Realtime
-- Authoritative PostgreSQL Schema per Build Plan Section 6
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Batches (One active running batch per lab)
CREATE TABLE IF NOT EXISTS public.batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label TEXT NOT NULL,                              -- e.g. "Batch 1 - 10:00 AM"
  status TEXT NOT NULL DEFAULT 'LOBBY'
    CHECK (status IN ('DRAFT','LOBBY','COUNTDOWN','RUNNING','PAUSED','FINISHED')),
  max_seats INT NOT NULL DEFAULT 20,
  duration_sec INT NOT NULL DEFAULT 2160,           -- 36 minutes active race
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  paused_at TIMESTAMPTZ,
  star_lap_until TIMESTAMPTZ,
  vault1_first_team_id UUID,                        -- Tracks who got Vault 1 1st-unlock
  vault2_first_team_id UUID,                        -- Tracks who got Vault 2 1st-unlock
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Teams (Public game state synced to Projector & Admin; join_code/session_token kept private)
CREATE TABLE IF NOT EXISTS public.teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  seat_no INT NOT NULL CHECK (seat_no BETWEEN 1 AND 20),
  team_name TEXT NOT NULL,
  player1_name TEXT NOT NULL,
  player2_name TEXT,
  college_name TEXT,
  join_code CHAR(6) NOT NULL UNIQUE,                -- 6-digit numeric seat code
  session_token UUID,                               -- Bound when team clicks "Join Seat"
  livery_index INT NOT NULL CHECK (livery_index BETWEEN 0 AND 19),
  puzzle_seed INT NOT NULL,                         -- Unique deterministic seed per team
  status TEXT NOT NULL DEFAULT 'REGISTERED'
    CHECK (status IN ('REGISTERED','SEATED','RACING','FINISHED')),
  current_vault INT NOT NULL DEFAULT 1 CHECK (current_vault BETWEEN 1 AND 4), -- 4 = Finished
  current_stage INT NOT NULL DEFAULT 0,             -- 0..5
  score INT NOT NULL DEFAULT 0,
  streak INT NOT NULL DEFAULT 0,
  breakdowns INT NOT NULL DEFAULT 0,
  shield_until_vault INT NOT NULL DEFAULT 0,        -- Active if current_vault < shield_until_vault
  pending_glitch_cards INT NOT NULL DEFAULT 0,
  nitro_active BOOLEAN NOT NULL DEFAULT FALSE,
  frozen_until TIMESTAMPTZ,                         -- 10s Breakdown OR Red Shell Freeze
  freeze_reason TEXT,                               -- 'BREAKDOWN' | 'RED_SHELL'
  freeze_by TEXT,                                   -- Attacker team name
  glitch_until TIMESTAMPTZ,                         -- 15s Screen Flip sabotage
  immunity_until TIMESTAMPTZ,                       -- 45s post-hit anti-grief cooldown
  finished_at TIMESTAMPTZ,
  last_seen TIMESTAMPTZ,
  UNIQUE (batch_id, seat_no)
);

-- 3. Private Contacts (Strictly Admin-Only via RLS; never leaked to Projector/Players)
CREATE TABLE IF NOT EXISTS public.team_contacts (
  team_id UUID PRIMARY KEY REFERENCES public.teams(id) ON DELETE CASCADE,
  phone_number TEXT NOT NULL,
  payment_amount INT NOT NULL DEFAULT 20,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Private Question Bank (Strictly Server-Only; RLS denies all client SELECTs)
CREATE TABLE IF NOT EXISTS public.question_bank (
  id TEXT PRIMARY KEY,                              -- e.g. 'v1_pattern_seq_01'
  vault INT NOT NULL CHECK (vault BETWEEN 1 AND 3),
  stage INT NOT NULL CHECK (stage BETWEEN 0 AND 5),
  puzzle_type TEXT NOT NULL,
  public_payload JSONB NOT NULL,                    -- Sent to player (prompt, options, graph, maze)
  solution_payload JSONB NOT NULL,                  -- NEVER sent to player (canonical answer/optimal)
  max_points INT NOT NULL,
  max_attempts INT NOT NULL DEFAULT 2
);

-- 5. Per-Team Unique Puzzle Assignments (Prevents neighbor copying)
CREATE TABLE IF NOT EXISTS public.team_puzzles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL REFERENCES public.question_bank(id),
  vault INT NOT NULL,
  stage INT NOT NULL,
  order_index INT NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  best_points INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','SOLVED','EXHAUSTED')),
  solved_at TIMESTAMPTZ,
  UNIQUE (team_id, question_id)
);

-- 6. Idempotent Submission Audit Ledger
CREATE TABLE IF NOT EXISTS public.submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action_id UUID NOT NULL UNIQUE,                   -- Prevents double-click/retry double scoring
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  submitted_payload JSONB NOT NULL,
  is_correct BOOLEAN NOT NULL,
  points_delta INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Live Race Events (Drives Projector Animations, SFX & Action Feed)
CREATE TABLE IF NOT EXISTS public.race_events (
  id BIGSERIAL PRIMARY KEY,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,                         -- 'SEAT_JOINED','LIGHTS_OUT','VAULT_UNLOCK',
                                                    -- 'RED_SHELL','CODE_GLITCH','NITRO','SHIELD_BLOCK',
                                                    -- 'BREAKDOWN','STAR_LAP','RACE_FINISH','ANNOUNCEMENT'
  actor_team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
  target_team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
  message TEXT NOT NULL,
  meta JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_teams_batch ON public.teams(batch_id);
CREATE INDEX IF NOT EXISTS idx_team_puzzles_team ON public.team_puzzles(team_id, vault, stage);
CREATE INDEX IF NOT EXISTS idx_race_events_batch ON public.race_events(batch_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_question_bank_vault_stage ON public.question_bank(vault, stage);

-- ============================================================================
-- Public Safe View for Projector & Lobby (Explicitly hides join_code & session_token)
-- ============================================================================
CREATE OR REPLACE VIEW public.teams_public AS
SELECT
  id,
  batch_id,
  seat_no,
  team_name,
  player1_name,
  player2_name,
  college_name,
  livery_index,
  puzzle_seed,
  status,
  current_vault,
  current_stage,
  score,
  streak,
  breakdowns,
  shield_until_vault,
  pending_glitch_cards,
  nitro_active,
  frozen_until,
  freeze_reason,
  freeze_by,
  glitch_until,
  immunity_until,
  finished_at,
  last_seen
FROM public.teams;

-- ============================================================================
-- Row Level Security (RLS) & Column-Level Privilege Hardening
-- ============================================================================
ALTER TABLE public.batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_bank ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_puzzles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.race_events ENABLE ROW LEVEL SECURITY;

-- Baseline privilege hygiene
REVOKE ALL ON TABLE public.batches FROM anon;
REVOKE ALL ON TABLE public.teams FROM anon;
REVOKE ALL ON TABLE public.team_contacts FROM anon;
REVOKE ALL ON TABLE public.question_bank FROM anon;
REVOKE ALL ON TABLE public.team_puzzles FROM anon;
REVOKE ALL ON TABLE public.submissions FROM anon;
REVOKE ALL ON TABLE public.race_events FROM anon;

-- Grant strictly public read access to anon
GRANT SELECT ON TABLE public.batches TO anon, authenticated;
GRANT SELECT ON TABLE public.race_events TO anon, authenticated;
GRANT SELECT ON public.teams_public TO anon, authenticated;

-- Column-level SELECT on teams for anon (EXCLUDING join_code and session_token)
-- Allows safe Realtime notifications and public queries without exposing secrets
GRANT SELECT (
  id,
  batch_id,
  seat_no,
  team_name,
  player1_name,
  player2_name,
  college_name,
  livery_index,
  puzzle_seed,
  status,
  current_vault,
  current_stage,
  score,
  streak,
  breakdowns,
  shield_until_vault,
  pending_glitch_cards,
  nitro_active,
  frozen_until,
  freeze_reason,
  freeze_by,
  glitch_until,
  immunity_until,
  finished_at,
  last_seen
) ON TABLE public.teams TO anon;

-- Authenticated (Admin) privileges
GRANT ALL ON TABLE public.batches TO authenticated;
GRANT ALL ON TABLE public.teams TO authenticated;
GRANT ALL ON TABLE public.team_contacts TO authenticated;
GRANT ALL ON TABLE public.question_bank TO authenticated;
GRANT ALL ON TABLE public.team_puzzles TO authenticated;
GRANT ALL ON TABLE public.submissions TO authenticated;
GRANT ALL ON TABLE public.race_events TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.race_events_id_seq TO authenticated;

-- Helper check: authenticated Supabase user is an organizer Admin
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT auth.role() = 'authenticated' AND auth.uid() IS NOT NULL;
$$;

-- RLS Policies: batches
DROP POLICY IF EXISTS "batches_anon_select" ON public.batches;
CREATE POLICY "batches_anon_select"
  ON public.batches FOR SELECT TO anon USING (true);

DROP POLICY IF EXISTS "batches_admin_all" ON public.batches;
CREATE POLICY "batches_admin_all"
  ON public.batches FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- RLS Policies: teams
DROP POLICY IF EXISTS "teams_anon_select" ON public.teams;
CREATE POLICY "teams_anon_select"
  ON public.teams FOR SELECT TO anon USING (true);

DROP POLICY IF EXISTS "teams_admin_all" ON public.teams;
CREATE POLICY "teams_admin_all"
  ON public.teams FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- RLS Policies: team_contacts (DENY ALL for anon, Admin-only)
DROP POLICY IF EXISTS "team_contacts_admin_all" ON public.team_contacts;
CREATE POLICY "team_contacts_admin_all"
  ON public.team_contacts FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- RLS Policies: question_bank (DENY ALL for anon, Admin-only)
DROP POLICY IF EXISTS "question_bank_admin_all" ON public.question_bank;
CREATE POLICY "question_bank_admin_all"
  ON public.question_bank FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- RLS Policies: team_puzzles (DENY ALL for anon, Admin-only; Players read via RPC)
DROP POLICY IF EXISTS "team_puzzles_admin_all" ON public.team_puzzles;
CREATE POLICY "team_puzzles_admin_all"
  ON public.team_puzzles FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- RLS Policies: submissions (DENY ALL for anon, Admin-only)
DROP POLICY IF EXISTS "submissions_admin_all" ON public.submissions;
CREATE POLICY "submissions_admin_all"
  ON public.submissions FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- RLS Policies: race_events
DROP POLICY IF EXISTS "race_events_anon_select" ON public.race_events;
CREATE POLICY "race_events_anon_select"
  ON public.race_events FOR SELECT TO anon USING (true);

DROP POLICY IF EXISTS "race_events_admin_all" ON public.race_events;
CREATE POLICY "race_events_admin_all"
  ON public.race_events FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ============================================================================
-- Enable Supabase Realtime on batches, teams, and race_events
-- ============================================================================
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'batches'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.batches;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'teams'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.teams;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'race_events'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.race_events;
    END IF;
  END IF;
END $$;
