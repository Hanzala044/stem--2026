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
