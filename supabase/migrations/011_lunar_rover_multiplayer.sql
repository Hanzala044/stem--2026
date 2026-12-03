-- Vault 1 Game 3 (Lunar Rover Crew): Multiplayer Lunar Sample Hunt
-- Upgrades the single-player Mars traverse into a 20-pad lunar sample hunt where
-- points scale directly with how many hidden cores a team extracts.

DROP FUNCTION IF EXISTS public.internal_simulate_mars_rover(JSONB, JSONB);

CREATE OR REPLACE FUNCTION public.internal_simulate_mars_rover(
  p_mission JSONB,
  p_run JSONB,
  p_seat_no INT DEFAULT 1,
  p_claimed_mask INT DEFAULT 0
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
  v_safe_seat INT := greatest(1, least(20, coalesce(p_seat_no, 1)));
  v_slot INT := ((v_safe_seat - 1) * 7) % 20;
  v_theta DOUBLE PRECISION := (v_slot::DOUBLE PRECISION / 20.0) * pi() * 2.0;
  v_x DOUBLE PRECISION := round(cos(v_theta) * 275.0);
  v_z DOUBLE PRECISION := round(sin(v_theta) * 275.0);
  v_heading DOUBLE PRECISION;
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
  v_dist_center DOUBLE PRECISION;
  v_sample INT := -1;
  v_candidate INT;
  v_sample_data JSONB;
  v_collected INT := 0;
  v_claimed INT := greatest(0, coalesce(p_claimed_mask, 0));
  v_unavailable INT := 0;
  v_drill_ticks INT := 0;
  v_gauge INT;
  v_next_scan INT := 0;
  v_impact_until INT := 0;
  v_cores INT := 0;
  v_points INT := 0;
  v_obstacles JSONB := (p_mission->'craters') || (p_mission->'rocks');
  v_storm_zone JSONB := p_mission->'storm';
  v_goal JSONB := p_mission->'goal';
BEGIN
  v_heading := v_theta + pi();
  WHILE v_heading > pi() LOOP v_heading := v_heading - 2.0 * pi(); END LOOP;
  WHILE v_heading < -pi() LOOP v_heading := v_heading + 2.0 * pi(); END LOOP;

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
    IF v_input > 511 OR v_count < 1 OR v_length > 6000 THEN
      RETURN jsonb_build_object('success', false, 'reason', 'Invalid or expired rover run.');
    END IF;
  END LOOP;

  <<sim_loop>>
  FOR v_pair IN SELECT value FROM jsonb_array_elements(p_run) LOOP
    v_input := (v_pair->>0)::INT;
    v_count := (v_pair->>1)::INT;
    FOR i IN 1..v_count LOOP
      v_tick := v_tick + 1;
      IF v_tick >= 6000 THEN
        EXIT sim_loop;
      END IF;

      v_storm := (v_x - (v_storm_zone->>'x')::DOUBLE PRECISION)^2
               + (v_z - (v_storm_zone->>'z')::DOUBLE PRECISION)^2 <= (v_storm_zone->>'r')::DOUBLE PRECISION^2;
      v_rough := EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_mission->'rough') AS zone
        WHERE (v_x - (zone->>'x')::DOUBLE PRECISION)^2 + (v_z - (zone->>'z')::DOUBLE PRECISION)^2
           <= (zone->>'r')::DOUBLE PRECISION^2
      );

      v_max_speed := CASE WHEN v_rough THEN 22.0 ELSE 32.0 END;
      v_throttle := ((v_input & 1) <> 0)::INT - ((v_input & 2) <> 0)::INT;
      v_target := CASE WHEN (v_input & 256) <> 0 THEN 0.0
                       WHEN v_throttle < 0 THEN -.58 * v_max_speed ELSE v_throttle * v_max_speed END;
      v_accel := CASE WHEN (v_input & 256) <> 0 THEN 4.2 ELSE 1.9 END;
      v_speed := floor((v_speed + greatest(-v_accel, least(v_accel, v_target - v_speed))) * 10000 + .5) / 10000;

      v_heading := v_heading + (((v_input & 8) <> 0)::INT - ((v_input & 4) <> 0)::INT)
                   * (CASE WHEN v_rough THEN .08 ELSE .098 END) * (CASE WHEN v_speed < -1 THEN -1 ELSE 1 END);
      IF v_heading > pi() THEN v_heading := v_heading - 2.0 * pi();
      ELSIF v_heading < -pi() THEN v_heading := v_heading + 2.0 * pi(); END IF;
      v_heading := floor(v_heading * 10000 + .5) / 10000;

      v_next_x := v_x + (cos(v_heading) * v_speed) / 20.0;
      v_next_z := v_z + (sin(v_heading) * v_speed) / 20.0;
      v_dist_center := sqrt(v_next_x * v_next_x + v_next_z * v_next_z);
      IF v_dist_center > 335.0 THEN
        v_next_x := (v_next_x / v_dist_center) * 335.0;
        v_next_z := (v_next_z / v_dist_center) * 335.0;
      END IF;

      IF EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_obstacles) AS obstacle
        WHERE (v_next_x - (obstacle->>'x')::DOUBLE PRECISION)^2
            + (v_next_z - (obstacle->>'z')::DOUBLE PRECISION)^2 <= (obstacle->>'r')::DOUBLE PRECISION^2
      ) THEN
        IF abs(v_speed) > 8 AND v_tick >= v_impact_until THEN
          v_battery := v_battery - 1.5;
          v_impact_until := v_tick + 14;
        END IF;
        v_speed := 0;
      ELSE
        v_x := floor(v_next_x * 10000 + .5) / 10000;
        v_z := floor(v_next_z * 10000 + .5) / 10000;
      END IF;

      -- Sun drift & solar tracking
      v_sun := v_sun + .0014;
      IF v_sun > pi() THEN v_sun := v_sun - 2.0 * pi(); END IF;
      v_sun := floor(v_sun * 10000 + .5) / 10000;
      v_panel := v_panel + (((v_input & 32) <> 0)::INT - ((v_input & 16) <> 0)::INT) * .095;
      IF v_panel > pi() THEN v_panel := v_panel - 2.0 * pi();
      ELSIF v_panel < -pi() THEN v_panel := v_panel + 2.0 * pi(); END IF;
      v_panel := floor(v_panel * 10000 + .5) / 10000;
      v_alignment := abs(v_sun - v_panel);
      IF v_alignment > pi() THEN v_alignment := 2.0 * pi() - v_alignment; END IF;

      v_outpost := EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_mission->'outposts') AS zone
        WHERE (v_x - (zone->>'x')::DOUBLE PRECISION)^2 + (v_z - (zone->>'z')::DOUBLE PRECISION)^2
           <= (zone->>'r')::DOUBLE PRECISION^2
      ) OR (
        (v_x - (v_goal->>'x')::DOUBLE PRECISION)^2 + (v_z - (v_goal->>'z')::DOUBLE PRECISION)^2
           <= (v_goal->>'r')::DOUBLE PRECISION^2
      );
      v_solar := CASE WHEN v_alignment <= .45 THEN
        (CASE WHEN v_outpost THEN 13.0 WHEN v_storm THEN 1.2 ELSE 4.5 END) * cos(v_alignment)
        ELSE 0.0 END;
      v_battery := v_battery + (v_solar - .34 - (abs(v_speed) / 32.0) * (CASE WHEN v_rough THEN 2.9 ELSE 1.8 END)) / 20.0;

      -- LIDAR / Subsurface Pulse
      IF (v_input & 64) <> 0 AND (v_last_input & 64) = 0 AND v_tick >= v_next_scan AND v_battery >= 2.5 THEN
        v_next_scan := v_tick + 110;
        v_battery := v_battery - 1.0;
      END IF;

      -- Hidden Sample Drilling (parked within 14m, unclaimed)
      v_unavailable := v_collected | v_claimed;
      v_candidate := -1;
      IF abs(v_speed) <= 1.5 THEN
        SELECT (n - 1)::INT INTO v_candidate
        FROM jsonb_array_elements(p_mission->'samples') WITH ORDINALITY AS sample(site, n)
        WHERE (v_unavailable & (1 << (n - 1)::INT)) = 0
          AND (v_x - (site->>'x')::DOUBLE PRECISION)^2 + (v_z - (site->>'z')::DOUBLE PRECISION)^2 <= 196
        ORDER BY n LIMIT 1;
        v_candidate := coalesce(v_candidate, -1);
      END IF;

      IF v_candidate <> v_sample OR v_candidate = -1 THEN v_drill_ticks := 0; END IF;
      v_sample := v_candidate;
      IF v_sample >= 0 AND (v_input & 128) <> 0 THEN
        v_drill_ticks := v_drill_ticks + 1;
      ELSIF v_sample >= 0 AND v_drill_ticks > 0 THEN
        v_gauge := (v_drill_ticks * 5) % 200;
        IF v_gauge > 100 THEN v_gauge := 200 - v_gauge; END IF;
        v_sample_data := p_mission->'samples'->v_sample;
        IF v_gauge BETWEEN (v_sample_data->>'low')::INT AND (v_sample_data->>'high')::INT THEN
          v_collected := v_collected | (1 << v_sample);
          v_sample := -1;
          v_battery := v_battery + 6.0;
        ELSE
          v_battery := v_battery - 1.2;
        END IF;
        v_drill_ticks := 0;
      END IF;

      v_last_input := v_input;
      v_battery := floor(greatest(0, least(100, v_battery)) * 10000 + .5) / 10000;
      IF v_battery <= 0 THEN
        RETURN jsonb_build_object('success', false, 'reason', 'Rover battery depleted.');
      END IF;
    END LOOP;
  END LOOP sim_loop;

  v_cores := length(replace((v_collected & 1048575)::BIT(20)::TEXT, '0', ''));
  IF v_cores <= 0 THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Extract at least 1 lunar core before banking.');
  END IF;

  v_points := least(75, 10 + v_cores * 6 + floor(v_battery / 25.0)::INT);
  RETURN jsonb_build_object(
    'success', true,
    'cores', v_cores,
    'collected_mask', v_collected,
    'seat_no', v_safe_seat,
    'battery', v_battery,
    'ticks', v_tick,
    'points', v_points
  );
