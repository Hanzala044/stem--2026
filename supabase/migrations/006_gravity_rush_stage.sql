-- ============================================================================
-- STEM26 / CODE HEIST — Migration 006: GRAVITY RUSH (Second Mini-Game)
-- Replaces Vault 1 Stage 1 quiz with the interactive GRAVITY RUSH planetary
-- ballistic simulation game, production 14-question STEM diagnostic bank,
-- and authoritative PostgreSQL physics verification.
-- ============================================================================

-- 1. Authoritative server-side physics verifier for GRAVITY RUSH
CREATE OR REPLACE FUNCTION public.internal_simulate_gravity_rush(
  p_payload JSONB,
  p_landings JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_missions JSONB := COALESCE(p_payload->'missions', '[]'::JSONB);
  v_mission_count INT;
  v_i INT;
  v_j INT;
  v_s INT;
  v_mission JSONB;
  v_landing JSONB;
  v_pid TEXT;
  v_submitted_pid TEXT;
  v_g DOUBLE PRECISION;
  v_pad_x DOUBLE PRECISION;
  v_pad_radius DOUBLE PRECISION;
  v_angle DOUBLE PRECISION;
  v_power DOUBLE PRECISION;
  v_v0 DOUBLE PRECISION;
  v_rad DOUBLE PRECISION;
  v_vx DOUBLE PRECISION;
  v_vy DOUBLE PRECISION;
  v_x_land DOUBLE PRECISION;
  v_dist DOUBLE PRECISION;
  v_acc DOUBLE PRECISION;
  v_retries INT;
  v_quiz_bonus INT;
  v_m_pts INT;
  v_total_pts INT := 0;
  v_obstacles JSONB;
  v_obs JSONB;
  v_obs_x DOUBLE PRECISION;
  v_obs_w DOUBLE PRECISION;
  v_obs_h DOUBLE PRECISION;
  v_obs_left DOUBLE PRECISION;
  v_obs_right DOUBLE PRECISION;
  v_sx DOUBLE PRECISION;
  v_t DOUBLE PRECISION;
  v_h DOUBLE PRECISION;
BEGIN
  IF jsonb_typeof(v_missions) <> 'array' OR jsonb_array_length(v_missions) = 0 THEN
    RETURN jsonb_build_object('success', false, 'reason', 'No planetary missions configured.');
  END IF;

  IF jsonb_typeof(p_landings) <> 'array' THEN
    RETURN jsonb_build_object('success', false, 'reason', 'Missing telemetry landing records.');
  END IF;

  v_mission_count := jsonb_array_length(v_missions);
  IF jsonb_array_length(p_landings) < v_mission_count THEN
    RETURN jsonb_build_object('success', false, 'reason', 'All orbital sector landings must be completed first.');
  END IF;

  FOR v_i IN 0..(v_mission_count - 1) LOOP
    v_mission := v_missions->v_i;
    v_landing := p_landings->v_i;
    v_pid := LOWER(TRIM(COALESCE(v_mission->>'planet_id', 'earth')));
    v_submitted_pid := LOWER(TRIM(COALESCE(v_landing->>'planet_id', '')));

    IF v_submitted_pid <> v_pid THEN
      RETURN jsonb_build_object(
        'success', false,
        'reason', 'Telemetry sector mismatch: expected ' || UPPER(v_pid) || '.'
      );
    END IF;

    v_g := CASE v_pid
      WHEN 'moon' THEN 1.62
      WHEN 'earth' THEN 9.81
      WHEN 'mars' THEN 3.71
      WHEN 'jupiter' THEN 24.79
      ELSE 9.81
    END;

    v_pad_x := COALESCE((v_mission->>'pad_x')::DOUBLE PRECISION, 990.0);
    v_pad_radius := COALESCE((v_mission->>'pad_radius')::DOUBLE PRECISION, 56.0);

    v_angle := COALESCE((v_landing->>'angle')::DOUBLE PRECISION, 0.0);
    v_power := COALESCE((v_landing->>'power')::DOUBLE PRECISION, 0.0);

    IF v_angle < 10.0 OR v_angle > 85.0 OR v_power < 10.0 OR v_power > 100.0 THEN
      RETURN jsonb_build_object(
        'success', false,
        'reason', 'Out-of-bounds launch parameters on ' || UPPER(v_pid) || '.'
      );
    END IF;

    v_v0 := 18.0 + ((v_power - 10.0) / 90.0) * 150.0;
    v_rad := radians(v_angle);
    v_vx := v_v0 * cos(v_rad);
    v_vy := v_v0 * sin(v_rad);
    v_x_land := 145.0 + (v_v0 * v_v0 * sin(2.0 * v_rad)) / v_g;

    IF v_x_land > 1330.0 OR v_x_land < 95.0 THEN
      RETURN jsonb_build_object(
        'success', false,
        'reason', 'Probe exited telemetry bounds on ' || UPPER(v_pid) || '.'
      );
    END IF;

    -- Verify obstacle clearance (matching TypeScript canvas collision box)
    v_obstacles := v_mission->'obstacles';
    IF jsonb_typeof(v_obstacles) = 'array' AND jsonb_array_length(v_obstacles) > 0 THEN
      FOR v_j IN 0..(jsonb_array_length(v_obstacles) - 1) LOOP
        v_obs := v_obstacles->v_j;
        v_obs_x := COALESCE((v_obs->>'x')::DOUBLE PRECISION, 500.0);
        v_obs_w := COALESCE((v_obs->>'width')::DOUBLE PRECISION, 64.0);
        v_obs_h := COALESCE((v_obs->>'height')::DOUBLE PRECISION, 120.0);
        v_obs_left := v_obs_x - v_obs_w * 0.44 - 14.0;
        v_obs_right := v_obs_x + v_obs_w * 0.44 + 14.0;

        IF v_x_land >= v_obs_left AND 145.0 <= v_obs_right THEN
          FOR v_s IN 0..4 LOOP
            v_sx := v_obs_left + (v_obs_right - v_obs_left) * (v_s::DOUBLE PRECISION / 4.0);
            IF v_sx > 145.0 AND v_sx < v_x_land THEN
              v_t := (v_sx - 145.0) / GREATEST(0.01, v_vx);
              v_h := v_vy * v_t - 0.5 * v_g * v_t * v_t;
              IF v_h < (v_obs_h - 8.0) THEN
                RETURN jsonb_build_object(
                  'success', false,
                  'reason', 'Trajectory struck terrain mesa on ' || UPPER(v_pid) || '.'
                );
              END IF;
            END IF;
          END LOOP;
        END IF;
      END LOOP;
    END IF;

    v_dist := ABS(v_x_land - v_pad_x);
    IF v_dist > (v_pad_radius + 6.0) THEN
      RETURN jsonb_build_object(
        'success', false,
        'reason', UPPER(v_pid) || ' landing missed target pad by ' || ROUND(v_dist::NUMERIC, 1) || ' m.'
      );
    END IF;

    v_acc := GREATEST(0.0, 1.0 - LEAST(1.0, v_dist / GREATEST(1.0, v_pad_radius)));
    v_retries := GREATEST(0, COALESCE((v_landing->>'retries')::INT, 0));
    v_quiz_bonus := CASE WHEN COALESCE((v_landing->>'quiz_bonus')::BOOLEAN, FALSE) THEN 10 ELSE 0 END;
    v_m_pts := GREATEST(15, LEAST(50, ROUND(22 + v_acc * 18 + v_quiz_bonus - LEAST(12, v_retries * 4))::INT));
    v_total_pts := v_total_pts + v_m_pts;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'missions_cleared', v_mission_count,
    'total_points', v_total_pts
  );
