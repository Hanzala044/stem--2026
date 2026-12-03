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
