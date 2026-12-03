-- Vault 1 Game 3. Replay the exact 20 Hz controls rather than trusting a
-- reported score, position, sample count, or screenshot from the browser.
CREATE OR REPLACE FUNCTION public.internal_simulate_mars_rover(
  p_mission JSONB,
  p_run JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_pair JSONB;
  v_input INT;
  v_count INT;
  v_length INT := 0;
  v_tick INT := 0;
  v_last_input INT := 0;
  v_x DOUBLE PRECISION := -698;
  v_z DOUBLE PRECISION := 36;
  v_heading DOUBLE PRECISION := -.1;
  v_speed DOUBLE PRECISION := 0;
  v_battery DOUBLE PRECISION := 100;
  v_panel DOUBLE PRECISION := -.35;
  v_sun DOUBLE PRECISION := -.35;
  v_storm BOOLEAN;
  v_rough BOOLEAN;
  v_outpost BOOLEAN;
  v_alignment DOUBLE PRECISION;
  v_solar DOUBLE PRECISION;
  v_max_speed DOUBLE PRECISION;
  v_throttle INT;
  v_target DOUBLE PRECISION;
  v_accel DOUBLE PRECISION;
  v_next_x DOUBLE PRECISION;
  v_next_z DOUBLE PRECISION;
  v_sample INT := -1;
  v_candidate INT;
  v_sample_data JSONB;
  v_collected INT := 0;
  v_waypoints INT := 0;
  v_drill_ticks INT := 0;
  v_gauge INT;
  v_next_scan INT := 0;
  v_impact_until INT := 0;
  v_obstacles JSONB := (p_mission->'craters') || (p_mission->'rocks');
  v_storm_zone JSONB := p_mission->'storm';
  v_goal JSONB := p_mission->'goal';
BEGIN
  IF p_run IS NULL OR jsonb_typeof(p_run) <> 'array' THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Mission controls are missing.');
  END IF;
  IF jsonb_array_length(p_run) NOT BETWEEN 1 AND 6000 THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Invalid mission length.');
  END IF;

  FOR v_pair IN SELECT value FROM jsonb_array_elements(p_run) LOOP
    IF jsonb_typeof(v_pair) <> 'array' THEN
      RETURN jsonb_build_object('success', false, 'reason', 'Invalid mission controls.');
    END IF;
    IF jsonb_array_length(v_pair) <> 2
       OR jsonb_typeof(v_pair->0) <> 'number'
       OR jsonb_typeof(v_pair->1) <> 'number'
       OR (v_pair->>0) !~ '^[0-9]{1,3}$'
       OR (v_pair->>1) !~ '^[0-9]{1,4}$' THEN
      RETURN jsonb_build_object('success', false, 'reason', 'Invalid mission controls.');
    END IF;
    v_input := (v_pair->>0)::INT;
    v_count := (v_pair->>1)::INT;
    v_length := v_length + v_count;
    IF v_input > 511 OR v_count < 1 OR v_length >= 6000 THEN
      RETURN jsonb_build_object('success', false, 'reason', 'Invalid or expired rover run.');
    END IF;
  END LOOP;

  FOR v_pair IN SELECT value FROM jsonb_array_elements(p_run) LOOP
    v_input := (v_pair->>0)::INT;
    v_count := (v_pair->>1)::INT;
    FOR i IN 1..v_count LOOP
      v_tick := v_tick + 1;
      v_storm := (v_x - (v_storm_zone->>'x')::DOUBLE PRECISION)^2
               + (v_z - (v_storm_zone->>'z')::DOUBLE PRECISION)^2 <= (v_storm_zone->>'r')::DOUBLE PRECISION^2;
      v_rough := EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_mission->'rough') AS zone
        WHERE (v_x - (zone->>'x')::DOUBLE PRECISION)^2 + (v_z - (zone->>'z')::DOUBLE PRECISION)^2
           <= (zone->>'r')::DOUBLE PRECISION^2
      );
      v_max_speed := CASE WHEN v_rough THEN 18 WHEN v_storm THEN 24 ELSE 31 END;
      v_throttle := ((v_input & 1) <> 0)::INT - ((v_input & 2) <> 0)::INT;
      v_target := CASE WHEN (v_input & 256) <> 0 THEN 0
                       WHEN v_throttle < 0 THEN -.55 * v_max_speed ELSE v_throttle * v_max_speed END;
      v_accel := CASE WHEN (v_input & 256) <> 0 THEN 4 ELSE 1.7 END;
      v_speed := floor((v_speed + greatest(-v_accel, least(v_accel, v_target - v_speed))) * 10000 + .5) / 10000;
      v_heading := v_heading + (((v_input & 8) <> 0)::INT - ((v_input & 4) <> 0)::INT)
                   * (CASE WHEN v_rough THEN .073 ELSE .092 END) * (CASE WHEN v_speed < -1 THEN -1 ELSE 1 END);
      IF v_heading > pi() THEN v_heading := v_heading - 2 * pi();
      ELSIF v_heading < -pi() THEN v_heading := v_heading + 2 * pi(); END IF;
      v_heading := floor(v_heading * 10000 + .5) / 10000;

      v_next_x := greatest(-718, least(735, v_x + (cos(v_heading) * v_speed
                  + CASE WHEN v_storm AND abs(v_speed) > 1 THEN -1.35 ELSE 0 END) / 20));
      v_next_z := greatest(-85, least(85, v_z + (sin(v_heading) * v_speed
                  + CASE WHEN v_storm AND abs(v_speed) > 1 THEN 1.45 ELSE 0 END) / 20));
      IF EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_obstacles) AS obstacle
        WHERE (v_next_x - (obstacle->>'x')::DOUBLE PRECISION)^2
            + (v_next_z - (obstacle->>'z')::DOUBLE PRECISION)^2 <= (obstacle->>'r')::DOUBLE PRECISION^2
      ) THEN
        IF abs(v_speed) > 8 AND v_tick >= v_impact_until THEN
          v_battery := v_battery - 1.8;
          v_impact_until := v_tick + 14;
        END IF;
        v_speed := 0;
      ELSE
        v_x := floor(v_next_x * 10000 + .5) / 10000;
        v_z := floor(v_next_z * 10000 + .5) / 10000;
      END IF;

      v_sun := v_sun + .0016;
      IF v_sun > pi() THEN v_sun := v_sun - 2 * pi(); END IF;
      v_sun := floor(v_sun * 10000 + .5) / 10000;
      v_panel := v_panel + (((v_input & 32) <> 0)::INT - ((v_input & 16) <> 0)::INT) * .095;
      IF v_panel > pi() THEN v_panel := v_panel - 2 * pi();
      ELSIF v_panel < -pi() THEN v_panel := v_panel + 2 * pi(); END IF;
      v_panel := floor(v_panel * 10000 + .5) / 10000;
      v_alignment := abs(v_sun - v_panel);
      IF v_alignment > pi() THEN v_alignment := 2 * pi() - v_alignment; END IF;
      v_outpost := EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_mission->'outposts') AS zone
        WHERE (v_x - (zone->>'x')::DOUBLE PRECISION)^2 + (v_z - (zone->>'z')::DOUBLE PRECISION)^2
           <= (zone->>'r')::DOUBLE PRECISION^2
      );
      v_solar := CASE WHEN v_alignment <= .45 THEN
        (CASE WHEN v_outpost THEN 12 WHEN v_storm THEN 1.4 ELSE 4.2 END) * cos(v_alignment)
        ELSE 0 END;
      v_battery := v_battery + (v_solar - .38 - abs(v_speed) / 31 * (CASE WHEN v_rough THEN 3.3 ELSE 2.1 END)) / 20;

      IF (v_input & 64) <> 0 AND (v_last_input & 64) = 0 AND v_tick >= v_next_scan AND v_battery >= 3 THEN
        v_next_scan := v_tick + 120;
        v_battery := v_battery - 1.2;
      END IF;

      v_candidate := -1;
      IF abs(v_speed) <= 1.2 THEN
        SELECT (n - 1)::INT INTO v_candidate
        FROM jsonb_array_elements(p_mission->'samples') WITH ORDINALITY AS sample(site, n)
        WHERE (v_collected & (1 << (n - 1)::INT)) = 0
          AND (v_x - (site->>'x')::DOUBLE PRECISION)^2 + (v_z - (site->>'z')::DOUBLE PRECISION)^2 <= 169
        ORDER BY n LIMIT 1;
        v_candidate := coalesce(v_candidate, -1);
      END IF;
      IF v_candidate <> v_sample OR v_candidate = -1 THEN v_drill_ticks := 0; END IF;
      v_sample := v_candidate;
      IF v_sample >= 0 AND (v_input & 128) <> 0 THEN
        v_drill_ticks := v_drill_ticks + 1;
      ELSIF v_sample >= 0 AND v_drill_ticks > 0 THEN
        v_gauge := v_drill_ticks * 5 % 200;
        IF v_gauge > 100 THEN v_gauge := 200 - v_gauge; END IF;
        v_sample_data := p_mission->'samples'->v_sample;
        IF v_gauge BETWEEN (v_sample_data->>'low')::INT AND (v_sample_data->>'high')::INT THEN
          v_collected := v_collected | (1 << v_sample);
          v_sample := -1;
          v_battery := v_battery + 8;
        ELSE
          v_battery := v_battery - 1.5;
        END IF;
        v_drill_ticks := 0;
      END IF;

      SELECT v_waypoints | coalesce(bit_or(1 << (n - 1)::INT), 0) INTO v_waypoints
      FROM jsonb_array_elements(p_mission->'checkpoints') WITH ORDINALITY AS waypoint(site, n)
      WHERE (v_x - (site->>'x')::DOUBLE PRECISION)^2 + (v_z - (site->>'z')::DOUBLE PRECISION)^2 <= 100;

      v_last_input := v_input;
      v_battery := floor(greatest(0, least(100, v_battery)) * 10000 + .5) / 10000;
      IF v_battery <= 0 THEN
        RETURN jsonb_build_object('success', false, 'reason', 'Rover battery depleted.');
      END IF;
      IF v_collected = 7 AND (v_x - (v_goal->>'x')::DOUBLE PRECISION)^2
          + (v_z - (v_goal->>'z')::DOUBLE PRECISION)^2 <= (v_goal->>'r')::DOUBLE PRECISION^2 THEN
        IF v_tick <> v_length THEN
          RETURN jsonb_build_object('success', false, 'reason', 'Unexpected controls after arrival.');
        END IF;
        RETURN jsonb_build_object('success', true, 'cores', 3,
          'waypoints', length(replace(v_waypoints::BIT(4)::TEXT, '0', '')),
          'battery', v_battery, 'ticks', v_tick,
          'points', least(75, 55 + floor(v_battery / 10)::INT +
            length(replace(v_waypoints::BIT(4)::TEXT, '0', '')) * 2 + CASE WHEN v_tick <= 3600 THEN 2 ELSE 0 END));
      END IF;
    END LOOP;
  END LOOP;
  RETURN jsonb_build_object('success', false, 'reason', 'Deliver all three cores to the research station.');
