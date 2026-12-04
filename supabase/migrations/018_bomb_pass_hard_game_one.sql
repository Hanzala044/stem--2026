-- Restore Pit Crew Bot in Medium Game 3 and put Bomb Pass in Hard Game 1.
-- Keep question IDs so existing team assignments and submissions stay linked.
UPDATE public.question_bank AS qb
SET puzzle_type = 'pit_crew_bot',
    public_payload = original.public_payload::JSONB,
    solution_payload = original.solution_payload::JSONB,
    max_points = original.max_points,
    max_attempts = original.max_attempts
FROM (VALUES
  ('v2_s2_bot1_01',
   '{"title":"Pit Bot: Key First A","prompt":"Repair the buggy sequence! Collect the Vault Key before opening the Vault.","width":5,"height":3,"start":{"x":0,"y":1,"dir":"E"},"key":{"x":2,"y":1},"vault":{"x":4,"y":1},"walls":[{"x":2,"y":0},{"x":2,"y":2}],"starter_blocks":["MOVE","MOVE","OPEN_VAULT","MOVE","MOVE","COLLECT_KEY"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
   '{"type":"simulate"}', 65, 3),
  ('v2_s2_bot1_02',
   '{"title":"Pit Bot: Key First B","prompt":"Repair the buggy sequence! Collect the Vault Key before opening the Vault.","width":5,"height":3,"start":{"x":0,"y":0,"dir":"E"},"key":{"x":3,"y":0},"vault":{"x":4,"y":0},"walls":[{"x":1,"y":1},{"x":2,"y":1}],"starter_blocks":["MOVE","MOVE","COLLECT_KEY","MOVE","OPEN_VAULT"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
   '{"type":"simulate"}', 65, 3),
  ('v2_s2_bot1_03',
   '{"title":"Pit Bot: Key First C","prompt":"Drive straight east, grab the key at (1,2), and open the vault at (4,2).","width":5,"height":3,"start":{"x":0,"y":2,"dir":"E"},"key":{"x":1,"y":2},"vault":{"x":4,"y":2},"walls":[{"x":2,"y":1},{"x":3,"y":1}],"starter_blocks":["MOVE","MOVE","COLLECT_KEY","MOVE","MOVE","OPEN_VAULT"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
   '{"type":"simulate"}', 65, 3),
  ('v2_s2_bot1_04',
   '{"title":"Pit Bot: Key First D","prompt":"Repair the Pit Bot program to pick up the Key and unlock the Vault.","width":5,"height":4,"start":{"x":1,"y":0,"dir":"S"},"key":{"x":1,"y":2},"vault":{"x":1,"y":3},"walls":[{"x":0,"y":2},{"x":2,"y":2}],"starter_blocks":["MOVE","OPEN_VAULT","MOVE","COLLECT_KEY","MOVE"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
   '{"type":"simulate"}', 65, 3),
  ('v2_s2_bot1_05',
   '{"title":"Pit Bot: Key First E","prompt":"Head west from (4,1), grab the key at (2,1), then unlock (0,1).","width":5,"height":3,"start":{"x":4,"y":1,"dir":"W"},"key":{"x":2,"y":1},"vault":{"x":0,"y":1},"walls":[{"x":1,"y":0},{"x":3,"y":2}],"starter_blocks":["MOVE","COLLECT_KEY","MOVE","MOVE","OPEN_VAULT"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
   '{"type":"simulate"}', 65, 3),
  ('v2_s2_bot1_06',
   '{"title":"Pit Bot: Key First F","prompt":"Go north from (2,3), collect the key at (2,1), and open (2,0).","width":5,"height":4,"start":{"x":2,"y":3,"dir":"N"},"key":{"x":2,"y":1},"vault":{"x":2,"y":0},"walls":[{"x":1,"y":1},{"x":3,"y":1}],"starter_blocks":["MOVE","MOVE","OPEN_VAULT","MOVE","COLLECT_KEY"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
   '{"type":"simulate"}', 65, 3),
  ('v2_s2_bot1_07',
   '{"title":"Pit Bot: Key First G","prompt":"Turn right at the corner, grab the Key, and unlock the Vault.","width":4,"height":4,"start":{"x":0,"y":0,"dir":"E"},"key":{"x":2,"y":0},"vault":{"x":2,"y":2},"walls":[{"x":1,"y":1},{"x":1,"y":2}],"starter_blocks":["MOVE","MOVE","TURN_RIGHT","MOVE","MOVE","OPEN_VAULT"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
   '{"type":"simulate"}', 65, 3),
  ('v2_s2_bot1_08',
   '{"title":"Pit Bot: Key First H","prompt":"Turn left at the corner, collect the Key, and unlock the Vault.","width":4,"height":4,"start":{"x":0,"y":3,"dir":"E"},"key":{"x":2,"y":3},"vault":{"x":2,"y":1},"walls":[{"x":1,"y":2},{"x":1,"y":1}],"starter_blocks":["MOVE","MOVE","TURN_LEFT","MOVE","MOVE","OPEN_VAULT"],"palette":["MOVE","TURN_LEFT","TURN_RIGHT","COLLECT_KEY","OPEN_VAULT"]}',
   '{"type":"simulate"}', 65, 3)
) AS original(id, public_payload, solution_payload, max_points, max_attempts)
WHERE qb.id = original.id AND qb.puzzle_type = 'bomb_pass';

UPDATE public.question_bank
SET puzzle_type = 'bomb_pass',
    max_points = 75,
    max_attempts = 2,
    public_payload = jsonb_build_object(
      'title', 'Bomb Pass Arena',
      'prompt', 'Defuse challenges and pass the bomb before the fuse runs out.',
      'stage_seconds', 900
    ),
    solution_payload = '{"stage_seconds":900,"total_rounds":5}'::JSONB
WHERE vault = 3 AND stage = 0 AND puzzle_type = 'laser_maze';
