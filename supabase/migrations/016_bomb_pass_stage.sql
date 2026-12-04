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
