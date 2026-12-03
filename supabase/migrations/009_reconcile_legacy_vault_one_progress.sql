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
