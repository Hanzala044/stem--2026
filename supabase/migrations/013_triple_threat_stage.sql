-- Vault 1 Game 5 (Triple Threat): Replaces Stage 4 warm-up routing with
-- Code Heist: Triple Threat (Memory Matrix, Phrase Hunter, Word Ninja) and
-- authoritative PostgreSQL verification.

CREATE OR REPLACE FUNCTION public.internal_simulate_triple_threat(
  p_mission JSONB,
  p_solution JSONB,
  p_run JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_round_lives JSONB := COALESCE(p_run->'l1_round_lives', '[]'::JSONB);
  v_l2_answers JSONB := COALESCE(p_run->'l2_answers', '[]'::JSONB);
  v_l3_events JSONB := COALESCE(p_run->'l3_events', '[]'::JSONB);
  v_prev_life INT := 3;
  v_cur_life INT;
  v_i INT;
  v_l1_score INT := 0;
  v_l2_score INT := 0;
  v_l2_solved INT := 0;
  v_l3_score INT := 0;
  v_ans JSONB;
  v_rid TEXT;
  v_seen_ids TEXT[] := ARRAY[]::TEXT[];
  v_norm TEXT;
  v_left DOUBLE PRECISION;
  v_hint BOOLEAN;
  v_rebus_map JSONB := COALESCE(p_solution->'rebus_answers', '{}'::JSONB);
  v_allowed_ids JSONB := COALESCE(p_mission->'rebus_ids', '[]'::JSONB);
  v_word_pool CONSTANT TEXT[] := ARRAY[
    'TURBO','NITRO','CODING','MATRIX','ROCKET','GALAXY','PIXEL','NINJA',
    'THUNDER','DRAGON','CIRCUIT','PLANET','ENERGY','SIGNAL','VECTOR',
    'QUANTUM','FUTURE','LAUNCH','ORBIT','SPARK','LASER','ATOM',
    'HEIST','PYTHON','KERNEL','BINARY','SPRINT','SERVER','CIPHER','DRIFT'
  ];
  v_ev JSONB;
  v_ev_type TEXT;
  v_word TEXT;
  v_is_bonus BOOLEAN;
  v_spd INT;
  v_combo INT := 0;
  v_slashed INT := 0;
  v_drops INT := 0;
  v_bonus_count INT := 0;
  v_max_combo INT := 0;
  v_mult NUMERIC;
  v_raw_total INT;
  v_points INT;
BEGIN
  IF p_run IS NULL OR jsonb_typeof(p_run) <> 'object' THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Triple Threat telemetry payload is missing.');
  END IF;

  -- 1. Validate Memory Matrix (5 rounds cleared, non-increasing lives in 1..3)
  IF jsonb_typeof(v_round_lives) <> 'array' OR jsonb_array_length(v_round_lives) <> 5 THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Complete all 5 Memory Matrix rounds before banking.');
  END IF;

  FOR v_i IN 0..4 LOOP
    IF jsonb_typeof(v_round_lives->v_i) <> 'number' THEN
      RETURN jsonb_build_object('success', false, 'reason', 'Invalid Memory Matrix telemetry.');
    END IF;
    v_cur_life := (v_round_lives->>v_i)::INT;
    IF v_cur_life < 1 OR v_cur_life > v_prev_life THEN
      RETURN jsonb_build_object('success', false, 'reason', 'Memory Matrix life sequence out of bounds.');
    END IF;
    v_prev_life := v_cur_life;
    v_l1_score := v_l1_score + (v_i + 3) * 100 + CASE WHEN v_cur_life = 3 THEN 50 ELSE 0 END;
  END LOOP;

  -- 2. Verify Phrase Hunter Rebus Decodes
  IF jsonb_typeof(v_l2_answers) <> 'array' OR jsonb_array_length(v_l2_answers) > 10 THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Invalid Phrase Hunter telemetry.');
  END IF;

  FOR v_ans IN SELECT value FROM jsonb_array_elements(v_l2_answers) LOOP
    v_rid := COALESCE(v_ans->>'id', '');
    IF v_rid = '' OR v_rid = ANY(v_seen_ids) THEN
      CONTINUE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_allowed_ids) a WHERE a = v_rid) THEN
      CONTINUE;
    END IF;
    v_seen_ids := array_append(v_seen_ids, v_rid);

    v_norm := trim(regexp_replace(regexp_replace(lower(COALESCE(v_ans->>'answer', '')), '[^a-z ]', '', 'g'), '\s+', ' ', 'g'));
    IF v_norm <> '' AND EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(COALESCE(v_rebus_map->v_rid, '[]'::JSONB)) ok
      WHERE trim(regexp_replace(regexp_replace(lower(ok), '[^a-z ]', '', 'g'), '\s+', ' ', 'g')) = v_norm
    ) THEN
      v_left := greatest(0.0, least(30.0, COALESCE((v_ans->>'time_left')::DOUBLE PRECISION, 0.0)));
      v_hint := COALESCE((v_ans->>'hint_used')::BOOLEAN, false);
      v_l2_score := v_l2_score + greatest(60, 100 + ceil(v_left)::INT * 5 - CASE WHEN v_hint THEN 40 ELSE 0 END);
      v_l2_solved := v_l2_solved + 1;
    END IF;
  END LOOP;

  -- 3. Verify Word Ninja Combat Telemetry
  IF jsonb_typeof(v_l3_events) <> 'array' OR jsonb_array_length(v_l3_events) > 75 THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Word Ninja telemetry exceeded sprint cap.');
  END IF;

  FOR v_ev IN SELECT value FROM jsonb_array_elements(v_l3_events) LOOP
    v_ev_type := COALESCE(v_ev->>'t', '');
    IF v_ev_type = 'drop' THEN
      v_drops := v_drops + 1;
      IF v_drops > 5 THEN
        RETURN jsonb_build_object('success', false, 'reason', 'Invalid drop count in Word Ninja telemetry.');
      END IF;
      v_combo := 0;
      v_l3_score := greatest(0, v_l3_score - 50);
    ELSIF v_ev_type = 'slash' THEN
      v_word := upper(trim(COALESCE(v_ev->>'word', '')));
      IF NOT (v_word = ANY(v_word_pool)) THEN
        RETURN jsonb_build_object('success', false, 'reason', 'Unknown target word in telemetry.');
      END IF;
      v_slashed := v_slashed + 1;
      v_combo := v_combo + 1;
      IF v_combo > v_max_combo THEN
        v_max_combo := v_combo;
      END IF;
      v_is_bonus := COALESCE((v_ev->>'bonus')::BOOLEAN, false);
      IF v_is_bonus THEN
        v_bonus_count := v_bonus_count + 1;
        IF v_bonus_count > floor((v_slashed + v_drops + 6) / 7)::INT THEN
          RETURN jsonb_build_object('success', false, 'reason', 'Unexpected Apex target cadence.');
        END IF;
      END IF;
      v_mult := CASE WHEN v_combo >= 8 THEN 1.5 WHEN v_combo >= 4 THEN 1.25 ELSE 1.0 END;
      v_spd := greatest(0, least(100, round(COALESCE((v_ev->>'speed_pts')::NUMERIC, 0))::INT));
      v_l3_score := v_l3_score + round((100 + v_spd) * (CASE WHEN v_is_bonus THEN 1.5 ELSE 1.0 END) * v_mult)::INT;
    END IF;
  END LOOP;

  v_raw_total := v_l1_score + v_l2_score + v_l3_score;
  v_points := least(75, greatest(15, 15 + floor((v_raw_total::NUMERIC / 5200.0) * 60.0)::INT));

  RETURN jsonb_build_object(
    'success', true,
    'l1_score', v_l1_score,
    'l2_score', v_l2_score,
    'l2_solved', v_l2_solved,
    'l3_score', v_l3_score,
    'l3_slashed', v_slashed,
    'l3_drops', v_drops,
    'l3_max_combo', v_max_combo,
    'raw_total', v_raw_total,
    'points', v_points
  );