END;
$$;


-- 2. Shared production PUC/STEM diagnostic bank + 8 variant configs for Vault 1 Stage 1
WITH bank AS (
  SELECT '[
    {
      "planet": "earth",
      "q": "Neglecting atmospheric drag, which launch angle maximizes horizontal range on level terrain?",
      "options": ["30 deg", "45 deg", "60 deg", "75 deg"],
      "correct": 1,
      "explanation": "In Range R = (v0^2 * sin(2*theta))/g, sin(2*theta) peaks at 1 when 2*theta = 90 deg, giving theta = 45 deg."
    },
    {
      "planet": "earth",
      "q": "Two probes are fired at the same speed v0 at 30 deg and 60 deg on Earth. How do their horizontal ranges compare?",
      "options": ["30 deg goes farther", "60 deg goes farther", "Both achieve the exact same range", "60 deg doubles the range"],
      "correct": 2,
      "explanation": "Complementary angles (theta and 90 deg - theta) produce identical horizontal range since sin(60 deg) = sin(120 deg)."
    },
    {
      "planet": "moon",
      "q": "Why does the lander remain airborne ~6x longer on the Moon than on Earth for the same launch velocity?",
      "options": ["Higher atmospheric drag", "Lower gravitational acceleration (1.62 m/s^2)", "Stronger magnetic field", "Lower lander inertia"],
      "correct": 1,
      "explanation": "Flight time T = (2*v0*sin(theta))/g is inversely proportional to g. Moon 1.62 m/s^2 is ~1/6th of Earth."
    },
    {
      "planet": "moon",
      "q": "On the airless Moon, a probe launches at 36 m/s at 45 deg. Roughly what is its maximum horizontal range (g = 1.62 m/s^2)?",
      "options": ["200 m", "400 m", "800 m", "1600 m"],
      "correct": 2,
      "explanation": "R = (36^2 * sin(90 deg)) / 1.62 = 1296 / 1.62 = 800 m."
    },
    {
      "planet": "mars",
      "q": "What is the approximate surface gravitational acceleration (g) on Mars?",
      "options": ["1.62 m/s^2", "3.71 m/s^2", "9.81 m/s^2", "24.79 m/s^2"],
      "correct": 1,
      "explanation": "Mars has a surface gravity of ~3.71 m/s^2, roughly 38% of Earth gravitational pull."
    },
    {
      "planet": "mars",
      "q": "To clear a tall canyon mesa mid-flight while landing at the same pad distance, how should you adjust your launch?",
      "options": ["Decrease angle below 45 deg", "Increase pitch angle above 45 deg & tune thrust", "Keep pitch at 15 deg", "Reduce thrust to minimum"],
      "correct": 1,
      "explanation": "A lofted trajectory (theta > 45 deg) raises the apex height H = (v0^2 * sin^2(theta))/(2g) to clear obstacles."
    },
    {
      "planet": "jupiter",
      "q": "How does Jupiter 24.79 m/s^2 gravity affect horizontal range compared to Earth at identical thrust?",
      "options": ["Range increases 2.5x", "Range stays identical", "Range drops to ~39.5% of Earth", "Lander achieves orbit"],
      "correct": 2,
      "explanation": "Because R is proportional to 1/g, Jupiter 2.53x stronger gravity reduces horizontal range to 9.81/24.79 = 39.5%."
    },
    {
      "planet": "jupiter",
      "q": "If Jupiter g is ~24.8 m/s^2 and Earth g is 9.81 m/s^2, how much potential energy is needed to reach the same apex height H?",
      "options": ["Same energy", "About 2.5x more energy", "Half the energy", "10x more energy"],
      "correct": 1,
      "explanation": "Potential energy at apex is m*g*H, which scales linearly with g (24.8 / 9.81 = 2.53x)."
    },
    {
      "planet": "any",
      "q": "During ideal ballistic flight, which velocity component remains constant throughout the trajectory?",
      "options": ["Vertical velocity (vy)", "Horizontal velocity (vx)", "Total speed (v)", "Vertical acceleration"],
      "correct": 1,
      "explanation": "Gravity acts strictly vertically downward, so horizontal acceleration ax = 0 and vx = v0*cos(theta) stays constant."
    },
    {
      "planet": "any",
      "q": "At the highest point (apex) of a parabolic trajectory, what is the lander vertical velocity (vy)?",
      "options": ["Equal to v0", "Maximum", "0 m/s", "Equal to -g"],
      "correct": 2,
      "explanation": "At the apex, upward vertical motion momentarily halts before descent begins, so vy = 0 m/s."
    },
    {
      "planet": "any",
      "q": "Doubling initial launch speed (v0) while keeping pitch angle and gravity fixed changes horizontal range by:",
      "options": ["2x", "4x", "0.5x", "No change"],
      "correct": 1,
      "explanation": "Since R = (v0^2 * sin(2*theta))/g, range scales with the square of v0 (2^2 = 4x)."
    },
    {
      "planet": "any",
      "q": "For a projectile returning to the same elevation, total flight time T equals:",
      "options": ["(v0*cos(theta)) / g", "(2*v0*sin(theta)) / g", "(v0^2*sin(2*theta)) / g", "v0 / (2g)"],
      "correct": 1,
      "explanation": "Time to apex is (v0*sin(theta))/g; symmetric descent doubles it to T = (2*v0*sin(theta))/g."
    },
    {
      "planet": "any",
      "q": "What is the acceleration vector of a spacecraft at the exact apex of a ballistic arc?",
      "options": ["0 m/s^2", "g downward", "v0*cos(theta) horizontal", "g upward"],
      "correct": 1,
      "explanation": "Even when vy = 0 at the apex, gravity continuously accelerates the spacecraft downward at g."
    },
    {
      "planet": "any",
      "q": "Which expression gives the maximum altitude H reached by a lander launched at speed v0 and angle theta?",
      "options": ["(v0^2 * sin^2(theta)) / (2g)", "(v0 * sin(theta)) / g", "(v0^2 * cos^2(theta)) / g", "(2 * v0^2 * sin(theta)) / g"],
      "correct": 0,
      "explanation": "Using vy^2 = v0y^2 - 2gH with vy = 0 at apex yields H = (v0^2 * sin^2(theta))/(2g)."
    }
  ]'::JSONB AS qbank
),
variants(qid, missions_json) AS (
  VALUES
    (
      'v1_s1_bin_01',
      '[
        {"planet_id": "earth", "pad_x": 960, "pad_radius": 58, "obstacles": []},
        {"planet_id": "mars", "pad_x": 1030, "pad_radius": 54, "obstacles": [{"x": 485, "width": 82, "height": 155}, {"x": 695, "width": 64, "height": 112}]}
      ]'::JSONB
    ),
    (
      'v1_s1_bin_02',
      '[
        {"planet_id": "moon", "pad_x": 1010, "pad_radius": 56, "obstacles": []},
        {"planet_id": "mars", "pad_x": 990, "pad_radius": 54, "obstacles": [{"x": 465, "width": 80, "height": 150}, {"x": 685, "width": 64, "height": 118}]}
      ]'::JSONB
    ),
    (
      'v1_s1_bin_03',
      '[
        {"planet_id": "earth", "pad_x": 1020, "pad_radius": 58, "obstacles": []},
        {"planet_id": "jupiter", "pad_x": 830, "pad_radius": 56, "obstacles": []}
      ]'::JSONB
    ),
    (
      'v1_s1_bin_04',
      '[
        {"planet_id": "moon", "pad_x": 960, "pad_radius": 56, "obstacles": []},
        {"planet_id": "jupiter", "pad_x": 860, "pad_radius": 56, "obstacles": []}
      ]'::JSONB
    ),
    (
      'v1_s1_bin_05',
      '[
        {"planet_id": "earth", "pad_x": 910, "pad_radius": 58, "obstacles": []},
        {"planet_id": "mars", "pad_x": 1050, "pad_radius": 54, "obstacles": [{"x": 500, "width": 82, "height": 148}, {"x": 715, "width": 64, "height": 110}]}
      ]'::JSONB
    ),
    (
      'v1_s1_bin_06',
      '[
        {"planet_id": "moon", "pad_x": 1040, "pad_radius": 56, "obstacles": []},
        {"planet_id": "earth", "pad_x": 985, "pad_radius": 58, "obstacles": []}
      ]'::JSONB
    ),
    (
      'v1_s1_bin_07',
      '[
        {"planet_id": "mars", "pad_x": 1015, "pad_radius": 54, "obstacles": [{"x": 480, "width": 82, "height": 152}, {"x": 700, "width": 62, "height": 115}]},
        {"planet_id": "jupiter", "pad_x": 810, "pad_radius": 56, "obstacles": []}
      ]'::JSONB
    ),
    (
      'v1_s1_bin_08',
      '[
        {"planet_id": "earth", "pad_x": 945, "pad_radius": 58, "obstacles": []},
        {"planet_id": "moon", "pad_x": 985, "pad_radius": 56, "obstacles": []}
      ]'::JSONB
    )
)
UPDATE public.question_bank qb
SET
  puzzle_type = 'gravity_rush',
  max_points = 75,
  max_attempts = 3,
  public_payload = jsonb_build_object(
    'title', 'GRAVITY RUSH: Planetary Lander',
    'prompt', 'Calibrate launch pitch and thrust across planetary gravity wells, clear canyon terrain mesas, and touch down on both orbital landing pads to advance.',
    'missions', v.missions_json,
    'diagnostic_questions', bank.qbank
  ),
  solution_payload = '{"mode": "server_gravity_simulation"}'::JSONB
FROM variants v
CROSS JOIN bank
WHERE qb.id = v.qid;
