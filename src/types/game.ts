export type BatchStatus =
  | 'DRAFT'
  | 'LOBBY'
  | 'COUNTDOWN'
  | 'RUNNING'
  | 'PAUSED'
  | 'FINISHED';

export type TeamStatus = 'REGISTERED' | 'SEATED' | 'RACING' | 'FINISHED';

export type PuzzleType =
  | 'robo_ignite'
  | 'gravity_rush'
  | 'mars_rover_crew'
  | 'lapdoku'
  | 'triple_threat'
  | 'slop_shift'
  | 'apex_formula'
  | 'bomb_pass'
  | 'number_sequence'
  | 'binary_injector'
  | 'logic_gate'
  | 'symbol_matrix'
  | 'network_route'
  | 'network_route_pro'
  | 'pit_crew_bot'
  | 'laser_maze'
  | 'cipher_terminal'
  | 'cyber_safety'
  | 'resource_knapsack'
  | 'vault_key_order'
  | 'vault_1_key';

export type GlitchPower = 'RED_SHELL' | 'CODE_GLITCH' | 'NITRO';

export type RaceEventType =
  | 'SEAT_JOINED'
  | 'LIGHTS_OUT'
  | 'VAULT_UNLOCK'
  | 'RED_SHELL'
  | 'CODE_GLITCH'
  | 'NITRO'
  | 'SHIELD_BLOCK'
  | 'BREAKDOWN'
  | 'ITEM_BOX'
  | 'STAR_LAP'
  | 'RACE_FINISH'
  | 'ANNOUNCEMENT';

export interface Batch {
  id: string;
  label: string;
  status: BatchStatus;
  max_seats: number;
  duration_sec: number;
  shared_rounds?: boolean;
  starts_at: string | null;
  ends_at: string | null;
  paused_at: string | null;
  star_lap_until: string | null;
  vault1_first_team_id: string | null;
  vault2_first_team_id: string | null;
  created_at: string;
}

export interface TeamPublic {
  id: string;
  batch_id: string;
  seat_no: number;
  team_name: string;
  player1_name: string;
  player2_name: string | null;
  college_name: string | null;
  livery_index: number;
  puzzle_seed: number;
  status: TeamStatus;
  current_vault: number;
  current_stage: number;
  score: number;
  streak: number;
  breakdowns: number;
  shield_until_vault: number;
  pending_glitch_cards: number;
  nitro_active: boolean;
  frozen_until: string | null;
  freeze_reason: 'BREAKDOWN' | 'RED_SHELL' | null;
  freeze_by: string | null;
  glitch_until: string | null;
  immunity_until: string | null;
  finished_at: string | null;
  last_seen: string | null;
}

export interface TeamAdmin extends TeamPublic {
  join_code: string;
  session_token: string | null;
}

export interface RaceEvent {
  id: number;
  batch_id: string;
  event_type: RaceEventType;
  actor_team_id: string | null;
  target_team_id: string | null;
  message: string;
  meta: Record<string, unknown>;
  created_at: string;
}

export interface PlayerPuzzle {
  key_fragment?: string | null;
  question_id: string;
  vault: number;
  stage: number;
  order_index: number;
  puzzle_type: PuzzleType;
  public_payload: Record<string, unknown>;
  max_points: number;
  max_attempts: number;
  attempts: number;
  best_points: number;
  status: 'OPEN' | 'SOLVED' | 'EXHAUSTED';
}

export interface RivalSummary {
  id: string;
  seat_no: number;
  team_name: string;
  livery_index: number;
  score: number;
  current_vault: number;
  status: TeamStatus;
  shielded: boolean;
  immune: boolean;
  frozen: boolean;
}

export interface RaceRound {
  vault: number;
  stage: number;
  starts_at: string;
  ends_at: string;
}

export interface PlayerStateResponse {
  ok: boolean;
  error?: string;
  session_invalid?: boolean;
  server_now?: string;
  batch?: Batch;
  team?: TeamPublic;
  puzzles?: PlayerPuzzle[];
  round?: RaceRound | null;
  rivals?: RivalSummary[];
  lobby?: {
    seated_count: number;
    total_registered: number;
    max_seats: number;
  };
}

export interface JoinSeatResponse {
  ok: boolean;
  error?: string;
  session_token?: string;
  server_now?: string;
  batch?: Batch;
  team?: TeamPublic;
}

export interface SubmitAnswerResponse {
  key_fragment?: string | null;
  ok: boolean;
  error?: string;
  duplicate?: boolean;
  frozen?: boolean;
  frozen_until?: string;
  freeze_reason?: string;
  is_correct?: boolean;
  breakdown?: boolean;
  points_delta?: number;
  finish_bonus?: number;
  feedback?: string;
  vault_completed?: boolean;
  first_unlock?: boolean;
  streak_card?: boolean;
  extra?: Record<string, unknown>;
  server_now?: string;
  team?: TeamPublic;
}

export interface GlitchCardResponse {
  ok: boolean;
  error?: string;
  blocked?: boolean;
  power?: GlitchPower;
  message?: string;
}

export type RegistrationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface TeamRegistration {
  id: string;
  email: string;
  phone_number?: string;
  team_name: string;
  college_name: string;
  player1_name: string;
  player2_name: string | null;
  encrypted_ref: string;
  status: RegistrationStatus;
  is_paid: boolean;
  payment_amount?: number;
  join_code?: string | null;
  seat_no?: number | null;
  batch_label?: string | null;
  batch_id?: string | null;
  team_id?: string | null;
  approved_at?: string | null;
  created_at: string;
}
