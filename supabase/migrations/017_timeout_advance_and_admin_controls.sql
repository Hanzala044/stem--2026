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
  v_anchor TEXT := '  -- 6. Apply scoring or 10-second Engine Breakdown';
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
