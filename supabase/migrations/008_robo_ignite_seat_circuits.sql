-- Twenty 6×6 circuits, mapped to the twenty seats in each lab.
-- Rows are separated by |. > v < ^ mark the start and its facing direction.
-- F = finish, * = star, # = crate, = = barrier, O = cone, R = ramp.
-- Guide paths use zero-based tile indexes in row-major order.
WITH variants(seat, layout, guide) AS (
  VALUES
    ( 1, '...O*.|=.=.*.|.R..>.|....=#|.F=...|#.#...', ARRAY[16,10,4,3,2,1,7,13,19,25]),
    ( 2, '..=..#|..#v..|..O...|*.==#.|R..=..|.*F...', ARRAY[9,15,14,13,12,18,24,30,31,32]),
    ( 3, '=..==.|.....=|.*.#..|R.*...|F#.O.<|#.....', ARRAY[29,28,27,26,20,14,13,12,18,24]),
    ( 4, '.#.RF.|....#.|..O...|==....|..*v.=|...*=#', ARRAY[27,33,32,26,20,14,8,2,3,4]),
    ( 5, '..=.<.|.=.*=.|.#..#.|..#OF.|..=*R.|......', ARRAY[4,3,9,15,21,27,33,34,28,22]),
    ( 6, '....^#|....==|...O..|=.....|...*#.|FR*.#=', ARRAY[4,3,9,15,21,27,33,32,31,30]),
    ( 7, '#...=#|.R**F=|.....#|O.....|..=...|.v=...', ARRAY[31,30,24,18,12,6,7,8,9,10]),
    ( 8, '#..O.*|.>.=..|...#.R|=.=..*|..#.=F|......', ARRAY[7,1,2,3,4,5,11,17,23,29]),
    ( 9, '=.F...|..*...|..R...|=..#=.|.*...=|#.O.<#', ARRAY[34,33,32,31,25,19,20,14,8,2]),
    (10, '..=...|.==.*.|F.R*.O|...#..|.#...^|=...#.', ARRAY[29,23,17,11,10,16,15,14,13,12]),
    (11, '.=..=.|.*.R..|*..=.O|F=..#>|#...#.|......', ARRAY[23,17,11,10,9,8,7,6,12,18]),
    (12, 'F#....|.#===.|R.=>..|*.O.*.|......|...#..', ARRAY[15,16,22,21,20,19,18,12,6,0]),
    (13, '...=..|=..#..|..=.*.|...#.^|...#O=|F.R.*.', ARRAY[23,17,16,22,28,34,33,32,31,30]),
    (14, '#.....|#..R*F|.O.=..|....=.|.*...=|^.=.#.', ARRAY[30,31,25,19,13,7,8,9,10,11]),
    (15, '...#..|.#.>..|=.#.O.|F==.*.|.*R...|....=.', ARRAY[9,10,16,22,28,27,26,25,24,18]),
    (16, '#..=..|.#....|.#..=.|....=.|*.O.R.|.*<.=F', ARRAY[32,31,30,24,25,26,27,28,29,35]),
    (17, '.v*O..|.#..#*|..=...|.=#..R|....F.|==....', ARRAY[1,2,3,4,5,11,17,23,29,28]),
    (18, '...=..|F*R.*#|......|..#.O.|=..=..|..=.#^', ARRAY[35,29,28,22,16,10,9,8,7,6]),
    (19, '.....#|...=..|>.O.==|..=*..|...*#F|..#.R.', ARRAY[12,13,14,15,21,27,33,34,35,29]),
    (20, '.=....|.^*.O.|.#...*|=..==.|.....R|.##.F.', ARRAY[7,8,9,10,11,17,23,29,35,34])
), tiles AS (
  SELECT seat, marker,
         jsonb_build_object('x', ((n - 1) % 6)::INT, 'y', ((n - 1) / 6)::INT) AS position
  FROM variants
  CROSS JOIN LATERAL regexp_split_to_table(replace(layout, '|', ''), '')
    WITH ORDINALITY AS tile(marker, n)
), geometry AS (
  SELECT seat,
         (jsonb_agg(position || jsonb_build_object('dir', strpos('>v<^', marker) - 1))
           FILTER (WHERE marker IN ('>', 'v', '<', '^')))->0 AS start,
         (jsonb_agg(position) FILTER (WHERE marker = 'F'))->0 AS goal,
         jsonb_agg(position) FILTER (WHERE marker = '*') AS stars,
         jsonb_agg(position) FILTER (WHERE marker = '#') AS crates,
         jsonb_agg(position) FILTER (WHERE marker = '=') AS barriers,
         jsonb_agg(position) FILTER (WHERE marker = 'O') AS cones,
         jsonb_agg(position) FILTER (WHERE marker = 'R') AS ramps
  FROM tiles
  GROUP BY seat
)
INSERT INTO public.question_bank (
  id, vault, stage, puzzle_type, public_payload, solution_payload, max_points, max_attempts
)
SELECT 'v1_robo_seat_' || lpad(v.seat::TEXT, 2, '0'), 1, 0, 'robo_ignite',
       jsonb_build_object(
         'title', 'Pit Circuit ' || lpad(v.seat::TEXT, 2, '0'),
         'subtitle', 'Collect both stars and reach the finish.',
         'cols', 6, 'rows', 6,
         'start', g.start, 'goal', g.goal, 'stars', g.stars,
         'crates', g.crates, 'barriers', g.barriers, 'cones', g.cones, 'ramps', g.ramps,
         'starter_program', jsonb_build_array('START', 'POWER_ON'),
         'optimal_blocks', 13,
         'guide_path', (
           SELECT jsonb_agg(jsonb_build_object('x', tile % 6, 'y', tile / 6) ORDER BY n)
           FROM unnest(v.guide) WITH ORDINALITY AS route(tile, n)
         )
       ),
       '{"requires_assembly": true}'::JSONB, 50, 3
