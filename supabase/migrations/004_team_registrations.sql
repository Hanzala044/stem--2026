-- ============================================================================
-- CODE HEIST — Migration 004: Self-Service Team Registration & Payment Gate
-- Allows teams to register once per email, receive an encrypted reference,
-- wait for Admin payment approval, and log in with their email to view
-- their 6-digit Pit Lane Join Code once approved.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.team_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  phone_number TEXT NOT NULL,
  team_name TEXT NOT NULL,
  college_name TEXT NOT NULL,
  player1_name TEXT NOT NULL,
  player2_name TEXT,
  encrypted_ref TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  is_paid BOOLEAN NOT NULL DEFAULT FALSE,
  payment_amount INT NOT NULL DEFAULT 30,
  batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL,
  team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Prevent the same email from registering more than once (unless rejected)
CREATE UNIQUE INDEX IF NOT EXISTS idx_team_registrations_unique_email
  ON public.team_registrations (LOWER(TRIM(email)))
  WHERE status <> 'REJECTED';

CREATE INDEX IF NOT EXISTS idx_team_registrations_status
  ON public.team_registrations (status, created_at DESC);

-- RLS & Privileges
ALTER TABLE public.team_registrations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.team_registrations FROM anon;
GRANT ALL ON TABLE public.team_registrations TO authenticated;

DROP POLICY IF EXISTS "team_registrations_admin_all" ON public.team_registrations;
CREATE POLICY "team_registrations_admin_all"
  ON public.team_registrations FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ============================================================================
