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
