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