END;
$$;

REVOKE ALL ON FUNCTION public.internal_simulate_triple_threat(JSONB, JSONB, JSONB) FROM PUBLIC, anon, authenticated;

-- Upgrade Vault 1 Stage 4 (8 neighboring-PC variants) to Triple Threat
UPDATE public.question_bank
SET puzzle_type = 'triple_threat',
    max_points = 75,
    max_attempts = 3,
    public_payload = jsonb_build_object(
      'title', 'Triple Threat',
      'prompt', 'Clear Memory Matrix, Phrase Hunter, and Word Ninja to forge Fragment 5.',
      'rebus_ids', CASE right(id, 2)
        WHEN '01' THEN '["rb_box","rb_moon","rb_stand","rb_mind","rb_read"]'::JSONB
        WHEN '02' THEN '["rb_moon","rb_stand","rb_heels","rb_mind","rb_box"]'::JSONB
        WHEN '03' THEN '["rb_stand","rb_read","rb_box","rb_split","rb_moon"]'::JSONB
        WHEN '04' THEN '["rb_mind","rb_box","rb_cycle","rb_stand","rb_read"]'::JSONB
        WHEN '05' THEN '["rb_read","rb_heels","rb_moon","rb_box","rb_mind"]'::JSONB
        WHEN '06' THEN '["rb_heels","rb_split","rb_stand","rb_read","rb_box"]'::JSONB
        WHEN '07' THEN '["rb_split","rb_cycle","rb_mind","rb_moon","rb_read"]'::JSONB
        ELSE '["rb_cycle","rb_box","rb_heels","rb_stand","rb_moon"]'::JSONB
      END
    ),
    solution_payload = $sol$
{
  "rebus_answers": {
    "rb_box": ["think outside the box", "thinking outside the box"],
    "rb_moon": ["once in a blue moon"],
    "rb_stand": ["i understand", "understand"],
    "rb_mind": ["mind over matter"],
    "rb_read": ["reading between the lines", "reading between lines"],
    "rb_heels": ["head over heels"],
    "rb_split": ["banana split"],
    "rb_cycle": ["tricycle", "tri cycle"]
  }
}
$sol$::JSONB
WHERE vault = 1 AND stage = 4;