END;
$$;

REVOKE ALL ON FUNCTION public.internal_simulate_mars_rover(JSONB, JSONB) FROM PUBLIC, anon, authenticated;

-- Preserve question IDs so existing seat assignments pick up the new game.
UPDATE public.question_bank
SET puzzle_type = 'mars_rover_crew', max_points = 75, max_attempts = 3,
    solution_payload = '{"mode":"rover_input_replay"}',
    public_payload = $mission$
{
  "route": [
    {
      "x": -700,
      "z": 36
    },
    {
      "x": -570,
      "z": 22
    },
    {
      "x": -450,
      "z": -14
    },
    {
      "x": -320,
      "z": -28
    },
    {
      "x": -190,
      "z": 10
    },
    {
      "x": -70,
      "z": 34
    },
    {
      "x": 60,
      "z": 14
    },
    {
      "x": 200,
      "z": -26
    },
    {
      "x": 330,
      "z": -12
    },
    {
      "x": 450,
      "z": 24
    },
    {
      "x": 560,
      "z": 8
    },
    {
      "x": 635,
      "z": -18
    },
    {
      "x": 715,
      "z": -4
    }
  ],
  "samples": [
    {
      "id": "S1",
      "name": "Olivine core",
      "x": -450,
      "z": -14,
      "low": 42,
      "high": 72
    },
    {
      "id": "S2",
      "name": "Ice-quartz vein",
      "x": -70,
      "z": 34,
      "low": 38,
      "high": 66
    },
    {
      "id": "S3",
      "name": "Bio-hematite",
      "x": 635,
      "z": -18,
      "low": 46,
      "high": 72
    }
  ],
  "checkpoints": [
    {
      "x": -570,
      "z": 22
    },
    {
      "x": -190,
      "z": 10
    },
    {
      "x": 330,
      "z": -12
    },
    {
      "x": 560,
      "z": 8
    }
  ],
  "outposts": [
    {
      "x": -180,
      "z": 14,
      "r": 16
    },
    {
      "x": 445,
      "z": 26,
      "r": 16
    }
  ],
  "craters": [
    {
      "x": -480,
      "z": 26,
      "r": 24
    },
    {
      "x": -360,
      "z": -64,
      "r": 26
    },
    {
      "x": -240,
      "z": -34,
      "r": 21
    },
    {
      "x": -110,
      "z": -18,
      "r": 22
    },
    {
      "x": 120,
      "z": 54,
      "r": 24
    },
    {
      "x": 260,
      "z": -68,
      "r": 24
    },
    {
      "x": 410,
      "z": -24,
      "r": 21
    },
    {
      "x": 590,
      "z": 44,
      "r": 24
    }
  ],
  "rocks": [
    {
      "x": -339,
      "z": -13,
      "r": 6
    },
    {
      "x": -303,
      "z": -36,
      "r": 6
    },
    {
      "x": -280,
      "z": -3,
      "r": 5
    },
    {
      "x": 113,
      "z": -13,
      "r": 6
    },
    {
      "x": 180,
      "z": -4,
      "r": 7
    },
    {
      "x": 237,
      "z": -34,
      "r": 5
    },
    {
      "x": 268,
      "z": -4,
      "r": 6
    },
    {
      "x": 316,
      "z": -28,
      "r": 5
    }
  ],
  "rough": [
    {
      "x": -330,
      "z": -22,
      "r": 46
    },
    {
      "x": 150,
      "z": -12,
      "r": 65
    },
    {
      "x": 520,
      "z": 14,
      "r": 42
    }
  ],
  "storm": {
    "x": 185,
    "z": -14,
    "r": 135
  },
  "goal": {
    "x": 715,
    "z": -4,
    "r": 14
  }
}
$mission$::JSONB || '{"title":"Mars Rover Crew","prompt":"Deliver three cores to the research station."}'::JSONB
WHERE vault = 1 AND stage = 2;