-- Public RPC 1: Register a team (enforces unique email, returns encrypted ref)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_public_register_team(
  p_email TEXT,
  p_phone_number TEXT,
  p_team_name TEXT,
  p_college_name TEXT,
  p_player1_name TEXT,
  p_player2_name TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_email TEXT := LOWER(TRIM(COALESCE(p_email, '')));
  v_phone TEXT := TRIM(COALESCE(p_phone_number, ''));
  v_team_name TEXT := TRIM(COALESCE(p_team_name, ''));
  v_college TEXT := TRIM(COALESCE(p_college_name, ''));
  v_p1 TEXT := TRIM(COALESCE(p_player1_name, ''));
  v_p2 TEXT := NULLIF(TRIM(COALESCE(p_player2_name, '')), '');
  v_hash TEXT;
  v_ref TEXT;
  v_reg public.team_registrations%ROWTYPE;
BEGIN
  IF length(v_email) = 0 OR position('@' IN v_email) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Please enter a valid email address.');
  END IF;
  IF length(v_phone) < 7 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Please enter a valid phone number.');
  END IF;
  IF length(v_team_name) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Team Name is required.');
  END IF;
  IF length(v_college) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'College Name is required.');
  END IF;
  IF length(v_p1) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Player 1 Name is required.');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.team_registrations
    WHERE LOWER(TRIM(email)) = v_email AND status <> 'REJECTED'
  ) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'This email is already registered. Use "Check Status / Login" with your email to view your code.'
    );
  END IF;

  v_hash := upper(encode(digest(v_email || ':' || gen_random_uuid()::TEXT, 'sha256'), 'hex'));
  v_ref := 'CH-' || substr(v_hash, 1, 4) || '-' || substr(v_hash, 5, 4) || '-' || substr(v_hash, 9, 4);

  INSERT INTO public.team_registrations (
    email, phone_number, team_name, college_name, player1_name, player2_name,
    encrypted_ref, status, is_paid
  ) VALUES (
    v_email, v_phone, v_team_name, v_college, v_p1, v_p2,
    v_ref, 'PENDING', FALSE
  )
  RETURNING * INTO v_reg;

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
      'created_at', v_reg.created_at
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_public_register_team(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_public_register_team(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- ============================================================================
-- Public RPC 2: Login / Lookup by email (reveals join_code ONLY if paid/approved)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_public_lookup_registration(p_email TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_email TEXT := LOWER(TRIM(COALESCE(p_email, '')));
  v_reg public.team_registrations%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_batch_label TEXT;
BEGIN
  IF length(v_email) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Please enter your registered email.');
  END IF;

  SELECT * INTO v_reg
  FROM public.team_registrations
  WHERE LOWER(TRIM(email)) = v_email AND status <> 'REJECTED'
  ORDER BY created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No active registration found for this email.');
  END IF;

  IF v_reg.status = 'APPROVED' AND v_reg.is_paid = TRUE AND v_reg.team_id IS NOT NULL THEN
    SELECT * INTO v_team FROM public.teams WHERE id = v_reg.team_id;
    SELECT label INTO v_batch_label FROM public.batches WHERE id = v_reg.batch_id;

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
      'join_code', NULL,
      'seat_no', NULL,
      'batch_label', NULL,
      'created_at', v_reg.created_at
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_public_lookup_registration(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_public_lookup_registration(TEXT) TO anon, authenticated;

-- ============================================================================
-- Admin RPC 3: Approve registration & mark paid -> assigns seat + 6-digit code
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_admin_approve_registration(
  p_registration_id UUID,
  p_batch_id UUID,
  p_payment_amount INT DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_reg public.team_registrations%ROWTYPE;
  v_batch public.batches%ROWTYPE;
  v_seat INT;
  v_livery INT;
  v_seed INT;
  v_code CHAR(6);
  v_team public.teams%ROWTYPE;
  v_tries INT := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Unauthorized: Admin authentication required.');
  END IF;

  SELECT * INTO v_reg FROM public.team_registrations WHERE id = p_registration_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Registration not found.');
  END IF;
  IF v_reg.status = 'APPROVED' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Registration is already approved.');
  END IF;

  SELECT * INTO v_batch FROM public.batches WHERE id = p_batch_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Target batch not found.');
  END IF;

  SELECT s INTO v_seat
  FROM generate_series(1, v_batch.max_seats) s
  WHERE NOT EXISTS (
    SELECT 1 FROM public.teams t WHERE t.batch_id = p_batch_id AND t.seat_no = s
  )
  ORDER BY s ASC
  LIMIT 1;

  IF v_seat IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Selected batch is full (all ' || v_batch.max_seats || ' seats assigned).');
  END IF;

  v_livery := (v_seat - 1) % 20;
  v_seed := (v_seat * 1009) + floor(random() * 900)::INT;

  LOOP
    v_tries := v_tries + 1;
    v_code := lpad(floor(100000 + random() * 900000)::INT::TEXT, 6, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.teams WHERE join_code = v_code);
    IF v_tries > 50 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Could not allocate unique join code.');
    END IF;
  END LOOP;

  INSERT INTO public.teams (
    batch_id, seat_no, team_name, player1_name, player2_name, college_name,
    join_code, livery_index, puzzle_seed, status
  ) VALUES (
    p_batch_id,
    v_seat,
    v_reg.team_name,
    v_reg.player1_name,
    v_reg.player2_name,
    v_reg.college_name,
    v_code,
    v_livery,
    v_seed,
    'REGISTERED'
  )
  RETURNING * INTO v_team;

  INSERT INTO public.team_contacts (team_id, phone_number, payment_amount)
  VALUES (v_team.id, v_reg.phone_number, COALESCE(p_payment_amount, 30));

  PERFORM public.internal_assign_team_puzzles(v_team.id, v_seed);

  UPDATE public.team_registrations
  SET
    status = 'APPROVED',
    is_paid = TRUE,
    payment_amount = COALESCE(p_payment_amount, 30),
    batch_id = p_batch_id,
    team_id = v_team.id,
    approved_at = now()
  WHERE id = p_registration_id;

  RETURN jsonb_build_object('ok', true, 'team', to_jsonb(v_team));
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_admin_approve_registration(UUID, UUID, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_approve_registration(UUID, UUID, INT) TO authenticated;

-- ============================================================================
-- Admin RPC 4: Reject pending registration
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_admin_reject_registration(p_registration_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Unauthorized: Admin authentication required.');
  END IF;

  UPDATE public.team_registrations
  SET status = 'REJECTED'
  WHERE id = p_registration_id AND status = 'PENDING';

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Pending registration not found.');
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_admin_reject_registration(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_reject_registration(UUID) TO authenticated;
