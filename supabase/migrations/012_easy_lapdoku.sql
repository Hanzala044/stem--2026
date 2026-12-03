-- Vault 1, Game 4. Keep the existing assignments, point budget and DRIVE key gate.
-- Every variant contains three uniquely solvable region grids, encoded row by row.
UPDATE public.question_bank q
SET puzzle_type = 'lapdoku',
    public_payload = jsonb_build_object('title', 'LapDoku', 'boards', v.boards),
    solution_payload = jsonb_build_object('laptops', v.laptops)
FROM (VALUES
('v1_s3_mat_01', '0011102111221443334433444/000222002221022221022331044441445541/0000000100000000200005555003645556666555666666666', '13024/052413/4026135'),
('v1_s3_mat_02', '2011120111211142133411134/200013222213222213222333243333445533/6620011662011162221116233411655644166564616666661', '13024/240513/4613520'),
('v1_s3_mat_03', '0001102011220332233422444/000223115253555253555553445555555555/1111002111110211111121141322114112255411125446112', '13024/203514/5164203'),
('v1_s3_mat_04', '0012211122312223334233444/300002315522315522355524555554555555/0000003001102355542235554423554466655566666666666', '02413/314052/0246315'),
('v1_s3_mat_05', '1000011000222034400344033/110000111222122222222233422223455222/0000000002011100211113024111304411133311553366666', '30241/413502/1520364'),
('v1_s3_mat_06', '1100211022111223222234422/011111211111222211335111355544555555/1110000111000015222201555553155544455554665555666', '31402/053142/3026415'),
('v1_s3_mat_07', '4440024100241104433044433/444004144424444424443444444444554444/2200444220011422243442224344222444455444446664444', '42031/304251/3514602'),
('v1_s3_mat_08', '0000001110220002403344033/110000111000112000142030144435114455/0033344223311424433445443444554444455554445555644', '42031/302415/1503624')
) AS v(id, boards, laptops)
WHERE q.vault = 1 AND q.stage = 3 AND q.id = v.id;

-- Install the board comparison inside the existing atomic scoring transaction.
DO $install$
DECLARE
  definition text := pg_get_functiondef('public.rpc_submit_answer(uuid,uuid,text,jsonb)'::regprocedure);
  anchor text := '    WHEN ''laser_maze'' THEN';
BEGIN
  IF strpos(definition, 'WHEN ''lapdoku'' THEN') = 0 THEN
    IF strpos(definition, anchor) = 0 THEN
      RAISE EXCEPTION 'Cannot locate the puzzle evaluator for LapDoku';
    END IF;
    EXECUTE replace(definition, anchor, $branch$
    WHEN 'lapdoku' THEN
      IF p_answer->>'laptops' = v_qb.solution_payload->>'laptops' THEN
        v_is_correct := TRUE;
        v_earned_base := v_qb.max_points;
        v_feedback := 'LapDoku cleared!';
      ELSE
        v_trigger_breakdown := TRUE;
        v_feedback := 'The laptop placements did not match the assigned grids.';
      END IF;

$branch$ || anchor);
  END IF;
END;
$install$;

-- Reopen the retired fourth game for teams still in Vault 1, retaining prior
-- point credit so completing LapDoku cannot award the same base points twice.
WITH repaired AS (
  UPDATE public.team_puzzles tp SET status = 'OPEN', attempts = 0, solved_at = NULL
  FROM public.teams t
  WHERE t.id = tp.team_id AND t.current_vault = 1 AND tp.vault = 1 AND tp.stage = 3
    AND (tp.status <> 'OPEN' OR tp.attempts > 0)
    AND NOT EXISTS (
      SELECT 1 FROM public.submissions s
      WHERE s.team_id = t.id AND s.question_id = tp.question_id AND s.submitted_payload ? 'laptops'
    )
  RETURNING tp.team_id
)
UPDATE public.teams t SET current_stage = least(t.current_stage, 3)
FROM repaired WHERE repaired.team_id = t.id;