FROM variants v
JOIN geometry g USING (seat);

CREATE OR REPLACE FUNCTION public.internal_assign_team_puzzles(
  p_team_id UUID,
  p_seed INT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_seat_no INT;
  v_slot RECORD;
  v_candidates TEXT[];
  v_pick_index INT;
  v_question_id TEXT;
  v_order INT := 0;
BEGIN
  SELECT seat_no INTO v_seat_no FROM public.teams WHERE id = p_team_id;

  DELETE FROM public.team_puzzles WHERE team_id = p_team_id;

  FOR v_slot IN
    SELECT DISTINCT vault, stage
    FROM public.question_bank
    ORDER BY vault ASC, stage ASC
  LOOP
    IF v_slot.vault = 1 AND v_slot.stage = 0 THEN
      -- Seat numbers are unique within a batch and the schema limits them to 1–20.
      v_question_id := 'v1_robo_seat_' || lpad(v_seat_no::TEXT, 2, '0');
    ELSE
      SELECT array_agg(id ORDER BY id)
      INTO v_candidates
      FROM public.question_bank
      WHERE vault = v_slot.vault AND stage = v_slot.stage;

      v_pick_index := 1 + (
        abs((p_seed * 31 + v_slot.vault * 97 + v_slot.stage * 193))
        % array_length(v_candidates, 1)
      );
      v_question_id := v_candidates[v_pick_index];
    END IF;

    IF v_question_id IS NOT NULL THEN
      INSERT INTO public.team_puzzles (
        team_id, question_id, vault, stage, order_index, status
      ) VALUES (
        p_team_id, v_question_id, v_slot.vault, v_slot.stage, v_order, 'OPEN'
      )
      ON CONFLICT (team_id, question_id) DO NOTHING;

      v_order := v_order + 1;
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.internal_assign_team_puzzles(UUID, INT) FROM PUBLIC, anon, authenticated;

-- Refresh pre-race assignments. Running and completed races keep the circuit
-- their players already saw. A reset will assign the seat-specific circuits.
UPDATE public.team_puzzles tp
SET question_id = 'v1_robo_seat_' || lpad(t.seat_no::TEXT, 2, '0')
FROM public.teams t
JOIN public.batches b ON b.id = t.batch_id
WHERE tp.team_id = t.id
  AND tp.vault = 1 AND tp.stage = 0 AND tp.status = 'OPEN'
  AND b.status IN ('DRAFT', 'LOBBY');
