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