-- Install the new evaluator in the existing scoring transaction, preserving
-- action IDs, the official race clock, score credit and Vault 1 key logic.
DO $install$
DECLARE
  v_definition TEXT := pg_get_functiondef('public.rpc_submit_answer(uuid,uuid,text,jsonb)'::REGPROCEDURE);
  v_anchor TEXT := '    WHEN ''laser_maze'' THEN';
BEGIN
  IF strpos(v_definition, '''key_fragment''') = 0 OR strpos(v_definition, v_anchor) = 0 THEN
    RAISE EXCEPTION 'Apply Vault 1 key migration 007 before Mars Rover Crew.';
  END IF;
  IF strpos(v_definition, 'internal_simulate_mars_rover') = 0 THEN
    EXECUTE replace(v_definition, v_anchor, $branch$
    WHEN 'mars_rover_crew' THEN
      v_bot_res := public.internal_simulate_mars_rover(v_qb.public_payload, p_answer->'rover_run');
      v_extra := v_bot_res;
      IF COALESCE((v_bot_res->>'success')::BOOLEAN, FALSE) THEN
        v_is_correct := TRUE;
        v_earned_base := LEAST(v_qb.max_points, (v_bot_res->>'points')::INT);
        v_feedback := 'Mars Rover Crew cleared. Three cores delivered.';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := COALESCE(v_bot_res->>'reason', 'The rover run could not be verified.');
      END IF;

$branch$ || v_anchor);
  END IF;
END;
$install$;

-- If a team previously played the retired switchboard while still in Vault 1,
-- reopen Game 3. Keep historical points as credit and leave later vaults alone.
WITH repaired AS (
  UPDATE public.team_puzzles tp
  SET status = 'OPEN', attempts = 0, solved_at = NULL
  FROM public.teams t
  WHERE t.id = tp.team_id AND t.current_vault = 1 AND tp.vault = 1 AND tp.stage = 2
    AND (tp.status <> 'OPEN' OR tp.attempts <> 0)
    AND NOT EXISTS (
      SELECT 1 FROM public.submissions s
      WHERE s.team_id = tp.team_id AND s.question_id = tp.question_id AND s.submitted_payload ? 'rover_run'
    )
  RETURNING tp.team_id, tp.stage
)
UPDATE public.teams t
SET current_stage = least(t.current_stage, r.stage)
FROM repaired r
WHERE t.id = r.team_id AND t.current_vault = 1;
