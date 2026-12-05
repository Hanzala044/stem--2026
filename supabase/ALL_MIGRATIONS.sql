-- Combined Code Heist SQL Migrations (001 through 024)

-- ============================================================================
-- 001_schema_and_rls.sql
-- ============================================================================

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

-- ============================================================================
-- 002_game_engine_rpcs.sql
-- ============================================================================

-- ============================================================================
-- CODE HEIST — Migration 002: Authoritative Server-Side Game Engine RPCs
-- All answer validation, scoring, breakdown locks, Glitch Cards, Shields,
-- Vault bonuses, and batch timers execute atomically in SECURITY DEFINER SQL.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Internal Helper: Assign deterministic unique puzzles per team (anti-copying)
-- Neighboring seats get completely different variants via seat/seed offset.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.internal_assign_team_puzzles(
  p_team_id UUID,
  p_seed INT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_slot RECORD;
  v_candidates TEXT[];
  v_pick_index INT;
  v_question_id TEXT;
  v_order INT := 0;
BEGIN
  DELETE FROM public.team_puzzles WHERE team_id = p_team_id;

  FOR v_slot IN
    SELECT DISTINCT vault, stage
    FROM public.question_bank
    ORDER BY vault ASC, stage ASC
  LOOP
    SELECT array_agg(id ORDER BY id)
    INTO v_candidates
    FROM public.question_bank
    WHERE vault = v_slot.vault AND stage = v_slot.stage;

    IF v_candidates IS NOT NULL AND array_length(v_candidates, 1) > 0 THEN
      -- Deterministic hash mixing team seed, vault, and stage so adjacent seats diverge
      v_pick_index := 1 + (
        abs((p_seed * 31 + v_slot.vault * 97 + v_slot.stage * 193))
        % array_length(v_candidates, 1)
      );
      v_question_id := v_candidates[v_pick_index];

      INSERT INTO public.team_puzzles (
        team_id, question_id, vault, stage, order_index, status
      ) VALUES (
        p_team_id, v_question_id, v_slot.vault, v_slot.stage, v_order, 'OPEN'
      )
      ON CONFLICT (team_id, question_id) DO NOTHING;

      v_order := v_order + 1;
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.internal_assign_team_puzzles(UUID, INT) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Internal Helper: Safe Pit Crew Bot AST Simulator (Vault 2B)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.internal_simulate_bot(
  p_public JSONB,
  p_blocks JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, extensions
AS $$
DECLARE
  v_width INT := (p_public->>'width')::INT;
  v_height INT := (p_public->>'height')::INT;
  v_x INT := (p_public->'start'->>'x')::INT;
  v_y INT := (p_public->'start'->>'y')::INT;
  v_dir TEXT := COALESCE(p_public->'start'->>'dir', 'E'); -- N, E, S, W
  v_key_x INT := (p_public->'key'->>'x')::INT;
  v_key_y INT := (p_public->'key'->>'y')::INT;
  v_vault_x INT := (p_public->'vault'->>'x')::INT;
  v_vault_y INT := (p_public->'vault'->>'y')::INT;
  v_walls JSONB := COALESCE(p_public->'walls', '[]'::JSONB);
  v_has_key BOOLEAN := FALSE;
  v_vault_opened BOOLEAN := FALSE;
  v_crashed BOOLEAN := FALSE;
  v_crash_reason TEXT := NULL;
  v_trace JSONB := '[]'::JSONB;
  v_flat_ops TEXT[] := ARRAY[]::TEXT[];
  v_block JSONB;
  v_op TEXT;
  v_times INT;
  v_sub JSONB;
  v_idx INT;
  v_nx INT;
  v_ny INT;
  v_step_count INT := 0;
  v_is_wall BOOLEAN;
BEGIN
  IF p_blocks IS NULL OR jsonb_typeof(p_blocks) <> 'array' THEN
    RETURN jsonb_build_object(
      'success', false,
      'crashed', true,
      'reason', 'Program must contain at least one instruction block.',
      'trace', '[]'::jsonb
    );
  END IF;

  -- Flatten top-level blocks (supports REPEAT_2 / REPEAT_3 / REPEAT {times, body})
  FOR v_block IN SELECT * FROM jsonb_array_elements(p_blocks)
  LOOP
    IF jsonb_typeof(v_block) = 'string' THEN
      v_flat_ops := array_append(v_flat_ops, v_block #>> '{}');
    ELSIF jsonb_typeof(v_block) = 'object' THEN
      v_op := UPPER(COALESCE(v_block->>'op', ''));
      IF v_op = 'REPEAT' THEN
        v_times := LEAST(GREATEST(COALESCE((v_block->>'times')::INT, 2), 1), 6);
        FOR v_idx IN 1..v_times LOOP
          IF jsonb_typeof(v_block->'body') = 'array' THEN
            FOR v_sub IN SELECT * FROM jsonb_array_elements(v_block->'body')
            LOOP
              v_flat_ops := array_append(
                v_flat_ops,
                CASE WHEN jsonb_typeof(v_sub) = 'string' THEN v_sub #>> '{}' ELSE UPPER(COALESCE(v_sub->>'op', '')) END
              );
            END LOOP;
          END IF;
        END LOOP;
      ELSE
        v_flat_ops := array_append(v_flat_ops, v_op);
      END IF;
    END IF;
  END LOOP;

  -- Record initial state
  v_trace := v_trace || jsonb_build_array(
    jsonb_build_object('x', v_x, 'y', v_y, 'dir', v_dir, 'action', 'START', 'hasKey', false, 'vaultOpened', false, 'crashed', false)
  );

  -- Execute step-by-step (max 64 steps safety cap)
  FOREACH v_op IN ARRAY v_flat_ops
  LOOP
    v_step_count := v_step_count + 1;
    IF v_step_count > 64 THEN
      v_crashed := TRUE;
      v_crash_reason := 'Step limit exceeded (64 steps max).';
      EXIT;
    END IF;

    v_op := UPPER(TRIM(v_op));

    IF v_op = 'TURN_LEFT' THEN
      v_dir := CASE v_dir WHEN 'N' THEN 'W' WHEN 'W' THEN 'S' WHEN 'S' THEN 'E' ELSE 'N' END;

    ELSIF v_op = 'TURN_RIGHT' THEN
      v_dir := CASE v_dir WHEN 'N' THEN 'E' WHEN 'E' THEN 'S' WHEN 'S' THEN 'W' ELSE 'N' END;

    ELSIF v_op = 'IF_OBSTACLE_TURN_RIGHT' OR v_op = 'IF_OBSTACLE_TURN_LEFT' THEN
      v_nx := v_x + CASE v_dir WHEN 'E' THEN 1 WHEN 'W' THEN -1 ELSE 0 END;
      v_ny := v_y + CASE v_dir WHEN 'S' THEN 1 WHEN 'N' THEN -1 ELSE 0 END;
      SELECT EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_walls) w
        WHERE (w->>'x')::INT = v_nx AND (w->>'y')::INT = v_ny
      ) INTO v_is_wall;

      IF v_nx < 0 OR v_nx >= v_width OR v_ny < 0 OR v_ny >= v_height OR v_is_wall THEN
        IF v_op = 'IF_OBSTACLE_TURN_RIGHT' THEN
          v_dir := CASE v_dir WHEN 'N' THEN 'E' WHEN 'E' THEN 'S' WHEN 'S' THEN 'W' ELSE 'N' END;
        ELSE
          v_dir := CASE v_dir WHEN 'N' THEN 'W' WHEN 'W' THEN 'S' WHEN 'S' THEN 'E' ELSE 'N' END;
        END IF;
      END IF;

    ELSIF v_op = 'MOVE' THEN
      v_nx := v_x + CASE v_dir WHEN 'E' THEN 1 WHEN 'W' THEN -1 ELSE 0 END;
      v_ny := v_y + CASE v_dir WHEN 'S' THEN 1 WHEN 'N' THEN -1 ELSE 0 END;

      SELECT EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_walls) w
        WHERE (w->>'x')::INT = v_nx AND (w->>'y')::INT = v_ny
      ) INTO v_is_wall;

      IF v_nx < 0 OR v_nx >= v_width OR v_ny < 0 OR v_ny >= v_height OR v_is_wall THEN
        v_crashed := TRUE;
        v_crash_reason := 'Bot collided with a track barrier!';
        v_trace := v_trace || jsonb_build_array(
          jsonb_build_object('x', v_x, 'y', v_y, 'dir', v_dir, 'action', 'CRASH', 'hasKey', v_has_key, 'vaultOpened', false, 'crashed', true)
        );
        EXIT;
      END IF;

      v_x := v_nx;
      v_y := v_ny;

    ELSIF v_op = 'COLLECT_KEY' THEN
      IF v_x = v_key_x AND v_y = v_key_y THEN
        v_has_key := TRUE;
      END IF;

    ELSIF v_op = 'OPEN_VAULT' THEN
      IF v_x = v_vault_x AND v_y = v_vault_y AND v_has_key THEN
        v_vault_opened := TRUE;
      ELSIF v_x = v_vault_x AND v_y = v_vault_y AND NOT v_has_key THEN
        v_crashed := TRUE;
        v_crash_reason := 'Reached Vault without collecting the Key first!';
      END IF;
    END IF;

    v_trace := v_trace || jsonb_build_array(
      jsonb_build_object('x', v_x, 'y', v_y, 'dir', v_dir, 'action', v_op, 'hasKey', v_has_key, 'vaultOpened', v_vault_opened, 'crashed', v_crashed)
    );

    IF v_crashed OR v_vault_opened THEN
      EXIT;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'success', (v_vault_opened AND NOT v_crashed),
    'crashed', v_crashed,
    'hasKey', v_has_key,
    'reason', CASE
      WHEN v_vault_opened AND NOT v_crashed THEN 'Vault unlocked!'
      WHEN v_crash_reason IS NOT NULL THEN v_crash_reason
      WHEN NOT v_has_key THEN 'Bot finished without collecting the Vault Key.'
      ELSE 'Bot did not reach and open the Vault.'
    END,
    'trace', v_trace
  );
END;
$$;

REVOKE ALL ON FUNCTION public.internal_simulate_bot(JSONB, JSONB) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- RPC 1: rpc_join_seat(p_join_code TEXT)
-- Validates 6-digit code, locks team to this PC session_token, logs SEAT_JOINED.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_join_seat(p_join_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_clean_code TEXT := regexp_replace(COALESCE(p_join_code, ''), '[^0-9]', '', 'g');
  v_team public.teams%ROWTYPE;
  v_batch public.batches%ROWTYPE;
  v_token UUID;
BEGIN
  IF length(v_clean_code) <> 6 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Enter a valid 6-digit seat code.');
  END IF;

  SELECT * INTO v_team
  FROM public.teams
  WHERE join_code = v_clean_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Seat code not found. Check your slip at the check-in desk.');
  END IF;

  SELECT * INTO v_batch
  FROM public.batches
  WHERE id = v_team.batch_id;

  IF v_batch.status NOT IN ('LOBBY', 'COUNTDOWN', 'RUNNING', 'PAUSED') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This batch is not open for seating (' || v_batch.status || ').');
  END IF;

  IF v_team.session_token IS NOT NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'Seat PC-' || lpad(v_team.seat_no::TEXT, 2, '0') || ' is already active on another PC. Ask the Race Director to reset the seat.'
    );
  END IF;

  v_token := gen_random_uuid();

  UPDATE public.teams
  SET
    session_token = v_token,
    status = CASE
      WHEN v_batch.status = 'RUNNING' THEN 'RACING'
      ELSE 'SEATED'
    END,
    last_seen = now()
  WHERE id = v_team.id
  RETURNING * INTO v_team;

  INSERT INTO public.race_events (batch_id, event_type, actor_team_id, message, meta)
  VALUES (
    v_team.batch_id,
    'SEAT_JOINED',
    v_team.id,
    v_team.team_name || ' lined up on Grid PC-' || lpad(v_team.seat_no::TEXT, 2, '0'),
    jsonb_build_object('seat_no', v_team.seat_no, 'livery_index', v_team.livery_index)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'session_token', v_token,
    'server_now', now(),
    'batch', to_jsonb(v_batch),
    'team', (SELECT to_jsonb(tp) FROM public.teams_public tp WHERE tp.id = v_team.id)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_join_seat(TEXT) TO anon, authenticated;

-- ============================================================================
-- RPC 2: rpc_get_player_state(p_session_token UUID)
-- Returns authoritative team state, batch clock, rivals, and ONLY public_payload
-- of the team's current Vault puzzles (never solution_payload).
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_get_player_state(p_session_token UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_team public.teams%ROWTYPE;
  v_batch public.batches%ROWTYPE;
  v_puzzles JSONB;
  v_rivals JSONB;
  v_seated_count INT;
  v_total_teams INT;
BEGIN
  IF p_session_token IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Missing session token.');
  END IF;

  SELECT * INTO v_team
  FROM public.teams
  WHERE session_token = p_session_token;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Session expired or seat was reset by Admin.', 'session_invalid', true);
  END IF;

  UPDATE public.teams SET last_seen = now() WHERE id = v_team.id;

  SELECT * INTO v_batch
  FROM public.batches
  WHERE id = v_team.batch_id;

  -- Auto-transition status from SEATED to RACING when batch is RUNNING
  IF v_batch.status = 'RUNNING' AND v_team.status = 'SEATED' THEN
    UPDATE public.teams SET status = 'RACING' WHERE id = v_team.id RETURNING * INTO v_team;
  END IF;

  -- Fetch ONLY public_payload of puzzles for the team's current vault
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'question_id', qb.id,
      'vault', tp.vault,
      'stage', tp.stage,
      'order_index', tp.order_index,
      'puzzle_type', qb.puzzle_type,
      'public_payload', qb.public_payload,
      'max_points', qb.max_points,
      'max_attempts', qb.max_attempts,
      'attempts', tp.attempts,
      'best_points', tp.best_points,
      'status', tp.status
    ) ORDER BY tp.stage ASC, tp.order_index ASC
  ), '[]'::jsonb)
  INTO v_puzzles
  FROM public.team_puzzles tp
  JOIN public.question_bank qb ON qb.id = tp.question_id
  WHERE tp.team_id = v_team.id
    AND tp.vault = LEAST(v_team.current_vault, 3);

  -- Rival summary for Glitch Card targeting & lobby count
  SELECT
    COUNT(*) FILTER (WHERE status IN ('SEATED', 'RACING', 'FINISHED')),
    COUNT(*),
    COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', t.id,
        'seat_no', t.seat_no,
        'team_name', t.team_name,
        'livery_index', t.livery_index,
        'score', t.score,
        'current_vault', t.current_vault,
        'status', t.status,
        'shielded', (t.current_vault < t.shield_until_vault),
        'immune', (t.immunity_until IS NOT NULL AND t.immunity_until > now()),
        'frozen', (t.frozen_until IS NOT NULL AND t.frozen_until > now())
      ) ORDER BY t.score DESC, t.seat_no ASC
    ) FILTER (WHERE t.id <> v_team.id), '[]'::jsonb)
  INTO v_seated_count, v_total_teams, v_rivals
  FROM public.teams t
  WHERE t.batch_id = v_team.batch_id;

  RETURN jsonb_build_object(
    'ok', true,
    'server_now', now(),
    'batch', to_jsonb(v_batch),
    'team', (SELECT to_jsonb(tp) FROM public.teams_public tp WHERE tp.id = v_team.id),
    'puzzles', v_puzzles,
    'rivals', v_rivals,
    'lobby', jsonb_build_object(
      'seated_count', v_seated_count,
      'total_registered', v_total_teams,
      'max_seats', v_batch.max_seats
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_get_player_state(UUID) TO anon, authenticated;

-- ============================================================================
-- RPC 3: rpc_submit_answer(p_session_token, p_action_id, p_question_id, p_answer)
-- Authoritative, idempotent server-side evaluation, scoring, breakdowns,
-- Vault 1st-unlock bonuses, hot-streak cards, and Finish Speed Bonus.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_submit_answer(
  p_session_token UUID,
  p_action_id UUID,
  p_question_id TEXT,
  p_answer JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_team public.teams%ROWTYPE;
  v_batch public.batches%ROWTYPE;
  v_tp public.team_puzzles%ROWTYPE;
  v_qb public.question_bank%ROWTYPE;
  v_existing public.submissions%ROWTYPE;
  v_is_correct BOOLEAN := FALSE;
  v_trigger_breakdown BOOLEAN := FALSE;
  v_earned_base INT := 0;
  v_points_delta INT := 0;
  v_feedback TEXT := '';
  v_extra JSONB := '{}'::JSONB;
  v_new_attempts INT;
  v_new_status TEXT;
  v_open_in_vault INT;
  v_next_stage INT;
  v_vault_completed BOOLEAN := FALSE;
  v_first_unlock BOOLEAN := FALSE;
  v_streak_card BOOLEAN := FALSE;
  v_finish_bonus INT := 0;
  v_remaining_sec INT := 0;
  v_multiplier NUMERIC := 1.0;
  -- Puzzle-specific evaluation locals
  v_path JSONB;
  v_node TEXT;
  v_prev_node TEXT;
  v_edge JSONB;
  v_found_edge BOOLEAN;
  v_total_cost INT := 0;
  v_opt_cost INT;
  v_relay TEXT;
  v_visited_relay BOOLEAN := FALSE;
  v_seen_nodes TEXT[] := ARRAY[]::TEXT[];
  v_bot_res JSONB;
  v_moves JSONB;
  v_move TEXT;
  v_mx INT;
  v_my INT;
  v_nx INT;
  v_ny INT;
  v_m_width INT;
  v_m_height INT;
  v_m_budget INT;
  v_m_actual INT := 0;
  v_m_hit_laser BOOLEAN := FALSE;
  v_m_keys_needed INT := 0;
  v_m_keys_found TEXT[] := ARRAY[]::TEXT[];
  v_m_exit_x INT;
  v_m_exit_y INT;
  v_m_reached_exit BOOLEAN := FALSE;
  v_cell_key TEXT;
  v_bits JSONB;
  v_bin_val INT := 0;
  v_i INT;
  v_safety_right INT := 0;
  v_safety_total INT := 0;
  v_k_cost INT := 0;
  v_k_energy INT := 0;
  v_k_proc INT := 0;
  v_mod JSONB;
  v_sel_id TEXT;
  v_seen_mods TEXT[] := ARRAY[]::TEXT[];
BEGIN
  -- 1. Idempotency check
  SELECT * INTO v_existing
  FROM public.submissions
  WHERE action_id = p_action_id;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'is_correct', v_existing.is_correct,
      'points_delta', v_existing.points_delta
    );
  END IF;

  -- 2. Lock team row
  SELECT * INTO v_team
  FROM public.teams
  WHERE session_token = p_session_token
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid session token.');
  END IF;

  SELECT * INTO v_batch
  FROM public.batches
  WHERE id = v_team.batch_id;

  -- 3. Validate race state & timers
  IF v_batch.status <> 'RUNNING' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Race is currently ' || v_batch.status || '.');
  END IF;

  IF v_batch.ends_at IS NOT NULL AND now() > v_batch.ends_at THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Checkered flag! Time has expired.');
  END IF;

  IF v_team.status = 'FINISHED' OR v_team.current_vault > 3 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'You have already crossed the Castle Finish Line!');
  END IF;

  IF v_team.frozen_until IS NOT NULL AND now() < v_team.frozen_until THEN
    RETURN jsonb_build_object(
      'ok', false,
      'frozen', true,
      'frozen_until', v_team.frozen_until,
      'freeze_reason', v_team.freeze_reason,
      'error', 'Engine locked! Wait for the countdown to clear.'
    );
  END IF;

  -- 4. Lock team puzzle row & load authoritative question
  SELECT * INTO v_tp
  FROM public.team_puzzles
  WHERE team_id = v_team.id AND question_id = p_question_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Puzzle not assigned to your team.');
  END IF;

  IF v_tp.vault <> v_team.current_vault THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Puzzle belongs to a different Vault.');
  END IF;

  IF v_tp.status <> 'OPEN' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This puzzle is already finalized.');
  END IF;

  SELECT * INTO v_qb
  FROM public.question_bank
  WHERE id = p_question_id;

  -- 5. Authoritative Evaluation by Puzzle Type
  CASE v_qb.puzzle_type
    WHEN 'number_sequence', 'symbol_matrix' THEN
      IF UPPER(TRIM(COALESCE(p_answer->>'choice', ''))) = UPPER(TRIM(COALESCE(v_qb.solution_payload->>'answer', ''))) THEN
        v_is_correct := TRUE;
        v_earned_base := v_qb.max_points;
        v_feedback := 'Spot on! Full throttle!';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := 'Incorrect pattern — Engine Overheat!';
      END IF;

    WHEN 'binary_injector' THEN
      v_bits := p_answer->'bits';
      IF jsonb_typeof(v_bits) = 'array' AND jsonb_array_length(v_bits) = 5 THEN
        v_bin_val :=
          (CASE WHEN (v_bits->0)::INT = 1 THEN 16 ELSE 0 END) +
          (CASE WHEN (v_bits->1)::INT = 1 THEN 8 ELSE 0 END) +
          (CASE WHEN (v_bits->2)::INT = 1 THEN 4 ELSE 0 END) +
          (CASE WHEN (v_bits->3)::INT = 1 THEN 2 ELSE 0 END) +
          (CASE WHEN (v_bits->4)::INT = 1 THEN 1 ELSE 0 END);
      ELSE
        v_bin_val := COALESCE((p_answer->>'value')::INT, -1);
      END IF;

      IF v_bin_val = (v_qb.solution_payload->>'target')::INT THEN
        v_is_correct := TRUE;
        v_earned_base := v_qb.max_points;
        v_feedback := 'Fuel mix exact (' || v_bin_val || ')!';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := 'Injector mixture mismatch (' || v_bin_val || '). Engine breakdown!';
      END IF;

    WHEN 'logic_gate' THEN
      IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(v_qb.solution_payload->'valid_states') vs
        WHERE (vs->>'a')::INT = COALESCE((p_answer->>'a')::INT, -1)
          AND (vs->>'b')::INT = COALESCE((p_answer->>'b')::INT, -1)
          AND (
            NOT (vs ? 'c')
            OR (vs->>'c')::INT = COALESCE((p_answer->>'c')::INT, -1)
          )
      ) THEN
        v_is_correct := TRUE;
        v_earned_base := v_qb.max_points;
        v_feedback := 'Pit lamp lit! Circuit verified.';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := 'Circuit shorted — Pit lamp stayed dark!';
      END IF;

    WHEN 'network_route', 'network_route_pro' THEN
      v_path := p_answer->'path';
      v_relay := v_qb.public_payload->>'relay';
      v_opt_cost := (v_qb.solution_payload->>'optimal_cost')::INT;

      IF jsonb_typeof(v_path) <> 'array' OR jsonb_array_length(v_path) < 2 THEN
        v_trigger_breakdown := TRUE;
        v_feedback := 'Trace a complete route from Start to Finish.';
      ELSIF (v_path->>0) <> (v_qb.public_payload->>'start')
         OR (v_path->>(jsonb_array_length(v_path) - 1)) <> (v_qb.public_payload->>'end') THEN
        v_trigger_breakdown := TRUE;
        v_feedback := 'Route must begin at Start and finish at Target.';
      ELSE
        v_prev_node := NULL;
        v_total_cost := 0;
        v_found_edge := TRUE;

        FOR v_i IN 0..(jsonb_array_length(v_path) - 1) LOOP
          v_node := v_path->>v_i;
          IF v_node = ANY(v_seen_nodes) THEN
            v_found_edge := FALSE;
            v_feedback := 'Route cannot revisit the same node twice.';
            EXIT;
          END IF;
          v_seen_nodes := array_append(v_seen_nodes, v_node);

          IF v_relay IS NOT NULL AND v_node = v_relay THEN
            v_visited_relay := TRUE;
          END IF;

          IF v_prev_node IS NOT NULL THEN
            SELECT e INTO v_edge
            FROM jsonb_array_elements(v_qb.public_payload->'edges') e
            WHERE (
              (e->>'from' = v_prev_node AND e->>'to' = v_node)
              OR (e->>'from' = v_node AND e->>'to' = v_prev_node)
            )
            AND COALESCE((e->>'blocked')::BOOLEAN, FALSE) = FALSE
            LIMIT 1;

            IF v_edge IS NULL THEN
              v_found_edge := FALSE;
              v_feedback := 'Invalid or Piranha-blocked link in route!';
              EXIT;
            END IF;

            v_total_cost := v_total_cost + (v_edge->>'weight')::INT;
          END IF;

          v_prev_node := v_node;
        END LOOP;

        IF NOT v_found_edge THEN
          v_trigger_breakdown := TRUE;
        ELSIF v_relay IS NOT NULL AND NOT v_visited_relay THEN
          v_trigger_breakdown := TRUE;
          v_feedback := 'Mandatory Pit-Stop Relay (' || v_relay || ') was skipped!';
        ELSE
          v_earned_base := LEAST(v_qb.max_points, floor(v_qb.max_points::NUMERIC * v_opt_cost::NUMERIC / GREATEST(v_total_cost, 1))::INT);
          v_extra := jsonb_build_object('submitted_cost', v_total_cost, 'optimal', (v_total_cost <= v_opt_cost));
          IF v_total_cost <= v_opt_cost THEN
            v_is_correct := TRUE;
            v_feedback := 'Optimal racing line! Cost ' || v_total_cost || '.';
          ELSE
            -- Valid sub-optimal route: award partial credit without triggering a breakdown
            v_is_correct := (v_tp.attempts + 1 >= v_qb.max_attempts);
            v_trigger_breakdown := FALSE;
            v_feedback := 'Valid route (cost ' || v_total_cost || ') earned ' || v_earned_base || '/' || v_qb.max_points || ' pts. ' ||
              CASE WHEN v_tp.attempts + 1 < v_qb.max_attempts THEN 'You have 1 attempt left to optimize!' ELSE 'Advancing to next stage.' END;
          END IF;
        END IF;
      END IF;

    WHEN 'pit_crew_bot' THEN
      v_bot_res := public.internal_simulate_bot(v_qb.public_payload, p_answer->'blocks');
      v_extra := v_bot_res;
      IF COALESCE((v_bot_res->>'success')::BOOLEAN, FALSE) THEN
        v_is_correct := TRUE;
        v_earned_base := v_qb.max_points;
        v_feedback := 'Pit Crew Bot unlocked the vault!';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := COALESCE(v_bot_res->>'reason', 'Bot failed mission — Engine Breakdown!');
      END IF;

    WHEN 'robo_ignite' THEN
      IF NOT COALESCE((p_answer->>'assembled')::BOOLEAN, FALSE) THEN
        v_trigger_breakdown := TRUE;
        v_feedback := 'Assemble all 7 robot parts and run Power Check first!';
      ELSE
        v_bot_res := public.internal_simulate_robo_ignite(v_qb.public_payload, p_answer->'blocks');
        v_extra := v_bot_res;
        IF COALESCE((v_bot_res->>'success')::BOOLEAN, FALSE) THEN
          v_is_correct := TRUE;
          v_earned_base := LEAST(
            v_qb.max_points,
            35 + COALESCE((v_bot_res->>'stars_collected')::INT, 0) * 10
          );
          v_feedback := 'ROBO-IGNITE Circuit Cleared! (' || COALESCE((v_bot_res->>'stars_collected')::INT, 0) || ' Stars)';
        ELSE
          v_trigger_breakdown := TRUE;
          v_feedback := COALESCE(v_bot_res->>'reason', 'Robo-Ignite simulation failed — Engine Breakdown!');
        END IF;
      END IF;

    WHEN 'gravity_rush' THEN
      v_bot_res := public.internal_simulate_gravity_rush(v_qb.public_payload, p_answer->'landings');
      v_extra := v_bot_res;
      IF COALESCE((v_bot_res->>'success')::BOOLEAN, FALSE) THEN
        v_is_correct := TRUE;
        v_earned_base := LEAST(
          v_qb.max_points,
          GREATEST(20, COALESCE((v_bot_res->>'total_points')::INT, v_qb.max_points))
        );
        v_feedback := 'GRAVITY RUSH Missions Cleared! (' || COALESCE((v_bot_res->>'missions_cleared')::INT, 1) || ' Landings)';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := COALESCE(v_bot_res->>'reason', 'Orbital landing failed — Engine Breakdown!');
      END IF;

    WHEN 'laser_maze' THEN
      v_moves := p_answer->'moves';
      v_m_width := (v_qb.public_payload->>'width')::INT;
      v_m_height := (v_qb.public_payload->>'height')::INT;
      v_m_budget := (v_qb.public_payload->>'move_budget')::INT;
      v_mx := (v_qb.public_payload->'start'->>'x')::INT;
      v_my := (v_qb.public_payload->'start'->>'y')::INT;
      v_m_exit_x := (v_qb.public_payload->'exit'->>'x')::INT;
      v_m_exit_y := (v_qb.public_payload->'exit'->>'y')::INT;
      v_m_keys_needed := jsonb_array_length(COALESCE(v_qb.public_payload->'keys', '[]'::JSONB));

      IF jsonb_typeof(v_moves) <> 'array' OR jsonb_array_length(v_moves) = 0 THEN
        v_trigger_breakdown := TRUE;
        v_feedback := 'No maze moves recorded.';
      ELSE
        FOR v_i IN 0..(jsonb_array_length(v_moves) - 1) LOOP
          v_move := UPPER(v_moves->>v_i);
          v_nx := v_mx + CASE v_move WHEN 'R' THEN 1 WHEN 'L' THEN -1 ELSE 0 END;
          v_ny := v_my + CASE v_move WHEN 'D' THEN 1 WHEN 'U' THEN -1 ELSE 0 END;

          -- Wall / boundary bumps are simply rejected (no breakdown, no move spent)
          IF v_nx < 0 OR v_nx >= v_m_width OR v_ny < 0 OR v_ny >= v_m_height THEN
            CONTINUE;
          END IF;

          IF EXISTS (
            SELECT 1 FROM jsonb_array_elements(COALESCE(v_qb.public_payload->'walls', '[]'::JSONB)) w
            WHERE (w->>'x')::INT = v_nx AND (w->>'y')::INT = v_ny
          ) THEN
            CONTINUE;
          END IF;

          v_mx := v_nx;
          v_my := v_ny;
          v_m_actual := v_m_actual + 1;

          IF EXISTS (
            SELECT 1 FROM jsonb_array_elements(COALESCE(v_qb.public_payload->'lasers', '[]'::JSONB)) l
            WHERE (l->>'x')::INT = v_mx AND (l->>'y')::INT = v_my
          ) THEN
            v_m_hit_laser := TRUE;
            EXIT;
          END IF;

          IF EXISTS (
            SELECT 1 FROM jsonb_array_elements(COALESCE(v_qb.public_payload->'keys', '[]'::JSONB)) k
            WHERE (k->>'x')::INT = v_mx AND (k->>'y')::INT = v_my
          ) THEN
            v_cell_key := v_mx::TEXT || ',' || v_my::TEXT;
            IF NOT (v_cell_key = ANY(v_m_keys_found)) THEN
              v_m_keys_found := array_append(v_m_keys_found, v_cell_key);
            END IF;
          END IF;

          IF v_mx = v_m_exit_x AND v_my = v_m_exit_y AND COALESCE(array_length(v_m_keys_found, 1), 0) >= v_m_keys_needed THEN
            v_m_reached_exit := TRUE;
            EXIT;
          END IF;

          IF v_m_actual >= v_m_budget THEN
            EXIT;
          END IF;
        END LOOP;

        IF v_m_hit_laser THEN
          v_trigger_breakdown := TRUE;
          v_feedback := 'Stepped into an active laser trap! 10s Breakdown!';
        ELSIF v_m_reached_exit THEN
          v_is_correct := TRUE;
          v_earned_base := 30 + 30 + LEAST(
            20,
            floor(20.0 * (v_qb.solution_payload->>'shortest_moves')::NUMERIC / GREATEST(v_m_actual, 1))::INT
          );
          v_feedback := 'Laser Chicane cleared in ' || v_m_actual || ' moves!';
          v_extra := jsonb_build_object('actual_moves', v_m_actual, 'keys_collected', COALESCE(array_length(v_m_keys_found, 1), 0));
        ELSE
          v_trigger_breakdown := TRUE;
          v_feedback := 'Move budget exhausted before unlocking the maze exit!';
        END IF;
      END IF;

    WHEN 'cipher_terminal' THEN
      IF UPPER(TRIM(COALESCE(p_answer->>'text', ''))) = UPPER(TRIM(COALESCE(v_qb.solution_payload->>'answer', ''))) THEN
        v_is_correct := TRUE;
        v_earned_base := v_qb.max_points;
        v_feedback := 'Cipher Lock cracked!';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := 'Decryption failed — Engine Overheat!';
      END IF;

    WHEN 'cyber_safety' THEN
      v_safety_total := jsonb_array_length(v_qb.solution_payload->'answers');
      v_safety_right := 0;
      IF jsonb_typeof(p_answer->'classifications') = 'array' AND jsonb_array_length(p_answer->'classifications') = v_safety_total THEN
        FOR v_i IN 0..(v_safety_total - 1) LOOP
          IF UPPER(COALESCE(p_answer->'classifications'->>v_i, '')) = UPPER(COALESCE(v_qb.solution_payload->'answers'->>v_i, '')) THEN
            v_safety_right := v_safety_right + 1;
          END IF;
        END LOOP;
      END IF;

      IF v_safety_right = v_safety_total THEN
        v_is_correct := TRUE;
        v_earned_base := v_qb.max_points;
        v_feedback := 'All 3 threat dispatches classified accurately!';
      ELSE
        v_trigger_breakdown := TRUE;
        v_earned_base := v_safety_right * 20;
        v_feedback := v_safety_right || '/' || v_safety_total || ' dispatches classified correctly. Security trip!';
        v_extra := jsonb_build_object('correct_count', v_safety_right, 'total', v_safety_total);
      END IF;

    WHEN 'resource_knapsack' THEN
      IF jsonb_typeof(p_answer->'selected') = 'array' THEN
        FOR v_i IN 0..(jsonb_array_length(p_answer->'selected') - 1) LOOP
          v_sel_id := p_answer->'selected'->>v_i;
          IF NOT (v_sel_id = ANY(v_seen_mods)) THEN
            v_seen_mods := array_append(v_seen_mods, v_sel_id);
            SELECT m INTO v_mod
            FROM jsonb_array_elements(v_qb.public_payload->'modules') m
            WHERE m->>'id' = v_sel_id
            LIMIT 1;
            IF v_mod IS NOT NULL THEN
              v_k_cost := v_k_cost + (v_mod->>'cost')::INT;
              v_k_energy := v_k_energy + (v_mod->>'energy')::INT;
              v_k_proc := v_k_proc + (v_mod->>'processing')::INT;
            END IF;
          END IF;
        END LOOP;
      END IF;

      IF v_k_cost <= (v_qb.public_payload->>'budget')::INT
         AND v_k_energy >= (v_qb.public_payload->>'min_energy')::INT
         AND v_k_proc >= (v_qb.public_payload->>'min_processing')::INT THEN
        v_is_correct := TRUE;
        v_earned_base := v_qb.max_points;
        v_feedback := 'Optimal hardware load balanced under budget!';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := 'Spec targets missed (Cost ' || v_k_cost || '/' || (v_qb.public_payload->>'budget') || ', Energy ' || v_k_energy || ', CPU ' || v_k_proc || ').';
      END IF;

    WHEN 'vault_key_order' THEN
      IF p_answer->'order' = v_qb.solution_payload->'order' THEN
        v_is_correct := TRUE;
        v_earned_base := v_qb.max_points;
        v_feedback := 'MASTER VAULT KEY ASSEMBLED!';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := 'Token precedence violated — Lock reset!';
      END IF;

    ELSE
      RETURN jsonb_build_object('ok', false, 'error', 'Unknown puzzle type: ' || v_qb.puzzle_type);
  END CASE;

  -- 6. Apply Attempts, Partial Improvement, Nitro, Star Lap, Streak & Breakdown
  v_new_attempts := v_tp.attempts + 1;

  IF v_is_correct OR (v_earned_base > v_tp.best_points AND NOT v_trigger_breakdown) THEN
    v_points_delta := GREATEST(0, v_earned_base - v_tp.best_points);

    -- Apply DRS Nitro (+50%) and Star Lap (+25 bonus pts)
    IF v_points_delta > 0 THEN
      IF v_team.nitro_active THEN
        v_multiplier := v_multiplier + 0.5;
      END IF;
      v_points_delta := round(v_points_delta * v_multiplier)::INT;

      IF v_batch.star_lap_until IS NOT NULL AND now() <= v_batch.star_lap_until THEN
        v_points_delta := v_points_delta + 25;
      END IF;
    END IF;

    v_new_status := CASE
      WHEN v_is_correct THEN 'SOLVED'
      WHEN v_new_attempts >= v_qb.max_attempts THEN 'SOLVED'
      ELSE 'OPEN'
    END;

    UPDATE public.team_puzzles
    SET
      attempts = v_new_attempts,
      best_points = GREATEST(best_points, v_earned_base),
      status = v_new_status,
      solved_at = CASE WHEN v_new_status = 'SOLVED' THEN now() ELSE solved_at END
    WHERE id = v_tp.id;

    -- Consume nitro if points were awarded, update streak
    UPDATE public.teams
    SET
      score = score + v_points_delta,
      nitro_active = CASE WHEN v_points_delta > 0 THEN FALSE ELSE nitro_active END,
      streak = CASE WHEN v_is_correct THEN streak + 1 ELSE streak END,
      last_seen = now()
    WHERE id = v_team.id
    RETURNING * INTO v_team;

    -- Hot-Streak ? Box (every 4 consecutive correct answers)
    IF v_is_correct AND v_team.streak >= 4 THEN
      v_streak_card := TRUE;
      UPDATE public.teams
      SET
        streak = 0,
        pending_glitch_cards = LEAST(pending_glitch_cards + 1, 1)
      WHERE id = v_team.id
      RETURNING * INTO v_team;

      INSERT INTO public.race_events (batch_id, event_type, actor_team_id, message, meta)
      VALUES (
        v_team.batch_id,
        'ITEM_BOX',
        v_team.id,
        v_team.team_name || ' hit a 4x Hot-Streak ? Box and drew a Glitch Card!',
        jsonb_build_object('seat_no', v_team.seat_no)
      );
    END IF;
  ELSE
    -- Wrong answer -> 10-second Engine Breakdown + Soft-lock exhaustion check
    v_new_status := CASE
      WHEN v_new_attempts >= v_qb.max_attempts THEN 'EXHAUSTED'
      ELSE 'OPEN'
    END;

    -- For cyber_safety, preserve partial credit only when attempts are exhausted
    IF v_qb.puzzle_type = 'cyber_safety' AND v_new_status = 'EXHAUSTED' AND v_earned_base > v_tp.best_points THEN
      v_points_delta := v_earned_base - v_tp.best_points;
    END IF;

    UPDATE public.team_puzzles
    SET
      attempts = v_new_attempts,
      best_points = CASE WHEN v_points_delta > 0 THEN GREATEST(best_points, v_earned_base) ELSE best_points END,
      status = v_new_status
    WHERE id = v_tp.id;

    UPDATE public.teams
    SET
      score = score + v_points_delta,
      streak = 0,
      breakdowns = breakdowns + 1,
      frozen_until = now() + interval '10 seconds',
      freeze_reason = 'BREAKDOWN',
      freeze_by = NULL,
      last_seen = now()
    WHERE id = v_team.id
    RETURNING * INTO v_team;

    INSERT INTO public.race_events (batch_id, event_type, actor_team_id, message, meta)
    VALUES (
      v_team.batch_id,
      'BREAKDOWN',
      v_team.id,
      v_team.team_name || ' triggered a Piranha Engine Breakdown (10s lock)!',
      jsonb_build_object('seat_no', v_team.seat_no, 'question_id', p_question_id)
    );
  END IF;

  -- 7. Record idempotent audit submission
  INSERT INTO public.submissions (action_id, team_id, question_id, submitted_payload, is_correct, points_delta)
  VALUES (p_action_id, v_team.id, p_question_id, COALESCE(p_answer, '{}'::jsonb), v_is_correct, v_points_delta);

  -- 8. Check stage & Vault advancement (auto-advance on SOLVED or EXHAUSTED)
  SELECT COUNT(*), MIN(stage)
  INTO v_open_in_vault, v_next_stage
  FROM public.team_puzzles
  WHERE team_id = v_team.id
    AND vault = v_team.current_vault
    AND status = 'OPEN';

  IF v_open_in_vault > 0 THEN
    UPDATE public.teams
    SET current_stage = v_next_stage
    WHERE id = v_team.id
    RETURNING * INTO v_team;

    IF v_is_correct THEN
      INSERT INTO public.race_events (batch_id, event_type, actor_team_id, message, meta)
      VALUES (
        v_team.batch_id,
        'ANNOUNCEMENT',
        v_team.id,
        v_team.team_name || ' cleared ' || UPPER(REPLACE(v_qb.puzzle_type, '_', ' ')) || ' (+' || v_points_delta || ' PTS)',
        jsonb_build_object(
          'stage_clear', TRUE,
          'puzzle_type', v_qb.puzzle_type,
          'seat_no', v_team.seat_no,
          'points', v_points_delta,
          'score', v_team.score,
          'next_stage', v_next_stage
        )
      );
    END IF;
  ELSE
    -- Current Vault complete!
    v_vault_completed := TRUE;

    IF v_team.current_vault IN (1, 2) THEN
      -- Lock batch row atomically to check 1st-to-Unlock Vault Bonus
      SELECT * INTO v_batch FROM public.batches WHERE id = v_team.batch_id FOR UPDATE;

      IF v_team.current_vault = 1 AND v_batch.vault1_first_team_id IS NULL THEN
        v_first_unlock := TRUE;
        UPDATE public.batches SET vault1_first_team_id = v_team.id WHERE id = v_batch.id;
      ELSIF v_team.current_vault = 2 AND v_batch.vault2_first_team_id IS NULL THEN
        v_first_unlock := TRUE;
        UPDATE public.batches SET vault2_first_team_id = v_team.id WHERE id = v_batch.id;
      END IF;

      UPDATE public.teams
      SET
        current_vault = v_team.current_vault + 1,
        current_stage = 0,
        pending_glitch_cards = CASE WHEN v_first_unlock THEN LEAST(pending_glitch_cards + 1, 1) ELSE pending_glitch_cards END,
        shield_until_vault = CASE WHEN v_first_unlock THEN v_team.current_vault + 2 ELSE shield_until_vault END
      WHERE id = v_team.id
      RETURNING * INTO v_team;

      INSERT INTO public.race_events (batch_id, event_type, actor_team_id, message, meta)
      VALUES (
        v_team.batch_id,
        'VAULT_UNLOCK',
        v_team.id,
        CASE
          WHEN v_first_unlock THEN v_team.team_name || ' FIRST TO BREACH VAULT ' || (v_team.current_vault - 1) || '! (+Glitch Card +Shield)'
          ELSE v_team.team_name || ' breached Vault ' || (v_team.current_vault - 1) || '!'
        END,
        jsonb_build_object('vault', v_team.current_vault - 1, 'first_unlock', v_first_unlock, 'seat_no', v_team.seat_no)
      );

    ELSE
      -- Vault 3 Complete -> Castle Finish Line + Speed Bonus!
      IF v_batch.ends_at IS NOT NULL THEN
        v_remaining_sec := GREATEST(0, floor(EXTRACT(EPOCH FROM (v_batch.ends_at - now())))::INT);
      END IF;
      v_finish_bonus := floor(100.0 * v_remaining_sec::NUMERIC / GREATEST(v_batch.duration_sec, 1))::INT;

      UPDATE public.teams
      SET
        current_vault = 4,
        current_stage = 0,
        status = 'FINISHED',
        score = score + v_finish_bonus,
        finished_at = now()
      WHERE id = v_team.id
      RETURNING * INTO v_team;

      INSERT INTO public.race_events (batch_id, event_type, actor_team_id, message, meta)
      VALUES (
        v_team.batch_id,
        'RACE_FINISH',
        v_team.id,
        v_team.team_name || ' STORMED THE CASTLE FINISH LINE! (+' || v_finish_bonus || ' Speed Bonus)',
        jsonb_build_object('seat_no', v_team.seat_no, 'score', v_team.score, 'speed_bonus', v_finish_bonus)
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'is_correct', v_is_correct,
    'breakdown', v_trigger_breakdown,
    'points_delta', v_points_delta,
    'finish_bonus', v_finish_bonus,
    'feedback', v_feedback,
    'vault_completed', v_vault_completed,
    'first_unlock', v_first_unlock,
    'streak_card', v_streak_card,
    'extra', v_extra,
    'server_now', now(),
    'team', (SELECT to_jsonb(tp) FROM public.teams_public tp WHERE tp.id = v_team.id)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_submit_answer(UUID, UUID, TEXT, JSONB) TO anon, authenticated;

-- ============================================================================
-- RPC 4: rpc_use_glitch_card(p_session_token, p_power, p_target_team_id)
-- Executes NITRO, RED_SHELL, or CODE_GLITCH with deadlock-free locking,
-- Shield absorption, and 45-second anti-griefing immunity.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_use_glitch_card(
  p_session_token UUID,
  p_power TEXT,
  p_target_team_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_power TEXT := UPPER(TRIM(COALESCE(p_power, '')));
  v_actor public.teams%ROWTYPE;
  v_target public.teams%ROWTYPE;
  v_batch public.batches%ROWTYPE;
  v_first_id UUID;
  v_second_id UUID;
BEGIN
  IF v_power NOT IN ('NITRO', 'RED_SHELL', 'CODE_GLITCH') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid Glitch Card power.');
  END IF;

  SELECT * INTO v_actor FROM public.teams WHERE session_token = p_session_token;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid session token.');
  END IF;

  SELECT * INTO v_batch FROM public.batches WHERE id = v_actor.batch_id;
  IF v_batch.status <> 'RUNNING' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Glitch Cards can only be used while the race is running.');
  END IF;

  -- Self-buff: DRS Nitro Boost
  IF v_power = 'NITRO' THEN
    SELECT * INTO v_actor FROM public.teams WHERE id = v_actor.id FOR UPDATE;
    IF v_actor.pending_glitch_cards < 1 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'No Glitch Card available.');
    END IF;

    UPDATE public.teams
    SET
      pending_glitch_cards = pending_glitch_cards - 1,
      nitro_active = TRUE,
      last_seen = now()
    WHERE id = v_actor.id
    RETURNING * INTO v_actor;

    INSERT INTO public.race_events (batch_id, event_type, actor_team_id, message, meta)
    VALUES (
      v_actor.batch_id,
      'NITRO',
      v_actor.id,
      v_actor.team_name || ' activated DRS NITRO BOOST (+50% next answer)!',
      jsonb_build_object('seat_no', v_actor.seat_no)
    );

    RETURN jsonb_build_object('ok', true, 'power', 'NITRO', 'message', 'DRS Nitro active for your next correct answer!');
  END IF;

  -- Targeted Attack: RED_SHELL or CODE_GLITCH
  IF p_target_team_id IS NULL OR p_target_team_id = v_actor.id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Select a rival team to target.');
  END IF;

  -- Lock actor and target in deterministic UUID order to prevent deadlocks
  v_first_id := LEAST(v_actor.id, p_target_team_id);
  v_second_id := GREATEST(v_actor.id, p_target_team_id);
  PERFORM 1 FROM public.teams WHERE id = v_first_id FOR UPDATE;
  PERFORM 1 FROM public.teams WHERE id = v_second_id FOR UPDATE;

  SELECT * INTO v_actor FROM public.teams WHERE id = v_actor.id;
  SELECT * INTO v_target FROM public.teams WHERE id = p_target_team_id AND batch_id = v_actor.batch_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Target rival not found in your batch.');
  END IF;

  IF v_actor.pending_glitch_cards < 1 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No Glitch Card available.');
  END IF;

  IF v_target.status = 'FINISHED' THEN
    RETURN jsonb_build_object('ok', false, 'error', v_target.team_name || ' already crossed the finish line! Pick another rival.');
  END IF;

  IF v_target.immunity_until IS NOT NULL AND v_target.immunity_until > now() THEN
    RETURN jsonb_build_object('ok', false, 'error', v_target.team_name || ' has 45s post-hit immunity! Pick another rival.');
  END IF;

  -- Spend attacker's card
  UPDATE public.teams
  SET pending_glitch_cards = pending_glitch_cards - 1, last_seen = now()
  WHERE id = v_actor.id;

  -- Check Shield absorption
  IF v_target.current_vault < v_target.shield_until_vault THEN
    UPDATE public.teams
    SET shield_until_vault = 0
    WHERE id = v_target.id;

    INSERT INTO public.race_events (batch_id, event_type, actor_team_id, target_team_id, message, meta)
    VALUES (
      v_actor.batch_id,
      'SHIELD_BLOCK',
      v_actor.id,
      v_target.id,
      v_target.team_name || ' BLOCKED ' || v_actor.team_name || '''s ' || replace(v_power, '_', ' ') || ' with a Shield!',
      jsonb_build_object('power', v_power, 'actor_seat', v_actor.seat_no, 'target_seat', v_target.seat_no)
    );

    RETURN jsonb_build_object(
      'ok', true,
      'blocked', true,
      'power', v_power,
      'message', v_target.team_name || '''s Shield absorbed your attack!'
    );
  END IF;

  -- Apply Attack + 45-second Immunity Cooldown
  IF v_power = 'RED_SHELL' THEN
    UPDATE public.teams
    SET
      frozen_until = now() + interval '10 seconds',
      freeze_reason = 'RED_SHELL',
      freeze_by = v_actor.team_name,
      immunity_until = now() + interval '45 seconds'
    WHERE id = v_target.id;

    INSERT INTO public.race_events (batch_id, event_type, actor_team_id, target_team_id, message, meta)
    VALUES (
      v_actor.batch_id,
      'RED_SHELL',
      v_actor.id,
      v_target.id,
      v_actor.team_name || ' fired a RED SHELL at ' || v_target.team_name || ' (10s Freeze)!',
      jsonb_build_object('actor_seat', v_actor.seat_no, 'target_seat', v_target.seat_no)
    );

    RETURN jsonb_build_object('ok', true, 'power', 'RED_SHELL', 'message', 'Direct hit! ' || v_target.team_name || ' frozen for 10 seconds!');
  ELSE
    UPDATE public.teams
    SET
      glitch_until = now() + interval '15 seconds',
      immunity_until = now() + interval '45 seconds'
    WHERE id = v_target.id;

    INSERT INTO public.race_events (batch_id, event_type, actor_team_id, target_team_id, message, meta)
    VALUES (
      v_actor.batch_id,
      'CODE_GLITCH',
      v_actor.id,
      v_target.id,
      v_actor.team_name || ' hit ' || v_target.team_name || ' with CODE GLITCH (15s Screen Flip)!',
      jsonb_build_object('actor_seat', v_actor.seat_no, 'target_seat', v_target.seat_no)
    );

    RETURN jsonb_build_object('ok', true, 'power', 'CODE_GLITCH', 'message', 'Sabotage deployed! ' || v_target.team_name || '''s screen flipped upside-down!');
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_use_glitch_card(UUID, TEXT, UUID) TO anon, authenticated;

-- ============================================================================
-- RPC 5: rpc_admin_batch_action(p_batch_id, p_action, p_meta)
-- Admin-authenticated race director controls: START_COUNTDOWN, START_RUNNING,
-- PAUSE, RESUME, TRIGGER_STAR_LAP, ANNOUNCE, FINALIZE.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_admin_batch_action(
  p_batch_id UUID,
  p_action TEXT,
  p_meta JSONB DEFAULT '{}'::JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_batch public.batches%ROWTYPE;
  v_action TEXT := UPPER(TRIM(COALESCE(p_action, '')));
  v_paused_interval INTERVAL;
  v_announce TEXT;
  v_wipe_teams BOOLEAN := COALESCE((p_meta->>'wipe_teams')::BOOLEAN, false);
  v_team_rec RECORD;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Unauthorized: Admin authentication required.');
  END IF;

  SELECT * INTO v_batch FROM public.batches WHERE id = p_batch_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Batch not found.');
  END IF;

  CASE v_action
    WHEN 'START_COUNTDOWN' THEN
      UPDATE public.batches
      SET
        status = 'COUNTDOWN',
        starts_at = now() + interval '5 seconds',
        ends_at = now() + interval '5 seconds' + make_interval(secs => duration_sec),
        paused_at = NULL
      WHERE id = p_batch_id
      RETURNING * INTO v_batch;

      INSERT INTO public.race_events (batch_id, event_type, message, meta)
      VALUES (
        p_batch_id,
        'LIGHTS_OUT',
        'FIVE RED LIGHTS! Grand Prix starting in 5 seconds!',
        jsonb_build_object('starts_at', v_batch.starts_at)
      );

    WHEN 'START_RUNNING' THEN
      UPDATE public.batches
      SET
        status = 'RUNNING',
        starts_at = COALESCE(starts_at, now()),
        ends_at = COALESCE(ends_at, now() + make_interval(secs => duration_sec)),
        paused_at = NULL
      WHERE id = p_batch_id
      RETURNING * INTO v_batch;

      UPDATE public.teams
      SET status = 'RACING'
      WHERE batch_id = p_batch_id AND status = 'SEATED';

    WHEN 'PAUSE' THEN
      IF v_batch.status <> 'RUNNING' THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Can only pause a RUNNING race.');
      END IF;
      UPDATE public.batches
      SET status = 'PAUSED', paused_at = now()
      WHERE id = p_batch_id
      RETURNING * INTO v_batch;

      INSERT INTO public.race_events (batch_id, event_type, message)
      VALUES (p_batch_id, 'ANNOUNCEMENT', 'SAFETY CAR DEPLOYED — Race Paused by Race Director.');

    WHEN 'RESUME' THEN
      IF v_batch.status <> 'PAUSED' THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Race is not paused.');
      END IF;
      v_paused_interval := now() - COALESCE(v_batch.paused_at, now());
      UPDATE public.batches
      SET
        status = 'RUNNING',
        ends_at = ends_at + v_paused_interval,
        star_lap_until = CASE WHEN star_lap_until IS NOT NULL THEN star_lap_until + v_paused_interval ELSE NULL END,
        paused_at = NULL
      WHERE id = p_batch_id
      RETURNING * INTO v_batch;

      INSERT INTO public.race_events (batch_id, event_type, message)
      VALUES (p_batch_id, 'ANNOUNCEMENT', 'GREEN FLAG! Race Resumed!');

    WHEN 'TRIGGER_STAR_LAP' THEN
      UPDATE public.batches
      SET star_lap_until = now() + interval '3 minutes'
      WHERE id = p_batch_id
      RETURNING * INTO v_batch;

      INSERT INTO public.race_events (batch_id, event_type, message, meta)
      VALUES (
        p_batch_id,
        'STAR_LAP',
        'GOLD STAR LAP ACTIVATED! +25 Bonus Points on every correct answer for 3 minutes!',
        jsonb_build_object('star_lap_until', v_batch.star_lap_until)
      );

    WHEN 'ANNOUNCE' THEN
      v_announce := TRIM(COALESCE(p_meta->>'message', ''));
      IF length(v_announce) = 0 THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Announcement message cannot be empty.');
      END IF;
      INSERT INTO public.race_events (batch_id, event_type, message)
      VALUES (p_batch_id, 'ANNOUNCEMENT', v_announce);

    WHEN 'FINALIZE' THEN
      UPDATE public.batches
      SET status = 'FINISHED', paused_at = NULL
      WHERE id = p_batch_id
      RETURNING * INTO v_batch;

      UPDATE public.teams
      SET status = 'FINISHED'
      WHERE batch_id = p_batch_id AND status IN ('SEATED', 'RACING');

      INSERT INTO public.race_events (batch_id, event_type, message)
      VALUES (p_batch_id, 'RACE_FINISH', 'CHECKERED FLAG! Official Grand Prix Podium Locked!');

    WHEN 'RESET_BATCH' THEN
      UPDATE public.batches
      SET
        status = 'LOBBY',
        starts_at = NULL,
        ends_at = NULL,
        paused_at = NULL,
        star_lap_until = NULL,
        vault1_first_team_id = NULL,
        vault2_first_team_id = NULL
      WHERE id = p_batch_id
      RETURNING * INTO v_batch;

      DELETE FROM public.race_events WHERE batch_id = p_batch_id;

      IF v_wipe_teams THEN
        DELETE FROM public.teams WHERE batch_id = p_batch_id;
      ELSE
        DELETE FROM public.submissions
        WHERE team_id IN (SELECT id FROM public.teams WHERE batch_id = p_batch_id);

        UPDATE public.teams
        SET
          status = CASE WHEN session_token IS NOT NULL THEN 'SEATED' ELSE 'REGISTERED' END,
          puzzle_seed = floor(random() * 900000 + 100000)::INT,
          current_vault = 1,
          current_stage = 0,
          score = 0,
          streak = 0,
          breakdowns = 0,
          shield_until_vault = 0,
          pending_glitch_cards = 0,
          nitro_active = FALSE,
          frozen_until = NULL,
          freeze_reason = NULL,
          freeze_by = NULL,
          glitch_until = NULL,
          immunity_until = NULL,
          finished_at = NULL
        WHERE batch_id = p_batch_id;

        FOR v_team_rec IN
          SELECT id, puzzle_seed FROM public.teams WHERE batch_id = p_batch_id
        LOOP
          PERFORM public.internal_assign_team_puzzles(v_team_rec.id, v_team_rec.puzzle_seed);
        END LOOP;
      END IF;

      INSERT INTO public.race_events (batch_id, event_type, message)
      VALUES (p_batch_id, 'ANNOUNCEMENT', 'Race Director reset the game back to LOBBY.');

    ELSE
      RETURN jsonb_build_object('ok', false, 'error', 'Unsupported admin action: ' || v_action);
  END CASE;

  RETURN jsonb_build_object('ok', true, 'batch', to_jsonb(v_batch), 'server_now', now());
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_admin_batch_action(UUID, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_batch_action(UUID, TEXT, JSONB) TO authenticated;

-- ============================================================================
-- Admin Helper RPCs: Desk Check-In, 20-Team Demo Seeder, Seat Reset, Score Ruling
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_admin_register_team(
  p_batch_id UUID,
  p_team_name TEXT,
  p_player1_name TEXT,
  p_player2_name TEXT DEFAULT NULL,
  p_college_name TEXT DEFAULT NULL,
  p_phone_number TEXT DEFAULT '',
  p_payment_amount INT DEFAULT 20
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_batch public.batches%ROWTYPE;
  v_seat INT;
  v_livery INT;
  v_seed INT;
  v_code CHAR(6);
  v_team public.teams%ROWTYPE;
  v_tries INT := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Unauthorized: Admin authentication required.');
  END IF;

  SELECT * INTO v_batch FROM public.batches WHERE id = p_batch_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Batch not found.');
  END IF;

  -- Find lowest open seat 1..max_seats
  SELECT s INTO v_seat
  FROM generate_series(1, v_batch.max_seats) s
  WHERE NOT EXISTS (
    SELECT 1 FROM public.teams t WHERE t.batch_id = p_batch_id AND t.seat_no = s
  )
  ORDER BY s ASC
  LIMIT 1;

  IF v_seat IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Batch is full (all ' || v_batch.max_seats || ' seats assigned).');
  END IF;

  v_livery := (v_seat - 1) % 20;
  v_seed := (v_seat * 1009) + floor(random() * 900)::INT;

  -- Generate unique 6-digit numeric join code
  LOOP
    v_tries := v_tries + 1;
    v_code := lpad(floor(100000 + random() * 900000)::INT::TEXT, 6, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.teams WHERE join_code = v_code);
    IF v_tries > 50 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Could not allocate unique join code.');
    END IF;
  END LOOP;

  INSERT INTO public.teams (
    batch_id, seat_no, team_name, player1_name, player2_name, college_name,
    join_code, livery_index, puzzle_seed, status
  ) VALUES (
    p_batch_id,
    v_seat,
    TRIM(p_team_name),
    TRIM(p_player1_name),
    NULLIF(TRIM(COALESCE(p_player2_name, '')), ''),
    NULLIF(TRIM(COALESCE(p_college_name, '')), ''),
    v_code,
    v_livery,
    v_seed,
    'REGISTERED'
  )
  RETURNING * INTO v_team;

  INSERT INTO public.team_contacts (team_id, phone_number, payment_amount)
  VALUES (v_team.id, TRIM(COALESCE(p_phone_number, '')), COALESCE(p_payment_amount, 20));

  PERFORM public.internal_assign_team_puzzles(v_team.id, v_seed);

  RETURN jsonb_build_object('ok', true, 'team', to_jsonb(v_team));
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_admin_register_team(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_register_team(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INT) TO authenticated;

CREATE OR REPLACE FUNCTION public.rpc_admin_seed_demo_teams(
  p_batch_id UUID,
  p_count INT DEFAULT 20
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_names TEXT[] := ARRAY[
    'Apex Compilers', 'Turbo Pointers', 'Redline Devs', 'Byte Bandits', 'Nitro Nodes',
    'Kernel Racers', 'Cache Drifters', 'Syntax Surge', 'Chicane Coders', 'Paddock Pythons',
    'Binary Blitz', 'Stack Overdrive', 'Slipstream JS', 'Piston Rust', 'Grid Gliders',
    'Lambda Legends', 'Circuit Breakers', 'Vector Vipers', 'Telemetry Titans', 'Castle Crackers'
  ];
  v_i INT;
  v_res JSONB;
  v_created INT := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Unauthorized: Admin authentication required.');
  END IF;

  FOR v_i IN 1..LEAST(GREATEST(p_count, 1), 20) LOOP
    v_res := public.rpc_admin_register_team(
      p_batch_id,
      v_names[v_i],
      'Driver ' || v_i || 'A',
      'Spotter ' || v_i || 'B',
      'AITM Bhatkal',
      '90000000' || lpad(v_i::TEXT, 2, '0'),
      30
    );
    IF COALESCE((v_res->>'ok')::BOOLEAN, FALSE) THEN
      v_created := v_created + 1;
    ELSE
      EXIT;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'created', v_created);
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_admin_seed_demo_teams(UUID, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_seed_demo_teams(UUID, INT) TO authenticated;

CREATE OR REPLACE FUNCTION public.rpc_admin_reset_seat(
  p_team_id UUID,
  p_new_seat_no INT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_team public.teams%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Unauthorized: Admin authentication required.');
  END IF;

  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Team not found.');
  END IF;

  IF p_new_seat_no IS NOT NULL AND p_new_seat_no <> v_team.seat_no THEN
    IF EXISTS (SELECT 1 FROM public.teams WHERE batch_id = v_team.batch_id AND seat_no = p_new_seat_no) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Seat PC-' || lpad(p_new_seat_no::TEXT, 2, '0') || ' is already occupied.');
    END IF;
  END IF;

  UPDATE public.teams
  SET
    session_token = NULL,
    seat_no = COALESCE(p_new_seat_no, seat_no),
    status = CASE WHEN status = 'SEATED' THEN 'REGISTERED' ELSE status END
  WHERE id = p_team_id
  RETURNING * INTO v_team;

  RETURN jsonb_build_object('ok', true, 'team', to_jsonb(v_team));
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_admin_reset_seat(UUID, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_reset_seat(UUID, INT) TO authenticated;

CREATE OR REPLACE FUNCTION public.rpc_admin_adjust_score(
  p_team_id UUID,
  p_delta INT,
  p_reason TEXT DEFAULT 'Race Director ruling'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_team public.teams%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Unauthorized: Admin authentication required.');
  END IF;

  UPDATE public.teams
  SET score = GREATEST(0, score + p_delta)
  WHERE id = p_team_id
  RETURNING * INTO v_team;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Team not found.');
  END IF;

  INSERT INTO public.race_events (batch_id, event_type, actor_team_id, message, meta)
  VALUES (
    v_team.batch_id,
    'ANNOUNCEMENT',
    v_team.id,
    'STEWARD RULING: ' || v_team.team_name || ' (' || CASE WHEN p_delta >= 0 THEN '+' ELSE '' END || p_delta || ' pts) — ' || COALESCE(p_reason, ''),
    jsonb_build_object('delta', p_delta, 'reason', p_reason)
  );

  RETURN jsonb_build_object('ok', true, 'team', to_jsonb(v_team));
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_admin_adjust_score(UUID, INT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_adjust_score(UUID, INT, TEXT) TO authenticated;

-- ============================================================================
-- 003_seed_question_bank.sql
-- ============================================================================

-- ============================================================================
-- CODE HEIST — Migration 003: Multi-Variant Question Bank Seed (136 Puzzles)
-- 8 pre-validated, difficulty-equivalent variants for EVERY stage across all
-- 3 Vaults (17 stages × 8 variants = 136 unique puzzles; 1,000 Base Points).
-- Guarantees neighboring lab PCs never receive the same puzzle simultaneously.
-- ============================================================================

INSERT INTO public.question_bank (id, vault, stage, puzzle_type, public_payload, solution_payload, max_points, max_attempts) VALUES

-- ============================================================================
-- VAULT 1 — EASY: IGNITION TRACK (250 Base Points)
-- Stage 0: Telemetry Number Sequence (35 pts × 8 variants)
-- ============================================================================
('v1_s0_seq_01', 1, 0, 'number_sequence',
 '{"title":"Telemetry Lap Split","prompt":"Find the next RPM reading in the sequence:","sequence":[4, 7, 12, 19, 28, "?"],"options":["37","39","41","43"]}',
 '{"answer":"39"}', 35, 2),
('v1_s0_seq_02', 1, 0, 'number_sequence',
 '{"title":"Turbo Boost Curve","prompt":"Find the next boost value in the sequence:","sequence":[3, 6, 12, 24, 48, "?"],"options":["72","84","96","108"]}',
 '{"answer":"96"}', 35, 2),
('v1_s0_seq_03', 1, 0, 'number_sequence',
 '{"title":"Pit Stop Intervals","prompt":"Find the next sensor reading:","sequence":[5, 9, 15, 23, 33, "?"],"options":["43","45","47","49"]}',
 '{"answer":"45"}', 35, 2),
('v1_s0_seq_04', 1, 0, 'number_sequence',
 '{"title":"Aero Downforce Log","prompt":"Find the next downforce step:","sequence":[2, 5, 11, 23, 47, "?"],"options":["89","91","95","97"]}',
 '{"answer":"95"}', 35, 2),
('v1_s0_seq_05', 1, 0, 'number_sequence',
 '{"title":"Battery Regen Rate","prompt":"Find the next charge level:","sequence":[10, 14, 20, 28, 38, "?"],"options":["48","50","52","54"]}',
 '{"answer":"50"}', 35, 2),
('v1_s0_seq_06', 1, 0, 'number_sequence',
 '{"title":"Gearbox Ratio Pulse","prompt":"Find the missing pulse value:","sequence":[1, 4, 9, 16, 25, "?"],"options":["32","34","36","40"]}',
 '{"answer":"36"}', 35, 2),
('v1_s0_seq_07', 1, 0, 'number_sequence',
 '{"title":"Tire Temp Delta","prompt":"Find the next tire heat index:","sequence":[7, 10, 16, 25, 37, "?"],"options":["50","52","54","56"]}',
 '{"answer":"52"}', 35, 2),
('v1_s0_seq_08', 1, 0, 'number_sequence',
 '{"title":"Slipstream Speedometer","prompt":"Find the next telemetry speed:","sequence":[6, 11, 18, 27, 38, "?"],"options":["49","51","53","55"]}',
 '{"answer":"51"}', 35, 2),

-- ============================================================================
-- Stage 1: Binary Fuel Injector (35 pts × 8 variants)
-- ============================================================================
('v1_s1_bin_01', 1, 1, 'binary_injector',
 '{"title":"Binary Fuel Injector","prompt":"Flip the 5-bit injector switches (16, 8, 4, 2, 1) to hit target pressure:","target":21,"bit_weights":[16,8,4,2,1]}',
 '{"target":21}', 35, 2),
('v1_s1_bin_02', 1, 1, 'binary_injector',
 '{"title":"Binary Fuel Injector","prompt":"Flip the 5-bit injector switches (16, 8, 4, 2, 1) to hit target pressure:","target":13,"bit_weights":[16,8,4,2,1]}',
 '{"target":13}', 35, 2),
('v1_s1_bin_03', 1, 1, 'binary_injector',
 '{"title":"Binary Fuel Injector","prompt":"Flip the 5-bit injector switches (16, 8, 4, 2, 1) to hit target pressure:","target":26,"bit_weights":[16,8,4,2,1]}',
 '{"target":26}', 35, 2),
('v1_s1_bin_04', 1, 1, 'binary_injector',
 '{"title":"Binary Fuel Injector","prompt":"Flip the 5-bit injector switches (16, 8, 4, 2, 1) to hit target pressure:","target":19,"bit_weights":[16,8,4,2,1]}',
 '{"target":19}', 35, 2),
('v1_s1_bin_05', 1, 1, 'binary_injector',
 '{"title":"Binary Fuel Injector","prompt":"Flip the 5-bit injector switches (16, 8, 4, 2, 1) to hit target pressure:","target":25,"bit_weights":[16,8,4,2,1]}',
 '{"target":25}', 35, 2),
('v1_s1_bin_06', 1, 1, 'binary_injector',
 '{"title":"Binary Fuel Injector","prompt":"Flip the 5-bit injector switches (16, 8, 4, 2, 1) to hit target pressure:","target":11,"bit_weights":[16,8,4,2,1]}',
 '{"target":11}', 35, 2),
('v1_s1_bin_07', 1, 1, 'binary_injector',
 '{"title":"Binary Fuel Injector","prompt":"Flip the 5-bit injector switches (16, 8, 4, 2, 1) to hit target pressure:","target":29,"bit_weights":[16,8,4,2,1]}',
 '{"target":29}', 35, 2),
('v1_s1_bin_08', 1, 1, 'binary_injector',
 '{"title":"Binary Fuel Injector","prompt":"Flip the 5-bit injector switches (16, 8, 4, 2, 1) to hit target pressure:","target":22,"bit_weights":[16,8,4,2,1]}',
 '{"target":22}', 35, 2),

-- ============================================================================
-- Stage 2: Logic Gate Circuit (35 pts × 8 variants)
-- ============================================================================
('v1_s2_gate_01', 1, 2, 'logic_gate',
 '{"title":"Pit Lamp Switchboard","prompt":"Set Switches A and B so the final Pit Lamp outputs 1 (ON).","gate":"AND","expression":"A AND B","inputs":["A","B"],"hint":"Both inputs must be ON (1)."}',
 '{"valid_states":[{"a":1,"b":1}]}', 35, 2),
('v1_s2_gate_02', 1, 2, 'logic_gate',
 '{"title":"Pit Lamp Switchboard","prompt":"Set Switches A and B so the final Pit Lamp outputs 1 (ON).","gate":"NOR","expression":"NOT (A OR B)","inputs":["A","B"],"hint":"Output is ON only when both inputs are OFF."}',
 '{"valid_states":[{"a":0,"b":0}]}', 35, 2),
('v1_s2_gate_03', 1, 2, 'logic_gate',
 '{"title":"Pit Lamp Switchboard","prompt":"Set Switches A and B so the final Pit Lamp outputs 1 (ON).","gate":"XOR","expression":"A XOR B","inputs":["A","B"],"hint":"Exactly one switch must be ON."}',
 '{"valid_states":[{"a":1,"b":0},{"a":0,"b":1}]}', 35, 2),
('v1_s2_gate_04', 1, 2, 'logic_gate',
 '{"title":"Pit Lamp Switchboard","prompt":"Set Switches A and B so the final Pit Lamp outputs 1 (ON).","gate":"A_AND_NOT_B","expression":"A AND (NOT B)","inputs":["A","B"],"hint":"A must be ON while B is OFF."}',
 '{"valid_states":[{"a":1,"b":0}]}', 35, 2),
('v1_s2_gate_05', 1, 2, 'logic_gate',
 '{"title":"Pit Lamp Switchboard","prompt":"Set Switches A and B so the final Pit Lamp outputs 1 (ON).","gate":"NOT_A_AND_B","expression":"(NOT A) AND B","inputs":["A","B"],"hint":"A must be OFF while B is ON."}',
 '{"valid_states":[{"a":0,"b":1}]}', 35, 2),
('v1_s2_gate_06', 1, 2, 'logic_gate',
 '{"title":"Pit Lamp Switchboard","prompt":"Set Switches A and B so the final Pit Lamp outputs 1 (ON).","gate":"XNOR","expression":"A XNOR B","inputs":["A","B"],"hint":"Both switches must match."}',
 '{"valid_states":[{"a":0,"b":0},{"a":1,"b":1}]}', 35, 2),
('v1_s2_gate_07', 1, 2, 'logic_gate',
 '{"title":"Pit Lamp Switchboard","prompt":"Set Switches A, B, and C so the final Pit Lamp outputs 1 (ON).","gate":"A_AND_B_AND_NOT_C","expression":"(A AND B) AND (NOT C)","inputs":["A","B","C"],"hint":"A and B ON, C OFF."}',
 '{"valid_states":[{"a":1,"b":1,"c":0}]}', 35, 2),
('v1_s2_gate_08', 1, 2, 'logic_gate',
 '{"title":"Pit Lamp Switchboard","prompt":"Set Switches A, B, and C so the final Pit Lamp outputs 1 (ON).","gate":"NOT_A_AND_B_AND_C","expression":"(NOT A) AND (B AND C)","inputs":["A","B","C"],"hint":"A OFF, B and C ON."}',
 '{"valid_states":[{"a":0,"b":1,"c":1}]}', 35, 2),

-- ============================================================================
-- Stage 3: Pit Lane Symbol Matrix (35 pts × 8 variants)
-- ============================================================================
('v1_s3_mat_01', 1, 3, 'symbol_matrix',
 '{"title":"Pit Lane Symbol Matrix","prompt":"Each row and column contains every symbol once. Pick the missing ? tile:","grid":[["★","▲","●"],["▲","●","★"],["●","★","?"]],"options":["★","▲","●","◆"]}',
 '{"answer":"▲"}', 35, 2),
('v1_s3_mat_02', 1, 3, 'symbol_matrix',
 '{"title":"Pit Lane Symbol Matrix","prompt":"Each row and column contains every symbol once. Pick the missing ? tile:","grid":[["◆","■","✦"],["■","✦","◆"],["✦","◆","?"]],"options":["◆","■","✦","●"]}',
 '{"answer":"■"}', 35, 2),
('v1_s3_mat_03', 1, 3, 'symbol_matrix',
 '{"title":"Pit Lane Symbol Matrix","prompt":"Each row and column contains every symbol once. Pick the missing ? tile:","grid":[["●","◆","▲"],["▲","●","◆"],["◆","?","●"]],"options":["●","◆","▲","★"]}',
 '{"answer":"▲"}', 35, 2),
('v1_s3_mat_04', 1, 3, 'symbol_matrix',
 '{"title":"Pit Lane Symbol Matrix","prompt":"Each row and column contains every symbol once. Pick the missing ? tile:","grid":[["✦","★","■"],["■","✦","★"],["?","■","✦"]],"options":["✦","★","■","▲"]}',
 '{"answer":"★"}', 35, 2),
('v1_s3_mat_05', 1, 3, 'symbol_matrix',
 '{"title":"Pit Lane Symbol Matrix","prompt":"Each row and column contains every symbol once. Pick the missing ? tile:","grid":[["▲","■","●"],["●","▲","■"],["■","?","▲"]],"options":["▲","■","●","✦"]}',
 '{"answer":"●"}', 35, 2),
('v1_s3_mat_06', 1, 3, 'symbol_matrix',
 '{"title":"Pit Lane Symbol Matrix","prompt":"Each row and column contains every symbol once. Pick the missing ? tile:","grid":[["★","◆","✦"],["✦","★","◆"],["◆","✦","?"]],"options":["★","◆","✦","■"]}',
 '{"answer":"★"}', 35, 2),
('v1_s3_mat_07', 1, 3, 'symbol_matrix',
 '{"title":"Pit Lane Symbol Matrix","prompt":"Each row and column contains every symbol once. Pick the missing ? tile:","grid":[["■","●","★"],["★","■","●"],["●","?","■"]],"options":["■","●","★","◆"]}',
 '{"answer":"★"}', 35, 2),
('v1_s3_mat_08', 1, 3, 'symbol_matrix',
 '{"title":"Pit Lane Symbol Matrix","prompt":"Each row and column contains every symbol once. Pick the missing ? tile:","grid":[["◆","▲","✦"],["✦","◆","▲"],["▲","✦","?"]],"options":["◆","▲","✦","●"]}',
 '{"answer":"◆"}', 35, 2),

-- ============================================================================
-- Stage 4: Warm-Up Routing #1 (55 pts × 8 variants — 6-node shortest path)
-- ============================================================================
('v1_s4_net_01', 1, 4, 'network_route',
 '{"title":"Ignition Sector Route A","prompt":"Click connected nodes from S to T for the lowest total lap cost.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":70},{"id":"B","x":220,"y":250},{"id":"C","x":410,"y":70},{"id":"D","x":410,"y":250},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":4},{"from":"S","to":"B","weight":2},{"from":"A","to":"C","weight":5},{"from":"B","to":"A","weight":1},{"from":"B","to":"D","weight":6},{"from":"A","to":"D","weight":3},{"from":"C","to":"T","weight":3},{"from":"D","to":"T","weight":2},{"from":"C","to":"D","weight":2}]}',
 '{"optimal_cost":8}', 55, 2), -- S->B(2)->A(1)->D(3)->T(2) = 8
('v1_s4_net_02', 1, 4, 'network_route',
 '{"title":"Ignition Sector Route B","prompt":"Click connected nodes from S to T for the lowest total lap cost.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":70},{"id":"B","x":220,"y":250},{"id":"C","x":410,"y":70},{"id":"D","x":410,"y":250},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":3},{"from":"S","to":"B","weight":5},{"from":"A","to":"C","weight":2},{"from":"A","to":"D","weight":7},{"from":"B","to":"D","weight":2},{"from":"C","to":"D","weight":1},{"from":"C","to":"T","weight":6},{"from":"D","to":"T","weight":3}]}',
 '{"optimal_cost":9}', 55, 2), -- S->A(3)->C(2)->D(1)->T(3) = 9
('v1_s4_net_03', 1, 4, 'network_route',
 '{"title":"Ignition Sector Route C","prompt":"Click connected nodes from S to T for the lowest total lap cost.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":70},{"id":"B","x":220,"y":250},{"id":"C","x":410,"y":70},{"id":"D","x":410,"y":250},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":6},{"from":"S","to":"B","weight":3},{"from":"B","to":"C","weight":4},{"from":"B","to":"D","weight":5},{"from":"A","to":"C","weight":2},{"from":"C","to":"T","weight":3},{"from":"D","to":"T","weight":4},{"from":"A","to":"B","weight":2}]}',
 '{"optimal_cost":10}', 55, 2), -- S->B(3)->C(4)->T(3) = 10
('v1_s4_net_04', 1, 4, 'network_route',
 '{"title":"Ignition Sector Route D","prompt":"Click connected nodes from S to T for the lowest total lap cost.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":70},{"id":"B","x":220,"y":250},{"id":"C","x":410,"y":70},{"id":"D","x":410,"y":250},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":2},{"from":"S","to":"B","weight":4},{"from":"A","to":"C","weight":6},{"from":"A","to":"B","weight":1},{"from":"B","to":"D","weight":2},{"from":"C","to":"T","weight":2},{"from":"D","to":"C","weight":2},{"from":"D","to":"T","weight":5}]}',
 '{"optimal_cost":9}', 55, 2), -- S->A(2)->B(1)->D(2)->C(2)->T(2) = 9
('v1_s4_net_05', 1, 4, 'network_route',
 '{"title":"Ignition Sector Route E","prompt":"Click connected nodes from S to T for the lowest total lap cost.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":70},{"id":"B","x":220,"y":250},{"id":"C","x":410,"y":70},{"id":"D","x":410,"y":250},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":5},{"from":"S","to":"B","weight":2},{"from":"B","to":"D","weight":4},{"from":"B","to":"C","weight":5},{"from":"A","to":"C","weight":1},{"from":"D","to":"C","weight":1},{"from":"C","to":"T","weight":2},{"from":"D","to":"T","weight":6}]}',
 '{"optimal_cost":8}', 55, 2), -- S->A(5)->C(1)->T(2) = 8
('v1_s4_net_06', 1, 4, 'network_route',
 '{"title":"Ignition Sector Route F","prompt":"Click connected nodes from S to T for the lowest total lap cost.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":70},{"id":"B","x":220,"y":250},{"id":"C","x":410,"y":70},{"id":"D","x":410,"y":250},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":3},{"from":"S","to":"B","weight":6},{"from":"A","to":"B","weight":2},{"from":"A","to":"C","weight":5},{"from":"B","to":"D","weight":1},{"from":"D","to":"T","weight":4},{"from":"C","to":"T","weight":4},{"from":"C","to":"D","weight":3}]}',
 '{"optimal_cost":10}', 55, 2), -- S->A(3)->B(2)->D(1)->T(4) = 10
('v1_s4_net_07', 1, 4, 'network_route',
 '{"title":"Ignition Sector Route G","prompt":"Click connected nodes from S to T for the lowest total lap cost.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":70},{"id":"B","x":220,"y":250},{"id":"C","x":410,"y":70},{"id":"D","x":410,"y":250},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":4},{"from":"S","to":"B","weight":3},{"from":"A","to":"C","weight":3},{"from":"B","to":"C","weight":6},{"from":"B","to":"D","weight":2},{"from":"D","to":"C","weight":1},{"from":"C","to":"T","weight":2},{"from":"D","to":"T","weight":5}]}',
 '{"optimal_cost":8}', 55, 2), -- S->B(3)->D(2)->C(1)->T(2) = 8
('v1_s4_net_08', 1, 4, 'network_route',
 '{"title":"Ignition Sector Route H","prompt":"Click connected nodes from S to T for the lowest total lap cost.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":70},{"id":"B","x":220,"y":250},{"id":"C","x":410,"y":70},{"id":"D","x":410,"y":250},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":2},{"from":"S","to":"B","weight":5},{"from":"A","to":"C","weight":4},{"from":"A","to":"D","weight":2},{"from":"B","to":"D","weight":3},{"from":"D","to":"T","weight":3},{"from":"C","to":"T","weight":2},{"from":"C","to":"D","weight":4}]}',
 '{"optimal_cost":7}', 55, 2), -- S->A(2)->D(2)->T(3) = 7

-- ============================================================================
-- Stage 5: Warm-Up Routing #2 (55 pts × 8 variants — 6-node shortest path)
-- ============================================================================
('v1_s5_net_01', 1, 5, 'network_route',
 '{"title":"Pit Exit Shortcut A","prompt":"Find the fastest packet route from S to T.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":60},{"id":"B","x":220,"y":260},{"id":"C","x":410,"y":60},{"id":"D","x":410,"y":260},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":5},{"from":"S","to":"B","weight":4},{"from":"A","to":"C","weight":2},{"from":"B","to":"A","weight":2},{"from":"B","to":"D","weight":5},{"from":"C","to":"D","weight":2},{"from":"C","to":"T","weight":4},{"from":"D","to":"T","weight":1}]}',
 '{"optimal_cost":10}', 55, 2), -- S->A(5)->C(2)->D(2)->T(1) = 10 (S->B(4)->D(5)->T(1)=10)
('v1_s5_net_02', 1, 5, 'network_route',
 '{"title":"Pit Exit Shortcut B","prompt":"Find the fastest packet route from S to T.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":60},{"id":"B","x":220,"y":260},{"id":"C","x":410,"y":60},{"id":"D","x":410,"y":260},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":2},{"from":"S","to":"B","weight":6},{"from":"A","to":"D","weight":4},{"from":"A","to":"C","weight":7},{"from":"B","to":"D","weight":2},{"from":"D","to":"C","weight":1},{"from":"C","to":"T","weight":2},{"from":"D","to":"T","weight":5}]}',
 '{"optimal_cost":9}', 55, 2), -- S->A(2)->D(4)->C(1)->T(2) = 9
('v1_s5_net_03', 1, 5, 'network_route',
 '{"title":"Pit Exit Shortcut C","prompt":"Find the fastest packet route from S to T.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":60},{"id":"B","x":220,"y":260},{"id":"C","x":410,"y":60},{"id":"D","x":410,"y":260},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":4},{"from":"S","to":"B","weight":2},{"from":"B","to":"C","weight":5},{"from":"B","to":"D","weight":3},{"from":"A","to":"C","weight":2},{"from":"D","to":"C","weight":1},{"from":"C","to":"T","weight":3},{"from":"D","to":"T","weight":6}]}',
 '{"optimal_cost":9}', 55, 2), -- S->B(2)->D(3)->C(1)->T(3) = 9 (S->A(4)->C(2)->T(3)=9)
('v1_s5_net_04', 1, 5, 'network_route',
 '{"title":"Pit Exit Shortcut D","prompt":"Find the fastest packet route from S to T.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":60},{"id":"B","x":220,"y":260},{"id":"C","x":410,"y":60},{"id":"D","x":410,"y":260},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":3},{"from":"S","to":"B","weight":5},{"from":"A","to":"C","weight":3},{"from":"A","to":"D","weight":4},{"from":"B","to":"D","weight":1},{"from":"C","to":"T","weight":5},{"from":"D","to":"T","weight":2},{"from":"C","to":"D","weight":2}]}',
 '{"optimal_cost":8}', 55, 2), -- S->B(5)->D(1)->T(2) = 8
('v1_s5_net_05', 1, 5, 'network_route',
 '{"title":"Pit Exit Shortcut E","prompt":"Find the fastest packet route from S to T.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":60},{"id":"B","x":220,"y":260},{"id":"C","x":410,"y":60},{"id":"D","x":410,"y":260},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":7},{"from":"S","to":"B","weight":2},{"from":"B","to":"A","weight":2},{"from":"A","to":"C","weight":2},{"from":"B","to":"D","weight":6},{"from":"C","to":"T","weight":3},{"from":"D","to":"T","weight":2}]}',
 '{"optimal_cost":9}', 55, 2), -- S->B(2)->A(2)->C(2)->T(3) = 9
('v1_s5_net_06', 1, 5, 'network_route',
 '{"title":"Pit Exit Shortcut F","prompt":"Find the fastest packet route from S to T.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":60},{"id":"B","x":220,"y":260},{"id":"C","x":410,"y":60},{"id":"D","x":410,"y":260},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":2},{"from":"S","to":"B","weight":3},{"from":"A","to":"C","weight":6},{"from":"B","to":"C","weight":2},{"from":"B","to":"D","weight":4},{"from":"C","to":"T","weight":3},{"from":"D","to":"T","weight":4}]}',
 '{"optimal_cost":8}', 55, 2), -- S->B(3)->C(2)->T(3) = 8
('v1_s5_net_07', 1, 5, 'network_route',
 '{"title":"Pit Exit Shortcut G","prompt":"Find the fastest packet route from S to T.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":60},{"id":"B","x":220,"y":260},{"id":"C","x":410,"y":60},{"id":"D","x":410,"y":260},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":3},{"from":"S","to":"B","weight":4},{"from":"A","to":"C","weight":4},{"from":"A","to":"D","weight":2},{"from":"B","to":"D","weight":3},{"from":"D","to":"C","weight":1},{"from":"C","to":"T","weight":2},{"from":"D","to":"T","weight":5}]}',
 '{"optimal_cost":8}', 55, 2), -- S->A(3)->D(2)->C(1)->T(2) = 8
('v1_s5_net_08', 1, 5, 'network_route',
 '{"title":"Pit Exit Shortcut H","prompt":"Find the fastest packet route from S to T.","start":"S","end":"T","nodes":[{"id":"S","x":70,"y":160},{"id":"A","x":220,"y":60},{"id":"B","x":220,"y":260},{"id":"C","x":410,"y":60},{"id":"D","x":410,"y":260},{"id":"T","x":560,"y":160}],"edges":[{"from":"S","to":"A","weight":4},{"from":"S","to":"B","weight":1},{"from":"B","to":"A","weight":2},{"from":"A","to":"C","weight":3},{"from":"B","to":"D","weight":7},{"from":"C","to":"D","weight":1},{"from":"D","to":"T","weight":2},{"from":"C","to":"T","weight":5}]}',
 '{"optimal_cost":9}', 55, 2), -- S->B(1)->A(2)->C(3)->D(1)->T(2) = 9

-- ============================================================================
-- VAULT 2 — MEDIUM: CYBER CIRCUIT (350 Base Points)
-- Stage 0: Nitro Routing Pro #1 (Piranha-Blocked Links, 75 pts × 8 variants)
-- ============================================================================
('v2_s0_pro_01', 2, 0, 'network_route_pro',
 '{"title":"Piranha Bypass A","prompt":"Avoid Piranha-blocked red edges and reach T with minimum cost.","start":"S","end":"T","relay":null,"nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":3},{"from":"S","to":"B","weight":2},{"from":"A","to":"C","weight":2,"blocked":true},{"from":"A","to":"M","weight":2},{"from":"B","to":"M","weight":4},{"from":"B","to":"D","weight":5},{"from":"M","to":"C","weight":3},{"from":"M","to":"D","weight":2},{"from":"C","to":"T","weight":2},{"from":"D","to":"T","weight":3}]}',
 '{"optimal_cost":10}', 75, 2), -- S->A(3)->M(2)->C(3)->T(2)=10, S->A(3)->M(2)->D(2)->T(3)=10, S->B(2)->D(5)->T(3)=10
('v2_s0_pro_02', 2, 0, 'network_route_pro',
 '{"title":"Piranha Bypass B","prompt":"Avoid Piranha-blocked red edges and reach T with minimum cost.","start":"S","end":"T","relay":null,"nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":2},{"from":"S","to":"B","weight":4},{"from":"A","to":"M","weight":3},{"from":"A","to":"C","weight":6},{"from":"B","to":"M","weight":2},{"from":"B","to":"D","weight":2,"blocked":true},{"from":"M","to":"C","weight":2},{"from":"M","to":"D","weight":4},{"from":"C","to":"T","weight":3},{"from":"D","to":"T","weight":2}]}',
 '{"optimal_cost":10}', 75, 2), -- S->A(2)->M(3)->C(2)->T(3)=10
('v2_s0_pro_03', 2, 0, 'network_route_pro',
 '{"title":"Piranha Bypass C","prompt":"Avoid Piranha-blocked red edges and reach T with minimum cost.","start":"S","end":"T","relay":null,"nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":5},{"from":"S","to":"B","weight":3},{"from":"A","to":"C","weight":2},{"from":"B","to":"M","weight":2},{"from":"M","to":"A","weight":1},{"from":"M","to":"D","weight":2,"blocked":true},{"from":"B","to":"D","weight":6},{"from":"C","to":"T","weight":3},{"from":"D","to":"T","weight":2}]}',
 '{"optimal_cost":10}', 75, 2), -- S->A(5)->C(2)->T(3) = 10
('v2_s0_pro_04', 2, 0, 'network_route_pro',
 '{"title":"Piranha Bypass D","prompt":"Avoid Piranha-blocked red edges and reach T with minimum cost.","start":"S","end":"T","relay":null,"nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":2},{"from":"S","to":"B","weight":3},{"from":"A","to":"M","weight":1,"blocked":true},{"from":"A","to":"C","weight":5},{"from":"B","to":"M","weight":2},{"from":"M","to":"C","weight":2},{"from":"M","to":"D","weight":3},{"from":"C","to":"T","weight":4},{"from":"D","to":"T","weight":2}]}',
 '{"optimal_cost":10}', 75, 2), -- S->B(3)->M(2)->D(3)->T(2)=10
('v2_s0_pro_05', 2, 0, 'network_route_pro',
 '{"title":"Piranha Bypass E","prompt":"Avoid Piranha-blocked red edges and reach T with minimum cost.","start":"S","end":"T","relay":null,"nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":4},{"from":"S","to":"B","weight":2},{"from":"B","to":"D","weight":3,"blocked":true},{"from":"B","to":"M","weight":3},{"from":"A","to":"C","weight":4},{"from":"M","to":"C","weight":2},{"from":"M","to":"D","weight":1},{"from":"C","to":"T","weight":3},{"from":"D","to":"T","weight":3}]}',
 '{"optimal_cost":9}', 75, 2), -- S->B(2)->M(3)->D(1)->T(3)=9
('v2_s0_pro_06', 2, 0, 'network_route_pro',
 '{"title":"Piranha Bypass F","prompt":"Avoid Piranha-blocked red edges and reach T with minimum cost.","start":"S","end":"T","relay":null,"nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":3},{"from":"S","to":"B","weight":5},{"from":"A","to":"M","weight":2},{"from":"M","to":"C","weight":1,"blocked":true},{"from":"M","to":"D","weight":2},{"from":"A","to":"C","weight":5},{"from":"B","to":"D","weight":2},{"from":"C","to":"T","weight":2},{"from":"D","to":"T","weight":2}]}',
 '{"optimal_cost":9}', 75, 2), -- S->A(3)->M(2)->D(2)->T(2)=9 (S->B(5)->D(2)->T(2)=9)
('v2_s0_pro_07', 2, 0, 'network_route_pro',
 '{"title":"Piranha Bypass G","prompt":"Avoid Piranha-blocked red edges and reach T with minimum cost.","start":"S","end":"T","relay":null,"nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":2},{"from":"S","to":"B","weight":2},{"from":"A","to":"C","weight":4},{"from":"B","to":"D","weight":4},{"from":"A","to":"M","weight":2},{"from":"B","to":"M","weight":5},{"from":"M","to":"C","weight":1},{"from":"C","to":"T","weight":1,"blocked":true},{"from":"C","to":"D","weight":2},{"from":"D","to":"T","weight":2}]}',
 '{"optimal_cost":8}', 75, 2), -- S->B(2)->D(4)->T(2)=8
('v2_s0_pro_08', 2, 0, 'network_route_pro',
 '{"title":"Piranha Bypass H","prompt":"Avoid Piranha-blocked red edges and reach T with minimum cost.","start":"S","end":"T","relay":null,"nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":3},{"from":"S","to":"B","weight":4},{"from":"A","to":"C","weight":3},{"from":"B","to":"M","weight":1},{"from":"M","to":"C","weight":2},{"from":"M","to":"D","weight":4},{"from":"C","to":"T","weight":2},{"from":"D","to":"T","weight":1,"blocked":true}]}',
 '{"optimal_cost":8}', 75, 2), -- S->A(3)->C(3)->T(2)=8

-- ============================================================================
-- Stage 1: Nitro Routing Pro #2 (Blocked + Mandatory Pit-Stop Relay, 75 pts × 8)
-- ============================================================================
('v2_s1_rel_01', 2, 1, 'network_route_pro',
 '{"title":"Mandatory Pit-Stop Relay A","prompt":"Your route MUST visit highlighted Pit-Stop M while avoiding blocked links!","start":"S","end":"T","relay":"M","nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":2},{"from":"S","to":"B","weight":4},{"from":"A","to":"C","weight":2},{"from":"A","to":"M","weight":3},{"from":"B","to":"M","weight":2},{"from":"M","to":"C","weight":2},{"from":"M","to":"D","weight":4},{"from":"C","to":"T","weight":3},{"from":"D","to":"T","weight":1,"blocked":true}]}',
 '{"optimal_cost":10}', 75, 2), -- S->A(2)->M(3)->C(2)->T(3)=10
('v2_s1_rel_02', 2, 1, 'network_route_pro',
 '{"title":"Mandatory Pit-Stop Relay B","prompt":"Your route MUST visit highlighted Pit-Stop D while avoiding blocked links!","start":"S","end":"T","relay":"D","nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":2},{"from":"S","to":"B","weight":3},{"from":"A","to":"C","weight":2},{"from":"B","to":"M","weight":2},{"from":"B","to":"D","weight":5,"blocked":true},{"from":"M","to":"D","weight":2},{"from":"D","to":"T","weight":3},{"from":"C","to":"T","weight":2}]}',
 '{"optimal_cost":10}', 75, 2), -- S->B(3)->M(2)->D(2)->T(3)=10
('v2_s1_rel_03', 2, 1, 'network_route_pro',
 '{"title":"Mandatory Pit-Stop Relay C","prompt":"Your route MUST visit highlighted Pit-Stop C while avoiding blocked links!","start":"S","end":"T","relay":"C","nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":3},{"from":"S","to":"B","weight":2},{"from":"A","to":"C","weight":3,"blocked":true},{"from":"B","to":"M","weight":2},{"from":"A","to":"M","weight":2},{"from":"M","to":"C","weight":3},{"from":"C","to":"T","weight":2},{"from":"B","to":"D","weight":2},{"from":"D","to":"T","weight":2}]}',
 '{"optimal_cost":9}', 75, 2), -- S->B(2)->M(2)->C(3)->T(2)=9
('v2_s1_rel_04', 2, 1, 'network_route_pro',
 '{"title":"Mandatory Pit-Stop Relay D","prompt":"Your route MUST visit highlighted Pit-Stop M while avoiding blocked links!","start":"S","end":"T","relay":"M","nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":5},{"from":"S","to":"B","weight":2},{"from":"B","to":"M","weight":3},{"from":"A","to":"M","weight":1},{"from":"M","to":"C","weight":2,"blocked":true},{"from":"M","to":"D","weight":2},{"from":"D","to":"T","weight":3},{"from":"C","to":"T","weight":1}]}',
 '{"optimal_cost":10}', 75, 2), -- S->B(2)->M(3)->D(2)->T(3)=10
('v2_s1_rel_05', 2, 1, 'network_route_pro',
 '{"title":"Mandatory Pit-Stop Relay E","prompt":"Your route MUST visit highlighted Pit-Stop A while avoiding blocked links!","start":"S","end":"T","relay":"A","nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":3},{"from":"S","to":"B","weight":1},{"from":"B","to":"A","weight":1},{"from":"A","to":"C","weight":4,"blocked":true},{"from":"A","to":"M","weight":2},{"from":"M","to":"C","weight":2},{"from":"M","to":"D","weight":3},{"from":"C","to":"T","weight":2},{"from":"D","to":"T","weight":2}]}',
 '{"optimal_cost":8}', 75, 2), -- S->B(1)->A(1)->M(2)->C(2)->T(2)=8
('v2_s1_rel_06', 2, 1, 'network_route_pro',
 '{"title":"Mandatory Pit-Stop Relay F","prompt":"Your route MUST visit highlighted Pit-Stop B while avoiding blocked links!","start":"S","end":"T","relay":"B","nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":1},{"from":"S","to":"B","weight":3},{"from":"A","to":"B","weight":1},{"from":"B","to":"D","weight":3,"blocked":true},{"from":"B","to":"M","weight":2},{"from":"M","to":"D","weight":2},{"from":"M","to":"C","weight":4},{"from":"D","to":"T","weight":2},{"from":"C","to":"T","weight":1}]}',
 '{"optimal_cost":8}', 75, 2), -- S->A(1)->B(1)->M(2)->D(2)->T(2)=8
('v2_s1_rel_07', 2, 1, 'network_route_pro',
 '{"title":"Mandatory Pit-Stop Relay G","prompt":"Your route MUST visit highlighted Pit-Stop M while avoiding blocked links!","start":"S","end":"T","relay":"M","nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":2},{"from":"S","to":"B","weight":2},{"from":"A","to":"M","weight":2},{"from":"B","to":"M","weight":4},{"from":"M","to":"C","weight":3},{"from":"M","to":"D","weight":2,"blocked":true},{"from":"C","to":"T","weight":2},{"from":"D","to":"T","weight":1}]}',
 '{"optimal_cost":9}', 75, 2), -- S->A(2)->M(2)->C(3)->T(2)=9
('v2_s1_rel_08', 2, 1, 'network_route_pro',
 '{"title":"Mandatory Pit-Stop Relay H","prompt":"Your route MUST visit highlighted Pit-Stop C while avoiding blocked links!","start":"S","end":"T","relay":"C","nodes":[{"id":"S","x":60,"y":160},{"id":"A","x":190,"y":65},{"id":"B","x":190,"y":255},{"id":"M","x":315,"y":160},{"id":"C","x":440,"y":65},{"id":"D","x":440,"y":255},{"id":"T","x":570,"y":160}],"edges":[{"from":"S","to":"A","weight":2},{"from":"S","to":"B","weight":3},{"from":"A","to":"C","weight":3},{"from":"B","to":"M","weight":1},{"from":"M","to":"C","weight":2},{"from":"C","to":"T","weight":4,"blocked":true},{"from":"C","to":"D","weight":2},{"from":"D","to":"T","weight":2}]}',
 '{"optimal_cost":9}', 75, 2), -- S->A(2)->C(3)->D(2)->T(2)=9

-- ============================================================================
-- Stage 2: Pit Crew Bot Mission 1 — Sequence Repair (65 pts × 8 variants, 3 runs)
-- ============================================================================
('v2_s2_bot1_01', 2, 2, 'pit_crew_bot',
 '{"title":"Pit Bot: Key First A","prompt":"Repair the buggy sequence! Collect the Vault Key before opening the Vault.","width":5,"height":3,"start":{"x":0,"y":1,"dir":"E"},"key":{"x":2,"y":1},"vault":{"x":4,"y":1},"walls":[{"x":2,"y":0},{"x":2,"y":2}],"starter_blocks":["MOVE","MOVE","OPEN_VAULT","MOVE","MOVE","COLLECT_KEY"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s2_bot1_02', 2, 2, 'pit_crew_bot',
 '{"title":"Pit Bot: Key First B","prompt":"Repair the buggy sequence! Collect the Vault Key before opening the Vault.","width":5,"height":3,"start":{"x":0,"y":0,"dir":"E"},"key":{"x":3,"y":0},"vault":{"x":4,"y":0},"walls":[{"x":1,"y":1},{"x":2,"y":1}],"starter_blocks":["MOVE","MOVE","COLLECT_KEY","MOVE","OPEN_VAULT"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s2_bot1_03', 2, 2, 'pit_crew_bot',
 '{"title":"Pit Bot: Key First C","prompt":"Drive straight east, grab the key at (1,2), and open the vault at (4,2).","width":5,"height":3,"start":{"x":0,"y":2,"dir":"E"},"key":{"x":1,"y":2},"vault":{"x":4,"y":2},"walls":[{"x":2,"y":1},{"x":3,"y":1}],"starter_blocks":["MOVE","MOVE","COLLECT_KEY","MOVE","MOVE","OPEN_VAULT"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s2_bot1_04', 2, 2, 'pit_crew_bot',
 '{"title":"Pit Bot: Key First D","prompt":"Repair the Pit Bot program to pick up the Key and unlock the Vault.","width":5,"height":4,"start":{"x":1,"y":0,"dir":"S"},"key":{"x":1,"y":2},"vault":{"x":1,"y":3},"walls":[{"x":0,"y":2},{"x":2,"y":2}],"starter_blocks":["MOVE","OPEN_VAULT","MOVE","COLLECT_KEY","MOVE"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s2_bot1_05', 2, 2, 'pit_crew_bot',
 '{"title":"Pit Bot: Key First E","prompt":"Head west from (4,1), grab the key at (2,1), then unlock (0,1).","width":5,"height":3,"start":{"x":4,"y":1,"dir":"W"},"key":{"x":2,"y":1},"vault":{"x":0,"y":1},"walls":[{"x":1,"y":0},{"x":3,"y":2}],"starter_blocks":["MOVE","COLLECT_KEY","MOVE","MOVE","OPEN_VAULT"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s2_bot1_06', 2, 2, 'pit_crew_bot',
 '{"title":"Pit Bot: Key First F","prompt":"Go north from (2,3), collect the key at (2,1), and open (2,0).","width":5,"height":4,"start":{"x":2,"y":3,"dir":"N"},"key":{"x":2,"y":1},"vault":{"x":2,"y":0},"walls":[{"x":1,"y":1},{"x":3,"y":1}],"starter_blocks":["MOVE","MOVE","OPEN_VAULT","MOVE","COLLECT_KEY"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s2_bot1_07', 2, 2, 'pit_crew_bot',
 '{"title":"Pit Bot: Key First G","prompt":"Turn right at the corner, grab the Key, and unlock the Vault.","width":4,"height":4,"start":{"x":0,"y":0,"dir":"E"},"key":{"x":2,"y":0},"vault":{"x":2,"y":2},"walls":[{"x":1,"y":1},{"x":1,"y":2}],"starter_blocks":["MOVE","MOVE","TURN_RIGHT","MOVE","MOVE","OPEN_VAULT"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s2_bot1_08', 2, 2, 'pit_crew_bot',
 '{"title":"Pit Bot: Key First H","prompt":"Turn left at the corner, collect the Key, and unlock the Vault.","width":4,"height":4,"start":{"x":0,"y":3,"dir":"E"},"key":{"x":2,"y":3},"vault":{"x":2,"y":1},"walls":[{"x":1,"y":2},{"x":1,"y":1}],"starter_blocks":["MOVE","MOVE","TURN_LEFT","MOVE","MOVE","OPEN_VAULT"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),

-- ============================================================================
-- Stage 3: Pit Crew Bot Mission 2 — Barrier Detour (65 pts × 8 variants, 3 runs)
-- ============================================================================
('v2_s3_bot2_01', 2, 3, 'pit_crew_bot',
 '{"title":"Pit Bot: Chicane Detour A","prompt":"Detour around the track barrier, grab the Key, and unlock the Vault.","width":5,"height":4,"start":{"x":0,"y":1,"dir":"E"},"key":{"x":2,"y":2},"vault":{"x":4,"y":1},"walls":[{"x":2,"y":1},{"x":2,"y":0}],"starter_blocks":["MOVE","TURN_RIGHT","MOVE","TURN_LEFT","MOVE","COLLECT_KEY"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s3_bot2_02', 2, 3, 'pit_crew_bot',
 '{"title":"Pit Bot: Chicane Detour B","prompt":"Steer above the barrier wall, collect the Key, and open the Vault.","width":5,"height":4,"start":{"x":0,"y":2,"dir":"E"},"key":{"x":2,"y":1},"vault":{"x":4,"y":2},"walls":[{"x":2,"y":2},{"x":2,"y":3}],"starter_blocks":["MOVE","TURN_LEFT","MOVE","TURN_RIGHT","MOVE"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s3_bot2_03', 2, 3, 'pit_crew_bot',
 '{"title":"Pit Bot: Chicane Detour C","prompt":"Navigate around the center wall to reach Key then Vault.","width":5,"height":4,"start":{"x":0,"y":0,"dir":"E"},"key":{"x":1,"y":2},"vault":{"x":3,"y":2},"walls":[{"x":2,"y":0},{"x":2,"y":1},{"x":0,"y":2}],"starter_blocks":["MOVE","TURN_RIGHT","MOVE","MOVE"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s3_bot2_04', 2, 3, 'pit_crew_bot',
 '{"title":"Pit Bot: Chicane Detour D","prompt":"Navigate the L-bend barrier to collect the Key and open the Vault.","width":5,"height":4,"start":{"x":0,"y":3,"dir":"E"},"key":{"x":2,"y":3},"vault":{"x":4,"y":1},"walls":[{"x":3,"y":3},{"x":3,"y":2},{"x":1,"y":1}],"starter_blocks":["MOVE","MOVE","COLLECT_KEY","TURN_LEFT","MOVE"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s3_bot2_05', 2, 3, 'pit_crew_bot',
 '{"title":"Pit Bot: Chicane Detour E","prompt":"Weave around the pit barrier to collect the Key and unlock the Vault.","width":5,"height":4,"start":{"x":4,"y":0,"dir":"W"},"key":{"x":2,"y":0},"vault":{"x":0,"y":2},"walls":[{"x":1,"y":0},{"x":1,"y":1},{"x":3,"y":2}],"starter_blocks":["MOVE","MOVE","COLLECT_KEY","TURN_LEFT","MOVE"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s3_bot2_06', 2, 3, 'pit_crew_bot',
 '{"title":"Pit Bot: Chicane Detour F","prompt":"Bypass the chicane wall, grab the Key, and open the Vault.","width":5,"height":4,"start":{"x":0,"y":0,"dir":"S"},"key":{"x":0,"y":2},"vault":{"x":3,"y":1},"walls":[{"x":1,"y":2},{"x":2,"y":2},{"x":1,"y":0}],"starter_blocks":["MOVE","MOVE","COLLECT_KEY"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s3_bot2_07', 2, 3, 'pit_crew_bot',
 '{"title":"Pit Bot: Chicane Detour G","prompt":"Take the lower pit lane around the tire barrier to reach the Vault.","width":5,"height":4,"start":{"x":0,"y":1,"dir":"E"},"key":{"x":1,"y":3},"vault":{"x":3,"y":3},"walls":[{"x":1,"y":1},{"x":2,"y":1},{"x":2,"y":2}],"starter_blocks":["TURN_RIGHT","MOVE","MOVE"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),
('v2_s3_bot2_08', 2, 3, 'pit_crew_bot',
 '{"title":"Pit Bot: Chicane Detour H","prompt":"Guide the bot cleanly around the twin barriers to unlock the Vault.","width":5,"height":4,"start":{"x":4,"y":3,"dir":"W"},"key":{"x":2,"y":2},"vault":{"x":0,"y":1},"walls":[{"x":2,"y":3},{"x":2,"y":1}],"starter_blocks":["MOVE","TURN_RIGHT","MOVE"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
 '{"type":"simulate"}', 65, 3),

-- ============================================================================
-- Stage 4: Pit Crew Bot Mission 3 — Multi-Wall / Loop Track (70 pts × 8, 3 runs)
-- ============================================================================
('v2_s4_bot3_01', 2, 4, 'pit_crew_bot',
 '{"title":"Pit Bot: S-Curve Loop A","prompt":"Use Repeat loops or smart turns to weave through the S-curve and open the Vault!","width":6,"height":4,"start":{"x":0,"y":0,"dir":"E"},"key":{"x":3,"y":1},"vault":{"x":5,"y":3},"walls":[{"x":2,"y":0},{"x":2,"y":1},{"x":4,"y":2},{"x":4,"y":3}],"starter_blocks":[{"op":"REPEAT","times":2,"body":["MOVE"]},{"op":"TURN_RIGHT"}],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT","REPEAT","IF_OBSTACLE_TURN_RIGHT"]}',
 '{"type":"simulate"}', 70, 3),
('v2_s4_bot3_02', 2, 4, 'pit_crew_bot',
 '{"title":"Pit Bot: S-Curve Loop B","prompt":"Program the bot across the multi-wall pit lane to grab the Key and open the Vault.","width":6,"height":4,"start":{"x":0,"y":3,"dir":"E"},"key":{"x":3,"y":2},"vault":{"x":5,"y":0},"walls":[{"x":2,"y":3},{"x":2,"y":2},{"x":4,"y":1},{"x":4,"y":0}],"starter_blocks":[{"op":"MOVE"},{"op":"TURN_LEFT"}],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT","REPEAT","IF_OBSTACLE_TURN_LEFT"]}',
 '{"type":"simulate"}', 70, 3),
('v2_s4_bot3_03', 2, 4, 'pit_crew_bot',
 '{"title":"Pit Bot: S-Curve Loop C","prompt":"Clear the hairpin walls, snag the Key, and breach the Vault!","width":6,"height":4,"start":{"x":0,"y":0,"dir":"S"},"key":{"x":2,"y":2},"vault":{"x":5,"y":0},"walls":[{"x":1,"y":0},{"x":1,"y":1},{"x":3,"y":2},{"x":3,"y":3}],"starter_blocks":[{"op":"REPEAT","times":3,"body":["MOVE"]},{"op":"TURN_LEFT"}],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT","REPEAT","IF_OBSTACLE_TURN_RIGHT"]}',
 '{"type":"simulate"}', 70, 3),
('v2_s4_bot3_04', 2, 4, 'pit_crew_bot',
 '{"title":"Pit Bot: S-Curve Loop D","prompt":"Weave around the double chicanes to grab the Key and open the Vault!","width":6,"height":4,"start":{"x":5,"y":0,"dir":"W"},"key":{"x":2,"y":1},"vault":{"x":0,"y":3},"walls":[{"x":3,"y":0},{"x":3,"y":1},{"x":1,"y":2},{"x":1,"y":3}],"starter_blocks":[{"op":"MOVE"},{"op":"TURN_LEFT"}],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT","REPEAT","IF_OBSTACLE_TURN_LEFT"]}',
 '{"type":"simulate"}', 70, 3),
('v2_s4_bot3_05', 2, 4, 'pit_crew_bot',
 '{"title":"Pit Bot: S-Curve Loop E","prompt":"Pilot through the slalom gates, grab the Key, and unlock the Vault.","width":6,"height":4,"start":{"x":0,"y":1,"dir":"E"},"key":{"x":3,"y":3},"vault":{"x":5,"y":1},"walls":[{"x":2,"y":0},{"x":2,"y":1},{"x":2,"y":2},{"x":4,"y":1},{"x":4,"y":2}],"starter_blocks":[{"op":"MOVE"},{"op":"TURN_RIGHT"}],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT","REPEAT","IF_OBSTACLE_TURN_RIGHT"]}',
 '{"type":"simulate"}', 70, 3),
('v2_s4_bot3_06', 2, 4, 'pit_crew_bot',
 '{"title":"Pit Bot: S-Curve Loop F","prompt":"Thread the needle between the pit walls to collect the Key and open the Vault.","width":6,"height":4,"start":{"x":0,"y":2,"dir":"E"},"key":{"x":3,"y":0},"vault":{"x":5,"y":2},"walls":[{"x":2,"y":1},{"x":2,"y":2},{"x":2,"y":3},{"x":4,"y":1},{"x":4,"y":2}],"starter_blocks":[{"op":"MOVE"},{"op":"TURN_LEFT"}],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT","REPEAT","IF_OBSTACLE_TURN_LEFT"]}',
 '{"type":"simulate"}', 70, 3),
('v2_s4_bot3_07', 2, 4, 'pit_crew_bot',
 '{"title":"Pit Bot: S-Curve Loop G","prompt":"Follow the outer circuit around the central island to grab the Key and Vault.","width":6,"height":4,"start":{"x":0,"y":0,"dir":"E"},"key":{"x":5,"y":0},"vault":{"x":5,"y":3},"walls":[{"x":1,"y":1},{"x":2,"y":1},{"x":3,"y":1},{"x":4,"y":1},{"x":4,"y":2}],"starter_blocks":[{"op":"REPEAT","times":5,"body":["MOVE"]},{"op":"COLLECT_KEY"}],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT","REPEAT","IF_OBSTACLE_TURN_RIGHT"]}',
 '{"type":"simulate"}', 70, 3),
('v2_s4_bot3_08', 2, 4, 'pit_crew_bot',
 '{"title":"Pit Bot: S-Curve Loop H","prompt":"Sprint across the lower corridor, grab the Key, and turn north to the Vault.","width":6,"height":4,"start":{"x":0,"y":3,"dir":"E"},"key":{"x":5,"y":3},"vault":{"x":5,"y":0},"walls":[{"x":1,"y":2},{"x":2,"y":2},{"x":3,"y":2},{"x":4,"y":2},{"x":4,"y":1}],"starter_blocks":[{"op":"REPEAT","times":5,"body":["MOVE"]},{"op":"COLLECT_KEY"}],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT","REPEAT","IF_OBSTACLE_TURN_LEFT"]}',
 '{"type":"simulate"}', 70, 3),

-- ============================================================================
-- VAULT 3 — HARD: CASTLE VAULT HEIST (400 Base Points)
-- Stage 0: Laser Chicane Maze 5×5 (1 Key, 80 pts × 8 variants)
-- ============================================================================
('v3_s0_mz5_01', 3, 0, 'laser_maze',
 '{"title":"Laser Chicane 5x5 — Sector A","prompt":"Collect the Key and reach the Castle Exit within the move budget. Avoid red laser traps!","width":5,"height":5,"move_budget":14,"start":{"x":0,"y":0},"exit":{"x":4,"y":4},"keys":[{"x":4,"y":0}],"walls":[{"x":1,"y":1},{"x":2,"y":1},{"x":3,"y":1},{"x":1,"y":3},{"x":2,"y":3}],"lasers":[{"x":0,"y":2},{"x":3,"y":3}]}',
 '{"shortest_moves":8}', 80, 2),
('v3_s0_mz5_02', 3, 0, 'laser_maze',
 '{"title":"Laser Chicane 5x5 — Sector B","prompt":"Collect the Key and reach the Castle Exit within the move budget. Avoid red laser traps!","width":5,"height":5,"move_budget":14,"start":{"x":0,"y":4},"exit":{"x":4,"y":0},"keys":[{"x":0,"y":0}],"walls":[{"x":1,"y":1},{"x":1,"y":2},{"x":1,"y":3},{"x":3,"y":1},{"x":3,"y":2}],"lasers":[{"x":2,"y":2},{"x":3,"y":4}]}',
 '{"shortest_moves":8}', 80, 2),
('v3_s0_mz5_03', 3, 0, 'laser_maze',
 '{"title":"Laser Chicane 5x5 — Sector C","prompt":"Collect the Key and reach the Castle Exit within the move budget. Avoid red laser traps!","width":5,"height":5,"move_budget":14,"start":{"x":4,"y":0},"exit":{"x":0,"y":4},"keys":[{"x":0,"y":0}],"walls":[{"x":1,"y":1},{"x":2,"y":1},{"x":3,"y":1},{"x":2,"y":3},{"x":3,"y":3}],"lasers":[{"x":4,"y":2},{"x":1,"y":3}]}',
 '{"shortest_moves":8}', 80, 2),
('v3_s0_mz5_04', 3, 0, 'laser_maze',
 '{"title":"Laser Chicane 5x5 — Sector D","prompt":"Collect the Key and reach the Castle Exit within the move budget. Avoid red laser traps!","width":5,"height":5,"move_budget":14,"start":{"x":4,"y":4},"exit":{"x":0,"y":0},"keys":[{"x":4,"y":0}],"walls":[{"x":1,"y":1},{"x":2,"y":1},{"x":3,"y":1},{"x":1,"y":3},{"x":2,"y":3}],"lasers":[{"x":3,"y":2},{"x":0,"y":3}]}',
 '{"shortest_moves":8}', 80, 2),
('v3_s0_mz5_05', 3, 0, 'laser_maze',
 '{"title":"Laser Chicane 5x5 — Sector E","prompt":"Collect the Key and reach the Castle Exit within the move budget. Avoid red laser traps!","width":5,"height":5,"move_budget":15,"start":{"x":0,"y":0},"exit":{"x":4,"y":4},"keys":[{"x":0,"y":4}],"walls":[{"x":1,"y":0},{"x":1,"y":1},{"x":1,"y":2},{"x":3,"y":2},{"x":3,"y":3}],"lasers":[{"x":2,"y":1},{"x":2,"y":3}]}',
 '{"shortest_moves":8}', 80, 2),
('v3_s0_mz5_06', 3, 0, 'laser_maze',
 '{"title":"Laser Chicane 5x5 — Sector F","prompt":"Collect the Key and reach the Castle Exit within the move budget. Avoid red laser traps!","width":5,"height":5,"move_budget":15,"start":{"x":0,"y":2},"exit":{"x":4,"y":2},"keys":[{"x":2,"y":0}],"walls":[{"x":1,"y":2},{"x":2,"y":2},{"x":3,"y":2},{"x":2,"y":4}],"lasers":[{"x":1,"y":1},{"x":3,"y":1}]}',
 '{"shortest_moves":8}', 80, 2),
('v3_s0_mz5_07', 3, 0, 'laser_maze',
 '{"title":"Laser Chicane 5x5 — Sector G","prompt":"Collect the Key and reach the Castle Exit within the move budget. Avoid red laser traps!","width":5,"height":5,"move_budget":15,"start":{"x":0,"y":2},"exit":{"x":4,"y":2},"keys":[{"x":2,"y":4}],"walls":[{"x":1,"y":2},{"x":2,"y":2},{"x":3,"y":2},{"x":2,"y":0}],"lasers":[{"x":1,"y":3},{"x":3,"y":3}]}',
 '{"shortest_moves":8}', 80, 2),
('v3_s0_mz5_08', 3, 0, 'laser_maze',
 '{"title":"Laser Chicane 5x5 — Sector H","prompt":"Collect the Key and reach the Castle Exit within the move budget. Avoid red laser traps!","width":5,"height":5,"move_budget":14,"start":{"x":2,"y":0},"exit":{"x":2,"y":4},"keys":[{"x":0,"y":2}],"walls":[{"x":2,"y":1},{"x":2,"y":2},{"x":2,"y":3},{"x":4,"y":2}],"lasers":[{"x":1,"y":1},{"x":1,"y":3}]}',
 '{"shortest_moves":8}', 80, 2),

-- ============================================================================
-- Stage 1: Laser Chicane Maze 6×6 (2 Keys, 80 pts × 8 variants)
-- ============================================================================
('v3_s1_mz6_01', 3, 1, 'laser_maze',
 '{"title":"Castle Laser Vault 6x6 — A","prompt":"Grab BOTH keys and reach the Castle Gate! Laser traps trigger a 10s Breakdown.","width":6,"height":6,"move_budget":22,"start":{"x":0,"y":0},"exit":{"x":5,"y":5},"keys":[{"x":5,"y":0},{"x":0,"y":5}],"walls":[{"x":1,"y":1},{"x":2,"y":1},{"x":3,"y":1},{"x":2,"y":3},{"x":3,"y":3},{"x":4,"y":3}],"lasers":[{"x":4,"y":1},{"x":1,"y":4}]}',
 '{"shortest_moves":16}', 80, 2),
('v3_s1_mz6_02', 3, 1, 'laser_maze',
 '{"title":"Castle Laser Vault 6x6 — B","prompt":"Grab BOTH keys and reach the Castle Gate! Laser traps trigger a 10s Breakdown.","width":6,"height":6,"move_budget":22,"start":{"x":0,"y":5},"exit":{"x":5,"y":0},"keys":[{"x":0,"y":0},{"x":5,"y":5}],"walls":[{"x":1,"y":2},{"x":2,"y":2},{"x":3,"y":2},{"x":2,"y":4},{"x":3,"y":4}],"lasers":[{"x":4,"y":2},{"x":1,"y":1}]}',
 '{"shortest_moves":16}', 80, 2),
('v3_s1_mz6_03', 3, 1, 'laser_maze',
 '{"title":"Castle Laser Vault 6x6 — C","prompt":"Grab BOTH keys and reach the Castle Gate! Laser traps trigger a 10s Breakdown.","width":6,"height":6,"move_budget":20,"start":{"x":0,"y":0},"exit":{"x":5,"y":5},"keys":[{"x":3,"y":0},{"x":2,"y":5}],"walls":[{"x":1,"y":1},{"x":1,"y":2},{"x":1,"y":3},{"x":4,"y":2},{"x":4,"y":3},{"x":4,"y":4}],"lasers":[{"x":2,"y":2},{"x":3,"y":4}]}',
 '{"shortest_moves":12}', 80, 2),
('v3_s1_mz6_04', 3, 1, 'laser_maze',
 '{"title":"Castle Laser Vault 6x6 — D","prompt":"Grab BOTH keys and reach the Castle Gate! Laser traps trigger a 10s Breakdown.","width":6,"height":6,"move_budget":20,"start":{"x":5,"y":0},"exit":{"x":0,"y":5},"keys":[{"x":2,"y":0},{"x":3,"y":5}],"walls":[{"x":4,"y":1},{"x":4,"y":2},{"x":4,"y":3},{"x":1,"y":2},{"x":1,"y":3},{"x":1,"y":4}],"lasers":[{"x":3,"y":2},{"x":2,"y":4}]}',
 '{"shortest_moves":12}', 80, 2),
('v3_s1_mz6_05', 3, 1, 'laser_maze',
 '{"title":"Castle Laser Vault 6x6 — E","prompt":"Grab BOTH keys and reach the Castle Gate! Laser traps trigger a 10s Breakdown.","width":6,"height":6,"move_budget":20,"start":{"x":0,"y":2},"exit":{"x":5,"y":3},"keys":[{"x":2,"y":0},{"x":3,"y":5}],"walls":[{"x":1,"y":2},{"x":2,"y":2},{"x":3,"y":3},{"x":4,"y":3}],"lasers":[{"x":1,"y":4},{"x":4,"y":1}]}',
 '{"shortest_moves":12}', 80, 2),
('v3_s1_mz6_06', 3, 1, 'laser_maze',
 '{"title":"Castle Laser Vault 6x6 — F","prompt":"Grab BOTH keys and reach the Castle Gate! Laser traps trigger a 10s Breakdown.","width":6,"height":6,"move_budget":20,"start":{"x":0,"y":0},"exit":{"x":5,"y":5},"keys":[{"x":0,"y":3},{"x":5,"y":2}],"walls":[{"x":2,"y":0},{"x":2,"y":1},{"x":2,"y":2},{"x":3,"y":3},{"x":3,"y":4},{"x":3,"y":5}],"lasers":[{"x":1,"y":2},{"x":4,"y":3}]}',
 '{"shortest_moves":14}', 80, 2),
('v3_s1_mz6_07', 3, 1, 'laser_maze',
 '{"title":"Castle Laser Vault 6x6 — G","prompt":"Grab BOTH keys and reach the Castle Gate! Laser traps trigger a 10s Breakdown.","width":6,"height":6,"move_budget":22,"start":{"x":5,"y":5},"exit":{"x":0,"y":0},"keys":[{"x":0,"y":5},{"x":5,"y":0}],"walls":[{"x":1,"y":2},{"x":2,"y":2},{"x":3,"y":2},{"x":2,"y":3},{"x":3,"y":3}],"lasers":[{"x":4,"y":2},{"x":1,"y":3}]}',
 '{"shortest_moves":16}', 80, 2),
('v3_s1_mz6_08', 3, 1, 'laser_maze',
 '{"title":"Castle Laser Vault 6x6 — H","prompt":"Grab BOTH keys and reach the Castle Gate! Laser traps trigger a 10s Breakdown.","width":6,"height":6,"move_budget":20,"start":{"x":2,"y":0},"exit":{"x":3,"y":5},"keys":[{"x":0,"y":2},{"x":5,"y":3}],"walls":[{"x":2,"y":2},{"x":3,"y":2},{"x":2,"y":3},{"x":3,"y":3}],"lasers":[{"x":1,"y":1},{"x":4,"y":4}]}',
 '{"shortest_moves":14}', 80, 2),

-- ============================================================================
-- Stage 2: Lock 1 — Cipher Terminal (60 pts × 8 variants)
-- ============================================================================
('v3_s2_cip_01', 3, 2, 'cipher_terminal',
 '{"title":"Castle Lock 1: Cipher Terminal","prompt":"Each letter was shifted FORWARD by +3 in the alphabet. Decode the 5-letter racing password:","ciphertext":"WXUER","shift":3,"direction":"backward"}',
 '{"answer":"TURBO"}', 60, 2),
('v3_s2_cip_02', 3, 2, 'cipher_terminal',
 '{"title":"Castle Lock 1: Cipher Terminal","prompt":"Each letter was shifted FORWARD by +4 in the alphabet. Decode the 5-letter racing password:","ciphertext":"RMXVS","shift":4,"direction":"backward"}',
 '{"answer":"NITRO"}', 60, 2),
('v3_s2_cip_03', 3, 2, 'cipher_terminal',
 '{"title":"Castle Lock 1: Cipher Terminal","prompt":"Each letter was shifted FORWARD by +2 in the alphabet. Decode the 5-letter racing password:","ciphertext":"DQQUV","shift":2,"direction":"backward"}',
 '{"answer":"BOOST"}', 60, 2),
('v3_s2_cip_04', 3, 2, 'cipher_terminal',
 '{"title":"Castle Lock 1: Cipher Terminal","prompt":"Each letter was shifted FORWARD by +5 in the alphabet. Decode the 5-letter racing password:","ciphertext":"XUJJI","shift":5,"direction":"backward"}',
 '{"answer":"SPEED"}', 60, 2),
('v3_s2_cip_05', 3, 2, 'cipher_terminal',
 '{"title":"Castle Lock 1: Cipher Terminal","prompt":"Each letter was shifted FORWARD by +3 in the alphabet. Decode the 5-letter racing password:","ciphertext":"GULIW","shift":3,"direction":"backward"}',
 '{"answer":"DRIFT"}', 60, 2),
('v3_s2_cip_06', 3, 2, 'cipher_terminal',
 '{"title":"Castle Lock 1: Cipher Terminal","prompt":"Each letter was shifted FORWARD by +6 in the alphabet. Decode the 5-letter racing password:","ciphertext":"ZXGIQ","shift":6,"direction":"backward"}',
 '{"answer":"TRACK"}', 60, 2),
('v3_s2_cip_07', 3, 2, 'cipher_terminal',
 '{"title":"Castle Lock 1: Cipher Terminal","prompt":"Each letter was shifted FORWARD by +2 in the alphabet. Decode the 5-letter racing password:","ciphertext":"UJKHV","shift":2,"direction":"backward"}',
 '{"answer":"SHIFT"}', 60, 2),
('v3_s2_cip_08', 3, 2, 'cipher_terminal',
 '{"title":"Castle Lock 1: Cipher Terminal","prompt":"Each letter was shifted FORWARD by +4 in the alphabet. Decode the 5-letter racing password:","ciphertext":"VEPPC","shift":4,"direction":"backward"}',
 '{"answer":"RALLY"}', 60, 2),

-- ============================================================================
-- Stage 3: Lock 2 — Cyber Safety Desk (60 pts = 3×20 × 8 variants)
-- ============================================================================
('v3_s3_sec_01', 3, 3, 'cyber_safety',
 '{"title":"Castle Lock 2: Cyber Safety Desk","prompt":"Classify all 3 campus tech dispatches as SAFE or SUSPICIOUS:","messages":[{"sender":"admin@aitm.edu.in","subject":"DS Lab Exam Timetable","body":"View the PDF timetable on the official college notice board or campus portal."},{"sender":"prize-claim@win-laptop-now.xyz","subject":"URGENT: Free MacBook!","body":"Download ClaimPrize_2026.exe and enter your bank OTP within 5 minutes!"},{"sender":"support-verify@gmai1-security.co","subject":"Account Suspended","body":"Reply with your password immediately to keep your student email active."}]}',
 '{"answers":["SAFE","SUSPICIOUS","SUSPICIOUS"]}', 60, 2),
('v3_s3_sec_02', 3, 3, 'cyber_safety',
 '{"title":"Castle Lock 2: Cyber Safety Desk","prompt":"Classify all 3 campus tech dispatches as SAFE or SUSPICIOUS:","messages":[{"sender":"it-helpdesk@free-recharge99.ru","subject":"Free 5G Data Pack","body":"Install TurboData.apk from our link and allow SMS reading permission."},{"sender":"codingclub@aitm.edu.in","subject":"CODE HEIST Schedule","body":"Batch 1 check-in opens at 10:00 AM in DS Lab. Bring your student ID."},{"sender":"library@aitm.edu.in","subject":"Book Return Reminder","body":"Please return Introduction to Algorithms at the library counter by Friday."}]}',
 '{"answers":["SUSPICIOUS","SAFE","SAFE"]}', 60, 2),
('v3_s3_sec_03', 3, 3, 'cyber_safety',
 '{"title":"Castle Lock 2: Cyber Safety Desk","prompt":"Classify all 3 campus tech dispatches as SAFE or SUSPICIOUS:","messages":[{"sender":"upi-refund@cashback-fast.tk","subject":"Rs 5,000 Refund Ready","body":"Scan this QR code and enter your UPI PIN to RECEIVE money right now."},{"sender":"hod.cse@aitm.edu.in","subject":"Guest Lecture on AI","body":"Join us in Seminar Hall 2 at 3 PM. No login or registration fee required."},{"sender":"exam-cell@aitm-portal-login.net","subject":"Marks Leak Download","body":"Log in with your personal Gmail password on this third-party form to view marks."}]}',
 '{"answers":["SUSPICIOUS","SAFE","SUSPICIOUS"]}', 60, 2),
('v3_s3_sec_04', 3, 3, 'cyber_safety',
 '{"title":"Castle Lock 2: Cyber Safety Desk","prompt":"Classify all 3 campus tech dispatches as SAFE or SUSPICIOUS:","messages":[{"sender":"placement@aitm.edu.in","subject":"Resume Workshop","body":"Bring a printed copy of your resume to Auditorium B at 11 AM tomorrow."},{"sender":"bank-alert@sbi-kyc-update.top","subject":"KYC Blocked Today","body":"Click bit.ly/kyc-fast and share the 6-digit OTP sent to your phone."},{"sender":"github@github.com","subject":"New SSH Key Added","body":"A new SSH key was added to your account. If this was you, no action is needed."}]}',
 '{"answers":["SAFE","SUSPICIOUS","SAFE"]}', 60, 2),
('v3_s3_sec_05', 3, 3, 'cyber_safety',
 '{"title":"Castle Lock 2: Cyber Safety Desk","prompt":"Classify all 3 campus tech dispatches as SAFE or SUSPICIOUS:","messages":[{"sender":"scholarship-bonus@gov-grant.cc","subject":"Instant Rs 10,000","body":"Pay Rs 499 processing fee via personal UPI ID to unlock your scholarship."},{"sender":"crypto-airdrop@nitro-coin.io","subject":"Connect Wallet Now","body":"Paste your 12-word secret recovery phrase to claim free tokens."},{"sender":"sports@aitm.edu.in","subject":"Inter-College Cricket Trials","body":"Trials start at 4 PM on the main ground. Register directly with the PE coach."}]}',
 '{"answers":["SUSPICIOUS","SUSPICIOUS","SAFE"]}', 60, 2),
('v3_s3_sec_06', 3, 3, 'cyber_safety',
 '{"title":"Castle Lock 2: Cyber Safety Desk","prompt":"Classify all 3 campus tech dispatches as SAFE or SUSPICIOUS:","messages":[{"sender":"dean@aitm.edu.in","subject":"Holiday Notice","body":"Campus remains closed this Saturday for maintenance as per the academic calendar."},{"sender":"netflix-billing@renew-card.biz","subject":"Payment Declined","body":"Re-enter your full debit card number and CVV on this non-HTTPS form."},{"sender":"lab-coordinator@aitm.edu.in","subject":"Python Lab Manual","body":"The updated lab manual is available on the internal college LMS portal."}]}',
 '{"answers":["SAFE","SUSPICIOUS","SAFE"]}', 60, 2),
('v3_s3_sec_07', 3, 3, 'cyber_safety',
 '{"title":"Castle Lock 2: Cyber Safety Desk","prompt":"Classify all 3 campus tech dispatches as SAFE or SUSPICIOUS:","messages":[{"sender":"intern-hr@quick-jobs-india.xyz","subject":"Work From Home Rs 8000/day","body":"Install RemoteDesk.exe so we can configure your personal laptop."},{"sender":"mentor@aitm.edu.in","subject":"Project Review Slots","body":"Check your team slot on the CSE Department notice board outside Room 204."},{"sender":"free-skins@game-gems.click","subject":"Unlimited Gems Generator","body":"Enter your game password and email OTP to get 50,000 free gems."}]}',
 '{"answers":["SUSPICIOUS","SAFE","SUSPICIOUS"]}', 60, 2),
('v3_s3_sec_08', 3, 3, 'cyber_safety',
 '{"title":"Castle Lock 2: Cyber Safety Desk","prompt":"Classify all 3 campus tech dispatches as SAFE or SUSPICIOUS:","messages":[{"sender":"events@aitm.edu.in","subject":"Hackathon Registration","body":"Register your team at the CSE desk or via the official college domain."},{"sender":"courier-customs@parcel-hold.info","subject":"Parcel Seized","body":"Transfer Rs 2,500 immediately to avoid legal action on an unknown package."},{"sender":"accounts@aitm.edu.in","subject":"Fee Receipt Counter","body":"Collect stamped tuition receipts from the ground-floor admin office."}]}',
 '{"answers":["SAFE","SUSPICIOUS","SAFE"]}', 60, 2),

-- ============================================================================
-- Stage 4: Lock 3 — Turbo Resource Allocation (0/1 Knapsack, 60 pts × 8)
-- ============================================================================
('v3_s4_knap_01', 3, 4, 'resource_knapsack',
 '{"title":"Castle Lock 3: Turbo Loadout A","prompt":"Select hardware modules within Budget (10 Cr) to reach at least 12 Energy AND 11 CPU.","budget":10,"min_energy":12,"min_processing":11,"modules":[{"id":"M1","name":"Solar Wing","cost":4,"energy":6,"processing":3},{"id":"M2","name":"Quantum ECU","cost":5,"energy":4,"processing":7},{"id":"M3","name":"Turbo Capacitor","cost":3,"energy":5,"processing":2},{"id":"M4","name":"Edge Core","cost":3,"energy":3,"processing":6},{"id":"M5","name":"Heavy Reactor","cost":7,"energy":9,"processing":3}]}',
 '{"verify":"bounds"}', 60, 2), -- M1+M3+M4 = cost 10, energy 14, cpu 11!
('v3_s4_knap_02', 3, 4, 'resource_knapsack',
 '{"title":"Castle Lock 3: Turbo Loadout B","prompt":"Select hardware modules within Budget (10 Cr) to reach at least 11 Energy AND 11 CPU.","budget":10,"min_energy":11,"min_processing":11,"modules":[{"id":"M1","name":"Fusion Cell","cost":4,"energy":6,"processing":4},{"id":"M2","name":"Neural Chip","cost":4,"energy":3,"processing":6},{"id":"M3","name":"KERS Coil","cost":2,"energy":3,"processing":2},{"id":"M4","name":"Aero Sensor","cost":3,"energy":2,"processing":4},{"id":"M5","name":"Plasma Pack","cost":6,"energy":8,"processing":3}]}',
 '{"verify":"bounds"}', 60, 2), -- M1+M2+M3 = cost 10, energy 12, cpu 12!
('v3_s4_knap_03', 3, 4, 'resource_knapsack',
 '{"title":"Castle Lock 3: Turbo Loadout C","prompt":"Select hardware modules within Budget (12 Cr) to reach at least 14 Energy AND 13 CPU.","budget":12,"min_energy":14,"min_processing":13,"modules":[{"id":"M1","name":"Ion Battery","cost":5,"energy":8,"processing":3},{"id":"M2","name":"Tensor Rig","cost":4,"energy":3,"processing":7},{"id":"M3","name":"Micro Booster","cost":3,"energy":4,"processing":4},{"id":"M4","name":"Telemetry Hub","cost":4,"energy":2,"processing":6},{"id":"M5","name":"Nitro Tank","cost":6,"energy":9,"processing":2}]}',
 '{"verify":"bounds"}', 60, 2), -- M1+M2+M3 = cost 12, energy 15, cpu 14!
('v3_s4_knap_04', 3, 4, 'resource_knapsack',
 '{"title":"Castle Lock 3: Turbo Loadout D","prompt":"Select hardware modules within Budget (11 Cr) to reach at least 13 Energy AND 12 CPU.","budget":11,"min_energy":13,"min_processing":12,"modules":[{"id":"M1","name":"Arc Dynamo","cost":4,"energy":7,"processing":3},{"id":"M2","name":"Matrix DSP","cost":5,"energy":4,"processing":7},{"id":"M3","name":"Pulse Relay","cost":2,"energy":3,"processing":3},{"id":"M4","name":"Brake Regen","cost":3,"energy":5,"processing":1},{"id":"M5","name":"Turbo Core","cost":6,"energy":6,"processing":6}]}',
 '{"verify":"bounds"}', 60, 2), -- M1+M2+M3 = cost 11, energy 14, cpu 13!
('v3_s4_knap_05', 3, 4, 'resource_knapsack',
 '{"title":"Castle Lock 3: Turbo Loadout E","prompt":"Select hardware modules within Budget (10 Cr) to reach at least 12 Energy AND 10 CPU.","budget":10,"min_energy":12,"min_processing":10,"modules":[{"id":"M1","name":"Volt Blade","cost":3,"energy":5,"processing":3},{"id":"M2","name":"Logic Array","cost":4,"energy":3,"processing":6},{"id":"M3","name":"Surge Cell","cost":3,"energy":5,"processing":2},{"id":"M4","name":"Cooling Fan","cost":2,"energy":2,"processing":2},{"id":"M5","name":"Mega Drive","cost":7,"energy":8,"processing":5}]}',
 '{"verify":"bounds"}', 60, 2), -- M1+M2+M3 = cost 10, energy 13, cpu 11!
('v3_s4_knap_06', 3, 4, 'resource_knapsack',
 '{"title":"Castle Lock 3: Turbo Loadout F","prompt":"Select hardware modules within Budget (12 Cr) to reach at least 15 Energy AND 12 CPU.","budget":12,"min_energy":15,"min_processing":12,"modules":[{"id":"M1","name":"Flux Core","cost":5,"energy":7,"processing":5},{"id":"M2","name":"Grid Cell","cost":3,"energy":5,"processing":2},{"id":"M3","name":"FPGA Blade","cost":4,"energy":4,"processing":6},{"id":"M4","name":"Heat Sink","cost":2,"energy":1,"processing":3},{"id":"M5","name":"Fuel Stack","cost":6,"energy":9,"processing":2}]}',
 '{"verify":"bounds"}', 60, 2), -- M1+M2+M3 = cost 12, energy 16, cpu 13!
('v3_s4_knap_07', 3, 4, 'resource_knapsack',
 '{"title":"Castle Lock 3: Turbo Loadout G","prompt":"Select hardware modules within Budget (11 Cr) to reach at least 12 Energy AND 14 CPU.","budget":11,"min_energy":12,"min_processing":14,"modules":[{"id":"M1","name":"Apex CPU","cost":5,"energy":4,"processing":8},{"id":"M2","name":"Nano Battery","cost":3,"energy":6,"processing":2},{"id":"M3","name":"Vector Pod","cost":3,"energy":3,"processing":5},{"id":"M4","name":"Intake Fin","cost":2,"energy":2,"processing":2},{"id":"M5","name":"Coil Bank","cost":6,"energy":8,"processing":3}]}',
 '{"verify":"bounds"}', 60, 2), -- M1+M2+M3 = cost 11, energy 13, cpu 15!
('v3_s4_knap_08', 3, 4, 'resource_knapsack',
 '{"title":"Castle Lock 3: Turbo Loadout H","prompt":"Select hardware modules within Budget (10 Cr) to reach at least 11 Energy AND 12 CPU.","budget":10,"min_energy":11,"min_processing":12,"modules":[{"id":"M1","name":"Photon Cell","cost":3,"energy":5,"processing":3},{"id":"M2","name":"Hyper Chip","cost":4,"energy":2,"processing":7},{"id":"M3","name":"Boost Cap","cost":3,"energy":5,"processing":3},{"id":"M4","name":"Nitro Valve","cost":4,"energy":6,"processing":2},{"id":"M5","name":"Aero Pod","cost":5,"energy":4,"processing":5}]}',
 '{"verify":"bounds"}', 60, 2), -- M1+M2+M3 = cost 10, energy 12, cpu 13!

-- ============================================================================
-- Stage 5: Lock 4 — Master Vault Key Assembly (60 pts × 8 variants)
-- ============================================================================
('v3_s5_key_01', 3, 5, 'vault_key_order',
 '{"title":"Master Vault Key — Lock A","prompt":"Order all 5 Vault Tokens from Slot 1 to Slot 5 using the clues:","tokens":["NITRO","CYBER","PRISM","APEX","TURBO"],"clues":["1. CYBER is in Slot 1.","2. NITRO comes immediately after CYBER.","3. TURBO is the very last token (Slot 5).","4. APEX comes immediately before TURBO."]}',
 '{"order":["CYBER","NITRO","PRISM","APEX","TURBO"]}', 60, 2),
('v3_s5_key_02', 3, 5, 'vault_key_order',
 '{"title":"Master Vault Key — Lock B","prompt":"Order all 5 Vault Tokens from Slot 1 to Slot 5 using the clues:","tokens":["SPARK","DRIFT","LOGIC","BYTE","CASTLE"],"clues":["1. LOGIC is in Slot 1.","2. CASTLE is in Slot 5.","3. DRIFT comes immediately after LOGIC.","4. BYTE comes immediately before CASTLE."]}',
 '{"order":["LOGIC","DRIFT","SPARK","BYTE","CASTLE"]}', 60, 2),
('v3_s5_key_03', 3, 5, 'vault_key_order',
 '{"title":"Master Vault Key — Lock C","prompt":"Order all 5 Vault Tokens from Slot 1 to Slot 5 using the clues:","tokens":["ALPHA","DELTA","OMEGA","SIGMA","ZETA"],"clues":["1. SIGMA is in Slot 3 (middle).","2. ALPHA is in Slot 1.","3. ZETA is immediately after ALPHA.","4. DELTA is immediately before OMEGA."]}',
 '{"order":["ALPHA","ZETA","SIGMA","DELTA","OMEGA"]}', 60, 2),
('v3_s5_key_04', 3, 5, 'vault_key_order',
 '{"title":"Master Vault Key — Lock D","prompt":"Order all 5 Vault Tokens from Slot 1 to Slot 5 using the clues:","tokens":["VOLT","GEAR","CHIP","RACE","FLAG"],"clues":["1. FLAG is last (Slot 5).","2. GEAR is first (Slot 1).","3. VOLT is immediately after GEAR.","4. RACE is immediately before FLAG."]}',
 '{"order":["GEAR","VOLT","CHIP","RACE","FLAG"]}', 60, 2),
('v3_s5_key_05', 3, 5, 'vault_key_order',
 '{"title":"Master Vault Key — Lock E","prompt":"Order all 5 Vault Tokens from Slot 1 to Slot 5 using the clues:","tokens":["NODE","EDGE","PATH","LOOP","SYNC"],"clues":["1. PATH is in Slot 3.","2. NODE is in Slot 1.","3. SYNC is in Slot 5.","4. EDGE comes before PATH and LOOP comes after PATH."]}',
 '{"order":["NODE","EDGE","PATH","LOOP","SYNC"]}', 60, 2),
('v3_s5_key_06', 3, 5, 'vault_key_order',
 '{"title":"Master Vault Key — Lock F","prompt":"Order all 5 Vault Tokens from Slot 1 to Slot 5 using the clues:","tokens":["STAR","WING","CORE","FLUX","CROWN"],"clues":["1. CORE is in Slot 1.","2. CROWN is in Slot 5.","3. FLUX is immediately after CORE.","4. WING is immediately before CROWN."]}',
 '{"order":["CORE","FLUX","STAR","WING","CROWN"]}', 60, 2),
('v3_s5_key_07', 3, 5, 'vault_key_order',
 '{"title":"Master Vault Key — Lock G","prompt":"Order all 5 Vault Tokens from Slot 1 to Slot 5 using the clues:","tokens":["GRID","KART","BOLT","DASH","GOLD"],"clues":["1. GRID is first (Slot 1).","2. GOLD is last (Slot 5).","3. KART comes immediately after GRID.","4. BOLT is in Slot 3."]}',
 '{"order":["GRID","KART","BOLT","DASH","GOLD"]}', 60, 2),
('v3_s5_key_08', 3, 5, 'vault_key_order',
 '{"title":"Master Vault Key — Lock H","prompt":"Order all 5 Vault Tokens from Slot 1 to Slot 5 using the clues:","tokens":["CODE","HACK","LOCK","VAULT","WIN"],"clues":["1. CODE is in Slot 1.","2. WIN is in Slot 5.","3. HACK comes immediately after CODE.","4. VAULT comes immediately before WIN."]}',
 '{"order":["CODE","HACK","LOCK","VAULT","WIN"]}', 60, 2)

ON CONFLICT (id) DO UPDATE SET
  vault = EXCLUDED.vault,
  stage = EXCLUDED.stage,
  puzzle_type = EXCLUDED.puzzle_type,
  public_payload = EXCLUDED.public_payload,
  solution_payload = EXCLUDED.solution_payload,
  max_points = EXCLUDED.max_points,
  max_attempts = EXCLUDED.max_attempts;

-- ============================================================================
-- 004_team_registrations.sql
-- ============================================================================

-- ============================================================================
-- CODE HEIST — Migration 004: Self-Service Team Registration & Payment Gate
-- Allows teams to register once per email, receive an encrypted reference,
-- wait for Admin payment approval, and log in with their email to view
-- their 6-digit Pit Lane Join Code once approved.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.team_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  phone_number TEXT NOT NULL,
  team_name TEXT NOT NULL,
  college_name TEXT NOT NULL,
  player1_name TEXT NOT NULL,
  player2_name TEXT,
  encrypted_ref TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  is_paid BOOLEAN NOT NULL DEFAULT FALSE,
  payment_amount INT NOT NULL DEFAULT 30,
  batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL,
  team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Prevent the same email from registering more than once (unless rejected)
CREATE UNIQUE INDEX IF NOT EXISTS idx_team_registrations_unique_email
  ON public.team_registrations (LOWER(TRIM(email)))
  WHERE status <> 'REJECTED';

CREATE INDEX IF NOT EXISTS idx_team_registrations_status
  ON public.team_registrations (status, created_at DESC);

-- RLS & Privileges
ALTER TABLE public.team_registrations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.team_registrations FROM anon;
GRANT ALL ON TABLE public.team_registrations TO authenticated;

DROP POLICY IF EXISTS "team_registrations_admin_all" ON public.team_registrations;
CREATE POLICY "team_registrations_admin_all"
  ON public.team_registrations FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ============================================================================
-- Public RPC 1: Register a team (enforces unique email, returns encrypted ref)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_public_register_team(
  p_email TEXT,
  p_phone_number TEXT,
  p_team_name TEXT,
  p_college_name TEXT,
  p_player1_name TEXT,
  p_player2_name TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_email TEXT := LOWER(TRIM(COALESCE(p_email, '')));
  v_phone TEXT := TRIM(COALESCE(p_phone_number, ''));
  v_team_name TEXT := TRIM(COALESCE(p_team_name, ''));
  v_college TEXT := TRIM(COALESCE(p_college_name, ''));
  v_p1 TEXT := TRIM(COALESCE(p_player1_name, ''));
  v_p2 TEXT := NULLIF(TRIM(COALESCE(p_player2_name, '')), '');
  v_hash TEXT;
  v_ref TEXT;
  v_reg public.team_registrations%ROWTYPE;
BEGIN
  IF length(v_email) = 0 OR position('@' IN v_email) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Please enter a valid email address.');
  END IF;
  IF length(v_phone) < 7 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Please enter a valid phone number.');
  END IF;
  IF length(v_team_name) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Team Name is required.');
  END IF;
  IF length(v_college) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'College Name is required.');
  END IF;
  IF length(v_p1) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Player 1 Name is required.');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.team_registrations
    WHERE LOWER(TRIM(email)) = v_email AND status <> 'REJECTED'
  ) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'This email is already registered. Use "Check Status / Login" with your email to view your code.'
    );
  END IF;

  v_hash := upper(encode(digest(v_email || ':' || gen_random_uuid()::TEXT, 'sha256'), 'hex'));
  v_ref := 'CH-' || substr(v_hash, 1, 4) || '-' || substr(v_hash, 5, 4) || '-' || substr(v_hash, 9, 4);

  INSERT INTO public.team_registrations (
    email, phone_number, team_name, college_name, player1_name, player2_name,
    encrypted_ref, status, is_paid
  ) VALUES (
    v_email, v_phone, v_team_name, v_college, v_p1, v_p2,
    v_ref, 'PENDING', FALSE
  )
  RETURNING * INTO v_reg;

  RETURN jsonb_build_object(
    'ok', true,
    'registration', jsonb_build_object(
      'id', v_reg.id,
      'email', v_reg.email,
      'team_name', v_reg.team_name,
      'college_name', v_reg.college_name,
      'player1_name', v_reg.player1_name,
      'player2_name', v_reg.player2_name,
      'encrypted_ref', v_reg.encrypted_ref,
      'status', v_reg.status,
      'is_paid', v_reg.is_paid,
      'created_at', v_reg.created_at
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_public_register_team(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_public_register_team(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- ============================================================================
-- Public RPC 2: Login / Lookup by email (reveals join_code ONLY if paid/approved)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_public_lookup_registration(p_email TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_email TEXT := LOWER(TRIM(COALESCE(p_email, '')));
  v_reg public.team_registrations%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_batch_label TEXT;
BEGIN
  IF length(v_email) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Please enter your registered email.');
  END IF;

  SELECT * INTO v_reg
  FROM public.team_registrations
  WHERE LOWER(TRIM(email)) = v_email AND status <> 'REJECTED'
  ORDER BY created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No active registration found for this email.');
  END IF;

  IF v_reg.status = 'APPROVED' AND v_reg.is_paid = TRUE AND v_reg.team_id IS NOT NULL THEN
    SELECT * INTO v_team FROM public.teams WHERE id = v_reg.team_id;
    SELECT label INTO v_batch_label FROM public.batches WHERE id = v_reg.batch_id;

    RETURN jsonb_build_object(
      'ok', true,
      'registration', jsonb_build_object(
        'id', v_reg.id,
        'email', v_reg.email,
        'team_name', v_reg.team_name,
        'college_name', v_reg.college_name,
        'player1_name', v_reg.player1_name,
        'player2_name', v_reg.player2_name,
        'encrypted_ref', v_reg.encrypted_ref,
        'status', v_reg.status,
        'is_paid', v_reg.is_paid,
        'join_code', v_team.join_code,
        'seat_no', v_team.seat_no,
        'batch_label', v_batch_label,
        'created_at', v_reg.created_at
      )
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'registration', jsonb_build_object(
      'id', v_reg.id,
      'email', v_reg.email,
      'team_name', v_reg.team_name,
      'college_name', v_reg.college_name,
      'player1_name', v_reg.player1_name,
      'player2_name', v_reg.player2_name,
      'encrypted_ref', v_reg.encrypted_ref,
      'status', v_reg.status,
      'is_paid', v_reg.is_paid,
      'join_code', NULL,
      'seat_no', NULL,
      'batch_label', NULL,
      'created_at', v_reg.created_at
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_public_lookup_registration(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_public_lookup_registration(TEXT) TO anon, authenticated;

-- ============================================================================
-- Admin RPC 3: Approve registration & mark paid -> assigns seat + 6-digit code
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_admin_approve_registration(
  p_registration_id UUID,
  p_batch_id UUID,
  p_payment_amount INT DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_reg public.team_registrations%ROWTYPE;
  v_batch public.batches%ROWTYPE;
  v_seat INT;
  v_livery INT;
  v_seed INT;
  v_code CHAR(6);
  v_team public.teams%ROWTYPE;
  v_tries INT := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Unauthorized: Admin authentication required.');
  END IF;

  SELECT * INTO v_reg FROM public.team_registrations WHERE id = p_registration_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Registration not found.');
  END IF;
  IF v_reg.status = 'APPROVED' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Registration is already approved.');
  END IF;

  SELECT * INTO v_batch FROM public.batches WHERE id = p_batch_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Target batch not found.');
  END IF;

  SELECT s INTO v_seat
  FROM generate_series(1, v_batch.max_seats) s
  WHERE NOT EXISTS (
    SELECT 1 FROM public.teams t WHERE t.batch_id = p_batch_id AND t.seat_no = s
  )
  ORDER BY s ASC
  LIMIT 1;

  IF v_seat IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Selected batch is full (all ' || v_batch.max_seats || ' seats assigned).');
  END IF;

  v_livery := (v_seat - 1) % 20;
  v_seed := (v_seat * 1009) + floor(random() * 900)::INT;

  LOOP
    v_tries := v_tries + 1;
    v_code := lpad(floor(100000 + random() * 900000)::INT::TEXT, 6, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.teams WHERE join_code = v_code);
    IF v_tries > 50 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Could not allocate unique join code.');
    END IF;
  END LOOP;

  INSERT INTO public.teams (
    batch_id, seat_no, team_name, player1_name, player2_name, college_name,
    join_code, livery_index, puzzle_seed, status
  ) VALUES (
    p_batch_id,
    v_seat,
    v_reg.team_name,
    v_reg.player1_name,
    v_reg.player2_name,
    v_reg.college_name,
    v_code,
    v_livery,
    v_seed,
    'REGISTERED'
  )
  RETURNING * INTO v_team;

  INSERT INTO public.team_contacts (team_id, phone_number, payment_amount)
  VALUES (v_team.id, v_reg.phone_number, COALESCE(p_payment_amount, 30));

  PERFORM public.internal_assign_team_puzzles(v_team.id, v_seed);

  UPDATE public.team_registrations
  SET
    status = 'APPROVED',
    is_paid = TRUE,
    payment_amount = COALESCE(p_payment_amount, 30),
    batch_id = p_batch_id,
    team_id = v_team.id,
    approved_at = now()
  WHERE id = p_registration_id;

  RETURN jsonb_build_object('ok', true, 'team', to_jsonb(v_team));
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_admin_approve_registration(UUID, UUID, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_approve_registration(UUID, UUID, INT) TO authenticated;

-- ============================================================================
-- Admin RPC 4: Reject pending registration
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_admin_reject_registration(p_registration_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Unauthorized: Admin authentication required.');
  END IF;

  UPDATE public.team_registrations
  SET status = 'REJECTED'
  WHERE id = p_registration_id AND status = 'PENDING';

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Pending registration not found.');
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_admin_reject_registration(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_reject_registration(UUID) TO authenticated;

-- ============================================================================
-- 005_robo_ignite_stage.sql
-- ============================================================================

-- ============================================================================
-- STEM26 / CODE HEIST — Migration 005: ROBO-IGNITE POWER-UP (First Mini-Game)
-- Replaces Vault 1 Stage 0 quiz with the interactive ROBO-IGNITE mini-game
-- and adds authoritative PostgreSQL simulation + live leaderboard scoring.
-- ============================================================================

-- 1. Authoritative server-side simulator for ROBO-IGNITE: POWER-UP
CREATE OR REPLACE FUNCTION public.internal_simulate_robo_ignite(
  p_payload JSONB,
  p_blocks JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_cols INT := COALESCE((p_payload->>'cols')::INT, 6);
  v_rows INT := COALESCE((p_payload->>'rows')::INT, 5);
  v_x INT := COALESCE((p_payload->'start'->>'x')::INT, 0);
  v_y INT := COALESCE((p_payload->'start'->>'y')::INT, 3);
  v_dir INT := COALESCE((p_payload->'start'->>'dir')::INT, 0);
  v_goal_x INT := COALESCE((p_payload->'goal'->>'x')::INT, 5);
  v_goal_y INT := COALESCE((p_payload->'goal'->>'y')::INT, 2);
  v_dx INT;
  v_dy INT;
  v_nx INT;
  v_ny INT;
  v_lx INT;
  v_ly INT;
  v_i INT;
  v_len INT;
  v_cmd TEXT;
  v_started BOOLEAN := FALSE;
  v_powered BOOLEAN := FALSE;
  v_ended BOOLEAN := FALSE;
  v_reached_goal BOOLEAN := FALSE;
  v_stars_found TEXT[] := ARRAY[]::TEXT[];
  v_cell_key TEXT;
  v_is_solid BOOLEAN;
  v_is_hazard BOOLEAN;
BEGIN
  IF jsonb_typeof(p_blocks) <> 'array' OR jsonb_array_length(p_blocks) = 0 THEN
    RETURN jsonb_build_object('success', false, 'reason', 'No command blocks submitted.');
  END IF;

  v_len := LEAST(jsonb_array_length(p_blocks), 24);

  FOR v_i IN 0..(v_len - 1) LOOP
    v_cmd := UPPER(TRIM(COALESCE(p_blocks->>v_i, '')));

    IF v_i = 0 AND v_cmd <> 'START' THEN
      RETURN jsonb_build_object('success', false, 'reason', 'Line 1 must begin with START.');
    END IF;

    IF v_cmd = 'START' THEN
      v_started := TRUE;
      CONTINUE;
    ELSIF v_cmd = 'POWER_ON' THEN
      v_powered := TRUE;
      CONTINUE;
    ELSIF v_cmd = 'END' THEN
      v_ended := TRUE;
      EXIT;
    END IF;

    IF NOT v_started OR NOT v_powered THEN
      RETURN jsonb_build_object('success', false, 'reason', 'Insert POWER ON before moving the robot.');
    END IF;

    v_dx := CASE v_dir WHEN 0 THEN 1 WHEN 2 THEN -1 ELSE 0 END;
    v_dy := CASE v_dir WHEN 1 THEN 1 WHEN 3 THEN -1 ELSE 0 END;

    IF v_cmd = 'TURN_LEFT' THEN
      v_dir := (v_dir + 3) % 4;
    ELSIF v_cmd = 'TURN_RIGHT' THEN
      v_dir := (v_dir + 1) % 4;
    ELSIF v_cmd = 'MOVE_FORWARD' THEN
      v_nx := v_x + v_dx;
      v_ny := v_y + v_dy;

      v_is_solid := (v_nx < 0 OR v_nx >= v_cols OR v_ny < 0 OR v_ny >= v_rows)
        OR EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_payload->'crates', '[]'::JSONB)) c WHERE (c->>'x')::INT = v_nx AND (c->>'y')::INT = v_ny)
        OR EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_payload->'barriers', '[]'::JSONB)) b WHERE (b->>'x')::INT = v_nx AND (b->>'y')::INT = v_ny);

      v_is_hazard := EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_payload->'cones', '[]'::JSONB)) c WHERE (c->>'x')::INT = v_nx AND (c->>'y')::INT = v_ny)
        OR EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_payload->'ramps', '[]'::JSONB)) r WHERE (r->>'x')::INT = v_nx AND (r->>'y')::INT = v_ny);

      IF v_is_solid OR v_is_hazard THEN
        RETURN jsonb_build_object('success', false, 'reason', 'Robot crashed into an obstacle or boundary!');
      END IF;

      v_x := v_nx;
      v_y := v_ny;
    ELSIF v_cmd = 'JUMP' THEN
      v_nx := v_x + v_dx;
      v_ny := v_y + v_dy;
      v_lx := v_x + (v_dx * 2);
      v_ly := v_y + (v_dy * 2);

      v_is_solid := (v_nx < 0 OR v_nx >= v_cols OR v_ny < 0 OR v_ny >= v_rows)
        OR EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_payload->'crates', '[]'::JSONB)) c WHERE (c->>'x')::INT = v_nx AND (c->>'y')::INT = v_ny)
        OR EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_payload->'barriers', '[]'::JSONB)) b WHERE (b->>'x')::INT = v_nx AND (b->>'y')::INT = v_ny);

      IF v_is_solid THEN
        RETURN jsonb_build_object('success', false, 'reason', 'Cannot jump over solid crates or barriers!');
      END IF;

      v_is_solid := (v_lx < 0 OR v_lx >= v_cols OR v_ly < 0 OR v_ly >= v_rows)
        OR EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_payload->'crates', '[]'::JSONB)) c WHERE (c->>'x')::INT = v_lx AND (c->>'y')::INT = v_ly)
        OR EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_payload->'barriers', '[]'::JSONB)) b WHERE (b->>'x')::INT = v_lx AND (b->>'y')::INT = v_ly)
        OR EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_payload->'cones', '[]'::JSONB)) c WHERE (c->>'x')::INT = v_lx AND (c->>'y')::INT = v_ly)
        OR EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p_payload->'ramps', '[]'::JSONB)) r WHERE (r->>'x')::INT = v_lx AND (r->>'y')::INT = v_ly);

      IF v_is_solid THEN
        RETURN jsonb_build_object('success', false, 'reason', 'Jump landing tile is blocked or out of bounds!');
      END IF;

      v_x := v_lx;
      v_y := v_ly;
    END IF;

    -- Collect star if present
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(COALESCE(p_payload->'stars', '[]'::JSONB)) s
      WHERE (s->>'x')::INT = v_x AND (s->>'y')::INT = v_y
    ) THEN
      v_cell_key := v_x::TEXT || ',' || v_y::TEXT;
      IF NOT (v_cell_key = ANY(v_stars_found)) THEN
        v_stars_found := array_append(v_stars_found, v_cell_key);
      END IF;
    END IF;

    IF v_x = v_goal_x AND v_y = v_goal_y THEN
      v_reached_goal := TRUE;
    END IF;
  END LOOP;

  IF v_reached_goal AND v_ended THEN
    RETURN jsonb_build_object(
      'success', true,
      'stars_collected', COALESCE(array_length(v_stars_found, 1), 0),
      'blocks_used', v_len
    );
  ELSIF v_reached_goal AND NOT v_ended THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Reached GOAL, but missing END block!');
  ELSE
    RETURN jsonb_build_object('success', false, 'reason', 'Program stopped before reaching GOAL!');
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.internal_simulate_robo_ignite(JSONB, JSONB) FROM PUBLIC, anon, authenticated;

-- 2. Update Vault 1 Stage 0 (the first mini-game) to ROBO-IGNITE across all 8 seat variants
UPDATE public.question_bank
SET
  puzzle_type = 'robo_ignite',
  max_points = 50,
  max_attempts = 3,
  public_payload = CASE
    WHEN id IN ('v1_s0_seq_01', 'v1_s0_seq_03', 'v1_s0_seq_05', 'v1_s0_seq_07') THEN
      '{
        "title": "GAME MAP • BLUEPRINT CIRCUIT",
        "subtitle": "Drive to the Golden Star, turn past the barrier, JUMP the ramp & reach GOAL!",
        "cols": 6,
        "rows": 5,
        "start": {"x": 0, "y": 3, "dir": 0},
        "goal": {"x": 5, "y": 2},
        "stars": [{"x": 2, "y": 3}],
        "crates": [{"x": 1, "y": 2}, {"x": 4, "y": 0}, {"x": 1, "y": 1}],
        "barriers": [{"x": 2, "y": 1}, {"x": 3, "y": 3}],
        "cones": [{"x": 3, "y": 4}, {"x": 4, "y": 3}],
        "ramps": [{"x": 3, "y": 2, "dir": 0}],
        "guide_path": [{"x":0,"y":3},{"x":1,"y":3},{"x":2,"y":3},{"x":2,"y":2},{"x":3,"y":2},{"x":4,"y":2},{"x":5,"y":2}],
        "starter_program": ["START", "POWER_ON", "MOVE_FORWARD"],
        "optimal_blocks": 10
      }'::JSONB
    ELSE
      '{
        "title": "GAME MAP • STAR CHICANE",
        "subtitle": "Hop over the Orange Cone, grab both Stars, launch off the Ramp & reach GOAL!",
        "cols": 6,
        "rows": 5,
        "start": {"x": 0, "y": 4, "dir": 3},
        "goal": {"x": 5, "y": 0},
        "stars": [{"x": 0, "y": 1}, {"x": 4, "y": 1}],
        "crates": [{"x": 1, "y": 3}, {"x": 1, "y": 2}, {"x": 2, "y": 0}, {"x": 5, "y": 1}],
        "barriers": [{"x": 2, "y": 2}, {"x": 3, "y": 2}, {"x": 4, "y": 2}],
        "cones": [{"x": 0, "y": 2}],
        "ramps": [{"x": 3, "y": 1, "dir": 0}],
        "guide_path": [{"x":0,"y":4},{"x":0,"y":3},{"x":0,"y":2},{"x":0,"y":1},{"x":1,"y":1},{"x":2,"y":1},{"x":3,"y":1},{"x":4,"y":1},{"x":4,"y":0},{"x":5,"y":0}],
        "starter_program": ["START", "POWER_ON"],
        "optimal_blocks": 13
      }'::JSONB
  END,
  solution_payload = '{"requires_assembly": true}'::JSONB
WHERE vault = 1 AND stage = 0;

-- ============================================================================
-- 006_gravity_rush_stage.sql
-- ============================================================================

-- ============================================================================
-- STEM26 / CODE HEIST — Migration 006: GRAVITY RUSH (Second Mini-Game)
-- Replaces Vault 1 Stage 1 quiz with the interactive GRAVITY RUSH planetary
-- ballistic simulation game, production 14-question STEM diagnostic bank,
-- and authoritative PostgreSQL physics verification.
-- ============================================================================

-- 1. Authoritative server-side physics verifier for GRAVITY RUSH
CREATE OR REPLACE FUNCTION public.internal_simulate_gravity_rush(
  p_payload JSONB,
  p_landings JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_missions JSONB := COALESCE(p_payload->'missions', '[]'::JSONB);
  v_mission_count INT;
  v_i INT;
  v_j INT;
  v_s INT;
  v_mission JSONB;
  v_landing JSONB;
  v_pid TEXT;
  v_submitted_pid TEXT;
  v_g DOUBLE PRECISION;
  v_pad_x DOUBLE PRECISION;
  v_pad_radius DOUBLE PRECISION;
  v_angle DOUBLE PRECISION;
  v_power DOUBLE PRECISION;
  v_v0 DOUBLE PRECISION;
  v_rad DOUBLE PRECISION;
  v_vx DOUBLE PRECISION;
  v_vy DOUBLE PRECISION;
  v_x_land DOUBLE PRECISION;
  v_dist DOUBLE PRECISION;
  v_acc DOUBLE PRECISION;
  v_retries INT;
  v_quiz_bonus INT;
  v_m_pts INT;
  v_total_pts INT := 0;
  v_obstacles JSONB;
  v_obs JSONB;
  v_obs_x DOUBLE PRECISION;
  v_obs_w DOUBLE PRECISION;
  v_obs_h DOUBLE PRECISION;
  v_obs_left DOUBLE PRECISION;
  v_obs_right DOUBLE PRECISION;
  v_sx DOUBLE PRECISION;
  v_t DOUBLE PRECISION;
  v_h DOUBLE PRECISION;
BEGIN
  IF jsonb_typeof(v_missions) <> 'array' OR jsonb_array_length(v_missions) = 0 THEN
    RETURN jsonb_build_object('success', false, 'reason', 'No planetary missions configured.');
  END IF;

  IF jsonb_typeof(p_landings) <> 'array' THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Missing telemetry landing records.');
  END IF;

  v_mission_count := jsonb_array_length(v_missions);
  IF jsonb_array_length(p_landings) < v_mission_count THEN
    RETURN jsonb_build_object('success', false, 'reason', 'All orbital sector landings must be completed first.');
  END IF;

  FOR v_i IN 0..(v_mission_count - 1) LOOP
    v_mission := v_missions->v_i;
    v_landing := p_landings->v_i;
    v_pid := LOWER(TRIM(COALESCE(v_mission->>'planet_id', 'earth')));
    v_submitted_pid := LOWER(TRIM(COALESCE(v_landing->>'planet_id', '')));

    IF v_submitted_pid <> v_pid THEN
      RETURN jsonb_build_object(
        'success', false,
        'reason', 'Telemetry sector mismatch: expected ' || UPPER(v_pid) || '.'
      );
    END IF;

    v_g := CASE v_pid
      WHEN 'moon' THEN 1.62
      WHEN 'earth' THEN 9.81
      WHEN 'mars' THEN 3.71
      WHEN 'jupiter' THEN 24.79
      ELSE 9.81
    END;

    v_pad_x := COALESCE((v_mission->>'pad_x')::DOUBLE PRECISION, 990.0);
    v_pad_radius := COALESCE((v_mission->>'pad_radius')::DOUBLE PRECISION, 56.0);

    v_angle := COALESCE((v_landing->>'angle')::DOUBLE PRECISION, 0.0);
    v_power := COALESCE((v_landing->>'power')::DOUBLE PRECISION, 0.0);

    IF v_angle < 10.0 OR v_angle > 85.0 OR v_power < 10.0 OR v_power > 100.0 THEN
      RETURN jsonb_build_object(
        'success', false,
        'reason', 'Out-of-bounds launch parameters on ' || UPPER(v_pid) || '.'
      );
    END IF;

    v_v0 := 18.0 + ((v_power - 10.0) / 90.0) * 150.0;
    v_rad := radians(v_angle);
    v_vx := v_v0 * cos(v_rad);
    v_vy := v_v0 * sin(v_rad);
    v_x_land := 145.0 + (v_v0 * v_v0 * sin(2.0 * v_rad)) / v_g;

    IF v_x_land > 1330.0 OR v_x_land < 95.0 THEN
      RETURN jsonb_build_object(
        'success', false,
        'reason', 'Probe exited telemetry bounds on ' || UPPER(v_pid) || '.'
      );
    END IF;

    -- Verify obstacle clearance (matching TypeScript canvas collision box)
    v_obstacles := v_mission->'obstacles';
    IF jsonb_typeof(v_obstacles) = 'array' AND jsonb_array_length(v_obstacles) > 0 THEN
      FOR v_j IN 0..(jsonb_array_length(v_obstacles) - 1) LOOP
        v_obs := v_obstacles->v_j;
        v_obs_x := COALESCE((v_obs->>'x')::DOUBLE PRECISION, 500.0);
        v_obs_w := COALESCE((v_obs->>'width')::DOUBLE PRECISION, 64.0);
        v_obs_h := COALESCE((v_obs->>'height')::DOUBLE PRECISION, 120.0);
        v_obs_left := v_obs_x - v_obs_w * 0.44 - 14.0;
        v_obs_right := v_obs_x + v_obs_w * 0.44 + 14.0;

        IF v_x_land >= v_obs_left AND 145.0 <= v_obs_right THEN
          FOR v_s IN 0..4 LOOP
            v_sx := v_obs_left + (v_obs_right - v_obs_left) * (v_s::DOUBLE PRECISION / 4.0);
            IF v_sx > 145.0 AND v_sx < v_x_land THEN
              v_t := (v_sx - 145.0) / GREATEST(0.01, v_vx);
              v_h := v_vy * v_t - 0.5 * v_g * v_t * v_t;
              IF v_h < (v_obs_h - 8.0) THEN
                RETURN jsonb_build_object(
                  'success', false,
                  'reason', 'Trajectory struck terrain mesa on ' || UPPER(v_pid) || '.'
                );
              END IF;
            END IF;
          END LOOP;
        END IF;
      END LOOP;
    END IF;

    v_dist := ABS(v_x_land - v_pad_x);
    IF v_dist > (v_pad_radius + 6.0) THEN
      RETURN jsonb_build_object(
        'success', false,
        'reason', UPPER(v_pid) || ' landing missed target pad by ' || ROUND(v_dist::NUMERIC, 1) || ' m.'
      );
    END IF;

    v_acc := GREATEST(0.0, 1.0 - LEAST(1.0, v_dist / GREATEST(1.0, v_pad_radius)));
    v_retries := GREATEST(0, COALESCE((v_landing->>'retries')::INT, 0));
    v_quiz_bonus := CASE WHEN COALESCE((v_landing->>'quiz_bonus')::BOOLEAN, FALSE) THEN 10 ELSE 0 END;
    v_m_pts := GREATEST(15, LEAST(50, ROUND(22 + v_acc * 18 + v_quiz_bonus - LEAST(12, v_retries * 4))::INT));
    v_total_pts := v_total_pts + v_m_pts;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'missions_cleared', v_mission_count,
    'total_points', v_total_pts
  );
END;
$$;


-- 2. Shared production PUC/STEM diagnostic bank + 8 variant configs for Vault 1 Stage 1
WITH bank AS (
  SELECT '[
    {
      "planet": "earth",
      "q": "Neglecting atmospheric drag, which launch angle maximizes horizontal range on level terrain?",
      "options": ["30 deg", "45 deg", "60 deg", "75 deg"],
      "correct": 1,
      "explanation": "In Range R = (v0^2 * sin(2*theta))/g, sin(2*theta) peaks at 1 when 2*theta = 90 deg, giving theta = 45 deg."
    },
    {
      "planet": "earth",
      "q": "Two probes are fired at the same speed v0 at 30 deg and 60 deg on Earth. How do their horizontal ranges compare?",
      "options": ["30 deg goes farther", "60 deg goes farther", "Both achieve the exact same range", "60 deg doubles the range"],
      "correct": 2,
      "explanation": "Complementary angles (theta and 90 deg - theta) produce identical horizontal range since sin(60 deg) = sin(120 deg)."
    },
    {
      "planet": "moon",
      "q": "Why does the lander remain airborne ~6x longer on the Moon than on Earth for the same launch velocity?",
      "options": ["Higher atmospheric drag", "Lower gravitational acceleration (1.62 m/s^2)", "Stronger magnetic field", "Lower lander inertia"],
      "correct": 1,
      "explanation": "Flight time T = (2*v0*sin(theta))/g is inversely proportional to g. Moon 1.62 m/s^2 is ~1/6th of Earth."
    },
    {
      "planet": "moon",
      "q": "On the airless Moon, a probe launches at 36 m/s at 45 deg. Roughly what is its maximum horizontal range (g = 1.62 m/s^2)?",
      "options": ["200 m", "400 m", "800 m", "1600 m"],
      "correct": 2,
      "explanation": "R = (36^2 * sin(90 deg)) / 1.62 = 1296 / 1.62 = 800 m."
    },
    {
      "planet": "mars",
      "q": "What is the approximate surface gravitational acceleration (g) on Mars?",
      "options": ["1.62 m/s^2", "3.71 m/s^2", "9.81 m/s^2", "24.79 m/s^2"],
      "correct": 1,
      "explanation": "Mars has a surface gravity of ~3.71 m/s^2, roughly 38% of Earth gravitational pull."
    },
    {
      "planet": "mars",
      "q": "To clear a tall canyon mesa mid-flight while landing at the same pad distance, how should you adjust your launch?",
      "options": ["Decrease angle below 45 deg", "Increase pitch angle above 45 deg & tune thrust", "Keep pitch at 15 deg", "Reduce thrust to minimum"],
      "correct": 1,
      "explanation": "A lofted trajectory (theta > 45 deg) raises the apex height H = (v0^2 * sin^2(theta))/(2g) to clear obstacles."
    },
    {
      "planet": "jupiter",
      "q": "How does Jupiter 24.79 m/s^2 gravity affect horizontal range compared to Earth at identical thrust?",
      "options": ["Range increases 2.5x", "Range stays identical", "Range drops to ~39.5% of Earth", "Lander achieves orbit"],
      "correct": 2,
      "explanation": "Because R is proportional to 1/g, Jupiter 2.53x stronger gravity reduces horizontal range to 9.81/24.79 = 39.5%."
    },
    {
      "planet": "jupiter",
      "q": "If Jupiter g is ~24.8 m/s^2 and Earth g is 9.81 m/s^2, how much potential energy is needed to reach the same apex height H?",
      "options": ["Same energy", "About 2.5x more energy", "Half the energy", "10x more energy"],
      "correct": 1,
      "explanation": "Potential energy at apex is m*g*H, which scales linearly with g (24.8 / 9.81 = 2.53x)."
    },
    {
      "planet": "any",
      "q": "During ideal ballistic flight, which velocity component remains constant throughout the trajectory?",
      "options": ["Vertical velocity (vy)", "Horizontal velocity (vx)", "Total speed (v)", "Vertical acceleration"],
      "correct": 1,
      "explanation": "Gravity acts strictly vertically downward, so horizontal acceleration ax = 0 and vx = v0*cos(theta) stays constant."
    },
    {
      "planet": "any",
      "q": "At the highest point (apex) of a parabolic trajectory, what is the lander vertical velocity (vy)?",
      "options": ["Equal to v0", "Maximum", "0 m/s", "Equal to -g"],
      "correct": 2,
      "explanation": "At the apex, upward vertical motion momentarily halts before descent begins, so vy = 0 m/s."
    },
    {
      "planet": "any",
      "q": "Doubling initial launch speed (v0) while keeping pitch angle and gravity fixed changes horizontal range by:",
      "options": ["2x", "4x", "0.5x", "No change"],
      "correct": 1,
      "explanation": "Since R = (v0^2 * sin(2*theta))/g, range scales with the square of v0 (2^2 = 4x)."
    },
    {
      "planet": "any",
      "q": "For a projectile returning to the same elevation, total flight time T equals:",
      "options": ["(v0*cos(theta)) / g", "(2*v0*sin(theta)) / g", "(v0^2*sin(2*theta)) / g", "v0 / (2g)"],
      "correct": 1,
      "explanation": "Time to apex is (v0*sin(theta))/g; symmetric descent doubles it to T = (2*v0*sin(theta))/g."
    },
    {
      "planet": "any",
      "q": "What is the acceleration vector of a spacecraft at the exact apex of a ballistic arc?",
      "options": ["0 m/s^2", "g downward", "v0*cos(theta) horizontal", "g upward"],
      "correct": 1,
      "explanation": "Even when vy = 0 at the apex, gravity continuously accelerates the spacecraft downward at g."
    },
    {
      "planet": "any",
      "q": "Which expression gives the maximum altitude H reached by a lander launched at speed v0 and angle theta?",
      "options": ["(v0^2 * sin^2(theta)) / (2g)", "(v0 * sin(theta)) / g", "(v0^2 * cos^2(theta)) / g", "(2 * v0^2 * sin(theta)) / g"],
      "correct": 0,
      "explanation": "Using vy^2 = v0y^2 - 2gH with vy = 0 at apex yields H = (v0^2 * sin^2(theta))/(2g)."
    }
  ]'::JSONB AS qbank
),
variants(qid, missions_json) AS (
  VALUES
    (
      'v1_s1_bin_01',
      '[
        {"planet_id": "earth", "pad_x": 960, "pad_radius": 58, "obstacles": []},
        {"planet_id": "mars", "pad_x": 1030, "pad_radius": 54, "obstacles": [{"x": 485, "width": 82, "height": 155}, {"x": 695, "width": 64, "height": 112}]}
      ]'::JSONB
    ),
    (
      'v1_s1_bin_02',
      '[
        {"planet_id": "moon", "pad_x": 1010, "pad_radius": 56, "obstacles": []},
        {"planet_id": "mars", "pad_x": 990, "pad_radius": 54, "obstacles": [{"x": 465, "width": 80, "height": 150}, {"x": 685, "width": 64, "height": 118}]}
      ]'::JSONB
    ),
    (
      'v1_s1_bin_03',
      '[
        {"planet_id": "earth", "pad_x": 1020, "pad_radius": 58, "obstacles": []},
        {"planet_id": "jupiter", "pad_x": 830, "pad_radius": 56, "obstacles": []}
      ]'::JSONB
    ),
    (
      'v1_s1_bin_04',
      '[
        {"planet_id": "moon", "pad_x": 960, "pad_radius": 56, "obstacles": []},
        {"planet_id": "jupiter", "pad_x": 860, "pad_radius": 56, "obstacles": []}
      ]'::JSONB
    ),
    (
      'v1_s1_bin_05',
      '[
        {"planet_id": "earth", "pad_x": 910, "pad_radius": 58, "obstacles": []},
        {"planet_id": "mars", "pad_x": 1050, "pad_radius": 54, "obstacles": [{"x": 500, "width": 82, "height": 148}, {"x": 715, "width": 64, "height": 110}]}
      ]'::JSONB
    ),
    (
      'v1_s1_bin_06',
      '[
        {"planet_id": "moon", "pad_x": 1040, "pad_radius": 56, "obstacles": []},
        {"planet_id": "earth", "pad_x": 985, "pad_radius": 58, "obstacles": []}
      ]'::JSONB
    ),
    (
      'v1_s1_bin_07',
      '[
        {"planet_id": "mars", "pad_x": 1015, "pad_radius": 54, "obstacles": [{"x": 480, "width": 82, "height": 152}, {"x": 700, "width": 62, "height": 115}]},
        {"planet_id": "jupiter", "pad_x": 810, "pad_radius": 56, "obstacles": []}
      ]'::JSONB
    ),
    (
      'v1_s1_bin_08',
      '[
        {"planet_id": "earth", "pad_x": 945, "pad_radius": 58, "obstacles": []},
        {"planet_id": "moon", "pad_x": 985, "pad_radius": 56, "obstacles": []}
      ]'::JSONB
    )
)
UPDATE public.question_bank qb
SET
  puzzle_type = 'gravity_rush',
  max_points = 75,
  max_attempts = 3,
  public_payload = jsonb_build_object(
    'title', 'GRAVITY RUSH: Planetary Lander',
    'prompt', 'Calibrate launch pitch and thrust across planetary gravity wells, clear canyon terrain mesas, and touch down on both orbital landing pads to advance.',
    'missions', v.missions_json,
    'diagnostic_questions', bank.qbank
  ),
  solution_payload = '{"mode": "server_gravity_simulation"}'::JSONB
FROM variants v
CROSS JOIN bank
WHERE qb.id = v.qid;

-- ============================================================================
-- 007_vault_one_key.sql
-- ============================================================================

-- Vault 1 uses stages 0–4 for its five games and stage 5 for the key gate.
-- Keep the assigned stage 5 IDs so in-progress teams can use the same gate.
UPDATE public.question_bank
SET puzzle_type = 'vault_1_key',
    public_payload = '{"title": "Open Vault 1"}',
    solution_payload = '{"word": "DRIVE"}',
    max_points = 0,
    max_attempts = 1
WHERE vault = 1 AND stage = 5;

-- Teams already past Vault 1 retain their progress. Reopen skipped games for
-- teams still inside it so they can earn all five fragments.
UPDATE public.team_puzzles tp
SET status = 'OPEN', attempts = 0, solved_at = NULL
FROM public.teams t
WHERE t.id = tp.team_id AND t.current_vault = 1 AND tp.vault = 1
  AND (tp.status = 'EXHAUSTED' OR (tp.stage = 5 AND tp.status <> 'OPEN'));

UPDATE public.teams t
SET current_stage = (
  SELECT MIN(tp.stage) FROM public.team_puzzles tp
  WHERE tp.team_id = t.id AND tp.vault = 1 AND tp.status = 'OPEN'
)
WHERE t.current_vault = 1 AND EXISTS (
  SELECT 1 FROM public.team_puzzles tp
  WHERE tp.team_id = t.id AND tp.vault = 1 AND tp.status = 'OPEN'
);

-- Refresh both RPCs for installations that have already applied migration 002.

CREATE OR REPLACE FUNCTION public.rpc_get_player_state(p_session_token UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_team public.teams%ROWTYPE;
  v_batch public.batches%ROWTYPE;
  v_puzzles JSONB;
  v_rivals JSONB;
  v_seated_count INT;
  v_total_teams INT;
BEGIN
  IF p_session_token IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Missing session token.');
  END IF;

  SELECT * INTO v_team
  FROM public.teams
  WHERE session_token = p_session_token;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Session expired or seat was reset by Admin.', 'session_invalid', true);
  END IF;

  UPDATE public.teams SET last_seen = now() WHERE id = v_team.id;

  SELECT * INTO v_batch
  FROM public.batches
  WHERE id = v_team.batch_id;

  -- Auto-transition status from SEATED to RACING when batch is RUNNING
  IF v_batch.status = 'RUNNING' AND v_team.status = 'SEATED' THEN
    UPDATE public.teams SET status = 'RACING' WHERE id = v_team.id RETURNING * INTO v_team;
  END IF;

  -- Fetch ONLY public_payload of puzzles for the team's current vault
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'question_id', qb.id,
      'vault', tp.vault,
      'stage', tp.stage,
      'order_index', tp.order_index,
      'puzzle_type', qb.puzzle_type,
      'public_payload', qb.public_payload,
      'max_points', qb.max_points,
      'max_attempts', qb.max_attempts,
      'attempts', tp.attempts,
      'best_points', tp.best_points,
      'status', tp.status,
      'key_fragment', CASE WHEN tp.vault = 1 AND tp.stage BETWEEN 0 AND 4
                           AND tp.status = 'SOLVED'
                           THEN substr((SELECT solution_payload->>'word' FROM public.question_bank
                                        WHERE id = 'v1_s5_net_01'), tp.stage + 1, 1) END
    ) ORDER BY tp.stage ASC, tp.order_index ASC
  ), '[]'::jsonb)
  INTO v_puzzles
  FROM public.team_puzzles tp
  JOIN public.question_bank qb ON qb.id = tp.question_id
  WHERE tp.team_id = v_team.id
    AND tp.vault = LEAST(v_team.current_vault, 3);

  -- Rival summary for Glitch Card targeting & lobby count
  SELECT
    COUNT(*) FILTER (WHERE status IN ('SEATED', 'RACING', 'FINISHED')),
    COUNT(*),
    COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', t.id,
        'seat_no', t.seat_no,
        'team_name', t.team_name,
        'livery_index', t.livery_index,
        'score', t.score,
        'current_vault', t.current_vault,
        'status', t.status,
        'shielded', (t.current_vault < t.shield_until_vault),
        'immune', (t.immunity_until IS NOT NULL AND t.immunity_until > now()),
        'frozen', (t.frozen_until IS NOT NULL AND t.frozen_until > now())
      ) ORDER BY t.score DESC, t.seat_no ASC
    ) FILTER (WHERE t.id <> v_team.id), '[]'::jsonb)
  INTO v_seated_count, v_total_teams, v_rivals
  FROM public.teams t
  WHERE t.batch_id = v_team.batch_id;

  RETURN jsonb_build_object(
    'ok', true,
    'server_now', now(),
    'batch', to_jsonb(v_batch),
    'team', (SELECT to_jsonb(tp) FROM public.teams_public tp WHERE tp.id = v_team.id),
    'puzzles', v_puzzles,
    'rivals', v_rivals,
    'lobby', jsonb_build_object(
      'seated_count', v_seated_count,
      'total_registered', v_total_teams,
      'max_seats', v_batch.max_seats
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_get_player_state(UUID) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.rpc_submit_answer(
  p_session_token UUID,
  p_action_id UUID,
  p_question_id TEXT,
  p_answer JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_team public.teams%ROWTYPE;
  v_batch public.batches%ROWTYPE;
  v_tp public.team_puzzles%ROWTYPE;
  v_qb public.question_bank%ROWTYPE;
  v_existing public.submissions%ROWTYPE;
  v_is_correct BOOLEAN := FALSE;
  v_trigger_breakdown BOOLEAN := FALSE;
  v_earned_base INT := 0;
  v_points_delta INT := 0;
  v_feedback TEXT := '';
  v_extra JSONB := '{}'::JSONB;
  v_new_attempts INT;
  v_new_status TEXT;
  v_open_in_vault INT;
  v_next_stage INT;
  v_vault_completed BOOLEAN := FALSE;
  v_first_unlock BOOLEAN := FALSE;
  v_streak_card BOOLEAN := FALSE;
  v_finish_bonus INT := 0;
  v_remaining_sec INT := 0;
  v_multiplier NUMERIC := 1.0;
  -- Puzzle-specific evaluation locals
  v_path JSONB;
  v_node TEXT;
  v_prev_node TEXT;
  v_edge JSONB;
  v_found_edge BOOLEAN;
  v_total_cost INT := 0;
  v_opt_cost INT;
  v_relay TEXT;
  v_visited_relay BOOLEAN := FALSE;
  v_seen_nodes TEXT[] := ARRAY[]::TEXT[];
  v_bot_res JSONB;
  v_moves JSONB;
  v_move TEXT;
  v_mx INT;
  v_my INT;
  v_nx INT;
  v_ny INT;
  v_m_width INT;
  v_m_height INT;
  v_m_budget INT;
  v_m_actual INT := 0;
  v_m_hit_laser BOOLEAN := FALSE;
  v_m_keys_needed INT := 0;
  v_m_keys_found TEXT[] := ARRAY[]::TEXT[];
  v_m_exit_x INT;
  v_m_exit_y INT;
  v_m_reached_exit BOOLEAN := FALSE;
  v_cell_key TEXT;
  v_bits JSONB;
  v_bin_val INT := 0;
  v_i INT;
  v_safety_right INT := 0;
  v_safety_total INT := 0;
  v_k_cost INT := 0;
  v_k_energy INT := 0;
  v_k_proc INT := 0;
  v_mod JSONB;
  v_sel_id TEXT;
  v_seen_mods TEXT[] := ARRAY[]::TEXT[];
BEGIN
  -- 2. Lock team row
  SELECT * INTO v_team
  FROM public.teams
  WHERE session_token = p_session_token
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid session token.');
  END IF;

  -- Serialize retries with scoring and only return the team's own result.
  SELECT * INTO v_existing FROM public.submissions
  WHERE action_id = p_action_id AND team_id = v_team.id AND question_id = p_question_id;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'is_correct', v_existing.is_correct,
      'points_delta', v_existing.points_delta,
      'vault_completed', (v_team.current_vault > (SELECT vault FROM public.question_bank WHERE id = p_question_id)),
      'key_fragment', CASE WHEN v_team.current_vault = 1 AND v_existing.is_correct THEN
        (SELECT substr(k.solution_payload->>'word', q.stage + 1, 1)
         FROM public.question_bank q CROSS JOIN public.question_bank k
         WHERE q.id = p_question_id AND q.vault = 1 AND q.stage BETWEEN 0 AND 4
           AND k.id = 'v1_s5_net_01') END,
      'team', (SELECT to_jsonb(tp) FROM public.teams_public tp WHERE tp.id = v_team.id)
    );
  END IF;

  SELECT * INTO v_batch
  FROM public.batches
  WHERE id = v_team.batch_id;

  -- 3. Validate race state & timers
  IF v_batch.status <> 'RUNNING' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Race is currently ' || v_batch.status || '.');
  END IF;

  IF v_batch.ends_at IS NOT NULL AND now() > v_batch.ends_at THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Checkered flag! Time has expired.');
  END IF;

  IF v_team.status = 'FINISHED' OR v_team.current_vault > 3 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'You have already crossed the Castle Finish Line!');
  END IF;

  IF v_team.frozen_until IS NOT NULL AND now() < v_team.frozen_until THEN
    RETURN jsonb_build_object(
      'ok', false,
      'frozen', true,
      'frozen_until', v_team.frozen_until,
      'freeze_reason', v_team.freeze_reason,
      'error', 'Engine locked! Wait for the countdown to clear.'
    );
  END IF;

  -- 4. Lock team puzzle row & load authoritative question
  SELECT * INTO v_tp
  FROM public.team_puzzles
  WHERE team_id = v_team.id AND question_id = p_question_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Puzzle not assigned to your team.');
  END IF;

  IF v_tp.vault <> v_team.current_vault THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Puzzle belongs to a different Vault.');
  END IF;

  IF v_tp.vault = 1 AND v_tp.stage <> v_team.current_stage THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Complete the current Vault 1 game first.');
  END IF;

  IF v_tp.status <> 'OPEN' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This puzzle is already finalized.');
  END IF;

  SELECT * INTO v_qb
  FROM public.question_bank
  WHERE id = p_question_id;

  -- 5. Authoritative Evaluation by Puzzle Type
  CASE v_qb.puzzle_type
    WHEN 'number_sequence', 'symbol_matrix' THEN
      IF UPPER(TRIM(COALESCE(p_answer->>'choice', ''))) = UPPER(TRIM(COALESCE(v_qb.solution_payload->>'answer', ''))) THEN
        v_is_correct := TRUE;
        v_earned_base := v_qb.max_points;
        v_feedback := 'Spot on! Full throttle!';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := 'Incorrect pattern — Engine Overheat!';
      END IF;

    WHEN 'binary_injector' THEN
      v_bits := p_answer->'bits';
      IF jsonb_typeof(v_bits) = 'array' AND jsonb_array_length(v_bits) = 5 THEN
        v_bin_val :=
          (CASE WHEN (v_bits->0)::INT = 1 THEN 16 ELSE 0 END) +
          (CASE WHEN (v_bits->1)::INT = 1 THEN 8 ELSE 0 END) +
          (CASE WHEN (v_bits->2)::INT = 1 THEN 4 ELSE 0 END) +
          (CASE WHEN (v_bits->3)::INT = 1 THEN 2 ELSE 0 END) +
          (CASE WHEN (v_bits->4)::INT = 1 THEN 1 ELSE 0 END);
      ELSE
        v_bin_val := COALESCE((p_answer->>'value')::INT, -1);
      END IF;

      IF v_bin_val = (v_qb.solution_payload->>'target')::INT THEN
        v_is_correct := TRUE;
        v_earned_base := v_qb.max_points;
        v_feedback := 'Fuel mix exact (' || v_bin_val || ')!';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := 'Injector mixture mismatch (' || v_bin_val || '). Engine breakdown!';
      END IF;

    WHEN 'logic_gate' THEN
      IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(v_qb.solution_payload->'valid_states') vs
        WHERE (vs->>'a')::INT = COALESCE((p_answer->>'a')::INT, -1)
          AND (vs->>'b')::INT = COALESCE((p_answer->>'b')::INT, -1)
          AND (
            NOT (vs ? 'c')
            OR (vs->>'c')::INT = COALESCE((p_answer->>'c')::INT, -1)
          )
      ) THEN
        v_is_correct := TRUE;
        v_earned_base := v_qb.max_points;
        v_feedback := 'Pit lamp lit! Circuit verified.';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := 'Circuit shorted — Pit lamp stayed dark!';
      END IF;

    WHEN 'network_route', 'network_route_pro' THEN
      v_path := p_answer->'path';
      v_relay := v_qb.public_payload->>'relay';
      v_opt_cost := (v_qb.solution_payload->>'optimal_cost')::INT;

      IF jsonb_typeof(v_path) <> 'array' OR jsonb_array_length(v_path) < 2 THEN
        v_trigger_breakdown := TRUE;
        v_feedback := 'Trace a complete route from Start to Finish.';
      ELSIF (v_path->>0) <> (v_qb.public_payload->>'start')
         OR (v_path->>(jsonb_array_length(v_path) - 1)) <> (v_qb.public_payload->>'end') THEN
        v_trigger_breakdown := TRUE;
        v_feedback := 'Route must begin at Start and finish at Target.';
      ELSE
        v_prev_node := NULL;
        v_total_cost := 0;
        v_found_edge := TRUE;

        FOR v_i IN 0..(jsonb_array_length(v_path) - 1) LOOP
          v_node := v_path->>v_i;
          IF v_node = ANY(v_seen_nodes) THEN
            v_found_edge := FALSE;
            v_feedback := 'Route cannot revisit the same node twice.';
            EXIT;
          END IF;
          v_seen_nodes := array_append(v_seen_nodes, v_node);

          IF v_relay IS NOT NULL AND v_node = v_relay THEN
            v_visited_relay := TRUE;
          END IF;

          IF v_prev_node IS NOT NULL THEN
            SELECT e INTO v_edge
            FROM jsonb_array_elements(v_qb.public_payload->'edges') e
            WHERE (
              (e->>'from' = v_prev_node AND e->>'to' = v_node)
              OR (e->>'from' = v_node AND e->>'to' = v_prev_node)
            )
            AND COALESCE((e->>'blocked')::BOOLEAN, FALSE) = FALSE
            LIMIT 1;

            IF v_edge IS NULL THEN
              v_found_edge := FALSE;
              v_feedback := 'Invalid or Piranha-blocked link in route!';
              EXIT;
            END IF;

            v_total_cost := v_total_cost + (v_edge->>'weight')::INT;
          END IF;

          v_prev_node := v_node;
        END LOOP;

        IF NOT v_found_edge THEN
          v_trigger_breakdown := TRUE;
        ELSIF v_relay IS NOT NULL AND NOT v_visited_relay THEN
          v_trigger_breakdown := TRUE;
          v_feedback := 'Mandatory Pit-Stop Relay (' || v_relay || ') was skipped!';
        ELSE
          v_earned_base := LEAST(v_qb.max_points, floor(v_qb.max_points::NUMERIC * v_opt_cost::NUMERIC / GREATEST(v_total_cost, 1))::INT);
          v_extra := jsonb_build_object('submitted_cost', v_total_cost, 'optimal', (v_total_cost <= v_opt_cost));
          IF v_total_cost <= v_opt_cost THEN
            v_is_correct := TRUE;
            v_feedback := 'Optimal racing line! Cost ' || v_total_cost || '.';
          ELSE
            -- Valid sub-optimal route: award partial credit without triggering a breakdown
            v_is_correct := (v_tp.attempts + 1 >= v_qb.max_attempts);
            v_trigger_breakdown := FALSE;
            v_feedback := 'Valid route (cost ' || v_total_cost || ') earned ' || v_earned_base || '/' || v_qb.max_points || ' pts. ' ||
              CASE WHEN v_tp.attempts + 1 < v_qb.max_attempts THEN 'You have 1 attempt left to optimize!' ELSE 'Advancing to next stage.' END;
          END IF;
        END IF;
      END IF;

    WHEN 'pit_crew_bot' THEN
      v_bot_res := public.internal_simulate_bot(v_qb.public_payload, p_answer->'blocks');
      v_extra := v_bot_res;
      IF COALESCE((v_bot_res->>'success')::BOOLEAN, FALSE) THEN
        v_is_correct := TRUE;
        v_earned_base := v_qb.max_points;
        v_feedback := 'Pit Crew Bot unlocked the vault!';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := COALESCE(v_bot_res->>'reason', 'Bot failed mission — Engine Breakdown!');
      END IF;

    WHEN 'robo_ignite' THEN
      IF NOT COALESCE((p_answer->>'assembled')::BOOLEAN, FALSE) THEN
        v_trigger_breakdown := TRUE;
        v_feedback := 'Assemble all 7 robot parts and run Power Check first!';
      ELSE
        v_bot_res := public.internal_simulate_robo_ignite(v_qb.public_payload, p_answer->'blocks');
        v_extra := v_bot_res;
        IF COALESCE((v_bot_res->>'success')::BOOLEAN, FALSE) THEN
          v_is_correct := TRUE;
          v_earned_base := LEAST(
            v_qb.max_points,
            35 + COALESCE((v_bot_res->>'stars_collected')::INT, 0) * 10
          );
          v_feedback := 'ROBO-IGNITE Circuit Cleared! (' || COALESCE((v_bot_res->>'stars_collected')::INT, 0) || ' Stars)';
        ELSE
          v_trigger_breakdown := TRUE;
          v_feedback := COALESCE(v_bot_res->>'reason', 'Robo-Ignite simulation failed — Engine Breakdown!');
        END IF;
      END IF;

    WHEN 'gravity_rush' THEN
      v_bot_res := public.internal_simulate_gravity_rush(v_qb.public_payload, p_answer->'landings');
      v_extra := v_bot_res;
      IF COALESCE((v_bot_res->>'success')::BOOLEAN, FALSE) THEN
        v_is_correct := TRUE;
        v_earned_base := LEAST(
          v_qb.max_points,
          GREATEST(20, COALESCE((v_bot_res->>'total_points')::INT, v_qb.max_points))
        );
        v_feedback := 'GRAVITY RUSH Missions Cleared! (' || COALESCE((v_bot_res->>'missions_cleared')::INT, 1) || ' Landings)';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := COALESCE(v_bot_res->>'reason', 'Orbital landing failed — Engine Breakdown!');
      END IF;

    WHEN 'laser_maze' THEN
      v_moves := p_answer->'moves';
      v_m_width := (v_qb.public_payload->>'width')::INT;
      v_m_height := (v_qb.public_payload->>'height')::INT;
      v_m_budget := (v_qb.public_payload->>'move_budget')::INT;
      v_mx := (v_qb.public_payload->'start'->>'x')::INT;
      v_my := (v_qb.public_payload->'start'->>'y')::INT;
      v_m_exit_x := (v_qb.public_payload->'exit'->>'x')::INT;
      v_m_exit_y := (v_qb.public_payload->'exit'->>'y')::INT;
      v_m_keys_needed := jsonb_array_length(COALESCE(v_qb.public_payload->'keys', '[]'::JSONB));

      IF jsonb_typeof(v_moves) <> 'array' OR jsonb_array_length(v_moves) = 0 THEN
        v_trigger_breakdown := TRUE;
        v_feedback := 'No maze moves recorded.';
      ELSE
        FOR v_i IN 0..(jsonb_array_length(v_moves) - 1) LOOP
          v_move := UPPER(v_moves->>v_i);
          v_nx := v_mx + CASE v_move WHEN 'R' THEN 1 WHEN 'L' THEN -1 ELSE 0 END;
          v_ny := v_my + CASE v_move WHEN 'D' THEN 1 WHEN 'U' THEN -1 ELSE 0 END;

          -- Wall / boundary bumps are simply rejected (no breakdown, no move spent)
          IF v_nx < 0 OR v_nx >= v_m_width OR v_ny < 0 OR v_ny >= v_m_height THEN
            CONTINUE;
          END IF;

          IF EXISTS (
            SELECT 1 FROM jsonb_array_elements(COALESCE(v_qb.public_payload->'walls', '[]'::JSONB)) w
            WHERE (w->>'x')::INT = v_nx AND (w->>'y')::INT = v_ny
          ) THEN
            CONTINUE;
          END IF;

          v_mx := v_nx;
          v_my := v_ny;
          v_m_actual := v_m_actual + 1;

          IF EXISTS (
            SELECT 1 FROM jsonb_array_elements(COALESCE(v_qb.public_payload->'lasers', '[]'::JSONB)) l
            WHERE (l->>'x')::INT = v_mx AND (l->>'y')::INT = v_my
          ) THEN
            v_m_hit_laser := TRUE;
            EXIT;
          END IF;

          IF EXISTS (
            SELECT 1 FROM jsonb_array_elements(COALESCE(v_qb.public_payload->'keys', '[]'::JSONB)) k
            WHERE (k->>'x')::INT = v_mx AND (k->>'y')::INT = v_my
          ) THEN
            v_cell_key := v_mx::TEXT || ',' || v_my::TEXT;
            IF NOT (v_cell_key = ANY(v_m_keys_found)) THEN
              v_m_keys_found := array_append(v_m_keys_found, v_cell_key);
            END IF;
          END IF;

          IF v_mx = v_m_exit_x AND v_my = v_m_exit_y AND COALESCE(array_length(v_m_keys_found, 1), 0) >= v_m_keys_needed THEN
            v_m_reached_exit := TRUE;
            EXIT;
          END IF;

          IF v_m_actual >= v_m_budget THEN
            EXIT;
          END IF;
        END LOOP;

        IF v_m_hit_laser THEN
          v_trigger_breakdown := TRUE;
          v_feedback := 'Stepped into an active laser trap! 10s Breakdown!';
        ELSIF v_m_reached_exit THEN
          v_is_correct := TRUE;
          v_earned_base := 30 + 30 + LEAST(
            20,
            floor(20.0 * (v_qb.solution_payload->>'shortest_moves')::NUMERIC / GREATEST(v_m_actual, 1))::INT
          );
          v_feedback := 'Laser Chicane cleared in ' || v_m_actual || ' moves!';
          v_extra := jsonb_build_object('actual_moves', v_m_actual, 'keys_collected', COALESCE(array_length(v_m_keys_found, 1), 0));
        ELSE
          v_trigger_breakdown := TRUE;
          v_feedback := 'Move budget exhausted before unlocking the maze exit!';
        END IF;
      END IF;

    WHEN 'cipher_terminal' THEN
      IF UPPER(TRIM(COALESCE(p_answer->>'text', ''))) = UPPER(TRIM(COALESCE(v_qb.solution_payload->>'answer', ''))) THEN
        v_is_correct := TRUE;
        v_earned_base := v_qb.max_points;
        v_feedback := 'Cipher Lock cracked!';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := 'Decryption failed — Engine Overheat!';
      END IF;

    WHEN 'cyber_safety' THEN
      v_safety_total := jsonb_array_length(v_qb.solution_payload->'answers');
      v_safety_right := 0;
      IF jsonb_typeof(p_answer->'classifications') = 'array' AND jsonb_array_length(p_answer->'classifications') = v_safety_total THEN
        FOR v_i IN 0..(v_safety_total - 1) LOOP
          IF UPPER(COALESCE(p_answer->'classifications'->>v_i, '')) = UPPER(COALESCE(v_qb.solution_payload->'answers'->>v_i, '')) THEN
            v_safety_right := v_safety_right + 1;
          END IF;
        END LOOP;
      END IF;

      IF v_safety_right = v_safety_total THEN
        v_is_correct := TRUE;
        v_earned_base := v_qb.max_points;
        v_feedback := 'All 3 threat dispatches classified accurately!';
      ELSE
        v_trigger_breakdown := TRUE;
        v_earned_base := v_safety_right * 20;
        v_feedback := v_safety_right || '/' || v_safety_total || ' dispatches classified correctly. Security trip!';
        v_extra := jsonb_build_object('correct_count', v_safety_right, 'total', v_safety_total);
      END IF;

    WHEN 'resource_knapsack' THEN
      IF jsonb_typeof(p_answer->'selected') = 'array' THEN
        FOR v_i IN 0..(jsonb_array_length(p_answer->'selected') - 1) LOOP
          v_sel_id := p_answer->'selected'->>v_i;
          IF NOT (v_sel_id = ANY(v_seen_mods)) THEN
            v_seen_mods := array_append(v_seen_mods, v_sel_id);
            SELECT m INTO v_mod
            FROM jsonb_array_elements(v_qb.public_payload->'modules') m
            WHERE m->>'id' = v_sel_id
            LIMIT 1;
            IF v_mod IS NOT NULL THEN
              v_k_cost := v_k_cost + (v_mod->>'cost')::INT;
              v_k_energy := v_k_energy + (v_mod->>'energy')::INT;
              v_k_proc := v_k_proc + (v_mod->>'processing')::INT;
            END IF;
          END IF;
        END LOOP;
      END IF;

      IF v_k_cost <= (v_qb.public_payload->>'budget')::INT
         AND v_k_energy >= (v_qb.public_payload->>'min_energy')::INT
         AND v_k_proc >= (v_qb.public_payload->>'min_processing')::INT THEN
        v_is_correct := TRUE;
        v_earned_base := v_qb.max_points;
        v_feedback := 'Optimal hardware load balanced under budget!';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := 'Spec targets missed (Cost ' || v_k_cost || '/' || (v_qb.public_payload->>'budget') || ', Energy ' || v_k_energy || ', CPU ' || v_k_proc || ').';
      END IF;

    WHEN 'vault_1_key' THEN
      IF (SELECT COUNT(DISTINCT stage) FROM public.team_puzzles
          WHERE team_id = v_team.id AND vault = 1 AND stage BETWEEN 0 AND 4 AND status = 'SOLVED') <> 5 THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Collect all five key fragments first.');
      END IF;

      IF UPPER(TRIM(COALESCE(p_answer->>'key', ''))) <> v_qb.solution_payload->>'word' THEN
        RETURN jsonb_build_object('ok', false, 'error', 'The key does not match Vault 1.');
      END IF;

      v_is_correct := TRUE;
      v_feedback := 'Vault 1 opened';

    WHEN 'vault_key_order' THEN
      IF p_answer->'order' = v_qb.solution_payload->'order' THEN
        v_is_correct := TRUE;
        v_earned_base := v_qb.max_points;
        v_feedback := 'MASTER VAULT KEY ASSEMBLED!';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := 'Token precedence violated — Lock reset!';
      END IF;

    ELSE
      RETURN jsonb_build_object('ok', false, 'error', 'Unknown puzzle type: ' || v_qb.puzzle_type);
  END CASE;

  -- 6. Apply Attempts, Partial Improvement, Nitro, Star Lap, Streak & Breakdown
  v_new_attempts := v_tp.attempts + 1;

  IF v_is_correct OR (v_earned_base > v_tp.best_points AND NOT v_trigger_breakdown) THEN
    v_points_delta := GREATEST(0, v_earned_base - v_tp.best_points);

    -- Apply DRS Nitro (+50%) and Star Lap (+25 bonus pts)
    IF v_points_delta > 0 THEN
      IF v_team.nitro_active THEN
        v_multiplier := v_multiplier + 0.5;
      END IF;
      v_points_delta := round(v_points_delta * v_multiplier)::INT;

      IF v_batch.star_lap_until IS NOT NULL AND now() <= v_batch.star_lap_until THEN
        v_points_delta := v_points_delta + 25;
      END IF;
    END IF;

    v_new_status := CASE
      WHEN v_is_correct THEN 'SOLVED'
      WHEN v_tp.vault <> 1 AND v_new_attempts >= v_qb.max_attempts THEN 'SOLVED'
      ELSE 'OPEN'
    END;

    UPDATE public.team_puzzles
    SET
      attempts = v_new_attempts,
      best_points = GREATEST(best_points, v_earned_base),
      status = v_new_status,
      solved_at = CASE WHEN v_new_status = 'SOLVED' THEN now() ELSE solved_at END
    WHERE id = v_tp.id;

    -- Consume nitro if points were awarded, update streak
    UPDATE public.teams
    SET
      score = score + v_points_delta,
      nitro_active = CASE WHEN v_points_delta > 0 THEN FALSE ELSE nitro_active END,
      streak = CASE WHEN v_is_correct THEN streak + 1 ELSE streak END,
      last_seen = now()
    WHERE id = v_team.id
    RETURNING * INTO v_team;

    -- Hot-Streak ? Box (every 4 consecutive correct answers)
    IF v_is_correct AND v_team.streak >= 4 THEN
      v_streak_card := TRUE;
      UPDATE public.teams
      SET
        streak = 0,
        pending_glitch_cards = LEAST(pending_glitch_cards + 1, 1)
      WHERE id = v_team.id
      RETURNING * INTO v_team;

      INSERT INTO public.race_events (batch_id, event_type, actor_team_id, message, meta)
      VALUES (
        v_team.batch_id,
        'ITEM_BOX',
        v_team.id,
        v_team.team_name || ' hit a 4x Hot-Streak ? Box and drew a Glitch Card!',
        jsonb_build_object('seat_no', v_team.seat_no)
      );
    END IF;
  ELSE
    -- Wrong answer -> 10-second Engine Breakdown + Soft-lock exhaustion check
    v_new_status := CASE
      WHEN v_tp.vault <> 1 AND v_new_attempts >= v_qb.max_attempts THEN 'EXHAUSTED'
      ELSE 'OPEN'
    END;

    -- For cyber_safety, preserve partial credit only when attempts are exhausted
    IF v_qb.puzzle_type = 'cyber_safety' AND v_new_status = 'EXHAUSTED' AND v_earned_base > v_tp.best_points THEN
      v_points_delta := v_earned_base - v_tp.best_points;
    END IF;

    UPDATE public.team_puzzles
    SET
      attempts = v_new_attempts,
      best_points = CASE WHEN v_points_delta > 0 THEN GREATEST(best_points, v_earned_base) ELSE best_points END,
      status = v_new_status
    WHERE id = v_tp.id;

    UPDATE public.teams
    SET
      score = score + v_points_delta,
      streak = 0,
      breakdowns = breakdowns + 1,
      frozen_until = now() + interval '10 seconds',
      freeze_reason = 'BREAKDOWN',
      freeze_by = NULL,
      last_seen = now()
    WHERE id = v_team.id
    RETURNING * INTO v_team;

    INSERT INTO public.race_events (batch_id, event_type, actor_team_id, message, meta)
    VALUES (
      v_team.batch_id,
      'BREAKDOWN',
      v_team.id,
      v_team.team_name || ' triggered a Piranha Engine Breakdown (10s lock)!',
      jsonb_build_object('seat_no', v_team.seat_no, 'question_id', p_question_id)
    );
  END IF;

  -- 7. Record idempotent audit submission
  INSERT INTO public.submissions (action_id, team_id, question_id, submitted_payload, is_correct, points_delta)
  VALUES (p_action_id, v_team.id, p_question_id, COALESCE(p_answer, '{}'::jsonb), v_is_correct, v_points_delta);

  -- 8. Check stage & Vault advancement (auto-advance on SOLVED or EXHAUSTED)
  SELECT COUNT(*), MIN(stage)
  INTO v_open_in_vault, v_next_stage
  FROM public.team_puzzles
  WHERE team_id = v_team.id
    AND vault = v_team.current_vault
    AND status = 'OPEN';

  IF v_open_in_vault > 0 THEN
    UPDATE public.teams
    SET current_stage = v_next_stage
    WHERE id = v_team.id
    RETURNING * INTO v_team;

    IF v_is_correct THEN
      INSERT INTO public.race_events (batch_id, event_type, actor_team_id, message, meta)
      VALUES (
        v_team.batch_id,
        'ANNOUNCEMENT',
        v_team.id,
        v_team.team_name || ' cleared ' || UPPER(REPLACE(v_qb.puzzle_type, '_', ' ')) || ' (+' || v_points_delta || ' PTS)',
        jsonb_build_object(
          'stage_clear', TRUE,
          'puzzle_type', v_qb.puzzle_type,
          'seat_no', v_team.seat_no,
          'points', v_points_delta,
          'score', v_team.score,
          'next_stage', v_next_stage
        )
      );
    END IF;
  ELSE
    -- Current Vault complete!
    v_vault_completed := TRUE;

    IF v_team.current_vault IN (1, 2) THEN
      -- Lock batch row atomically to check 1st-to-Unlock Vault Bonus
      SELECT * INTO v_batch FROM public.batches WHERE id = v_team.batch_id FOR UPDATE;

      IF v_team.current_vault = 1 AND v_batch.vault1_first_team_id IS NULL THEN
        v_first_unlock := TRUE;
        UPDATE public.batches SET vault1_first_team_id = v_team.id WHERE id = v_batch.id;
      ELSIF v_team.current_vault = 2 AND v_batch.vault2_first_team_id IS NULL THEN
        v_first_unlock := TRUE;
        UPDATE public.batches SET vault2_first_team_id = v_team.id WHERE id = v_batch.id;
      END IF;

      UPDATE public.teams
      SET
        current_vault = v_team.current_vault + 1,
        current_stage = 0,
        pending_glitch_cards = CASE WHEN v_first_unlock THEN LEAST(pending_glitch_cards + 1, 1) ELSE pending_glitch_cards END,
        shield_until_vault = CASE WHEN v_first_unlock THEN v_team.current_vault + 2 ELSE shield_until_vault END
      WHERE id = v_team.id
      RETURNING * INTO v_team;

      INSERT INTO public.race_events (batch_id, event_type, actor_team_id, message, meta)
      VALUES (
        v_team.batch_id,
        'VAULT_UNLOCK',
        v_team.id,
        CASE
          WHEN v_first_unlock THEN v_team.team_name || ' FIRST TO BREACH VAULT ' || (v_team.current_vault - 1) || '! (+Glitch Card +Shield)'
          ELSE v_team.team_name || ' breached Vault ' || (v_team.current_vault - 1) || '!'
        END,
        jsonb_build_object('vault', v_team.current_vault - 1, 'first_unlock', v_first_unlock, 'seat_no', v_team.seat_no)
      );

    ELSE
      -- Vault 3 Complete -> Castle Finish Line + Speed Bonus!
      IF v_batch.ends_at IS NOT NULL THEN
        v_remaining_sec := GREATEST(0, floor(EXTRACT(EPOCH FROM (v_batch.ends_at - now())))::INT);
      END IF;
      v_finish_bonus := floor(100.0 * v_remaining_sec::NUMERIC / GREATEST(v_batch.duration_sec, 1))::INT;

      UPDATE public.teams
      SET
        current_vault = 4,
        current_stage = 0,
        status = 'FINISHED',
        score = score + v_finish_bonus,
        finished_at = now()
      WHERE id = v_team.id
      RETURNING * INTO v_team;

      INSERT INTO public.race_events (batch_id, event_type, actor_team_id, message, meta)
      VALUES (
        v_team.batch_id,
        'RACE_FINISH',
        v_team.id,
        v_team.team_name || ' STORMED THE CASTLE FINISH LINE! (+' || v_finish_bonus || ' Speed Bonus)',
        jsonb_build_object('seat_no', v_team.seat_no, 'score', v_team.score, 'speed_bonus', v_finish_bonus)
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'is_correct', v_is_correct,
    'breakdown', v_trigger_breakdown,
    'points_delta', v_points_delta,
    'finish_bonus', v_finish_bonus,
    'feedback', v_feedback,
    'vault_completed', v_vault_completed,
    'first_unlock', v_first_unlock,
    'streak_card', v_streak_card,
    'extra', v_extra,
    'key_fragment', CASE WHEN v_tp.vault = 1 AND v_tp.stage BETWEEN 0 AND 4 AND v_is_correct
      THEN substr((SELECT solution_payload->>'word' FROM public.question_bank
                   WHERE id = 'v1_s5_net_01'), v_tp.stage + 1, 1) END,
    'server_now', now(),
    'team', (SELECT to_jsonb(tp) FROM public.teams_public tp WHERE tp.id = v_team.id)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_submit_answer(UUID, UUID, TEXT, JSONB) TO anon, authenticated;

-- ============================================================================
-- 008_robo_ignite_seat_circuits.sql
-- ============================================================================

-- Twenty 6×6 circuits, mapped to the twenty seats in each lab.
-- Rows are separated by |. > v < ^ mark the start and its facing direction.
-- F = finish, * = star, # = crate, = = barrier, O = cone, R = ramp.
-- Guide paths use zero-based tile indexes in row-major order.
WITH variants(seat, layout, guide) AS (
  VALUES
    ( 1, '...O*.|=.=.*.|.R..>.|....=#|.F=...|#.#...', ARRAY[16,10,4,3,2,1,7,13,19,25]),
    ( 2, '..=..#|..#v..|..O...|*.==#.|R..=..|.*F...', ARRAY[9,15,14,13,12,18,24,30,31,32]),
    ( 3, '=..==.|.....=|.*.#..|R.*...|F#.O.<|#.....', ARRAY[29,28,27,26,20,14,13,12,18,24]),
    ( 4, '.#.RF.|....#.|..O...|==....|..*v.=|...*=#', ARRAY[27,33,32,26,20,14,8,2,3,4]),
    ( 5, '..=.<.|.=.*=.|.#..#.|..#OF.|..=*R.|......', ARRAY[4,3,9,15,21,27,33,34,28,22]),
    ( 6, '....^#|....==|...O..|=.....|...*#.|FR*.#=', ARRAY[4,3,9,15,21,27,33,32,31,30]),
    ( 7, '#...=#|.R**F=|.....#|O.....|..=...|.v=...', ARRAY[31,30,24,18,12,6,7,8,9,10]),
    ( 8, '#..O.*|.>.=..|...#.R|=.=..*|..#.=F|......', ARRAY[7,1,2,3,4,5,11,17,23,29]),
    ( 9, '=.F...|..*...|..R...|=..#=.|.*...=|#.O.<#', ARRAY[34,33,32,31,25,19,20,14,8,2]),
    (10, '..=...|.==.*.|F.R*.O|...#..|.#...^|=...#.', ARRAY[29,23,17,11,10,16,15,14,13,12]),
    (11, '.=..=.|.*.R..|*..=.O|F=..#>|#...#.|......', ARRAY[23,17,11,10,9,8,7,6,12,18]),
    (12, 'F#....|.#===.|R.=>..|*.O.*.|......|...#..', ARRAY[15,16,22,21,20,19,18,12,6,0]),
    (13, '...=..|=..#..|..=.*.|...#.^|...#O=|F.R.*.', ARRAY[23,17,16,22,28,34,33,32,31,30]),
    (14, '#.....|#..R*F|.O.=..|....=.|.*...=|^.=.#.', ARRAY[30,31,25,19,13,7,8,9,10,11]),
    (15, '...#..|.#.>..|=.#.O.|F==.*.|.*R...|....=.', ARRAY[9,10,16,22,28,27,26,25,24,18]),
    (16, '#..=..|.#....|.#..=.|....=.|*.O.R.|.*<.=F', ARRAY[32,31,30,24,25,26,27,28,29,35]),
    (17, '.v*O..|.#..#*|..=...|.=#..R|....F.|==....', ARRAY[1,2,3,4,5,11,17,23,29,28]),
    (18, '...=..|F*R.*#|......|..#.O.|=..=..|..=.#^', ARRAY[35,29,28,22,16,10,9,8,7,6]),
    (19, '.....#|...=..|>.O.==|..=*..|...*#F|..#.R.', ARRAY[12,13,14,15,21,27,33,34,35,29]),
    (20, '.=....|.^*.O.|.#...*|=..==.|.....R|.##.F.', ARRAY[7,8,9,10,11,17,23,29,35,34])
), tiles AS (
  SELECT seat, marker,
         jsonb_build_object('x', ((n - 1) % 6)::INT, 'y', ((n - 1) / 6)::INT) AS position
  FROM variants
  CROSS JOIN LATERAL regexp_split_to_table(replace(layout, '|', ''), '')
    WITH ORDINALITY AS tile(marker, n)
), geometry AS (
  SELECT seat,
         (jsonb_agg(position || jsonb_build_object('dir', strpos('>v<^', marker) - 1))
           FILTER (WHERE marker IN ('>', 'v', '<', '^')))->0 AS start,
         (jsonb_agg(position) FILTER (WHERE marker = 'F'))->0 AS goal,
         jsonb_agg(position) FILTER (WHERE marker = '*') AS stars,
         jsonb_agg(position) FILTER (WHERE marker = '#') AS crates,
         jsonb_agg(position) FILTER (WHERE marker = '=') AS barriers,
         jsonb_agg(position) FILTER (WHERE marker = 'O') AS cones,
         jsonb_agg(position) FILTER (WHERE marker = 'R') AS ramps
  FROM tiles
  GROUP BY seat
)
INSERT INTO public.question_bank (
  id, vault, stage, puzzle_type, public_payload, solution_payload, max_points, max_attempts
)
SELECT 'v1_robo_seat_' || lpad(v.seat::TEXT, 2, '0'), 1, 0, 'robo_ignite',
       jsonb_build_object(
         'title', 'Pit Circuit ' || lpad(v.seat::TEXT, 2, '0'),
         'subtitle', 'Collect both stars and reach the finish.',
         'cols', 6, 'rows', 6,
         'start', g.start, 'goal', g.goal, 'stars', g.stars,
         'crates', g.crates, 'barriers', g.barriers, 'cones', g.cones, 'ramps', g.ramps,
         'starter_program', jsonb_build_array('START', 'POWER_ON'),
         'optimal_blocks', 13,
         'guide_path', (
           SELECT jsonb_agg(jsonb_build_object('x', tile % 6, 'y', tile / 6) ORDER BY n)
           FROM unnest(v.guide) WITH ORDINALITY AS route(tile, n)
         )
       ),
       '{"requires_assembly": true}'::JSONB, 50, 3
FROM variants v
JOIN geometry g USING (seat);

CREATE OR REPLACE FUNCTION public.internal_assign_team_puzzles(
  p_team_id UUID,
  p_seed INT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_seat_no INT;
  v_slot RECORD;
  v_candidates TEXT[];
  v_pick_index INT;
  v_question_id TEXT;
  v_order INT := 0;
BEGIN
  SELECT seat_no INTO v_seat_no FROM public.teams WHERE id = p_team_id;

  DELETE FROM public.team_puzzles WHERE team_id = p_team_id;

  FOR v_slot IN
    SELECT DISTINCT vault, stage
    FROM public.question_bank
    ORDER BY vault ASC, stage ASC
  LOOP
    IF v_slot.vault = 1 AND v_slot.stage = 0 THEN
      -- Seat numbers are unique within a batch and the schema limits them to 1–20.
      v_question_id := 'v1_robo_seat_' || lpad(v_seat_no::TEXT, 2, '0');
    ELSE
      SELECT array_agg(id ORDER BY id)
      INTO v_candidates
      FROM public.question_bank
      WHERE vault = v_slot.vault AND stage = v_slot.stage;

      v_pick_index := 1 + (
        abs((p_seed * 31 + v_slot.vault * 97 + v_slot.stage * 193))
        % array_length(v_candidates, 1)
      );
      v_question_id := v_candidates[v_pick_index];
    END IF;

    IF v_question_id IS NOT NULL THEN
      INSERT INTO public.team_puzzles (
        team_id, question_id, vault, stage, order_index, status
      ) VALUES (
        p_team_id, v_question_id, v_slot.vault, v_slot.stage, v_order, 'OPEN'
      )
      ON CONFLICT (team_id, question_id) DO NOTHING;

      v_order := v_order + 1;
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.internal_assign_team_puzzles(UUID, INT) FROM PUBLIC, anon, authenticated;

-- Refresh pre-race assignments. Running and completed races keep the circuit
-- their players already saw. A reset will assign the seat-specific circuits.
UPDATE public.team_puzzles tp
SET question_id = 'v1_robo_seat_' || lpad(t.seat_no::TEXT, 2, '0')
FROM public.teams t
JOIN public.batches b ON b.id = t.batch_id
WHERE tp.team_id = t.id
  AND tp.vault = 1 AND tp.stage = 0 AND tp.status = 'OPEN'
  AND b.status IN ('DRAFT', 'LOBBY');

-- ============================================================================
-- 009_reconcile_legacy_vault_one_progress.sql
-- ============================================================================

-- Repair Game 2 for teams that answered the retired Binary Fuel Injector
-- before the question bank was upgraded to Gravity Rush. Keep the audit log
-- and score. A previous Binary award remains credit against Game 2.
WITH repairs AS (
  SELECT tp.id, tp.team_id,
         count(s.id) FILTER (WHERE jsonb_typeof(s.submitted_payload->'landings') = 'array') AS gravity_attempts
  FROM public.team_puzzles tp
  JOIN public.teams t ON t.id = tp.team_id
  JOIN public.question_bank qb ON qb.id = tp.question_id
  JOIN public.submissions s ON s.team_id = tp.team_id AND s.question_id = tp.question_id
  WHERE t.current_vault = 1 AND tp.vault = 1 AND tp.stage = 1
    AND qb.puzzle_type = 'gravity_rush'
  GROUP BY tp.id, tp.team_id
  HAVING bool_or(jsonb_typeof(s.submitted_payload->'landings') IS DISTINCT FROM 'array')
    AND NOT bool_or(s.is_correct AND coalesce(jsonb_typeof(s.submitted_payload->'landings') = 'array', false))
), reopened AS (
  UPDATE public.team_puzzles tp
  SET status = 'OPEN', attempts = r.gravity_attempts::INT, solved_at = NULL
  FROM repairs r
  WHERE tp.id = r.id
    AND (tp.status <> 'OPEN' OR tp.attempts <> r.gravity_attempts OR tp.solved_at IS NOT NULL)
  RETURNING tp.team_id, tp.stage
)
UPDATE public.teams t
SET current_stage = least(t.current_stage, r.stage)
FROM reopened r
WHERE t.id = r.team_id AND t.current_vault = 1;

-- ============================================================================
-- 010_mars_rover_crew.sql
-- ============================================================================

-- Vault 1 Game 3. Replay the exact 20 Hz controls rather than trusting a
-- reported score, position, sample count, or screenshot from the browser.
CREATE OR REPLACE FUNCTION public.internal_simulate_mars_rover(
  p_mission JSONB,
  p_run JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_pair JSONB;
  v_input INT;
  v_count INT;
  v_length INT := 0;
  v_tick INT := 0;
  v_last_input INT := 0;
  v_x DOUBLE PRECISION := -698;
  v_z DOUBLE PRECISION := 36;
  v_heading DOUBLE PRECISION := -.1;
  v_speed DOUBLE PRECISION := 0;
  v_battery DOUBLE PRECISION := 100;
  v_panel DOUBLE PRECISION := -.35;
  v_sun DOUBLE PRECISION := -.35;
  v_storm BOOLEAN;
  v_rough BOOLEAN;
  v_outpost BOOLEAN;
  v_alignment DOUBLE PRECISION;
  v_solar DOUBLE PRECISION;
  v_max_speed DOUBLE PRECISION;
  v_throttle INT;
  v_target DOUBLE PRECISION;
  v_accel DOUBLE PRECISION;
  v_next_x DOUBLE PRECISION;
  v_next_z DOUBLE PRECISION;
  v_sample INT := -1;
  v_candidate INT;
  v_sample_data JSONB;
  v_collected INT := 0;
  v_waypoints INT := 0;
  v_drill_ticks INT := 0;
  v_gauge INT;
  v_next_scan INT := 0;
  v_impact_until INT := 0;
  v_obstacles JSONB := (p_mission->'craters') || (p_mission->'rocks');
  v_storm_zone JSONB := p_mission->'storm';
  v_goal JSONB := p_mission->'goal';
BEGIN
  IF p_run IS NULL OR jsonb_typeof(p_run) <> 'array' THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Mission controls are missing.');
  END IF;
  IF jsonb_array_length(p_run) NOT BETWEEN 1 AND 6000 THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Invalid mission length.');
  END IF;

  FOR v_pair IN SELECT value FROM jsonb_array_elements(p_run) LOOP
    IF jsonb_typeof(v_pair) <> 'array' THEN
      RETURN jsonb_build_object('success', false, 'reason', 'Invalid mission controls.');
    END IF;
    IF jsonb_array_length(v_pair) <> 2
       OR jsonb_typeof(v_pair->0) <> 'number'
       OR jsonb_typeof(v_pair->1) <> 'number'
       OR (v_pair->>0) !~ '^[0-9]{1,3}$'
       OR (v_pair->>1) !~ '^[0-9]{1,4}$' THEN
      RETURN jsonb_build_object('success', false, 'reason', 'Invalid mission controls.');
    END IF;
    v_input := (v_pair->>0)::INT;
    v_count := (v_pair->>1)::INT;
    v_length := v_length + v_count;
    IF v_input > 511 OR v_count < 1 OR v_length >= 6000 THEN
      RETURN jsonb_build_object('success', false, 'reason', 'Invalid or expired rover run.');
    END IF;
  END LOOP;

  FOR v_pair IN SELECT value FROM jsonb_array_elements(p_run) LOOP
    v_input := (v_pair->>0)::INT;
    v_count := (v_pair->>1)::INT;
    FOR i IN 1..v_count LOOP
      v_tick := v_tick + 1;
      v_storm := (v_x - (v_storm_zone->>'x')::DOUBLE PRECISION)^2
               + (v_z - (v_storm_zone->>'z')::DOUBLE PRECISION)^2 <= (v_storm_zone->>'r')::DOUBLE PRECISION^2;
      v_rough := EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_mission->'rough') AS zone
        WHERE (v_x - (zone->>'x')::DOUBLE PRECISION)^2 + (v_z - (zone->>'z')::DOUBLE PRECISION)^2
           <= (zone->>'r')::DOUBLE PRECISION^2
      );
      v_max_speed := CASE WHEN v_rough THEN 18 WHEN v_storm THEN 24 ELSE 31 END;
      v_throttle := ((v_input & 1) <> 0)::INT - ((v_input & 2) <> 0)::INT;
      v_target := CASE WHEN (v_input & 256) <> 0 THEN 0
                       WHEN v_throttle < 0 THEN -.55 * v_max_speed ELSE v_throttle * v_max_speed END;
      v_accel := CASE WHEN (v_input & 256) <> 0 THEN 4 ELSE 1.7 END;
      v_speed := floor((v_speed + greatest(-v_accel, least(v_accel, v_target - v_speed))) * 10000 + .5) / 10000;
      v_heading := v_heading + (((v_input & 8) <> 0)::INT - ((v_input & 4) <> 0)::INT)
                   * (CASE WHEN v_rough THEN .073 ELSE .092 END) * (CASE WHEN v_speed < -1 THEN -1 ELSE 1 END);
      IF v_heading > pi() THEN v_heading := v_heading - 2 * pi();
      ELSIF v_heading < -pi() THEN v_heading := v_heading + 2 * pi(); END IF;
      v_heading := floor(v_heading * 10000 + .5) / 10000;

      v_next_x := greatest(-718, least(735, v_x + (cos(v_heading) * v_speed
                  + CASE WHEN v_storm AND abs(v_speed) > 1 THEN -1.35 ELSE 0 END) / 20));
      v_next_z := greatest(-85, least(85, v_z + (sin(v_heading) * v_speed
                  + CASE WHEN v_storm AND abs(v_speed) > 1 THEN 1.45 ELSE 0 END) / 20));
      IF EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_obstacles) AS obstacle
        WHERE (v_next_x - (obstacle->>'x')::DOUBLE PRECISION)^2
            + (v_next_z - (obstacle->>'z')::DOUBLE PRECISION)^2 <= (obstacle->>'r')::DOUBLE PRECISION^2
      ) THEN
        IF abs(v_speed) > 8 AND v_tick >= v_impact_until THEN
          v_battery := v_battery - 1.8;
          v_impact_until := v_tick + 14;
        END IF;
        v_speed := 0;
      ELSE
        v_x := floor(v_next_x * 10000 + .5) / 10000;
        v_z := floor(v_next_z * 10000 + .5) / 10000;
      END IF;

      v_sun := v_sun + .0016;
      IF v_sun > pi() THEN v_sun := v_sun - 2 * pi(); END IF;
      v_sun := floor(v_sun * 10000 + .5) / 10000;
      v_panel := v_panel + (((v_input & 32) <> 0)::INT - ((v_input & 16) <> 0)::INT) * .095;
      IF v_panel > pi() THEN v_panel := v_panel - 2 * pi();
      ELSIF v_panel < -pi() THEN v_panel := v_panel + 2 * pi(); END IF;
      v_panel := floor(v_panel * 10000 + .5) / 10000;
      v_alignment := abs(v_sun - v_panel);
      IF v_alignment > pi() THEN v_alignment := 2 * pi() - v_alignment; END IF;
      v_outpost := EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_mission->'outposts') AS zone
        WHERE (v_x - (zone->>'x')::DOUBLE PRECISION)^2 + (v_z - (zone->>'z')::DOUBLE PRECISION)^2
           <= (zone->>'r')::DOUBLE PRECISION^2
      );
      v_solar := CASE WHEN v_alignment <= .45 THEN
        (CASE WHEN v_outpost THEN 12 WHEN v_storm THEN 1.4 ELSE 4.2 END) * cos(v_alignment)
        ELSE 0 END;
      v_battery := v_battery + (v_solar - .38 - abs(v_speed) / 31 * (CASE WHEN v_rough THEN 3.3 ELSE 2.1 END)) / 20;

      IF (v_input & 64) <> 0 AND (v_last_input & 64) = 0 AND v_tick >= v_next_scan AND v_battery >= 3 THEN
        v_next_scan := v_tick + 120;
        v_battery := v_battery - 1.2;
      END IF;

      v_candidate := -1;
      IF abs(v_speed) <= 1.2 THEN
        SELECT (n - 1)::INT INTO v_candidate
        FROM jsonb_array_elements(p_mission->'samples') WITH ORDINALITY AS sample(site, n)
        WHERE (v_collected & (1 << (n - 1)::INT)) = 0
          AND (v_x - (site->>'x')::DOUBLE PRECISION)^2 + (v_z - (site->>'z')::DOUBLE PRECISION)^2 <= 169
        ORDER BY n LIMIT 1;
        v_candidate := coalesce(v_candidate, -1);
      END IF;
      IF v_candidate <> v_sample OR v_candidate = -1 THEN v_drill_ticks := 0; END IF;
      v_sample := v_candidate;
      IF v_sample >= 0 AND (v_input & 128) <> 0 THEN
        v_drill_ticks := v_drill_ticks + 1;
      ELSIF v_sample >= 0 AND v_drill_ticks > 0 THEN
        v_gauge := v_drill_ticks * 5 % 200;
        IF v_gauge > 100 THEN v_gauge := 200 - v_gauge; END IF;
        v_sample_data := p_mission->'samples'->v_sample;
        IF v_gauge BETWEEN (v_sample_data->>'low')::INT AND (v_sample_data->>'high')::INT THEN
          v_collected := v_collected | (1 << v_sample);
          v_sample := -1;
          v_battery := v_battery + 8;
        ELSE
          v_battery := v_battery - 1.5;
        END IF;
        v_drill_ticks := 0;
      END IF;

      SELECT v_waypoints | coalesce(bit_or(1 << (n - 1)::INT), 0) INTO v_waypoints
      FROM jsonb_array_elements(p_mission->'checkpoints') WITH ORDINALITY AS waypoint(site, n)
      WHERE (v_x - (site->>'x')::DOUBLE PRECISION)^2 + (v_z - (site->>'z')::DOUBLE PRECISION)^2 <= 100;

      v_last_input := v_input;
      v_battery := floor(greatest(0, least(100, v_battery)) * 10000 + .5) / 10000;
      IF v_battery <= 0 THEN
        RETURN jsonb_build_object('success', false, 'reason', 'Rover battery depleted.');
      END IF;
      IF v_collected = 7 AND (v_x - (v_goal->>'x')::DOUBLE PRECISION)^2
          + (v_z - (v_goal->>'z')::DOUBLE PRECISION)^2 <= (v_goal->>'r')::DOUBLE PRECISION^2 THEN
        IF v_tick <> v_length THEN
          RETURN jsonb_build_object('success', false, 'reason', 'Unexpected controls after arrival.');
        END IF;
        RETURN jsonb_build_object('success', true, 'cores', 3,
          'waypoints', length(replace(v_waypoints::BIT(4)::TEXT, '0', '')),
          'battery', v_battery, 'ticks', v_tick,
          'points', least(75, 55 + floor(v_battery / 10)::INT +
            length(replace(v_waypoints::BIT(4)::TEXT, '0', '')) * 2 + CASE WHEN v_tick <= 3600 THEN 2 ELSE 0 END));
      END IF;
    END LOOP;
  END LOOP;
  RETURN jsonb_build_object('success', false, 'reason', 'Deliver all three cores to the research station.');
END;
$$;

REVOKE ALL ON FUNCTION public.internal_simulate_mars_rover(JSONB, JSONB) FROM PUBLIC, anon, authenticated;

-- Preserve question IDs so existing seat assignments pick up the new game.
UPDATE public.question_bank
SET puzzle_type = 'mars_rover_crew', max_points = 75, max_attempts = 3,
    solution_payload = '{"mode":"rover_input_replay"}',
    public_payload = $mission$
{
  "route": [
    {
      "x": -700,
      "z": 36
    },
    {
      "x": -570,
      "z": 22
    },
    {
      "x": -450,
      "z": -14
    },
    {
      "x": -320,
      "z": -28
    },
    {
      "x": -190,
      "z": 10
    },
    {
      "x": -70,
      "z": 34
    },
    {
      "x": 60,
      "z": 14
    },
    {
      "x": 200,
      "z": -26
    },
    {
      "x": 330,
      "z": -12
    },
    {
      "x": 450,
      "z": 24
    },
    {
      "x": 560,
      "z": 8
    },
    {
      "x": 635,
      "z": -18
    },
    {
      "x": 715,
      "z": -4
    }
  ],
  "samples": [
    {
      "id": "S1",
      "name": "Olivine core",
      "x": -450,
      "z": -14,
      "low": 42,
      "high": 72
    },
    {
      "id": "S2",
      "name": "Ice-quartz vein",
      "x": -70,
      "z": 34,
      "low": 38,
      "high": 66
    },
    {
      "id": "S3",
      "name": "Bio-hematite",
      "x": 635,
      "z": -18,
      "low": 46,
      "high": 72
    }
  ],
  "checkpoints": [
    {
      "x": -570,
      "z": 22
    },
    {
      "x": -190,
      "z": 10
    },
    {
      "x": 330,
      "z": -12
    },
    {
      "x": 560,
      "z": 8
    }
  ],
  "outposts": [
    {
      "x": -180,
      "z": 14,
      "r": 16
    },
    {
      "x": 445,
      "z": 26,
      "r": 16
    }
  ],
  "craters": [
    {
      "x": -480,
      "z": 26,
      "r": 24
    },
    {
      "x": -360,
      "z": -64,
      "r": 26
    },
    {
      "x": -240,
      "z": -34,
      "r": 21
    },
    {
      "x": -110,
      "z": -18,
      "r": 22
    },
    {
      "x": 120,
      "z": 54,
      "r": 24
    },
    {
      "x": 260,
      "z": -68,
      "r": 24
    },
    {
      "x": 410,
      "z": -24,
      "r": 21
    },
    {
      "x": 590,
      "z": 44,
      "r": 24
    }
  ],
  "rocks": [
    {
      "x": -339,
      "z": -13,
      "r": 6
    },
    {
      "x": -303,
      "z": -36,
      "r": 6
    },
    {
      "x": -280,
      "z": -3,
      "r": 5
    },
    {
      "x": 113,
      "z": -13,
      "r": 6
    },
    {
      "x": 180,
      "z": -4,
      "r": 7
    },
    {
      "x": 237,
      "z": -34,
      "r": 5
    },
    {
      "x": 268,
      "z": -4,
      "r": 6
    },
    {
      "x": 316,
      "z": -28,
      "r": 5
    }
  ],
  "rough": [
    {
      "x": -330,
      "z": -22,
      "r": 46
    },
    {
      "x": 150,
      "z": -12,
      "r": 65
    },
    {
      "x": 520,
      "z": 14,
      "r": 42
    }
  ],
  "storm": {
    "x": 185,
    "z": -14,
    "r": 135
  },
  "goal": {
    "x": 715,
    "z": -4,
    "r": 14
  }
}
$mission$::JSONB || '{"title":"Mars Rover Crew","prompt":"Deliver three cores to the research station."}'::JSONB
WHERE vault = 1 AND stage = 2;

-- Install the new evaluator in the existing scoring transaction, preserving
-- action IDs, the official race clock, score credit and Vault 1 key logic.
DO $install$
DECLARE
  v_definition TEXT := pg_get_functiondef('public.rpc_submit_answer(uuid,uuid,text,jsonb)'::REGPROCEDURE);
  v_anchor TEXT := '    WHEN ''laser_maze'' THEN';
BEGIN
  IF strpos(v_definition, '''key_fragment''') = 0 OR strpos(v_definition, v_anchor) = 0 THEN
    RAISE EXCEPTION 'Apply Vault 1 key migration 007 before Mars Rover Crew.';
  END IF;
  IF strpos(v_definition, 'internal_simulate_mars_rover') = 0 THEN
    EXECUTE replace(v_definition, v_anchor, $branch$
    WHEN 'mars_rover_crew' THEN
      v_bot_res := public.internal_simulate_mars_rover(v_qb.public_payload, p_answer->'rover_run');
      v_extra := v_bot_res;
      IF COALESCE((v_bot_res->>'success')::BOOLEAN, FALSE) THEN
        v_is_correct := TRUE;
        v_earned_base := LEAST(v_qb.max_points, (v_bot_res->>'points')::INT);
        v_feedback := 'Mars Rover Crew cleared. Three cores delivered.';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := COALESCE(v_bot_res->>'reason', 'The rover run could not be verified.');
      END IF;

$branch$ || v_anchor);
  END IF;
END;
$install$;

-- If a team previously played the retired switchboard while still in Vault 1,
-- reopen Game 3. Keep historical points as credit and leave later vaults alone.
WITH repaired AS (
  UPDATE public.team_puzzles tp
  SET status = 'OPEN', attempts = 0, solved_at = NULL
  FROM public.teams t
  WHERE t.id = tp.team_id AND t.current_vault = 1 AND tp.vault = 1 AND tp.stage = 2
    AND (tp.status <> 'OPEN' OR tp.attempts <> 0)
    AND NOT EXISTS (
      SELECT 1 FROM public.submissions s
      WHERE s.team_id = tp.team_id AND s.question_id = tp.question_id AND s.submitted_payload ? 'rover_run'
    )
  RETURNING tp.team_id, tp.stage
)
UPDATE public.teams t
SET current_stage = least(t.current_stage, r.stage)
FROM repaired r
WHERE t.id = r.team_id AND t.current_vault = 1;

-- ============================================================================
-- 011_lunar_rover_multiplayer.sql
-- ============================================================================

-- Vault 1 Game 3 (Lunar Rover Crew): Multiplayer Lunar Sample Hunt
-- Upgrades the single-player Mars traverse into a 20-pad lunar sample hunt where
-- points scale directly with how many hidden cores a team extracts.

DROP FUNCTION IF EXISTS public.internal_simulate_mars_rover(JSONB, JSONB);

CREATE OR REPLACE FUNCTION public.internal_simulate_mars_rover(
  p_mission JSONB,
  p_run JSONB,
  p_seat_no INT DEFAULT 1,
  p_claimed_mask INT DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_pair JSONB;
  v_input INT;
  v_count INT;
  v_length INT := 0;
  v_tick INT := 0;
  v_last_input INT := 0;
  v_safe_seat INT := greatest(1, least(20, coalesce(p_seat_no, 1)));
  v_slot INT := ((v_safe_seat - 1) * 7) % 20;
  v_theta DOUBLE PRECISION := (v_slot::DOUBLE PRECISION / 20.0) * pi() * 2.0;
  v_x DOUBLE PRECISION := round(cos(v_theta) * 275.0);
  v_z DOUBLE PRECISION := round(sin(v_theta) * 275.0);
  v_heading DOUBLE PRECISION;
  v_speed DOUBLE PRECISION := 0;
  v_battery DOUBLE PRECISION := 100;
  v_panel DOUBLE PRECISION := -.35;
  v_sun DOUBLE PRECISION := -.35;
  v_storm BOOLEAN;
  v_rough BOOLEAN;
  v_outpost BOOLEAN;
  v_alignment DOUBLE PRECISION;
  v_solar DOUBLE PRECISION;
  v_max_speed DOUBLE PRECISION;
  v_throttle INT;
  v_target DOUBLE PRECISION;
  v_accel DOUBLE PRECISION;
  v_next_x DOUBLE PRECISION;
  v_next_z DOUBLE PRECISION;
  v_dist_center DOUBLE PRECISION;
  v_sample INT := -1;
  v_candidate INT;
  v_sample_data JSONB;
  v_collected INT := 0;
  v_claimed INT := greatest(0, coalesce(p_claimed_mask, 0));
  v_unavailable INT := 0;
  v_drill_ticks INT := 0;
  v_gauge INT;
  v_next_scan INT := 0;
  v_impact_until INT := 0;
  v_cores INT := 0;
  v_points INT := 0;
  v_obstacles JSONB := (p_mission->'craters') || (p_mission->'rocks');
  v_storm_zone JSONB := p_mission->'storm';
  v_goal JSONB := p_mission->'goal';
BEGIN
  v_heading := v_theta + pi();
  WHILE v_heading > pi() LOOP v_heading := v_heading - 2.0 * pi(); END LOOP;
  WHILE v_heading < -pi() LOOP v_heading := v_heading + 2.0 * pi(); END LOOP;

  IF p_run IS NULL OR jsonb_typeof(p_run) <> 'array' THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Mission controls are missing.');
  END IF;
  IF jsonb_array_length(p_run) NOT BETWEEN 1 AND 6000 THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Invalid mission length.');
  END IF;

  FOR v_pair IN SELECT value FROM jsonb_array_elements(p_run) LOOP
    IF jsonb_typeof(v_pair) <> 'array' THEN
      RETURN jsonb_build_object('success', false, 'reason', 'Invalid mission controls.');
    END IF;
    IF jsonb_array_length(v_pair) <> 2
       OR jsonb_typeof(v_pair->0) <> 'number'
       OR jsonb_typeof(v_pair->1) <> 'number'
       OR (v_pair->>0) !~ '^[0-9]{1,3}$'
       OR (v_pair->>1) !~ '^[0-9]{1,4}$' THEN
      RETURN jsonb_build_object('success', false, 'reason', 'Invalid mission controls.');
    END IF;
    v_input := (v_pair->>0)::INT;
    v_count := (v_pair->>1)::INT;
    v_length := v_length + v_count;
    IF v_input > 511 OR v_count < 1 OR v_length > 6000 THEN
      RETURN jsonb_build_object('success', false, 'reason', 'Invalid or expired rover run.');
    END IF;
  END LOOP;

  <<sim_loop>>
  FOR v_pair IN SELECT value FROM jsonb_array_elements(p_run) LOOP
    v_input := (v_pair->>0)::INT;
    v_count := (v_pair->>1)::INT;
    FOR i IN 1..v_count LOOP
      v_tick := v_tick + 1;
      IF v_tick >= 6000 THEN
        EXIT sim_loop;
      END IF;

      v_storm := (v_x - (v_storm_zone->>'x')::DOUBLE PRECISION)^2
               + (v_z - (v_storm_zone->>'z')::DOUBLE PRECISION)^2 <= (v_storm_zone->>'r')::DOUBLE PRECISION^2;
      v_rough := EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_mission->'rough') AS zone
        WHERE (v_x - (zone->>'x')::DOUBLE PRECISION)^2 + (v_z - (zone->>'z')::DOUBLE PRECISION)^2
           <= (zone->>'r')::DOUBLE PRECISION^2
      );

      v_max_speed := CASE WHEN v_rough THEN 22.0 ELSE 32.0 END;
      v_throttle := ((v_input & 1) <> 0)::INT - ((v_input & 2) <> 0)::INT;
      v_target := CASE WHEN (v_input & 256) <> 0 THEN 0.0
                       WHEN v_throttle < 0 THEN -.58 * v_max_speed ELSE v_throttle * v_max_speed END;
      v_accel := CASE WHEN (v_input & 256) <> 0 THEN 4.2 ELSE 1.9 END;
      v_speed := floor((v_speed + greatest(-v_accel, least(v_accel, v_target - v_speed))) * 10000 + .5) / 10000;

      v_heading := v_heading + (((v_input & 8) <> 0)::INT - ((v_input & 4) <> 0)::INT)
                   * (CASE WHEN v_rough THEN .08 ELSE .098 END) * (CASE WHEN v_speed < -1 THEN -1 ELSE 1 END);
      IF v_heading > pi() THEN v_heading := v_heading - 2.0 * pi();
      ELSIF v_heading < -pi() THEN v_heading := v_heading + 2.0 * pi(); END IF;
      v_heading := floor(v_heading * 10000 + .5) / 10000;

      v_next_x := v_x + (cos(v_heading) * v_speed) / 20.0;
      v_next_z := v_z + (sin(v_heading) * v_speed) / 20.0;
      v_dist_center := sqrt(v_next_x * v_next_x + v_next_z * v_next_z);
      IF v_dist_center > 335.0 THEN
        v_next_x := (v_next_x / v_dist_center) * 335.0;
        v_next_z := (v_next_z / v_dist_center) * 335.0;
      END IF;

      IF EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_obstacles) AS obstacle
        WHERE (v_next_x - (obstacle->>'x')::DOUBLE PRECISION)^2
            + (v_next_z - (obstacle->>'z')::DOUBLE PRECISION)^2 <= (obstacle->>'r')::DOUBLE PRECISION^2
      ) THEN
        IF abs(v_speed) > 8 AND v_tick >= v_impact_until THEN
          v_battery := v_battery - 1.5;
          v_impact_until := v_tick + 14;
        END IF;
        v_speed := 0;
      ELSE
        v_x := floor(v_next_x * 10000 + .5) / 10000;
        v_z := floor(v_next_z * 10000 + .5) / 10000;
      END IF;

      -- Sun drift & solar tracking
      v_sun := v_sun + .0014;
      IF v_sun > pi() THEN v_sun := v_sun - 2.0 * pi(); END IF;
      v_sun := floor(v_sun * 10000 + .5) / 10000;
      v_panel := v_panel + (((v_input & 32) <> 0)::INT - ((v_input & 16) <> 0)::INT) * .095;
      IF v_panel > pi() THEN v_panel := v_panel - 2.0 * pi();
      ELSIF v_panel < -pi() THEN v_panel := v_panel + 2.0 * pi(); END IF;
      v_panel := floor(v_panel * 10000 + .5) / 10000;
      v_alignment := abs(v_sun - v_panel);
      IF v_alignment > pi() THEN v_alignment := 2.0 * pi() - v_alignment; END IF;

      v_outpost := EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_mission->'outposts') AS zone
        WHERE (v_x - (zone->>'x')::DOUBLE PRECISION)^2 + (v_z - (zone->>'z')::DOUBLE PRECISION)^2
           <= (zone->>'r')::DOUBLE PRECISION^2
      ) OR (
        (v_x - (v_goal->>'x')::DOUBLE PRECISION)^2 + (v_z - (v_goal->>'z')::DOUBLE PRECISION)^2
           <= (v_goal->>'r')::DOUBLE PRECISION^2
      );
      v_solar := CASE WHEN v_alignment <= .45 THEN
        (CASE WHEN v_outpost THEN 13.0 WHEN v_storm THEN 1.2 ELSE 4.5 END) * cos(v_alignment)
        ELSE 0.0 END;
      v_battery := v_battery + (v_solar - .34 - (abs(v_speed) / 32.0) * (CASE WHEN v_rough THEN 2.9 ELSE 1.8 END)) / 20.0;

      -- LIDAR / Subsurface Pulse
      IF (v_input & 64) <> 0 AND (v_last_input & 64) = 0 AND v_tick >= v_next_scan AND v_battery >= 2.5 THEN
        v_next_scan := v_tick + 110;
        v_battery := v_battery - 1.0;
      END IF;

      -- Hidden Sample Drilling (parked within 14m, unclaimed)
      v_unavailable := v_collected | v_claimed;
      v_candidate := -1;
      IF abs(v_speed) <= 1.5 THEN
        SELECT (n - 1)::INT INTO v_candidate
        FROM jsonb_array_elements(p_mission->'samples') WITH ORDINALITY AS sample(site, n)
        WHERE (v_unavailable & (1 << (n - 1)::INT)) = 0
          AND (v_x - (site->>'x')::DOUBLE PRECISION)^2 + (v_z - (site->>'z')::DOUBLE PRECISION)^2 <= 196
        ORDER BY n LIMIT 1;
        v_candidate := coalesce(v_candidate, -1);
      END IF;

      IF v_candidate <> v_sample OR v_candidate = -1 THEN v_drill_ticks := 0; END IF;
      v_sample := v_candidate;
      IF v_sample >= 0 AND (v_input & 128) <> 0 THEN
        v_drill_ticks := v_drill_ticks + 1;
      ELSIF v_sample >= 0 AND v_drill_ticks > 0 THEN
        v_gauge := (v_drill_ticks * 5) % 200;
        IF v_gauge > 100 THEN v_gauge := 200 - v_gauge; END IF;
        v_sample_data := p_mission->'samples'->v_sample;
        IF v_gauge BETWEEN (v_sample_data->>'low')::INT AND (v_sample_data->>'high')::INT THEN
          v_collected := v_collected | (1 << v_sample);
          v_sample := -1;
          v_battery := v_battery + 6.0;
        ELSE
          v_battery := v_battery - 1.2;
        END IF;
        v_drill_ticks := 0;
      END IF;

      v_last_input := v_input;
      v_battery := floor(greatest(0, least(100, v_battery)) * 10000 + .5) / 10000;
      IF v_battery <= 0 THEN
        RETURN jsonb_build_object('success', false, 'reason', 'Rover battery depleted.');
      END IF;
    END LOOP;
  END LOOP sim_loop;

  v_cores := length(replace((v_collected & 1048575)::BIT(20)::TEXT, '0', ''));
  IF v_cores <= 0 THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Extract at least 1 lunar core before banking.');
  END IF;

  v_points := least(75, 10 + v_cores * 6 + floor(v_battery / 25.0)::INT);
  RETURN jsonb_build_object(
    'success', true,
    'cores', v_cores,
    'collected_mask', v_collected,
    'seat_no', v_safe_seat,
    'battery', v_battery,
    'ticks', v_tick,
    'points', v_points
  );
END;
$$;

UPDATE public.question_bank
SET public_payload = $mission$
{
  "samples": [
    { "id": "L01", "name": "Ilmenite Core", "mineral": "Titanium-Iron Oxide", "rarity": "Common", "x": -165, "z": -135, "low": 40, "high": 70 },
    { "id": "L02", "name": "Helium-3 Regolith", "mineral": "Solar Isotope", "rarity": "Ultra", "x": -95, "z": -195, "low": 44, "high": 70 },
    { "id": "L03", "name": "Anorthosite Shard", "mineral": "Highland Crust", "rarity": "Common", "x": 25, "z": -215, "low": 38, "high": 68 },
    { "id": "L04", "name": "KREEP Impact Glass", "mineral": "Rare Earth Melt", "rarity": "Rare", "x": 145, "z": -175, "low": 42, "high": 70 },
    { "id": "L05", "name": "Basalt Vesicle", "mineral": "Mare Lava Rock", "rarity": "Common", "x": 210, "z": -85, "low": 40, "high": 70 },
    { "id": "L06", "name": "Pyroxene Crystal", "mineral": "Silicate Vein", "rarity": "Common", "x": 225, "z": 35, "low": 38, "high": 68 },
    { "id": "L07", "name": "Olivine Mantle Core", "mineral": "Deep Regolith", "rarity": "Rare", "x": 175, "z": 145, "low": 42, "high": 70 },
    { "id": "L08", "name": "Helium-3 Pocket", "mineral": "Solar Isotope", "rarity": "Ultra", "x": 75, "z": 215, "low": 45, "high": 71 },
    { "id": "L09", "name": "Troctolite Node", "mineral": "Highland Mineral", "rarity": "Rare", "x": -55, "z": 220, "low": 40, "high": 68 },
    { "id": "L10", "name": "Regolith Breccia", "mineral": "Shocked Stone", "rarity": "Common", "x": -170, "z": 160, "low": 38, "high": 68 },
    { "id": "L11", "name": "Spinel Grain", "mineral": "Pink Aluminide", "rarity": "Rare", "x": -225, "z": 55, "low": 42, "high": 70 },
    { "id": "L12", "name": "Plagioclase Vein", "mineral": "Calcium Feldspar", "rarity": "Common", "x": -215, "z": -55, "low": 38, "high": 68 },
    { "id": "L13", "name": "Polar Water Ice", "mineral": "Shadow Crater Ice", "rarity": "Ultra", "x": -52, "z": -52, "low": 45, "high": 71 },
    { "id": "L14", "name": "Cryo Ice Core", "mineral": "Shadow Crater Ice", "rarity": "Ultra", "x": 58, "z": -48, "low": 44, "high": 70 },
    { "id": "L15", "name": "Shadow Sulfide", "mineral": "Basalt Deposit", "rarity": "Rare", "x": 64, "z": 54, "low": 42, "high": 70 },
    { "id": "L16", "name": "Frost Regolith", "mineral": "Subsurface Ice", "rarity": "Ultra", "x": -58, "z": 60, "low": 44, "high": 70 },
    { "id": "L17", "name": "Armalcolite Ore", "mineral": "Apollo Mineral", "rarity": "Rare", "x": -120, "z": 105, "low": 40, "high": 68 },
    { "id": "L18", "name": "Tranquillityite", "mineral": "Zircon Silicate", "rarity": "Rare", "x": 125, "z": 102, "low": 40, "high": 68 },
    { "id": "L19", "name": "Pyroclastic Bead", "mineral": "Volcanic Glass", "rarity": "Common", "x": 118, "z": -108, "low": 38, "high": 68 },
    { "id": "L20", "name": "Meteoritic Iron", "mineral": "Nickel-Iron Core", "rarity": "Rare", "x": -115, "z": -102, "low": 42, "high": 70 }
  ],
  "outposts": [
    { "x": -155, "z": 0, "r": 16 },
    { "x": 155, "z": 0, "r": 16 },
    { "x": 0, "z": -155, "r": 16 },
    { "x": 0, "z": 155, "r": 16 }
  ],
  "craters": [
    { "x": -195, "z": -100, "r": 20 },
    { "x": -135, "z": -165, "r": 22 },
    { "x": -35, "z": -190, "r": 19 },
    { "x": 95, "z": -185, "r": 21 },
    { "x": 190, "z": -130, "r": 22 },
    { "x": 200, "z": -20, "r": 18 },
    { "x": 195, "z": 95, "r": 21 },
    { "x": 120, "z": 180, "r": 20 },
    { "x": 10, "z": 195, "r": 19 },
    { "x": -110, "z": 185, "r": 22 },
    { "x": -195, "z": 105, "r": 20 },
    { "x": -195, "z": -5, "r": 18 },
    { "x": -85, "z": 0, "r": 16 },
    { "x": 85, "z": 0, "r": 16 }
  ],
  "rocks": [
    { "x": -125, "z": -65, "r": 5 },
    { "x": -75, "z": -125, "r": 6 },
    { "x": 0, "z": -98, "r": 5 },
    { "x": 82, "z": -120, "r": 6 },
    { "x": 132, "z": -58, "r": 5 },
    { "x": 135, "z": 52, "r": 6 },
    { "x": 78, "z": 128, "r": 5 },
    { "x": -15, "z": 108, "r": 6 },
    { "x": -82, "z": 132, "r": 5 },
    { "x": -132, "z": 58, "r": 6 },
    { "x": -28, "z": -74, "r": 5 },
    { "x": 35, "z": -70, "r": 5 },
    { "x": 38, "z": 72, "r": 5 },
    { "x": -34, "z": 76, "r": 5 },
    { "x": -150, "z": -185, "r": 6 },
    { "x": 160, "z": -145, "r": 6 },
    { "x": 155, "z": 165, "r": 6 },
    { "x": -148, "z": 182, "r": 6 }
  ],
  "rough": [
    { "x": -120, "z": -120, "r": 42 },
    { "x": 120, "z": -120, "r": 42 },
    { "x": 120, "z": 120, "r": 42 },
    { "x": -120, "z": 120, "r": 42 }
  ],
  "storm": { "x": 0, "z": 0, "r": 95 },
  "goal": { "x": 0, "z": 0, "r": 20 }
}
$mission$::JSONB || '{"title":"Lunar Rover Crew","prompt":"Drive from your perimeter pad, scan for hidden lunar samples, drill cores, and bank the largest haul before rivals claim them."}'::JSONB
WHERE vault = 1 AND stage = 2;

-- Upgrade the mars_rover_crew evaluator in rpc_submit_answer to pass seat_no + claimed_mask
DO $install$
DECLARE
  v_definition TEXT := pg_get_functiondef('public.rpc_submit_answer(uuid,uuid,text,jsonb)'::REGPROCEDURE);
  v_old_branch TEXT := $old$
    WHEN 'mars_rover_crew' THEN
      v_bot_res := public.internal_simulate_mars_rover(v_qb.public_payload, p_answer->'rover_run');
      v_extra := v_bot_res;
      IF COALESCE((v_bot_res->>'success')::BOOLEAN, FALSE) THEN
        v_is_correct := TRUE;
        v_earned_base := LEAST(v_qb.max_points, (v_bot_res->>'points')::INT);
        v_feedback := 'Mars Rover Crew cleared. Three cores delivered.';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := COALESCE(v_bot_res->>'reason', 'The rover run could not be verified.');
      END IF;
$old$;
  v_new_branch TEXT := $new$
    WHEN 'mars_rover_crew' THEN
      v_bot_res := public.internal_simulate_mars_rover(
        v_qb.public_payload,
        p_answer->'rover_run',
        v_team.seat_no,
        CASE WHEN COALESCE(p_answer->>'claimed_mask', '') ~ '^[0-9]{1,7}$' THEN (p_answer->>'claimed_mask')::INT ELSE 0 END
      );
      v_extra := v_bot_res;
      IF COALESCE((v_bot_res->>'success')::BOOLEAN, FALSE) THEN
        v_is_correct := TRUE;
        v_earned_base := LEAST(v_qb.max_points, (v_bot_res->>'points')::INT);
        v_feedback := 'Lunar Rover Crew cleared. ' || COALESCE(v_bot_res->>'cores', '1') || ' lunar cores banked.';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := COALESCE(v_bot_res->>'reason', 'The rover run could not be verified.');
      END IF;
$new$;
  v_anchor TEXT := '    WHEN ''laser_maze'' THEN';
BEGIN
  IF strpos(v_definition, '''key_fragment''') = 0 OR strpos(v_definition, v_anchor) = 0 THEN
    RAISE EXCEPTION 'Apply Vault 1 key migration 007 before Lunar Rover Crew.';
  END IF;

  IF strpos(v_definition, 'v_team.seat_no') > 0 AND strpos(v_definition, 'Lunar Rover Crew cleared.') > 0 THEN
    -- Already upgraded
    NULL;
  ELSIF strpos(v_definition, v_old_branch) > 0 THEN
    EXECUTE replace(v_definition, v_old_branch, v_new_branch);
  ELSIF strpos(v_definition, 'internal_simulate_mars_rover') = 0 THEN
    EXECUTE replace(v_definition, v_anchor, v_new_branch || E'\n' || v_anchor);
  ELSE
    RAISE EXCEPTION 'Could not locate expected mars_rover_crew branch in rpc_submit_answer.';
  END IF;
END;
$install$;

-- ============================================================================
-- 012_easy_lapdoku.sql
-- ============================================================================

-- Vault 1, Game 4. Keep the existing assignments, point budget and DRIVE key gate.
-- Every variant contains three uniquely solvable region grids, encoded row by row.
UPDATE public.question_bank q
SET puzzle_type = 'lapdoku',
    public_payload = jsonb_build_object('title', 'LapDoku', 'boards', v.boards),
    solution_payload = jsonb_build_object('laptops', v.laptops)
FROM (VALUES
('v1_s3_mat_01', '0011102111221443334433444/000222002221022221022331044441445541/0000000100000000200005555003645556666555666666666', '13024/052413/4026135'),
('v1_s3_mat_02', '2011120111211142133411134/200013222213222213222333243333445533/6620011662011162221116233411655644166564616666661', '13024/240513/4613520'),
('v1_s3_mat_03', '0001102011220332233422444/000223115253555253555553445555555555/1111002111110211111121141322114112255411125446112', '13024/203514/5164203'),
('v1_s3_mat_04', '0012211122312223334233444/300002315522315522355524555554555555/0000003001102355542235554423554466655566666666666', '02413/314052/0246315'),
('v1_s3_mat_05', '1000011000222034400344033/110000111222122222222233422223455222/0000000002011100211113024111304411133311553366666', '30241/413502/1520364'),
('v1_s3_mat_06', '1100211022111223222234422/011111211111222211335111355544555555/1110000111000015222201555553155544455554665555666', '31402/053142/3026415'),
('v1_s3_mat_07', '4440024100241104433044433/444004144424444424443444444444554444/2200444220011422243442224344222444455444446664444', '42031/304251/3514602'),
('v1_s3_mat_08', '0000001110220002403344033/110000111000112000142030144435114455/0033344223311424433445443444554444455554445555644', '42031/302415/1503624')
) AS v(id, boards, laptops)
WHERE q.vault = 1 AND q.stage = 3 AND q.id = v.id;

-- Install the board comparison inside the existing atomic scoring transaction.
DO $install$
DECLARE
  definition text := pg_get_functiondef('public.rpc_submit_answer(uuid,uuid,text,jsonb)'::regprocedure);
  anchor text := '    WHEN ''laser_maze'' THEN';
BEGIN
  IF strpos(definition, 'WHEN ''lapdoku'' THEN') = 0 THEN
    IF strpos(definition, anchor) = 0 THEN
      RAISE EXCEPTION 'Cannot locate the puzzle evaluator for LapDoku';
    END IF;
    EXECUTE replace(definition, anchor, $branch$
    WHEN 'lapdoku' THEN
      IF p_answer->>'laptops' = v_qb.solution_payload->>'laptops' THEN
        v_is_correct := TRUE;
        v_earned_base := v_qb.max_points;
        v_feedback := 'LapDoku cleared!';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := 'The laptop placements did not match the assigned grids.';
      END IF;

$branch$ || anchor);
  END IF;
END;
$install$;

-- Reopen the retired fourth game for teams still in Vault 1, retaining prior
-- point credit so completing LapDoku cannot award the same base points twice.
WITH repaired AS (
  UPDATE public.team_puzzles tp SET status = 'OPEN', attempts = 0, solved_at = NULL
  FROM public.teams t
  WHERE t.id = tp.team_id AND t.current_vault = 1 AND tp.vault = 1 AND tp.stage = 3
    AND (tp.status <> 'OPEN' OR tp.attempts > 0)
    AND NOT EXISTS (
      SELECT 1 FROM public.submissions s
      WHERE s.team_id = t.id AND s.question_id = tp.question_id AND s.submitted_payload ? 'laptops'
    )
  RETURNING tp.team_id
)
UPDATE public.teams t SET current_stage = least(t.current_stage, 3)
FROM repaired WHERE repaired.team_id = t.id;

-- ============================================================================
-- 013_triple_threat_stage.sql
-- ============================================================================

-- Vault 1 Game 5 (Triple Threat): Replaces Stage 4 warm-up routing with
-- Code Heist: Triple Threat (Memory Matrix, Phrase Hunter, Word Ninja) and
-- authoritative PostgreSQL verification.

CREATE OR REPLACE FUNCTION public.internal_simulate_triple_threat(
  p_mission JSONB,
  p_solution JSONB,
  p_run JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_round_lives JSONB := COALESCE(p_run->'l1_round_lives', '[]'::JSONB);
  v_l2_answers JSONB := COALESCE(p_run->'l2_answers', '[]'::JSONB);
  v_l3_events JSONB := COALESCE(p_run->'l3_events', '[]'::JSONB);
  v_prev_life INT := 3;
  v_cur_life INT;
  v_i INT;
  v_l1_score INT := 0;
  v_l2_score INT := 0;
  v_l2_solved INT := 0;
  v_l3_score INT := 0;
  v_ans JSONB;
  v_rid TEXT;
  v_seen_ids TEXT[] := ARRAY[]::TEXT[];
  v_norm TEXT;
  v_left DOUBLE PRECISION;
  v_hint BOOLEAN;
  v_rebus_map JSONB := COALESCE(p_solution->'rebus_answers', '{}'::JSONB);
  v_allowed_ids JSONB := COALESCE(p_mission->'rebus_ids', '[]'::JSONB);
  v_word_pool CONSTANT TEXT[] := ARRAY[
    'TURBO','NITRO','CODING','MATRIX','ROCKET','GALAXY','PIXEL','NINJA',
    'THUNDER','DRAGON','CIRCUIT','PLANET','ENERGY','SIGNAL','VECTOR',
    'QUANTUM','FUTURE','LAUNCH','ORBIT','SPARK','LASER','ATOM',
    'HEIST','PYTHON','KERNEL','BINARY','SPRINT','SERVER','CIPHER','DRIFT'
  ];
  v_ev JSONB;
  v_ev_type TEXT;
  v_word TEXT;
  v_is_bonus BOOLEAN;
  v_spd INT;
  v_combo INT := 0;
  v_slashed INT := 0;
  v_drops INT := 0;
  v_bonus_count INT := 0;
  v_max_combo INT := 0;
  v_mult NUMERIC;
  v_raw_total INT;
  v_points INT;
BEGIN
  IF p_run IS NULL OR jsonb_typeof(p_run) <> 'object' THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Triple Threat telemetry payload is missing.');
  END IF;

  -- 1. Validate Memory Matrix (5 rounds cleared, non-increasing lives in 1..3)
  IF jsonb_typeof(v_round_lives) <> 'array' OR jsonb_array_length(v_round_lives) <> 5 THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Complete all 5 Memory Matrix rounds before banking.');
  END IF;

  FOR v_i IN 0..4 LOOP
    IF jsonb_typeof(v_round_lives->v_i) <> 'number' THEN
      RETURN jsonb_build_object('success', false, 'reason', 'Invalid Memory Matrix telemetry.');
    END IF;
    v_cur_life := (v_round_lives->>v_i)::INT;
    IF v_cur_life < 1 OR v_cur_life > v_prev_life THEN
      RETURN jsonb_build_object('success', false, 'reason', 'Memory Matrix life sequence out of bounds.');
    END IF;
    v_prev_life := v_cur_life;
    v_l1_score := v_l1_score + (v_i + 3) * 100 + CASE WHEN v_cur_life = 3 THEN 50 ELSE 0 END;
  END LOOP;

  -- 2. Verify Phrase Hunter Rebus Decodes
  IF jsonb_typeof(v_l2_answers) <> 'array' OR jsonb_array_length(v_l2_answers) > 10 THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Invalid Phrase Hunter telemetry.');
  END IF;

  FOR v_ans IN SELECT value FROM jsonb_array_elements(v_l2_answers) LOOP
    v_rid := COALESCE(v_ans->>'id', '');
    IF v_rid = '' OR v_rid = ANY(v_seen_ids) THEN
      CONTINUE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_allowed_ids) a WHERE a = v_rid) THEN
      CONTINUE;
    END IF;
    v_seen_ids := array_append(v_seen_ids, v_rid);

    v_norm := trim(regexp_replace(regexp_replace(lower(COALESCE(v_ans->>'answer', '')), '[^a-z ]', '', 'g'), '\s+', ' ', 'g'));
    IF v_norm <> '' AND EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(COALESCE(v_rebus_map->v_rid, '[]'::JSONB)) ok
      WHERE trim(regexp_replace(regexp_replace(lower(ok), '[^a-z ]', '', 'g'), '\s+', ' ', 'g')) = v_norm
    ) THEN
      v_left := greatest(0.0, least(30.0, COALESCE((v_ans->>'time_left')::DOUBLE PRECISION, 0.0)));
      v_hint := COALESCE((v_ans->>'hint_used')::BOOLEAN, false);
      v_l2_score := v_l2_score + greatest(60, 100 + ceil(v_left)::INT * 5 - CASE WHEN v_hint THEN 40 ELSE 0 END);
      v_l2_solved := v_l2_solved + 1;
    END IF;
  END LOOP;

  -- 3. Verify Word Ninja Combat Telemetry
  IF jsonb_typeof(v_l3_events) <> 'array' OR jsonb_array_length(v_l3_events) > 75 THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Word Ninja telemetry exceeded sprint cap.');
  END IF;

  FOR v_ev IN SELECT value FROM jsonb_array_elements(v_l3_events) LOOP
    v_ev_type := COALESCE(v_ev->>'t', '');
    IF v_ev_type = 'drop' THEN
      v_drops := v_drops + 1;
      IF v_drops > 5 THEN
        RETURN jsonb_build_object('success', false, 'reason', 'Invalid drop count in Word Ninja telemetry.');
      END IF;
      v_combo := 0;
      v_l3_score := greatest(0, v_l3_score - 50);
    ELSIF v_ev_type = 'slash' THEN
      v_word := upper(trim(COALESCE(v_ev->>'word', '')));
      IF NOT (v_word = ANY(v_word_pool)) THEN
        RETURN jsonb_build_object('success', false, 'reason', 'Unknown target word in telemetry.');
      END IF;
      v_slashed := v_slashed + 1;
      v_combo := v_combo + 1;
      IF v_combo > v_max_combo THEN
        v_max_combo := v_combo;
      END IF;
      v_is_bonus := COALESCE((v_ev->>'bonus')::BOOLEAN, false);
      IF v_is_bonus THEN
        v_bonus_count := v_bonus_count + 1;
        IF v_bonus_count > floor((v_slashed + v_drops + 6) / 7)::INT THEN
          RETURN jsonb_build_object('success', false, 'reason', 'Unexpected Apex target cadence.');
        END IF;
      END IF;
      v_mult := CASE WHEN v_combo >= 8 THEN 1.5 WHEN v_combo >= 4 THEN 1.25 ELSE 1.0 END;
      v_spd := greatest(0, least(100, round(COALESCE((v_ev->>'speed_pts')::NUMERIC, 0))::INT));
      v_l3_score := v_l3_score + round((100 + v_spd) * (CASE WHEN v_is_bonus THEN 1.5 ELSE 1.0 END) * v_mult)::INT;
    END IF;
  END LOOP;

  v_raw_total := v_l1_score + v_l2_score + v_l3_score;
  v_points := least(75, greatest(15, 15 + floor((v_raw_total::NUMERIC / 5200.0) * 60.0)::INT));

  RETURN jsonb_build_object(
    'success', true,
    'l1_score', v_l1_score,
    'l2_score', v_l2_score,
    'l2_solved', v_l2_solved,
    'l3_score', v_l3_score,
    'l3_slashed', v_slashed,
    'l3_drops', v_drops,
    'l3_max_combo', v_max_combo,
    'raw_total', v_raw_total,
    'points', v_points
  );
END;
$$;

REVOKE ALL ON FUNCTION public.internal_simulate_triple_threat(JSONB, JSONB, JSONB) FROM PUBLIC, anon, authenticated;

-- Upgrade Vault 1 Stage 4 (8 neighboring-PC variants) to Triple Threat
UPDATE public.question_bank
SET puzzle_type = 'triple_threat',
    max_points = 75,
    max_attempts = 3,
    public_payload = jsonb_build_object(
      'title', 'Triple Threat',
      'prompt', 'Clear Memory Matrix, Phrase Hunter, and Word Ninja to forge Fragment 5.',
      'rebus_ids', CASE right(id, 2)
        WHEN '01' THEN '["rb_box","rb_moon","rb_stand","rb_mind","rb_read"]'::JSONB
        WHEN '02' THEN '["rb_moon","rb_stand","rb_heels","rb_mind","rb_box"]'::JSONB
        WHEN '03' THEN '["rb_stand","rb_read","rb_box","rb_split","rb_moon"]'::JSONB
        WHEN '04' THEN '["rb_mind","rb_box","rb_cycle","rb_stand","rb_read"]'::JSONB
        WHEN '05' THEN '["rb_read","rb_heels","rb_moon","rb_box","rb_mind"]'::JSONB
        WHEN '06' THEN '["rb_heels","rb_split","rb_stand","rb_read","rb_box"]'::JSONB
        WHEN '07' THEN '["rb_split","rb_cycle","rb_mind","rb_moon","rb_read"]'::JSONB
        ELSE '["rb_cycle","rb_box","rb_heels","rb_stand","rb_moon"]'::JSONB
      END
    ),
    solution_payload = $sol$
{
  "rebus_answers": {
    "rb_box": ["think outside the box", "thinking outside the box"],
    "rb_moon": ["once in a blue moon"],
    "rb_stand": ["i understand", "understand"],
    "rb_mind": ["mind over matter"],
    "rb_read": ["reading between the lines", "reading between lines"],
    "rb_heels": ["head over heels"],
    "rb_split": ["banana split"],
    "rb_cycle": ["tricycle", "tri cycle"]
  }
}
$sol$::JSONB
WHERE vault = 1 AND stage = 4;

-- Install triple_threat branch inside rpc_submit_answer cleanly
DO $install$
DECLARE
  v_definition TEXT := pg_get_functiondef('public.rpc_submit_answer(uuid,uuid,text,jsonb)'::REGPROCEDURE);
  v_anchor TEXT := '    WHEN ''laser_maze'' THEN';
  v_branch TEXT := $branch$
    WHEN 'triple_threat' THEN
      v_bot_res := public.internal_simulate_triple_threat(v_qb.public_payload, v_qb.solution_payload, p_answer->'triple_run');
      v_extra := v_bot_res;
      IF COALESCE((v_bot_res->>'success')::BOOLEAN, FALSE) THEN
        v_is_correct := TRUE;
        v_earned_base := LEAST(v_qb.max_points, (v_bot_res->>'points')::INT);
        v_feedback := 'Triple Threat cleared. Telemetry verified (' || COALESCE(v_bot_res->>'raw_total', '0') || ' raw).';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := COALESCE(v_bot_res->>'reason', 'Triple Threat telemetry could not be verified.');
      END IF;

$branch$;
BEGIN
  IF strpos(v_definition, '''key_fragment''') = 0 OR strpos(v_definition, v_anchor) = 0 THEN
    RAISE EXCEPTION 'Apply Vault 1 key migration 007 before Triple Threat.';
  END IF;
  IF strpos(v_definition, 'internal_simulate_triple_threat') = 0 THEN
    EXECUTE replace(v_definition, v_anchor, v_branch || v_anchor);
  END IF;
END;
$install$;

-- Reconcile stage 4 for any in-progress Vault 1 teams that still hold the retired warm-up route
WITH repaired AS (
  UPDATE public.team_puzzles tp
  SET status = 'OPEN', attempts = 0, solved_at = NULL
  FROM public.teams t
  WHERE t.id = tp.team_id AND t.current_vault = 1 AND tp.vault = 1 AND tp.stage = 4
    AND (tp.status <> 'OPEN' OR tp.attempts <> 0)
    AND NOT EXISTS (
      SELECT 1 FROM public.submissions s
      WHERE s.team_id = tp.team_id AND s.question_id = tp.question_id AND s.submitted_payload ? 'triple_run'
    )
  RETURNING tp.team_id, tp.stage
)
UPDATE public.teams t
SET current_stage = least(t.current_stage, r.stage)
FROM repaired r
WHERE t.id = r.team_id AND t.current_vault = 1;

-- ============================================================================
-- 014_slop_shift_stage.sql
-- ============================================================================

-- Vault 2 Game 1 (Medium First Game): Slop Shift Co-Op Factory Hauling
-- Replaces Vault 2 Stage 0 (v2_s0_pro_01..08) with Slop Shift (7:00 shift timer)
-- and installs authoritative server-side scoring inside rpc_submit_answer.

CREATE OR REPLACE FUNCTION public.internal_simulate_slop_shift(
  p_run JSONB,
  p_max_points INT DEFAULT 75
)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_delivered BOOLEAN;
  v_payload_pct INT;
  v_time_left INT;
  v_samples INT;
  v_raw_score INT;
  v_points INT;
BEGIN
  IF p_run IS NULL OR jsonb_typeof(p_run) <> 'object' THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Slop Shift telemetry payload is missing.');
  END IF;

  v_delivered := COALESCE((p_run->>'delivered')::BOOLEAN, FALSE);
  IF NOT v_delivered THEN
    RETURN jsonb_build_object('success', false, 'reason', 'The vat did not reach shipping before the shift whistle.');
  END IF;

  v_payload_pct := greatest(1, least(100, COALESCE((p_run->>'payload_pct')::INT, 1)));
  v_time_left := greatest(0, least(420, COALESCE((p_run->>'time_left_sec')::INT, 0)));
  v_samples := greatest(0, least(3, COALESCE((p_run->>'samples')::INT, 0)));

  v_raw_score := 1000
    + round((v_payload_pct::NUMERIC / 100.0) * 500.0)::INT
    + round((v_time_left::NUMERIC / 420.0) * 500.0)::INT
    + v_samples * 250;

  v_points := least(
    greatest(1, COALESCE(p_max_points, 75)),
    greatest(35, 35 + floor((v_raw_score::NUMERIC / 2350.0) * greatest(1, COALESCE(p_max_points, 75) - 35))::INT)
  );

  RETURN jsonb_build_object(
    'success', true,
    'payload_pct', v_payload_pct,
    'time_left_sec', v_time_left,
    'samples', v_samples,
    'raw_score', v_raw_score,
    'points', v_points
  );
END;
$$;

REVOKE ALL ON FUNCTION public.internal_simulate_slop_shift(JSONB, INT) FROM PUBLIC, anon, authenticated;

-- Upgrade Vault 2 Stage 0 (Medium First Game) to Slop Shift
UPDATE public.question_bank
SET puzzle_type = 'slop_shift',
    max_points = 75,
    max_attempts = 2,
    public_payload = jsonb_build_object(
      'title', 'Slop Shift',
      'prompt', 'Carry the unstable slop vat across the factory together within 7:00.'
    ),
    solution_payload = '{"shift_seconds":420}'::JSONB
WHERE vault = 2 AND stage = 0;

-- Install slop_shift branch inside rpc_submit_answer cleanly
DO $install$
DECLARE
  v_definition TEXT := pg_get_functiondef('public.rpc_submit_answer(uuid,uuid,text,jsonb)'::REGPROCEDURE);
  v_anchor TEXT := '    WHEN ''laser_maze'' THEN';
  v_branch TEXT := $branch$
    WHEN 'slop_shift' THEN
      v_bot_res := public.internal_simulate_slop_shift(p_answer->'slop_run', v_qb.max_points);
      v_extra := v_bot_res;
      IF COALESCE((v_bot_res->>'success')::BOOLEAN, FALSE) THEN
        v_is_correct := TRUE;
        v_earned_base := LEAST(v_qb.max_points, (v_bot_res->>'points')::INT);
        v_feedback := 'Slop Shift delivery confirmed (' || COALESCE(v_bot_res->>'payload_pct', '100') || '% payload).';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := COALESCE(v_bot_res->>'reason', 'Slop Shift delivery could not be verified.');
      END IF;

$branch$;
BEGIN
  IF strpos(v_definition, v_anchor) = 0 THEN
    RAISE EXCEPTION 'Cannot locate anchor branch inside rpc_submit_answer.';
  END IF;
  IF strpos(v_definition, 'internal_simulate_slop_shift') = 0 THEN
    EXECUTE replace(v_definition, v_anchor, v_branch || v_anchor);
  END IF;
END;
$install$;

-- Reopen Vault 2 Stage 0 for any in-progress Vault 2 teams that haven't played Slop Shift yet
WITH repaired AS (
  UPDATE public.team_puzzles tp
  SET status = 'OPEN', attempts = 0, solved_at = NULL
  FROM public.teams t
  WHERE t.id = tp.team_id AND t.current_vault = 2 AND tp.vault = 2 AND tp.stage = 0
    AND (tp.status <> 'OPEN' OR tp.attempts <> 0)
    AND NOT EXISTS (
      SELECT 1 FROM public.submissions s
      WHERE s.team_id = tp.team_id AND s.question_id = tp.question_id AND s.submitted_payload ? 'slop_run'
    )
  RETURNING tp.team_id
)
UPDATE public.teams t
SET current_stage = least(t.current_stage, 0)
FROM repaired r
WHERE t.id = r.team_id AND t.current_vault = 2;

-- ============================================================================
-- 015_apex_formula_stage.sql
-- ============================================================================

-- Vault 2 Game 2 (Medium Second Game): Apex Formula Co-Op Combat GP
-- Replaces Vault 2 Stage 1 (v2_s1_rel_01..08) with Apex Formula GP (7:00 limit)
-- and installs authoritative server-side scoring inside rpc_submit_answer.

CREATE OR REPLACE FUNCTION public.internal_simulate_apex_formula(
  p_run JSONB,
  p_max_points INT DEFAULT 75
)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_finished BOOLEAN;
  v_rank INT;
  v_race_time INT;
  v_kos INT;
  v_deflects INT;
  v_pos_pts INT;
  v_combat_pts INT;
  v_points INT;
BEGIN
  IF p_run IS NULL OR jsonb_typeof(p_run) <> 'object' THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Apex Formula telemetry payload is missing.');
  END IF;

  v_finished := COALESCE((p_run->>'finished')::BOOLEAN, FALSE);
  IF NOT v_finished THEN
    RETURN jsonb_build_object('success', false, 'reason', 'The 4-lap Grand Prix was not completed before the 7:00 timer expired.');
  END IF;

  v_rank := greatest(1, least(6, COALESCE((p_run->>'rank')::INT, 6)));
  v_race_time := greatest(40, least(420, COALESCE((p_run->>'race_time_sec')::INT, 420)));
  v_kos := greatest(0, least(40, COALESCE((p_run->>'kos')::INT, 0)));
  v_deflects := greatest(0, least(40, COALESCE((p_run->>'deflects')::INT, 0)));

  v_pos_pts := CASE v_rank
    WHEN 1 THEN 45
    WHEN 2 THEN 38
    WHEN 3 THEN 32
    WHEN 4 THEN 26
    WHEN 5 THEN 20
    ELSE 15
  END;

  v_combat_pts := least(30, v_kos * 5 + v_deflects * 3 + CASE WHEN v_race_time <= 210 THEN 6 ELSE 0 END);
  v_points := least(greatest(1, COALESCE(p_max_points, 75)), greatest(35, v_pos_pts + v_combat_pts));

  RETURN jsonb_build_object(
    'success', true,
    'rank', v_rank,
    'race_time_sec', v_race_time,
    'kos', v_kos,
    'deflects', v_deflects,
    'points', v_points
  );
END;
$$;

REVOKE ALL ON FUNCTION public.internal_simulate_apex_formula(JSONB, INT) FROM PUBLIC, anon, authenticated;

-- Upgrade Vault 2 Stage 1 (Medium Second Game) to Apex Formula GP
UPDATE public.question_bank
SET puzzle_type = 'apex_formula',
    max_points = 75,
    max_attempts = 2,
    public_payload = jsonb_build_object(
      'title', 'Apex Formula GP',
      'prompt', 'Complete the 4-lap co-op combat Grand Prix within 7:00.'
    ),
    solution_payload = '{"shift_seconds":420,"laps":4}'::JSONB
WHERE vault = 2 AND stage = 1;

-- Install apex_formula branch inside rpc_submit_answer cleanly
DO $install$
DECLARE
  v_definition TEXT := pg_get_functiondef('public.rpc_submit_answer(uuid,uuid,text,jsonb)'::REGPROCEDURE);
  v_anchor TEXT := '    WHEN ''laser_maze'' THEN';
  v_branch TEXT := $branch$
    WHEN 'apex_formula' THEN
      v_bot_res := public.internal_simulate_apex_formula(p_answer->'apex_run', v_qb.max_points);
      v_extra := v_bot_res;
      IF COALESCE((v_bot_res->>'success')::BOOLEAN, FALSE) THEN
        v_is_correct := TRUE;
        v_earned_base := LEAST(v_qb.max_points, (v_bot_res->>'points')::INT);
        v_feedback := 'Apex Formula GP cleared! P' || COALESCE(v_bot_res->>'rank', '1') || ' finish.';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := COALESCE(v_bot_res->>'reason', 'Apex Formula GP could not be verified.');
      END IF;

$branch$;
BEGIN
  IF strpos(v_definition, v_anchor) = 0 THEN
    RAISE EXCEPTION 'Cannot locate anchor branch inside rpc_submit_answer.';
  END IF;
  IF strpos(v_definition, 'internal_simulate_apex_formula') = 0 THEN
    EXECUTE replace(v_definition, v_anchor, v_branch || v_anchor);
  END IF;
END;
$install$;

-- Reopen Vault 2 Stage 1 for any in-progress Vault 2 teams that haven't played Apex Formula yet
WITH repaired AS (
  UPDATE public.team_puzzles tp
  SET status = 'OPEN', attempts = 0, solved_at = NULL
  FROM public.teams t
  WHERE t.id = tp.team_id AND t.current_vault = 2 AND tp.vault = 2 AND tp.stage = 1
    AND (tp.status <> 'OPEN' OR tp.attempts <> 0)
    AND NOT EXISTS (
      SELECT 1 FROM public.submissions s
      WHERE s.team_id = tp.team_id AND s.question_id = tp.question_id AND s.submitted_payload ? 'apex_run'
    )
  RETURNING tp.team_id
)
UPDATE public.teams t
SET current_stage = least(t.current_stage, 1)
FROM repaired r
WHERE t.id = r.team_id AND t.current_vault = 2;

-- ============================================================================
-- 016_bomb_pass_stage.sql
-- ============================================================================

-- Vault 2 Game 3 (Medium Third Game): Bomb Pass Multiplayer Challenge Arena
-- Replaces Vault 2 Stage 2 (v2_s2_bot1_01..08) with Bomb Pass (7:00 stage window)
-- and installs authoritative server-side scoring inside rpc_submit_answer.

CREATE OR REPLACE FUNCTION public.internal_simulate_bomb_pass(
  p_run JSONB,
  p_max_points INT DEFAULT 75
)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_completed BOOLEAN;
  v_solved INT;
  v_passes INT;
  v_survived INT;
  v_lives INT;
  v_won BOOLEAN;
  v_points INT;
BEGIN
  IF p_run IS NULL OR jsonb_typeof(p_run) <> 'object' THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Bomb Pass telemetry payload is missing.');
  END IF;

  v_completed := COALESCE((p_run->>'completed')::BOOLEAN, FALSE);
  IF NOT v_completed THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Complete the Bomb Pass match before banking.');
  END IF;

  v_solved := greatest(0, least(40, COALESCE((p_run->>'challenges_solved')::INT, 0)));
  v_passes := greatest(0, least(40, COALESCE((p_run->>'passes_completed')::INT, 0)));
  v_survived := greatest(0, least(10, COALESCE((p_run->>'rounds_survived')::INT, 0)));
  v_lives := greatest(0, least(3, COALESCE((p_run->>'lives_remaining')::INT, 0)));
  v_won := COALESCE((p_run->>'won_match')::BOOLEAN, FALSE);

  v_points := least(
    greatest(1, COALESCE(p_max_points, 75)),
    greatest(
      35,
      35
      + least(18, v_solved * 3)
      + least(10, v_survived * 2)
      + least(6, v_lives * 2)
      + CASE WHEN v_won THEN 6 ELSE 0 END
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'challenges_solved', v_solved,
    'passes_completed', v_passes,
    'rounds_survived', v_survived,
    'lives_remaining', v_lives,
    'won_match', v_won,
    'points', v_points
  );
END;
$$;

REVOKE ALL ON FUNCTION public.internal_simulate_bomb_pass(JSONB, INT) FROM PUBLIC, anon, authenticated;

-- Upgrade Vault 2 Stage 2 (Medium Third Game) to Bomb Pass Arena
UPDATE public.question_bank
SET puzzle_type = 'bomb_pass',
    max_points = 75,
    max_attempts = 2,
    public_payload = jsonb_build_object(
      'title', 'Bomb Pass Arena',
      'prompt', 'Defuse challenges fast and pass the ticking bomb to rivals within 7:00.'
    ),
    solution_payload = '{"stage_seconds":420,"total_rounds":5}'::JSONB
WHERE vault = 2 AND stage = 2;

-- Install bomb_pass branch inside rpc_submit_answer cleanly
DO $install$
DECLARE
  v_definition TEXT := pg_get_functiondef('public.rpc_submit_answer(uuid,uuid,text,jsonb)'::REGPROCEDURE);
  v_anchor TEXT := '    WHEN ''laser_maze'' THEN';
  v_branch TEXT := $branch$
    WHEN 'bomb_pass' THEN
      v_bot_res := public.internal_simulate_bomb_pass(p_answer->'bomb_run', v_qb.max_points);
      v_extra := v_bot_res;
      IF COALESCE((v_bot_res->>'success')::BOOLEAN, FALSE) THEN
        v_is_correct := TRUE;
        v_earned_base := LEAST(v_qb.max_points, (v_bot_res->>'points')::INT);
        v_feedback := 'Bomb Pass Arena cleared (' || COALESCE(v_bot_res->>'challenges_solved', '0') || ' defused).';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := COALESCE(v_bot_res->>'reason', 'Bomb Pass Arena telemetry could not be verified.');
      END IF;

$branch$;
BEGIN
  IF strpos(v_definition, v_anchor) = 0 THEN
    RAISE EXCEPTION 'Cannot locate anchor branch inside rpc_submit_answer.';
  END IF;
  IF strpos(v_definition, 'internal_simulate_bomb_pass') = 0 THEN
    EXECUTE replace(v_definition, v_anchor, v_branch || v_anchor);
  END IF;
END;
$install$;

-- Reopen Vault 2 Stage 2 for any in-progress Vault 2 teams that haven't played Bomb Pass yet
WITH repaired AS (
  UPDATE public.team_puzzles tp
  SET status = 'OPEN', attempts = 0, solved_at = NULL
  FROM public.teams t
  WHERE t.id = tp.team_id AND t.current_vault = 2 AND tp.vault = 2 AND tp.stage = 2
    AND (tp.status <> 'OPEN' OR tp.attempts <> 0)
    AND NOT EXISTS (
      SELECT 1 FROM public.submissions s
      WHERE s.team_id = tp.team_id AND s.question_id = tp.question_id AND s.submitted_payload ? 'bomb_run'
    )
  RETURNING tp.team_id
)
UPDATE public.teams t
SET current_stage = least(t.current_stage, 2)
FROM repaired r
WHERE t.id = r.team_id AND t.current_vault = 2;

-- ============================================================================
-- 017_timeout_advance_and_admin_controls.sql
-- ============================================================================

-- Migration 017: Auto-advance to next game on stage timeout + flexible Admin Pause/Start controls

-- 1. Allow Admin START_RUNNING from COUNTDOWN/LOBBY/DRAFT/PAUSED and PAUSE from RUNNING/COUNTDOWN
DO $patch_admin$
DECLARE
  v_def TEXT := pg_get_functiondef('public.rpc_admin_batch_action(uuid,text,jsonb)'::REGPROCEDURE);
  v_old_pause TEXT := $old$    WHEN 'PAUSE' THEN
      IF v_batch.status <> 'RUNNING' THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Can only pause a RUNNING race.');
      END IF;$old$;
  v_new_pause TEXT := $new$    WHEN 'PAUSE' THEN
      IF v_batch.status NOT IN ('RUNNING', 'COUNTDOWN') THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Can only pause an active race.');
      END IF;$new$;
  v_old_resume TEXT := $old$    WHEN 'RESUME' THEN
      IF v_batch.status <> 'PAUSED' THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Race is not paused.');
      END IF;$old$;
  v_new_resume TEXT := $new$    WHEN 'RESUME' THEN
      IF v_batch.status = 'RUNNING' THEN
        RETURN jsonb_build_object('ok', true, 'batch', to_jsonb(v_batch));
      END IF;
      IF v_batch.status NOT IN ('PAUSED', 'COUNTDOWN', 'LOBBY', 'DRAFT') THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Race cannot be started from current state.');
      END IF;$new$;
BEGIN
  IF strpos(v_def, v_old_pause) > 0 THEN
    v_def := replace(v_def, v_old_pause, v_new_pause);
  END IF;
  IF strpos(v_def, v_old_resume) > 0 THEN
    v_def := replace(v_def, v_old_resume, v_new_resume);
  END IF;
  EXECUTE v_def;
END;
$patch_admin$;

-- 2. Patch rpc_submit_answer so stage_timeout = true marks stage EXHAUSTED and advances immediately
DO $patch_timeout$
DECLARE
  v_def TEXT := pg_get_functiondef('public.rpc_submit_answer(uuid,uuid,text,jsonb)'::REGPROCEDURE);
  v_anchor TEXT := '  v_new_attempts := v_tp.attempts + 1;';
  v_timeout_branch TEXT := $branch$  -- 5b. Stage Timer Expired -> Advance directly to next stage without resetting or locking
  IF COALESCE((p_answer->>'stage_timeout')::BOOLEAN, FALSE) THEN
    v_new_attempts := v_tp.attempts + 1;
    UPDATE public.team_puzzles
    SET
      attempts = v_new_attempts,
      status = 'EXHAUSTED'
    WHERE id = v_tp.id;

    INSERT INTO public.submissions (action_id, team_id, question_id, submitted_payload, is_correct, points_delta)
    VALUES (p_action_id, v_team.id, p_question_id, COALESCE(p_answer, '{}'::jsonb), FALSE, 0);

    SELECT COUNT(*), MIN(stage)
    INTO v_open_in_vault, v_next_stage
    FROM public.team_puzzles
    WHERE team_id = v_team.id
      AND vault = v_team.current_vault
      AND status = 'OPEN';

    IF v_open_in_vault > 0 THEN
      UPDATE public.teams
      SET current_stage = v_next_stage, last_seen = now()
      WHERE id = v_team.id
      RETURNING * INTO v_team;
    ELSE
      IF v_team.current_vault < 3 THEN
        UPDATE public.teams
        SET current_vault = v_team.current_vault + 1, current_stage = 0, last_seen = now()
        WHERE id = v_team.id
        RETURNING * INTO v_team;
      ELSE
        UPDATE public.teams
        SET status = 'FINISHED', finished_at = now(), last_seen = now()
        WHERE id = v_team.id
        RETURNING * INTO v_team;
      END IF;
    END IF;

    RETURN jsonb_build_object(
      'ok', TRUE,
      'is_correct', FALSE,
      'timed_out', TRUE,
      'breakdown', FALSE,
      'points_delta', 0,
      'feedback', 'Stage time expired — moving to next game.',
      'team', to_jsonb(v_team),
      'server_now', now()
    );
  END IF;

$branch$;
BEGIN
  IF strpos(v_def, v_anchor) = 0 THEN
    RAISE EXCEPTION 'Cannot locate anchor inside rpc_submit_answer.';
  END IF;
  IF strpos(v_def, 'Stage Timer Expired') = 0 THEN
    EXECUTE replace(v_def, v_anchor, v_timeout_branch || v_anchor);
  END IF;
END;
$patch_timeout$;

-- ============================================================================
-- 018_bomb_pass_hard_game_one.sql
-- ============================================================================

-- Restore Pit Crew Bot in Medium Game 3 and put Bomb Pass in Hard Game 1.
-- Keep question IDs so existing team assignments and submissions stay linked.
UPDATE public.question_bank AS qb
SET puzzle_type = 'pit_crew_bot',
    public_payload = original.public_payload::JSONB,
    solution_payload = original.solution_payload::JSONB,
    max_points = original.max_points,
    max_attempts = original.max_attempts
FROM (VALUES
  ('v2_s2_bot1_01',
   '{"title":"Pit Bot: Key First A","prompt":"Repair the buggy sequence! Collect the Vault Key before opening the Vault.","width":5,"height":3,"start":{"x":0,"y":1,"dir":"E"},"key":{"x":2,"y":1},"vault":{"x":4,"y":1},"walls":[{"x":2,"y":0},{"x":2,"y":2}],"starter_blocks":["MOVE","MOVE","OPEN_VAULT","MOVE","MOVE","COLLECT_KEY"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
   '{"type":"simulate"}', 65, 3),
  ('v2_s2_bot1_02',
   '{"title":"Pit Bot: Key First B","prompt":"Repair the buggy sequence! Collect the Vault Key before opening the Vault.","width":5,"height":3,"start":{"x":0,"y":0,"dir":"E"},"key":{"x":3,"y":0},"vault":{"x":4,"y":0},"walls":[{"x":1,"y":1},{"x":2,"y":1}],"starter_blocks":["MOVE","MOVE","COLLECT_KEY","MOVE","OPEN_VAULT"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
   '{"type":"simulate"}', 65, 3),
  ('v2_s2_bot1_03',
   '{"title":"Pit Bot: Key First C","prompt":"Drive straight east, grab the key at (1,2), and open the vault at (4,2).","width":5,"height":3,"start":{"x":0,"y":2,"dir":"E"},"key":{"x":1,"y":2},"vault":{"x":4,"y":2},"walls":[{"x":2,"y":1},{"x":3,"y":1}],"starter_blocks":["MOVE","MOVE","COLLECT_KEY","MOVE","MOVE","OPEN_VAULT"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
   '{"type":"simulate"}', 65, 3),
  ('v2_s2_bot1_04',
   '{"title":"Pit Bot: Key First D","prompt":"Repair the Pit Bot program to pick up the Key and unlock the Vault.","width":5,"height":4,"start":{"x":1,"y":0,"dir":"S"},"key":{"x":1,"y":2},"vault":{"x":1,"y":3},"walls":[{"x":0,"y":2},{"x":2,"y":2}],"starter_blocks":["MOVE","OPEN_VAULT","MOVE","COLLECT_KEY","MOVE"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
   '{"type":"simulate"}', 65, 3),
  ('v2_s2_bot1_05',
   '{"title":"Pit Bot: Key First E","prompt":"Head west from (4,1), grab the key at (2,1), then unlock (0,1).","width":5,"height":3,"start":{"x":4,"y":1,"dir":"W"},"key":{"x":2,"y":1},"vault":{"x":0,"y":1},"walls":[{"x":1,"y":0},{"x":3,"y":2}],"starter_blocks":["MOVE","COLLECT_KEY","MOVE","MOVE","OPEN_VAULT"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
   '{"type":"simulate"}', 65, 3),
  ('v2_s2_bot1_06',
   '{"title":"Pit Bot: Key First F","prompt":"Go north from (2,3), collect the key at (2,1), and open (2,0).","width":5,"height":4,"start":{"x":2,"y":3,"dir":"N"},"key":{"x":2,"y":1},"vault":{"x":2,"y":0},"walls":[{"x":1,"y":1},{"x":3,"y":1}],"starter_blocks":["MOVE","MOVE","OPEN_VAULT","MOVE","COLLECT_KEY"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
   '{"type":"simulate"}', 65, 3),
  ('v2_s2_bot1_07',
   '{"title":"Pit Bot: Key First G","prompt":"Turn right at the corner, grab the Key, and unlock the Vault.","width":4,"height":4,"start":{"x":0,"y":0,"dir":"E"},"key":{"x":2,"y":0},"vault":{"x":2,"y":2},"walls":[{"x":1,"y":1},{"x":1,"y":2}],"starter_blocks":["MOVE","MOVE","TURN_RIGHT","MOVE","MOVE","OPEN_VAULT"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
   '{"type":"simulate"}', 65, 3),
  ('v2_s2_bot1_08',
   '{"title":"Pit Bot: Key First H","prompt":"Turn left at the corner, collect the Key, and unlock the Vault.","width":4,"height":4,"start":{"x":0,"y":3,"dir":"E"},"key":{"x":2,"y":3},"vault":{"x":2,"y":1},"walls":[{"x":1,"y":2},{"x":1,"y":1}],"starter_blocks":["MOVE","MOVE","TURN_LEFT","MOVE","MOVE","OPEN_VAULT"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
   '{"type":"simulate"}', 65, 3)
) AS original(id, public_payload, solution_payload, max_points, max_attempts)
WHERE qb.id = original.id AND qb.puzzle_type = 'bomb_pass';

UPDATE public.question_bank
SET puzzle_type = 'bomb_pass',
    max_points = 75,
    max_attempts = 2,
    public_payload = jsonb_build_object(
      'title', 'Bomb Pass Arena',
      'prompt', 'Defuse challenges and pass the bomb before the fuse runs out.',
      'stage_seconds', 900
    ),
    solution_payload = '{"stage_seconds":900,"total_rounds":5}'::JSONB
WHERE vault = 3 AND stage = 0 AND puzzle_type = 'laser_maze';

-- ============================================================================
-- 019_bomb_pass_last_team_standing.sql
-- ============================================================================

-- Bomb Pass uses a single elimination per round and has no fixed round count.
UPDATE public.question_bank
SET public_payload = jsonb_set(
      public_payload,
      '{prompt}',
      to_jsonb('One wrong answer or an expired fuse eliminates your team. The last team standing wins.'::TEXT)
    ),
    solution_payload = solution_payload - 'total_rounds'
WHERE vault = 3 AND stage = 0 AND puzzle_type = 'bomb_pass';

-- ============================================================================
-- 020_protect_registration_lookup.sql
-- ============================================================================

-- Registration details and seat codes require the reference issued on signup.
CREATE OR REPLACE FUNCTION public.rpc_public_lookup_registration(p_email TEXT, p_reference TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_email TEXT := lower(trim(coalesce(p_email, '')));
  v_reference TEXT := upper(trim(coalesce(p_reference, '')));
  v_reg public.team_registrations%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_batch_label TEXT;
BEGIN
  IF v_email = '' OR v_reference !~ '^CH-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Enter your registered email and team-pass reference.');
  END IF;

  SELECT * INTO v_reg
  FROM public.team_registrations
  WHERE lower(trim(email)) = v_email
    AND encrypted_ref = v_reference
    AND status <> 'REJECTED';

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No registration matches those details.');
  END IF;

  IF v_reg.status = 'APPROVED' AND v_reg.is_paid AND v_reg.team_id IS NOT NULL THEN
    SELECT * INTO v_team FROM public.teams WHERE id = v_reg.team_id;
    SELECT label INTO v_batch_label FROM public.batches WHERE id = v_reg.batch_id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'registration', jsonb_build_object(
      'id', v_reg.id,
      'email', v_reg.email,
      'team_name', v_reg.team_name,
      'college_name', v_reg.college_name,
      'player1_name', v_reg.player1_name,
      'player2_name', v_reg.player2_name,
      'encrypted_ref', v_reg.encrypted_ref,
      'status', v_reg.status,
      'is_paid', v_reg.is_paid,
      'join_code', v_team.join_code,
      'seat_no', v_team.seat_no,
      'batch_label', v_batch_label,
      'created_at', v_reg.created_at
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_public_lookup_registration(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rpc_public_lookup_registration(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_public_lookup_registration(TEXT, TEXT) TO anon, authenticated;

-- ============================================================================
-- 021_reliable_stage_timeouts.sql
-- ============================================================================

-- Advance expired stages even on databases that lack the older timeout patch.
DO $migration$
DECLARE
  v_submit TEXT := pg_get_functiondef('public.rpc_submit_answer(uuid,uuid,text,jsonb)'::regprocedure);
  v_state TEXT := pg_get_functiondef('public.rpc_get_player_state(uuid)'::regprocedure);
  v_marker CONSTANT TEXT := '-- Stage timeout: advance without scoring';
  v_legacy_marker CONSTANT TEXT := '  -- 5b. Stage Timer Expired';
  v_eval TEXT;
  v_eval_at INT;
  v_legacy_at INT;
  v_legacy_end INT;
  v_timeout CONSTANT TEXT := $timeout$  -- Stage timeout: advance without scoring
  IF p_answer->'stage_timeout' = 'true'::jsonb THEN
    DECLARE
      v_expiry_next INT;
    BEGIN
      UPDATE public.team_puzzles
      SET status = 'EXHAUSTED', attempts = attempts + 1
      WHERE id = v_tp.id;

      INSERT INTO public.submissions
        (action_id, team_id, question_id, submitted_payload, is_correct, points_delta)
      VALUES (p_action_id, v_team.id, p_question_id, p_answer, FALSE, 0);

      SELECT MIN(stage) INTO v_expiry_next
      FROM public.team_puzzles
      WHERE team_id = v_team.id AND vault = v_team.current_vault AND status = 'OPEN';

      IF v_expiry_next IS NOT NULL THEN
        UPDATE public.teams SET current_stage = v_expiry_next, last_seen = now()
        WHERE id = v_team.id RETURNING * INTO v_team;
      ELSIF v_team.current_vault < 3 THEN
        UPDATE public.teams SET current_vault = current_vault + 1, current_stage = 0, last_seen = now()
        WHERE id = v_team.id RETURNING * INTO v_team;
      ELSE
        UPDATE public.teams SET status = 'FINISHED', finished_at = now(), last_seen = now()
        WHERE id = v_team.id RETURNING * INTO v_team;
      END IF;

      RETURN jsonb_build_object(
        'ok', TRUE, 'is_correct', FALSE, 'timed_out', TRUE, 'breakdown', FALSE,
        'points_delta', 0, 'feedback', 'Stage time expired — moving to next game.',
        'team', (SELECT to_jsonb(tp) FROM public.teams_public tp WHERE tp.id = v_team.id),
        'server_now', now()
      );
    END;
  END IF;

$timeout$;
BEGIN
  IF strpos(v_submit, v_marker) = 0 THEN
    -- Match the PL/pgSQL statement itself. Deployed versions may omit the comments.
    v_eval := (regexp_match(v_submit, $rx$^[ \t]*CASE\s+v_qb\s*[.]\s*puzzle_type\M$rx$, 'in'))[1];
    IF v_eval IS NULL THEN
      RAISE EXCEPTION 'rpc_submit_answer has an unrecognized evaluator. Expected CASE v_qb.puzzle_type.';
    END IF;
    v_eval_at := strpos(v_submit, v_eval);
    v_legacy_at := strpos(v_submit, v_legacy_marker);

    IF v_legacy_at = 0 OR v_legacy_at > v_eval_at THEN
      -- Remove the original late timeout block when it is present.
      IF v_legacy_at > v_eval_at THEN
        v_legacy_end := strpos(substr(v_submit, v_legacy_at), E'\n  v_new_attempts := v_tp.attempts + 1;');
        IF v_legacy_end > 0 THEN
          v_submit := left(v_submit, v_legacy_at - 1) || substr(v_submit, v_legacy_at + v_legacy_end - 1);
        END IF;
      END IF;

      v_submit := left(v_submit, v_eval_at - 1) || v_timeout || substr(v_submit, v_eval_at);
      v_submit := regexp_replace(v_submit,
        $rx$\mIF\s+v_team[.]frozen_until\s+IS\s+NOT\s+NULL\s+AND\s+now\(\)\s*<\s*v_team[.]frozen_until\s+THEN\M$rx$,
        'IF NOT COALESCE(p_answer->''stage_timeout'' = ''true''::jsonb, FALSE)'
          || E'\n     AND v_team.frozen_until IS NOT NULL AND now() < v_team.frozen_until THEN',
        'i');
    END IF;
  END IF;

  IF strpos(v_submit, '''timed_out'', COALESCE(v_existing.submitted_payload') = 0 THEN
    v_submit := replace(v_submit, '      ''duplicate'', true,',
      '      ''duplicate'', true,' || E'\n'
      || '      ''timed_out'', COALESCE(v_existing.submitted_payload->''stage_timeout'' = ''true''::jsonb, FALSE),');
  END IF;

  -- Exhausted games supply their progression fragment without awarding score.
  v_submit := replace(v_submit,
    'stage BETWEEN 0 AND 4 AND status = ''SOLVED''',
    'stage BETWEEN 0 AND 4 AND status IN (''SOLVED'', ''EXHAUSTED'')');
  v_state := replace(v_state, 'tp.status = ''SOLVED''', 'tp.status IN (''SOLVED'', ''EXHAUSTED'')');
  EXECUTE v_submit;
  EXECUTE v_state;
END;
$migration$;

-- ============================================================================
-- 022_shared_race_rounds.sql
-- ============================================================================

-- Shared rounds apply to every new start. Let already-running races finish on
-- their original rules, and enable shared rounds the next time they start.
ALTER TABLE public.batches ADD COLUMN shared_rounds boolean NOT NULL DEFAULT false;
ALTER TABLE public.batches ALTER COLUMN duration_sec SET DEFAULT 3300;

CREATE FUNCTION public.internal_race_round(p_batch public.batches)
RETURNS TABLE(vault integer, stage integer, starts_at timestamptz, ends_at timestamptz)
LANGUAGE sql STABLE SET search_path = public
AS $$
  SELECT r.vault, r.stage, origin.start_time + make_interval(secs => r.first_sec),
         origin.start_time + make_interval(secs => r.last_sec)
  FROM (VALUES
    (1, 0,    0,  300), (1, 1,  300,  600), (1, 2,  600,  900),
    (1, 3,  900, 1200), (1, 4, 1200, 1500), (1, 5, 1500, 1560),
    (2, 0, 1560, 1980), (2, 1, 1980, 2400), (3, 0, 2400, 3300),
    (4, 0, 3300, 3300)
  ) AS r(vault, stage, first_sec, last_sec)
  CROSS JOIN LATERAL (SELECT p_batch.ends_at - make_interval(secs => p_batch.duration_sec) AS start_time) origin
  WHERE p_batch.shared_rounds AND p_batch.status IN ('RUNNING', 'PAUSED')
    AND COALESCE(p_batch.paused_at, statement_timestamp()) >= origin.start_time + make_interval(secs => r.first_sec)
  ORDER BY r.first_sec DESC
  LIMIT 1;
$$;

CREATE FUNCTION public.internal_start_shared_rounds()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.status IN ('DRAFT', 'LOBBY', 'COUNTDOWN') AND NEW.status IN ('COUNTDOWN', 'RUNNING') THEN
    NEW.shared_rounds := true;
    NEW.duration_sec := 3300;
    NEW.starts_at := COALESCE(NEW.starts_at, statement_timestamp());
    NEW.ends_at := NEW.starts_at + make_interval(secs => NEW.duration_sec);
  ELSIF OLD.status = 'PAUSED' AND NEW.status = 'RUNNING' AND OLD.shared_rounds THEN
    NEW.ends_at := OLD.ends_at + (statement_timestamp() - OLD.paused_at);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER start_shared_rounds
BEFORE UPDATE OF status ON public.batches
FOR EACH ROW EXECUTE FUNCTION public.internal_start_shared_rounds();

-- Preserve historical submissions and scores. Future assignments use only the
-- scheduled catalogue. Existing seats lose only retired assignments.
DO $patch$
DECLARE
  definition text := pg_get_functiondef('public.internal_assign_team_puzzles(uuid,integer)'::regprocedure);
BEGIN
  definition := replace(definition, 'SELECT DISTINCT vault, stage' || chr(10) || '    FROM public.question_bank',
    'SELECT DISTINCT vault, stage' || chr(10) || '    FROM public.question_bank' || chr(10)
    || '    WHERE vault = 1 OR (vault = 2 AND stage IN (0, 1)) OR (vault = 3 AND stage = 0)');
  definition := replace(definition, 'WHERE vault = v_slot.vault AND stage = v_slot.stage;',
    $filter$WHERE vault = v_slot.vault AND stage = v_slot.stage
        AND (vault = 1 OR puzzle_type = CASE
          WHEN vault = 3 THEN 'bomb_pass'
          WHEN stage = 0 THEN 'slop_shift' ELSE 'apex_formula' END);$filter$);
  EXECUTE definition;
END;
$patch$;

DELETE FROM public.team_puzzles tp
USING public.teams t, public.batches b
WHERE tp.team_id = t.id AND t.batch_id = b.id AND b.status IN ('DRAFT', 'LOBBY', 'COUNTDOWN')
  AND ((tp.vault = 2 AND tp.stage > 1) OR (tp.vault = 3 AND tp.stage > 0));

-- Apply deadline progression on the next state request. A disconnected team
-- can skip several windows at once, and an early finisher keeps their score.
CREATE FUNCTION public.internal_catch_up_round(
  p_token uuid, p_vault integer, p_stage integer
) RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  seat public.teams%ROWTYPE;
BEGIN
  SELECT * INTO seat FROM public.teams
  WHERE session_token = p_token AND (current_vault, current_stage) < (p_vault, p_stage)
    AND status IN ('RACING', 'SEATED')
  FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  UPDATE public.team_puzzles
  SET status = 'EXHAUSTED'
  WHERE team_id = seat.id AND status = 'OPEN' AND (vault, stage) < (p_vault, p_stage);

  UPDATE public.teams SET current_vault = p_vault, current_stage = p_stage,
    status = CASE WHEN p_vault = 4 THEN 'FINISHED' ELSE 'RACING' END,
    finished_at = CASE WHEN p_vault = 4 THEN statement_timestamp() ELSE finished_at END
  WHERE id = seat.id;
END;
$$;

UPDATE public.question_bank SET max_attempts = 3 WHERE puzzle_type = 'lapdoku';

DO $patch$
DECLARE
  state_def text := pg_get_functiondef('public.rpc_get_player_state(uuid)'::regprocedure);
  submit_def text := pg_get_functiondef('public.rpc_submit_answer(uuid,uuid,text,jsonb)'::regprocedure);
  glitch_def text := pg_get_functiondef('public.rpc_use_glitch_card(uuid,text,uuid)'::regprocedure);
  admin_def text := pg_get_functiondef('public.rpc_admin_batch_action(uuid,text,jsonb)'::regprocedure);
  join_def text := pg_get_functiondef('public.rpc_join_seat(text)'::regprocedure);
BEGIN
  -- Avoid a Realtime team notification for every clock poll.
  state_def := replace(state_def, '  UPDATE public.teams SET last_seen = now() WHERE id = v_team.id;', '');
  state_def := replace(state_def, '  v_puzzles JSONB;', '  v_puzzles JSONB;' || chr(10) || '  v_round RECORD;');
  state_def := regexp_replace(state_def,
    $rx$(WHERE id = v_team[.]batch_id;)$rx$, $state$\1

  IF v_batch.shared_rounds AND v_batch.status = 'COUNTDOWN'
     AND v_batch.starts_at <= statement_timestamp() THEN
    UPDATE public.batches SET status = 'RUNNING'
    WHERE id = v_batch.id AND status = 'COUNTDOWN' AND starts_at <= statement_timestamp();
    SELECT * INTO v_batch FROM public.batches WHERE id = v_team.batch_id;
  END IF;
  SELECT * INTO v_round FROM public.internal_race_round(v_batch);
  IF v_batch.status = 'RUNNING' AND v_round.vault IS NOT NULL THEN
    PERFORM public.internal_catch_up_round(p_session_token, v_round.vault, v_round.stage);
    SELECT * INTO v_team FROM public.teams WHERE session_token = p_session_token;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'session_invalid', true, 'error', 'Seat was reset.');
    END IF;
  END IF;

  -- Only publish a heartbeat when it actually changes.
  UPDATE public.teams SET last_seen = now()
  WHERE id = v_team.id AND (last_seen IS NULL OR last_seen < now() - interval '60 seconds');

$state$, 'i');
  state_def := replace(state_def, '''puzzles'', v_puzzles,', '''puzzles'', v_puzzles,' || chr(10)
    || '    ''round'', CASE WHEN v_round.vault IS NOT NULL THEN to_jsonb(v_round) END,');
  IF strpos(state_def, 'PERFORM public.internal_catch_up_round') = 0 THEN
    RAISE EXCEPTION 'Cannot install shared round state';
  END IF;
  EXECUTE state_def;

  submit_def := replace(submit_def, '  v_new_attempts INT;', '  v_new_attempts INT;' || chr(10) || '  v_round RECORD;');
  -- Check the batch before locking the team, matching the race director's lock order.
  submit_def := regexp_replace(submit_def,
    $rx$(SELECT\s+\*\s+INTO\s+v_team\s+FROM\s+public[.]teams\s+WHERE\s+session_token\s*=\s*p_session_token\s+FOR UPDATE;)$rx$, $lock$
  SELECT b.* INTO v_batch FROM public.batches b
  JOIN public.teams t ON t.batch_id = b.id
  WHERE t.session_token = p_session_token FOR UPDATE OF b;

  \1$lock$, 'i');
  submit_def := replace(submit_def, 'WHERE action_id = p_action_id;',
    'WHERE action_id = p_action_id AND question_id = p_question_id'
    || ' AND team_id = (SELECT id FROM public.teams WHERE session_token = p_session_token);');
  submit_def := regexp_replace(submit_def,
    $rx$(SELECT\s+\*\s+INTO\s+v_qb\s+FROM\s+public[.]question_bank\s+WHERE\s+id\s*=\s*p_question_id;)$rx$, $gate$\1

  IF v_batch.shared_rounds THEN
    SELECT * INTO v_round FROM public.internal_race_round(v_batch);
    IF v_round.vault IS NULL OR (v_tp.vault, v_tp.stage) <> (v_round.vault, v_round.stage)
       OR p_answer->'stage_timeout' = 'true'::jsonb THEN
      RETURN jsonb_build_object('ok', false, 'error', 'This round is closed or has not started.');
    END IF;
  END IF;

  -- A wrong LapDoku move consumes one life without a breakdown.
  IF v_batch.shared_rounds AND v_qb.puzzle_type = 'lapdoku'
     AND p_answer->>'laptops' IS DISTINCT FROM v_qb.solution_payload->>'laptops' THEN
    v_new_attempts := v_tp.attempts + 1;
    UPDATE public.team_puzzles SET attempts = v_new_attempts,
      status = CASE WHEN v_new_attempts >= 3 THEN 'EXHAUSTED' ELSE 'OPEN' END
    WHERE id = v_tp.id;
    INSERT INTO public.submissions (action_id, team_id, question_id, submitted_payload, is_correct, points_delta)
    VALUES (p_action_id, v_team.id, p_question_id, COALESCE(p_answer, '{}'::jsonb), false, 0);
    RETURN jsonb_build_object('ok', true, 'is_correct', false, 'points_delta', 0,
      'extra', jsonb_build_object('lives_remaining', greatest(0, 3 - v_new_attempts)),
      'feedback', 'LapDoku life lost', 'server_now', now());
  END IF;

$gate$, 'i');
  submit_def := replace(submit_def, 'WHEN v_tp.vault <> 1 AND v_new_attempts >= v_qb.max_attempts THEN ''EXHAUSTED''',
    'WHEN (v_tp.vault <> 1 OR v_qb.puzzle_type = ''lapdoku'') AND v_new_attempts >= v_qb.max_attempts THEN ''EXHAUSTED''');
  IF strpos(submit_def, 'SELECT * INTO v_round FROM public.internal_race_round') = 0
    OR strpos(submit_def, 'FOR UPDATE OF b') = 0 THEN
    RAISE EXCEPTION 'Cannot install shared round submission gate';
  END IF;
  EXECUTE submit_def;

  join_def := replace(join_def, '  v_token := gen_random_uuid();', $join$
  IF v_batch.status IN ('RUNNING', 'PAUSED') AND NOT v_batch.shared_rounds THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This race is already underway. Ask the Race Director about the next batch.');
  END IF;
  IF (v_batch.shared_rounds AND EXISTS (SELECT 1 FROM public.internal_race_round(v_batch) WHERE vault = 4))
     OR (v_batch.ends_at <= statement_timestamp() AND v_batch.status = 'RUNNING') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This race has ended.');
  END IF;

  v_token := gen_random_uuid();$join$);
  EXECUTE join_def;

  glitch_def := replace(glitch_def, 'IF v_batch.status <> ''RUNNING'' THEN',
    'IF v_batch.status <> ''RUNNING'' OR v_batch.ends_at <= statement_timestamp() OR v_actor.status = ''FINISHED'' THEN');
  glitch_def := replace(glitch_def, 'IF v_target.status = ''FINISHED'' THEN',
    'IF v_target.status <> ''RACING'' OR v_target.session_token IS NULL THEN');
  glitch_def := replace(glitch_def, ' already crossed the finish line! Pick another rival.', ' is no longer racing. Choose another rival.');
  EXECUTE glitch_def;

  admin_def := replace(admin_def, '    WHEN ''START_RUNNING'' THEN', $guard$    WHEN 'START_RUNNING' THEN
      IF v_batch.shared_rounds AND v_batch.status = 'RUNNING' THEN
        RETURN jsonb_build_object('ok', true, 'batch', to_jsonb(v_batch));
      END IF;
      IF v_batch.status NOT IN ('COUNTDOWN', 'LOBBY', 'DRAFT') THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Start a race from the lobby, or resume a paused race.');
      END IF;
      IF p_meta ? 'countdown_started_at' AND (
        v_batch.status <> 'COUNTDOWN' OR v_batch.starts_at IS DISTINCT FROM (p_meta->>'countdown_started_at')::timestamptz
      ) THEN
        RETURN jsonb_build_object('ok', false, 'error', 'This countdown has changed.');
      END IF;$guard$);
  admin_def := replace(admin_def, '    WHEN ''START_COUNTDOWN'' THEN', $guard$    WHEN 'START_COUNTDOWN' THEN
      IF v_batch.status NOT IN ('DRAFT', 'LOBBY', 'COUNTDOWN') THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Reset the batch before starting a new countdown.');
      END IF;$guard$);
  EXECUTE admin_def;
END;
$patch$;

REVOKE ALL ON FUNCTION public.internal_race_round(public.batches) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.internal_start_shared_rounds() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.internal_catch_up_round(uuid,integer,integer) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 023_early_round_advance.sql
-- ============================================================================

-- Migration 023: Advance immediately to the next round when all active teams finish early

CREATE OR REPLACE FUNCTION public.internal_maybe_advance_shared_round(p_batch_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_batch public.batches%ROWTYPE;
  v_round RECORD;
  v_open_count INT;
  v_shift INTERVAL;
BEGIN
  SELECT * INTO v_batch FROM public.batches WHERE id = p_batch_id FOR UPDATE;
  IF NOT FOUND OR NOT v_batch.shared_rounds OR v_batch.status <> 'RUNNING' THEN
    RETURN;
  END IF;

  SELECT * INTO v_round FROM public.internal_race_round(v_batch);
  IF v_round.vault IS NULL OR v_round.vault >= 4 THEN
    RETURN;
  END IF;

  SELECT COUNT(*) INTO v_open_count
  FROM public.teams t
  JOIN public.team_puzzles tp ON tp.team_id = t.id
  WHERE t.batch_id = p_batch_id
    AND t.status IN ('SEATED', 'RACING')
    AND tp.vault = v_round.vault
    AND tp.stage = v_round.stage
    AND tp.status = 'OPEN';

  IF v_open_count = 0 THEN
    v_shift := GREATEST(interval '0 seconds', v_round.ends_at - statement_timestamp());
    IF v_shift > interval '0 seconds' THEN
      UPDATE public.batches
      SET ends_at = ends_at - v_shift
      WHERE id = p_batch_id AND status = 'RUNNING';
    END IF;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.internal_maybe_advance_shared_round(UUID) FROM PUBLIC, anon, authenticated;

-- Patch rpc_submit_answer to trigger early round advancement when all teams finish
DO $patch_early$
DECLARE
  v_def TEXT := pg_get_functiondef('public.rpc_submit_answer(uuid,uuid,text,jsonb)'::REGPROCEDURE);
  v_lap_anchor TEXT := $lap$    RETURN jsonb_build_object('ok', true, 'is_correct', false, 'points_delta', 0,
      'extra', jsonb_build_object('lives_remaining', greatest(0, 3 - v_new_attempts)),
      'feedback', 'LapDoku life lost', 'server_now', now());$lap$;
  v_lap_repl TEXT := $lap_r$    IF v_new_attempts >= 3 THEN
      PERFORM public.internal_maybe_advance_shared_round(v_team.batch_id);
    END IF;
    RETURN jsonb_build_object('ok', true, 'is_correct', false, 'points_delta', 0,
      'extra', jsonb_build_object('lives_remaining', greatest(0, 3 - v_new_attempts)),
      'feedback', 'LapDoku life lost', 'server_now', now());$lap_r$;
  v_end_anchor TEXT := '  -- 7. Record idempotent audit submission';
  v_end_repl TEXT := $end_r$  IF v_batch.shared_rounds THEN
    PERFORM public.internal_maybe_advance_shared_round(v_team.batch_id);
  END IF;

  -- 7. Record idempotent audit submission$end_r$;
BEGIN
  IF strpos(v_def, 'internal_maybe_advance_shared_round') = 0 THEN
    IF strpos(v_def, v_lap_anchor) > 0 THEN
      v_def := replace(v_def, v_lap_anchor, v_lap_repl);
    END IF;
    IF strpos(v_def, v_end_anchor) = 0 THEN
      RAISE EXCEPTION 'Cannot locate step 7 anchor inside rpc_submit_answer.';
    END IF;
    v_def := replace(v_def, v_end_anchor, v_end_repl);
    EXECUTE v_def;
  END IF;
END;
$patch_early$;

-- ============================================================================
-- 024_easier_funny_gravity_rush_quiz.sql
-- ============================================================================

-- Swap Gravity Rush's heavy orbital-mechanics diagnostic bank for a lighter,
-- goofier set of space-themed questions. The quiz only appears after a missed
-- landing, so keep the questions easy and fun.
UPDATE public.question_bank
SET public_payload = jsonb_set(
  public_payload,
  '{diagnostic_questions}',
  $bank$[
    {
      "planet": "earth",
      "q": "Your lander is falling. Which way does gravity pull it?",
      "options": ["Up into space", "Down toward the ground", "Sideways toward snacks", "Gravity is a myth"],
      "correct": 1,
      "explanation": "Gravity pulls things down toward the ground. It has never once missed."
    },
    {
      "planet": "earth",
      "q": "You drop a wrench and a bowling ball on Earth with no air. Which lands first?",
      "options": ["The wrench", "The bowling ball", "They land together", "Whichever looks cooler"],
      "correct": 2,
      "explanation": "Same gravity means same acceleration, so they land together. Galileo's classic party trick."
    },
    {
      "planet": "moon",
      "q": "The Moon has about 1/6 of Earth's gravity. How would you feel there?",
      "options": ["Six times heavier", "Exactly the same", "Lighter, like a space kangaroo", "You would float away forever"],
      "correct": 2,
      "explanation": "With only about 1/6 of Earth's gravity, every hop turns into a moon bounce."
    },
    {
      "planet": "moon",
      "q": "Why do astronauts bounce around on the Moon?",
      "options": ["Spring-loaded boots", "Low gravity", "The Moon is a trampoline", "They are showing off"],
      "correct": 1,
      "explanation": "Low gravity means less pull, so each step lifts you higher and slower."
    },
    {
      "planet": "mars",
      "q": "What gives Mars its reddish color?",
      "options": ["Hot sauce", "Rusty iron dust", "Red traffic lights", "Mars is shy"],
      "correct": 1,
      "explanation": "Iron-rich dust rusts over time, painting the whole planet red."
    },
    {
      "planet": "mars",
      "q": "Gravity on Mars is weaker than on Earth. Your jump would be...",
      "options": ["Lower", "About the same", "Higher", "Stuck in mid-air"],
      "correct": 2,
      "explanation": "Less gravity means less pull, so you would jump higher on Mars."
    },
    {
      "planet": "jupiter",
      "q": "Jupiter is the biggest planet. What is its gravity like?",
      "options": ["Very weak", "About like Earth", "Really strong", "Jupiter has none"],
      "correct": 2,
      "explanation": "Jupiter is huge, so its gravity is really strong. Bring a sturdy lander."
    },
    {
      "planet": "jupiter",
      "q": "Jupiter is a gas giant. Can you land on a solid surface like Earth's?",
      "options": ["Yes, solid ground", "No, there is no solid surface", "Only on weekends", "Yes, but bring a jacket"],
      "correct": 1,
      "explanation": "Jupiter has no solid surface to stand on. It is gas and storms all the way down."
    },
    {
      "planet": "any",
      "q": "In the vacuum of space, what slows down a thrown ball?",
      "options": ["Nothing", "Air resistance", "Moon gravity", "The ball gets tired"],
      "correct": 0,
      "explanation": "With no air and no surface, the ball just keeps going. Space is a great place to bowl."
    },
    {
      "planet": "any",
      "q": "What do you call a spacecraft that completely misses the landing pad?",
      "options": ["A lost cause", "A miss-ion", "A pad-icure", "Gravity's fault"],
      "correct": 1,
      "explanation": "It is a miss-ion. It had one job and it missed it."
    },
    {
      "planet": "any",
      "q": "Which of these is a real thing astronauts eat in space?",
      "options": ["Freeze-dried ice cream", "Floating pizza", "Gravity soup", "Crater cookies"],
      "correct": 0,
      "explanation": "Freeze-dried ice cream is a real astronaut snack. Gravity soup would be a mess."
    },
    {
      "planet": "any",
      "q": "Why did the astronaut break up with the Moon?",
      "options": ["It needed space", "It kept orbiting other planets", "It had too many craters", "It never called back"],
      "correct": 0,
      "explanation": "It just needed some space. A whole lot of it."
    }
  ]$bank$::jsonb,
  true
)
WHERE puzzle_type = 'gravity_rush';

-- 025_triple_threat_hint_penalty_15.sql
-- Reduce the Phrase Hunter hint penalty from 40 to 15 points.
-- The live server remains authoritative, so this must match the client scoring.
DO $triple_hint$
DECLARE
  v_definition TEXT;
BEGIN
  v_definition := pg_get_functiondef(
    'public.internal_simulate_triple_threat(jsonb,jsonb,jsonb)'::regprocedure
  );

  IF strpos(v_definition, 'CASE WHEN v_hint THEN 40 ELSE 0 END') > 0 THEN
    v_definition := replace(
      v_definition,
      'CASE WHEN v_hint THEN 40 ELSE 0 END',
      'CASE WHEN v_hint THEN 15 ELSE 0 END'
    );
    EXECUTE v_definition;
  END IF;
END;
$triple_hint$;

-- 026_race_duration_default_35.sql
-- Default the race to 35 minutes and let admins change it before the start.
ALTER TABLE public.batches ALTER COLUMN duration_sec SET DEFAULT 2100;

-- Scale the shared-round schedule to the batch duration. The 3300-second
-- template preserves the original relative stage lengths for any duration.
CREATE OR REPLACE FUNCTION public.internal_race_round(p_batch public.batches)
RETURNS TABLE(vault integer, stage integer, starts_at timestamptz, ends_at timestamptz)
LANGUAGE sql STABLE SET search_path = public
AS $$
  WITH template(vault, stage, first_sec, last_sec) AS (
    VALUES
      (1, 0,    0,  300), (1, 1,  300,  600), (1, 2,  600,  900),
      (1, 3,  900, 1200), (1, 4, 1200, 1500), (1, 5, 1500, 1560),
      (2, 0, 1560, 1980), (2, 1, 1980, 2400), (3, 0, 2400, 3300),
      (4, 0, 3300, 3300)
  ), scaled AS (
    SELECT
      t.vault,
      t.stage,
      round(t.first_sec::numeric * p_batch.duration_sec / 3300.0)::int AS first_sec,
      round(t.last_sec::numeric * p_batch.duration_sec / 3300.0)::int AS last_sec
    FROM template t
  )
  SELECT r.vault, r.stage, origin.start_time + make_interval(secs => r.first_sec),
         origin.start_time + make_interval(secs => r.last_sec)
  FROM scaled r
  CROSS JOIN LATERAL (SELECT p_batch.ends_at - make_interval(secs => p_batch.duration_sec) AS start_time) origin
  WHERE p_batch.shared_rounds AND p_batch.status IN ('RUNNING', 'PAUSED')
    AND COALESCE(p_batch.paused_at, statement_timestamp()) >= origin.start_time + make_interval(secs => r.first_sec)
  ORDER BY r.first_sec DESC
  LIMIT 1;
$$;

-- Preserve the duration configured by the admin instead of forcing 55 minutes.
CREATE OR REPLACE FUNCTION public.internal_start_shared_rounds()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.status IN ('DRAFT', 'LOBBY', 'COUNTDOWN') AND NEW.status IN ('COUNTDOWN', 'RUNNING') THEN
    NEW.shared_rounds := true;
    NEW.starts_at := COALESCE(NEW.starts_at, statement_timestamp());
    NEW.ends_at := NEW.starts_at + make_interval(secs => NEW.duration_sec);
  ELSIF OLD.status = 'PAUSED' AND NEW.status = 'RUNNING' AND OLD.shared_rounds THEN
    NEW.ends_at := OLD.ends_at + (statement_timestamp() - OLD.paused_at);
  END IF;
  RETURN NEW;
END;
$$;

-- Add SET_DURATION to the race director action RPC. Only available before the
-- race starts so the shared-round schedule cannot shift under active players.
DO $patch_duration$
DECLARE
  v_def TEXT := pg_get_functiondef('public.rpc_admin_batch_action(uuid,text,jsonb)'::REGPROCEDURE);
  v_set_duration TEXT := $set_duration$    WHEN 'SET_DURATION' THEN
      IF v_batch.status NOT IN ('DRAFT', 'LOBBY', 'COUNTDOWN') THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Duration can only be changed before the race starts.');
      END IF;
      IF COALESCE(p_meta->>'duration_minutes', '') !~ '^[0-9]+$' THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Duration must be a whole number of minutes.');
      END IF;
      v_duration_sec := (p_meta->>'duration_minutes')::INT * 60;
      IF v_duration_sec < 600 OR v_duration_sec > 7200 THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Duration must be between 10 and 120 minutes.');
      END IF;
      UPDATE public.batches
      SET
        duration_sec = v_duration_sec,
        ends_at = CASE
          WHEN v_batch.status = 'COUNTDOWN'
            THEN COALESCE(v_batch.starts_at, statement_timestamp()) + make_interval(secs => v_duration_sec)
          ELSE NULL
        END
      WHERE id = p_batch_id
      RETURNING * INTO v_batch;

      INSERT INTO public.race_events (batch_id, event_type, message, meta)
      VALUES (
        p_batch_id,
        'ANNOUNCEMENT',
        'Race duration set to ' || (v_duration_sec / 60) || ' minutes.',
        jsonb_build_object('duration_sec', v_duration_sec)
      );

$set_duration$;
BEGIN
  IF strpos(v_def, 'WHEN ''SET_DURATION'' THEN') = 0 THEN
    IF strpos(v_def, '  v_team_rec RECORD;') = 0 OR strpos(v_def, '    WHEN ''PAUSE'' THEN') = 0 THEN
      RAISE EXCEPTION 'Cannot install SET_DURATION action';
    END IF;
    v_def := replace(v_def, '  v_team_rec RECORD;', '  v_team_rec RECORD;' || chr(10) || '  v_duration_sec INT;');
    v_def := replace(v_def, '    WHEN ''PAUSE'' THEN', v_set_duration || '    WHEN ''PAUSE'' THEN');
    EXECUTE v_def;
  END IF;
END;
$patch_duration$;

