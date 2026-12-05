-- Default the race to 35 minutes and let admins change it before the start.
ALTER TABLE public.batches ALTER COLUMN duration_sec SET DEFAULT 2100;

-- Scale the shared-round schedule to the batch duration. The 3300-second
-- template preserves the original relative stage lengths for any duration.
CREATE OR REPLACE FUNCTION public.internal_race_round(p_batch public.batches)
RETURNS TABLE(vault integer, stage integer, starts_at timestamptz, ends_at timestamptz)
LANGUAGE sql STABLE SET search_path = public
AS $$
  WITH template(vault, stage, first_sec, last_sec) AS (
    VALUES
      (1, 0,    0,  300), (1, 1,  300,  600), (1, 2,  600,  900),
      (1, 3,  900, 1200), (1, 4, 1200, 1500), (1, 5, 1500, 1560),
      (2, 0, 1560, 1980), (2, 1, 1980, 2400), (3, 0, 2400, 3300),
      (4, 0, 3300, 3300)
  ), scaled AS (
    SELECT
      t.vault,
      t.stage,
      round(t.first_sec::numeric * p_batch.duration_sec / 3300.0)::int AS first_sec,
      round(t.last_sec::numeric * p_batch.duration_sec / 3300.0)::int AS last_sec
    FROM template t
  )
  SELECT r.vault, r.stage, origin.start_time + make_interval(secs => r.first_sec),
         origin.start_time + make_interval(secs => r.last_sec)
  FROM scaled r
  CROSS JOIN LATERAL (SELECT p_batch.ends_at - make_interval(secs => p_batch.duration_sec) AS start_time) origin
  WHERE p_batch.shared_rounds AND p_batch.status IN ('RUNNING', 'PAUSED')
    AND COALESCE(p_batch.paused_at, statement_timestamp()) >= origin.start_time + make_interval(secs => r.first_sec)
  ORDER BY r.first_sec DESC
  LIMIT 1;
$$;

-- Preserve the duration configured by the admin instead of forcing 55 minutes.
CREATE OR REPLACE FUNCTION public.internal_start_shared_rounds()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.status IN ('DRAFT', 'LOBBY', 'COUNTDOWN') AND NEW.status IN ('COUNTDOWN', 'RUNNING') THEN
    NEW.shared_rounds := true;
    NEW.starts_at := COALESCE(NEW.starts_at, statement_timestamp());
    NEW.ends_at := NEW.starts_at + make_interval(secs => NEW.duration_sec);
  ELSIF OLD.status = 'PAUSED' AND NEW.status = 'RUNNING' AND OLD.shared_rounds THEN
    NEW.ends_at := OLD.ends_at + (statement_timestamp() - OLD.paused_at);
  END IF;
  RETURN NEW;
END;
$$;

-- Add SET_DURATION to the race director action RPC. Only available before the
-- race starts so the shared-round schedule cannot shift under active players.
DO $patch_duration$
DECLARE
  v_def TEXT := pg_get_functiondef('public.rpc_admin_batch_action(uuid,text,jsonb)'::REGPROCEDURE);
  v_set_duration TEXT := $set_duration$    WHEN 'SET_DURATION' THEN
      IF v_batch.status NOT IN ('DRAFT', 'LOBBY', 'COUNTDOWN') THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Duration can only be changed before the race starts.');
      END IF;
      IF COALESCE(p_meta->>'duration_minutes', '') !~ '^[0-9]+$' THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Duration must be a whole number of minutes.');
      END IF;
      v_duration_sec := (p_meta->>'duration_minutes')::INT * 60;
      IF v_duration_sec < 600 OR v_duration_sec > 7200 THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Duration must be between 10 and 120 minutes.');
      END IF;
      UPDATE public.batches
      SET
        duration_sec = v_duration_sec,
        ends_at = CASE
          WHEN v_batch.status = 'COUNTDOWN'
            THEN COALESCE(v_batch.starts_at, statement_timestamp()) + make_interval(secs => v_duration_sec)
          ELSE NULL
        END
      WHERE id = p_batch_id
      RETURNING * INTO v_batch;

      INSERT INTO public.race_events (batch_id, event_type, message, meta)
      VALUES (
        p_batch_id,
        'ANNOUNCEMENT',
        'Race duration set to ' || (v_duration_sec / 60) || ' minutes.',
        jsonb_build_object('duration_sec', v_duration_sec)
      );

$set_duration$;
BEGIN
  IF strpos(v_def, 'WHEN ''SET_DURATION'' THEN') = 0 THEN
    IF strpos(v_def, '  v_team_rec RECORD;') = 0 OR strpos(v_def, '    WHEN ''PAUSE'' THEN') = 0 THEN
      RAISE EXCEPTION 'Cannot install SET_DURATION action';
    END IF;
    v_def := replace(v_def, '  v_team_rec RECORD;', '  v_team_rec RECORD;' || chr(10) || '  v_duration_sec INT;');
    v_def := replace(v_def, '    WHEN ''PAUSE'' THEN', v_set_duration || '    WHEN ''PAUSE'' THEN');
    EXECUTE v_def;
  END IF;
END;
$patch_duration$;
