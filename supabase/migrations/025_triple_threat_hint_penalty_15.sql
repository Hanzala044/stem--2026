-- Reduce the Phrase Hunter hint penalty from 40 to 15 points.
-- The live server remains authoritative, so this must match the client scoring.
DO $triple_hint$
DECLARE
  v_definition TEXT;
BEGIN
  v_definition := pg_get_functiondef(
    'public.internal_simulate_triple_threat(jsonb,jsonb,jsonb)'::regprocedure
  );

  IF strpos(v_definition, 'CASE WHEN v_hint THEN 40 ELSE 0 END') > 0 THEN
    v_definition := replace(
      v_definition,
      'CASE WHEN v_hint THEN 40 ELSE 0 END',
      'CASE WHEN v_hint THEN 15 ELSE 0 END'
    );
    EXECUTE v_definition;
  END IF;
END;
$triple_hint$;