-- Install triple_threat branch inside rpc_submit_answer cleanly
DO $install$
DECLARE
  v_definition TEXT := pg_get_functiondef('public.rpc_submit_answer(uuid,uuid,text,jsonb)'::REGPROCEDURE);
  v_anchor TEXT := '    WHEN ''laser_maze'' THEN';
  v_branch TEXT := $branch$
    WHEN 'triple_threat' THEN
      v_bot_res := public.internal_simulate_triple_threat(v_qb.public_payload, v_qb.solution_payload, p_answer->'triple_run');
      v_extra := v_bot_res;
      IF COALESCE((v_bot_res->>'success')::BOOLEAN, FALSE) THEN
        v_is_correct := TRUE;
        v_earned_base := LEAST(v_qb.max_points, (v_bot_res->>'points')::INT);
        v_feedback := 'Triple Threat cleared. Telemetry verified (' || COALESCE(v_bot_res->>'raw_total', '0') || ' raw).';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := COALESCE(v_bot_res->>'reason', 'Triple Threat telemetry could not be verified.');
      END IF;

$branch$;
BEGIN
  IF strpos(v_definition, '''key_fragment''') = 0 OR strpos(v_definition, v_anchor) = 0 THEN
    RAISE EXCEPTION 'Apply Vault 1 key migration 007 before Triple Threat.';
  END IF;
  IF strpos(v_definition, 'internal_simulate_triple_threat') = 0 THEN
    EXECUTE replace(v_definition, v_anchor, v_branch || v_anchor);
  END IF;
END;
$install$;

-- Reconcile stage 4 for any in-progress Vault 1 teams that still hold the retired warm-up route
WITH repaired AS (
  UPDATE public.team_puzzles tp
  SET status = 'OPEN', attempts = 0, solved_at = NULL
  FROM public.teams t
  WHERE t.id = tp.team_id AND t.current_vault = 1 AND tp.vault = 1 AND tp.stage = 4
    AND (tp.status <> 'OPEN' OR tp.attempts <> 0)
    AND NOT EXISTS (
      SELECT 1 FROM public.submissions s
      WHERE s.team_id = tp.team_id AND s.question_id = tp.question_id AND s.submitted_payload ? 'triple_run'
    )
  RETURNING tp.team_id, tp.stage
)
UPDATE public.teams t
SET current_stage = least(t.current_stage, r.stage)
FROM repaired r
WHERE t.id = r.team_id AND t.current_vault = 1;
