-- Registration details and seat codes require the reference issued on signup.
CREATE OR REPLACE FUNCTION public.rpc_public_lookup_registration(p_email TEXT, p_reference TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_email TEXT := lower(trim(coalesce(p_email, '')));
  v_reference TEXT := upper(trim(coalesce(p_reference, '')));
  v_reg public.team_registrations%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_batch_label TEXT;
BEGIN
  IF v_email = '' OR v_reference !~ '^CH-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Enter your registered email and team-pass reference.');
  END IF;

  SELECT * INTO v_reg
  FROM public.team_registrations
  WHERE lower(trim(email)) = v_email
    AND encrypted_ref = v_reference
    AND status <> 'REJECTED';

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No registration matches those details.');
  END IF;

  IF v_reg.status = 'APPROVED' AND v_reg.is_paid AND v_reg.team_id IS NOT NULL THEN
    SELECT * INTO v_team FROM public.teams WHERE id = v_reg.team_id;
    SELECT label INTO v_batch_label FROM public.batches WHERE id = v_reg.batch_id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'registration', jsonb_build_object(
      'id', v_reg.id,
      'email', v_reg.email,
      'team_name', v_reg.team_name,
      'college_name', v_reg.college_name,
      'player1_name', v_reg.player1_name,
      'player2_name', v_reg.player2_name,
      'encrypted_ref', v_reg.encrypted_ref,
      'status', v_reg.status,
      'is_paid', v_reg.is_paid,
      'join_code', v_team.join_code,
      'seat_no', v_team.seat_no,
      'batch_label', v_batch_label,
      'created_at', v_reg.created_at
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_public_lookup_registration(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rpc_public_lookup_registration(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_public_lookup_registration(TEXT, TEXT) TO anon, authenticated;
