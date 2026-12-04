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