END;
$$;

UPDATE public.question_bank
SET public_payload = $mission$
{
  "samples": [
    { "id": "L01", "name": "Ilmenite Core", "mineral": "Titanium-Iron Oxide", "rarity": "Common", "x": -165, "z": -135, "low": 40, "high": 70 },
    { "id": "L02", "name": "Helium-3 Regolith", "mineral": "Solar Isotope", "rarity": "Ultra", "x": -95, "z": -195, "low": 44, "high": 70 },
    { "id": "L03", "name": "Anorthosite Shard", "mineral": "Highland Crust", "rarity": "Common", "x": 25, "z": -215, "low": 38, "high": 68 },
    { "id": "L04", "name": "KREEP Impact Glass", "mineral": "Rare Earth Melt", "rarity": "Rare", "x": 145, "z": -175, "low": 42, "high": 70 },
    { "id": "L05", "name": "Basalt Vesicle", "mineral": "Mare Lava Rock", "rarity": "Common", "x": 210, "z": -85, "low": 40, "high": 70 },
    { "id": "L06", "name": "Pyroxene Crystal", "mineral": "Silicate Vein", "rarity": "Common", "x": 225, "z": 35, "low": 38, "high": 68 },
    { "id": "L07", "name": "Olivine Mantle Core", "mineral": "Deep Regolith", "rarity": "Rare", "x": 175, "z": 145, "low": 42, "high": 70 },
    { "id": "L08", "name": "Helium-3 Pocket", "mineral": "Solar Isotope", "rarity": "Ultra", "x": 75, "z": 215, "low": 45, "high": 71 },
    { "id": "L09", "name": "Troctolite Node", "mineral": "Highland Mineral", "rarity": "Rare", "x": -55, "z": 220, "low": 40, "high": 68 },
    { "id": "L10", "name": "Regolith Breccia", "mineral": "Shocked Stone", "rarity": "Common", "x": -170, "z": 160, "low": 38, "high": 68 },
    { "id": "L11", "name": "Spinel Grain", "mineral": "Pink Aluminide", "rarity": "Rare", "x": -225, "z": 55, "low": 42, "high": 70 },
    { "id": "L12", "name": "Plagioclase Vein", "mineral": "Calcium Feldspar", "rarity": "Common", "x": -215, "z": -55, "low": 38, "high": 68 },
    { "id": "L13", "name": "Polar Water Ice", "mineral": "Shadow Crater Ice", "rarity": "Ultra", "x": -52, "z": -52, "low": 45, "high": 71 },
    { "id": "L14", "name": "Cryo Ice Core", "mineral": "Shadow Crater Ice", "rarity": "Ultra", "x": 58, "z": -48, "low": 44, "high": 70 },
    { "id": "L15", "name": "Shadow Sulfide", "mineral": "Basalt Deposit", "rarity": "Rare", "x": 64, "z": 54, "low": 42, "high": 70 },
    { "id": "L16", "name": "Frost Regolith", "mineral": "Subsurface Ice", "rarity": "Ultra", "x": -58, "z": 60, "low": 44, "high": 70 },
    { "id": "L17", "name": "Armalcolite Ore", "mineral": "Apollo Mineral", "rarity": "Rare", "x": -120, "z": 105, "low": 40, "high": 68 },
    { "id": "L18", "name": "Tranquillityite", "mineral": "Zircon Silicate", "rarity": "Rare", "x": 125, "z": 102, "low": 40, "high": 68 },
    { "id": "L19", "name": "Pyroclastic Bead", "mineral": "Volcanic Glass", "rarity": "Common", "x": 118, "z": -108, "low": 38, "high": 68 },
    { "id": "L20", "name": "Meteoritic Iron", "mineral": "Nickel-Iron Core", "rarity": "Rare", "x": -115, "z": -102, "low": 42, "high": 70 }
  ],
  "outposts": [
    { "x": -155, "z": 0, "r": 16 },
    { "x": 155, "z": 0, "r": 16 },
    { "x": 0, "z": -155, "r": 16 },
    { "x": 0, "z": 155, "r": 16 }
  ],
  "craters": [
    { "x": -195, "z": -100, "r": 20 },
    { "x": -135, "z": -165, "r": 22 },
    { "x": -35, "z": -190, "r": 19 },
    { "x": 95, "z": -185, "r": 21 },
    { "x": 190, "z": -130, "r": 22 },
    { "x": 200, "z": -20, "r": 18 },
    { "x": 195, "z": 95, "r": 21 },
    { "x": 120, "z": 180, "r": 20 },
    { "x": 10, "z": 195, "r": 19 },
    { "x": -110, "z": 185, "r": 22 },
    { "x": -195, "z": 105, "r": 20 },
    { "x": -195, "z": -5, "r": 18 },
    { "x": -85, "z": 0, "r": 16 },
    { "x": 85, "z": 0, "r": 16 }
  ],
  "rocks": [
    { "x": -125, "z": -65, "r": 5 },
    { "x": -75, "z": -125, "r": 6 },
    { "x": 0, "z": -98, "r": 5 },
    { "x": 82, "z": -120, "r": 6 },
    { "x": 132, "z": -58, "r": 5 },
    { "x": 135, "z": 52, "r": 6 },
    { "x": 78, "z": 128, "r": 5 },
    { "x": -15, "z": 108, "r": 6 },
    { "x": -82, "z": 132, "r": 5 },
    { "x": -132, "z": 58, "r": 6 },
    { "x": -28, "z": -74, "r": 5 },
    { "x": 35, "z": -70, "r": 5 },
    { "x": 38, "z": 72, "r": 5 },
    { "x": -34, "z": 76, "r": 5 },
    { "x": -150, "z": -185, "r": 6 },
    { "x": 160, "z": -145, "r": 6 },
    { "x": 155, "z": 165, "r": 6 },
    { "x": -148, "z": 182, "r": 6 }
  ],
  "rough": [
    { "x": -120, "z": -120, "r": 42 },
    { "x": 120, "z": -120, "r": 42 },
    { "x": 120, "z": 120, "r": 42 },
    { "x": -120, "z": 120, "r": 42 }
  ],
  "storm": { "x": 0, "z": 0, "r": 95 },
  "goal": { "x": 0, "z": 0, "r": 20 }
}
$mission$::JSONB || '{"title":"Lunar Rover Crew","prompt":"Drive from your perimeter pad, scan for hidden lunar samples, drill cores, and bank the largest haul before rivals claim them."}'::JSONB
WHERE vault = 1 AND stage = 2;

