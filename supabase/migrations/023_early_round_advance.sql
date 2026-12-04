-- Migration 023: Advance immediately to the next round when all active teams finish early

CREATE OR REPLACE FUNCTION public.internal_maybe_advance_shared_round(p_batch_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_batch public.batches%ROWTYPE;
  v_round RECORD;
  v_open_count INT;
  v_shift INTERVAL;
BEGIN
  SELECT * INTO v_batch FROM public.batches WHERE id = p_batch_id FOR UPDATE;
  IF NOT FOUND OR NOT v_batch.shared_rounds OR v_batch.status <> 'RUNNING' THEN
    RETURN;
  END IF;

  SELECT * INTO v_round FROM public.internal_race_round(v_batch);
  IF v_round.vault IS NULL OR v_round.vault >= 4 THEN
    RETURN;
  END IF;

  SELECT COUNT(*) INTO v_open_count
  FROM public.teams t
  JOIN public.team_puzzles tp ON tp.team_id = t.id
  WHERE t.batch_id = p_batch_id
    AND t.status IN ('SEATED', 'RACING')
    AND tp.vault = v_round.vault
    AND tp.stage = v_round.stage
    AND tp.status = 'OPEN';

  IF v_open_count = 0 THEN
    v_shift := GREATEST(interval '0 seconds', v_round.ends_at - statement_timestamp());
    IF v_shift > interval '0 seconds' THEN
      UPDATE public.batches
      SET ends_at = ends_at - v_shift
      WHERE id = p_batch_id AND status = 'RUNNING';
    END IF;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.internal_maybe_advance_shared_round(UUID) FROM PUBLIC, anon, authenticated;

-- Patch rpc_submit_answer to trigger early round advancement when all teams finish
DO $patch_early$
DECLARE
  v_def TEXT := pg_get_functiondef('public.rpc_submit_answer(uuid,uuid,text,jsonb)'::REGPROCEDURE);
  v_lap_anchor TEXT := $lap$    RETURN jsonb_build_object('ok', true, 'is_correct', false, 'points_delta', 0,
      'extra', jsonb_build_object('lives_remaining', greatest(0, 3 - v_new_attempts)),
      'feedback', 'LapDoku life lost', 'server_now', now());$lap$;
  v_lap_repl TEXT := $lap_r$    IF v_new_attempts >= 3 THEN
      PERFORM public.internal_maybe_advance_shared_round(v_team.batch_id);
    END IF;
    RETURN jsonb_build_object('ok', true, 'is_correct', false, 'points_delta', 0,
      'extra', jsonb_build_object('lives_remaining', greatest(0, 3 - v_new_attempts)),
      'feedback', 'LapDoku life lost', 'server_now', now());$lap_r$;
  v_end_anchor TEXT := '  -- 7. Record idempotent audit submission';
  v_end_repl TEXT := $end_r$  IF v_batch.shared_rounds THEN
    PERFORM public.internal_maybe_advance_shared_round(v_team.batch_id);
  END IF;

  -- 7. Record idempotent audit submission$end_r$;
BEGIN
  IF strpos(v_def, 'internal_maybe_advance_shared_round') = 0 THEN
    IF strpos(v_def, v_lap_anchor) > 0 THEN
      v_def := replace(v_def, v_lap_anchor, v_lap_repl);
    END IF;
    IF strpos(v_def, v_end_anchor) = 0 THEN
      RAISE EXCEPTION 'Cannot locate step 7 anchor inside rpc_submit_answer.';
    END IF;
    v_def := replace(v_def, v_end_anchor, v_end_repl);
    EXECUTE v_def;
  END IF;
END;
$patch_early$;
