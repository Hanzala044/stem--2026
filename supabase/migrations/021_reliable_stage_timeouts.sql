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