-- Upgrade the mars_rover_crew evaluator in rpc_submit_answer to pass seat_no + claimed_mask
DO $install$
DECLARE
  v_definition TEXT := pg_get_functiondef('public.rpc_submit_answer(uuid,uuid,text,jsonb)'::REGPROCEDURE);
  v_old_branch TEXT := $old$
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
$old$;
  v_new_branch TEXT := $new$
    WHEN 'mars_rover_crew' THEN
      v_bot_res := public.internal_simulate_mars_rover(
        v_qb.public_payload,
        p_answer->'rover_run',
        v_team.seat_no,
        CASE WHEN COALESCE(p_answer->>'claimed_mask', '') ~ '^[0-9]{1,7}$' THEN (p_answer->>'claimed_mask')::INT ELSE 0 END
      );
      v_extra := v_bot_res;
      IF COALESCE((v_bot_res->>'success')::BOOLEAN, FALSE) THEN
        v_is_correct := TRUE;
        v_earned_base := LEAST(v_qb.max_points, (v_bot_res->>'points')::INT);
        v_feedback := 'Lunar Rover Crew cleared. ' || COALESCE(v_bot_res->>'cores', '1') || ' lunar cores banked.';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := COALESCE(v_bot_res->>'reason', 'The rover run could not be verified.');
      END IF;
$new$;
  v_anchor TEXT := '    WHEN ''laser_maze'' THEN';
BEGIN
  IF strpos(v_definition, '''key_fragment''') = 0 OR strpos(v_definition, v_anchor) = 0 THEN
    RAISE EXCEPTION 'Apply Vault 1 key migration 007 before Lunar Rover Crew.';
  END IF;

  IF strpos(v_definition, 'v_team.seat_no') > 0 AND strpos(v_definition, 'Lunar Rover Crew cleared.') > 0 THEN
    -- Already upgraded
    NULL;
  ELSIF strpos(v_definition, v_old_branch) > 0 THEN
    EXECUTE replace(v_definition, v_old_branch, v_new_branch);
  ELSIF strpos(v_definition, 'internal_simulate_mars_rover') = 0 THEN
    EXECUTE replace(v_definition, v_anchor, v_new_branch || E'\n' || v_anchor);
  ELSE
    RAISE EXCEPTION 'Could not locate expected mars_rover_crew branch in rpc_submit_answer.';
  END IF;
END;
$install$;
