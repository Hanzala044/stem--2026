-- Bomb Pass uses a single elimination per round and has no fixed round count.
UPDATE public.question_bank
SET public_payload = jsonb_set(
      public_payload,
      '{prompt}',
      to_jsonb('One wrong answer or an expired fuse eliminates your team. The last team standing wins.'::TEXT)
    ),
    solution_payload = solution_payload - 'total_rounds'
WHERE vault = 3 AND stage = 0 AND puzzle_type = 'bomb_pass';
