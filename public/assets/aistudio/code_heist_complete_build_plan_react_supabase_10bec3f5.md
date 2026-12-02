# CODE HEIST — Complete Build Plan (React + Supabase)

**Event:** CODE HEIST Grand Prix | Coding Club, Dept. of CSE, AITM (DS Lab)  
**Theme:** F1 Grand Prix meets Mario Kart Arcade (Bright daytime track, custom F1 code liveries, Piranha traps, `?` Item Boxes, Castle Finish Line)  
**Format:** 20 PCs per Batch | 1–2 Players per Team | **40 Minutes Max** (3 Vaults: Easy, Medium, Hard)  
**Tech Stack:** React (Vite + React Router + Tailwind CSS) + Supabase (PostgreSQL, Realtime, Auth, RPC Game Engine)

---

## 1. High-Level Architecture & Why This Stack Wins

To make this a **real, non-static, tamper-proof multiplayer game** with zero lag across 20 lab PCs + 1 Projector + 1 Admin laptop:

* **Frontend (Single React App, 3 Dedicated Routes):**
  * `/play` — **Player Endpoint** (starts strictly with a 6-digit code screen $\rightarrow$ Waiting Lobby $\rightarrow$ Live Game Cockpit).
  * `/projector` — **Projector Endpoint** (60 FPS animated F1 × Mario Kart Race Track + Top 5 Leaderboard + Live Action Feed + Audio SFX).
  * `/admin` — **Admin Endpoint** (Batch Manager, Desk Check-In & 6-Digit Code Generator, 20-Seat Live Grid, Race Controls, Telemetry, CSV Export).
* **Backend (Supabase Authoritative Engine):**
  * **PostgreSQL Tables** hold all batches, teams, private question banks, submissions, and live race events.
  * **PostgreSQL RPC Functions (`SECURITY DEFINER`)** act as the authoritative game server. Answer validation, score calculation, 10-second breakdowns, Vault first-unlock bonuses, and Glitch Card attacks all execute **atomically on the database server**—never in the browser. Students cannot open DevTools to see answers or fake points.
  * **Supabase Realtime** pushes live car positions, countdown lights, Red Shell attacks, Shield blocks, and breakdown alerts to all 20 PCs and the Projector in under 150 ms.

---

## 2. The 40-Minute Max Session Timeline

| Time | Phase | What Happens Across All 3 Screens |
| :--- | :--- | :--- |
| `00:00 – 02:00` | **Grid Lineup (`LOBBY`)** | Teams sit at `PC-01` to `PC-20`, enter their **6-digit code**, and press **Join Seat**. Projector shows F1 cars revving onto the starting grid as seats fill up. Admin monitors the 20-seat grid. |
| `02:00 – 02:05` | **F1 Lights Out (`COUNTDOWN`)** | Once seats are filled, Admin clicks **START RACE**. Projector & all PCs play the synced 5 red lights (`BEEP… BEEP… BEEP… BEEP… BEEP… GO!`). |
| `02:05 – 38:05` | **36-Min Grand Prix (`RUNNING`)** | Continuous live race through **Vault 1 (Easy, ~10m)** $\rightarrow$ **Vault 2 (Medium, ~12m)** $\rightarrow$ **Vault 3 (Hard / Castle, ~14m)**. Includes Glitch Cards, Shields, 10s Breakdowns, and a **Mid-Race Star Lap** at Minute 18:00. |
| `38:05 – 40:00` | **Checkered Flag & Podium (`FINISHED`)** | All PC inputs lock automatically. Projector triggers the Castle Fireworks & Top-3 Podium Reveal. Admin finalizes the batch and preps the next batch in 5 minutes. |

---

## 3. Detailed Spec for All 3 Endpoints

### Endpoint 1: Player Interface (`/play`)
Designed for $1366 \times 768$ DS Lab monitors in fullscreen kiosk mode. Bright arcade framing outside, clean high-contrast white cards inside so II PUC students can read puzzles fast.

1. **Screen A — Locked Code Entry (Initial View):**
   * The **only** thing visible when a PC opens `/play`: the CODE HEIST racing logo, a bold **6-digit numeric code input** (`_ _ _ - _ _ _`), and a single **"JOIN SEAT"** button.
   * Validating the code checks that the team is `PAID`, belongs to the active batch, and is not already locked to another PC (unless Admin approves a seat transfer).
2. **Screen B — Starting Grid Waiting Lobby:**
   * Displays their **Seat Number (`PC-07`)**, **Team Name**, **F1 Car Livery & Nose Symbol** (`</>`, `{}`, `[]`, etc.), and a live counter (`17 / 20 SEATS READY`).
   * Shows a crisp *"WAITING FOR RACE DIRECTOR TO START..."* banner plus a 1-card quick visual rules summary (3 Vaults, Glitch Cards, 10s Breakdown).
   * Automatically transitions into the 5-second F1 Lights Out countdown the instant Admin hits **Start Race**.
3. **Screen C — Active Race Cockpit:**
   * **Top Telemetry HUD:** Current Vault badge (`EASY` / `MEDIUM` / `HARD`), synced Countdown Timer, Live Score, Hot-Streak meter (`0/4`), Active Shield icon (`🛡️`), Active Nitro icon (`🔥`), and Mute button.
   * **Slim Live Ticker:** One-line broadcast feed (*"⚡ Team T04 fired a Red Shell at Team T09!"*) so the "Spotter" teammate stays hyped without leaving the puzzle.
   * **Center Interactive Stage:** Renders the team's current mini-game (interactive binary switches, clickable network graph, drag-and-drop robot blocks, keyboard-driven maze, or cipher/knapsack cards).
4. **Screen D — Chaos Overlays (Live Modals):**
   * **10-Second Engine Breakdown (Wrong Answer):** Piranha Ambush / Smoking Engine modal locks puzzle inputs for 10 seconds with a countdown ring and a *"MASH SPACEBAR TO COOL ENGINE"* bar (for tactile hype, without letting them bypass server lock time).
   * **Red Shell Frozen Overlay:** Locks inputs for 10 seconds showing *"FROZEN BY [ATTACKER TEAM]!"*
   * **Code Glitch Overlay (15s):** Applies CSS `transform: rotate(180deg)` or CRT scanline/ink splatter to the puzzle area—still playable if both teammates tilt their heads!
   * **Glitch Card Picker Modal (15s):** Pops up when a team unlocks a Vault first (or hits a 4-answer streak). Lets them pick 1 of the 3 powers and select a rival car (rivals with an active Shield or 45s Immunity are clearly marked).

---

### Endpoint 2: Projector Interface (`/projector`)
Designed for a 16:9 1080p projector hooked up to the DS Lab speakers. Read-only, zero sensitive data, zero answers.

* **Layout Split:**
  * **Left 75% — Live 60 FPS F1 × Mario Kart Race Track (Canvas / SVG):**
    * Curved or multi-sector cyber-grand-prix highway running left-to-right across **3 Vault Gates**:
      * **Sector 1 (0–250 pts):** Green Ignition Track $\rightarrow$ **Vault 1 Gate**
      * **Sector 2 (250–600 pts):** Amber Cyber Circuit $\rightarrow$ **Vault 2 Gate**
      * **Sector 3 (600–1000+ pts):** Red Castle Approach $\rightarrow$ **Castle Finish Line**
    * All **20 F1 Cars** rendered in staggered lanes so they never overlap into a blob. Each car displays its **distinct livery color**, **code decal** (`</>`, `{}`), and crisp **Team Tag (`T01`–`T20`)**.
    * **Visual Status FX directly on cars:** Glowing blue bubble (`🛡️ Shield`), blue exhaust flames (`🔥 DRS Nitro`), spinning car with smoke + snapping Piranha Plant (`💥 10s Breakdown`), animated Red Shell missile curving from attacker to victim (`🐢 Red Shell`), and golden crown on 1st place (`👑`).
  * **Right 25% — Live Broadcast Sidebar:**
    * **Top Panel:** Race Countdown Clock + Active Batch Indicator + **Top 5 Live Leaderboard** (Rank, Car Color, Team Name, Vault Badge, Score).
    * **Bottom Panel:** Esports-style **Live Action Feed** showing the last 8 events in real time.
* **Big-Screen Broadcast Banners & Synthesized Audio:**
  * **F1 5-Red-Lights Start** with loud Web Audio countdown tones.
  * **2.5-second Center Toast Banner** whenever a team is **FIRST TO UNLOCK A VAULT** or launches a **Glitch Card**.
  * **Minute 18:00 Star Lap Alert:** Track lights pulse gold for 3 minutes (all correct answers worth $1.5\times$ or $+25$ bonus points).
  * **Podium Finish Screen:** Celebratory 1st, 2nd, and 3rd place reveal when the batch finishes.

---

### Endpoint 3: Admin Command Console (`/admin`)
Protected by Supabase Email/Password Auth so only organizers can access it.

1. **Batch & Desk Check-In Panel:**
   * Create a new Batch (e.g., `Batch 1 — 10:00 AM`, max 20 seats).
   * Add/check-in a team (Team Name, Player 1, Player 2 optional, College, Phone, Paid ₹20/₹30).
   * Atomically assigns the next open PC (`PC-01` to `PC-20`), assigns a unique F1 livery, generates a **unique 6-digit numeric login code**, and seeds their private question set.
   * **1-Click "Seed Demo Teams"** button for instant testing & rehearsals before event day.
   * **Reassign Seat / Reset Session** button in case a lab PC crashes mid-race.
2. **20-Seat Live Starting Grid & Race Director Controls:**
   * Visual $4 \times 5$ grid of `PC-01` through `PC-20` lighting up green in real time as students enter their 6-digit code and click **Join Seat**.
   * Big **"START RACE (LIGHTS OUT)"** button (enabled once at least 1 seat is ready, with a warning if seats are still empty).
   * **Pause / Resume Race:** Freezes all 20 PCs + Projector and automatically extends `ends_at` by the exact paused duration.
   * **Trigger Star Lap**, **Send Custom Announcement Banner** to Projector, and **End & Finalize Batch**.
3. **Live Telemetry & Export Panel:**
   * Full 20-team table showing live Vault, current mini-game stage, score, wrong-answer count, active freeze/shield status, and last heartbeat.
   * **Audited Score Adjustment** (for incident rulings) and **Export Results CSV** (strictly strips private phone numbers).

---

## 4. Game Design: 3 Vaults & Unique Per-Team Mini-Games

### Anti-Cheating Guarantee: Every Team Gets Different Questions & Variations
Because 20 PCs sit side-by-side in the DS Lab, **no two neighboring teams should ever see the exact same question at the same time**. When a team is created, the server assigns:
1. A unique `puzzle_seed` integer.
2. Shuffled question IDs pulled from a multi-variant `question_bank` (minimum 6–10 equivalent variants per challenge type) plus seeded parameter randomization (different numbers, edge weights, blocked paths, mirrored mazes, and shifted cipher words).
3. Randomized sub-stage order within each Vault where appropriate.

All variants are pre-validated for **identical difficulty and identical point value** so the competition remains 100% fair.

---

### Vault 1 — EASY: Ignition Track (~10 Minutes | 250 Base Points)
*Goal: Fast, accessible warm-up that gets every II PUC student scoring within 60 seconds.*

* **Stage 1A — Turbo Patterns (4 Unique Puzzles | 140 pts = $4 \times 35$ pts):**
  1. *Telemetry Number Sequence:* Arithmetic, geometric, or $+2$-step growth sequence (4 options).
  2. *Binary Fuel Injector:* Interactive 5-bit toggle switches ($16, 8, 4, 2, 1$) to match a target number (e.g., $21 \rightarrow 10101$).
  3. *Logic Gate Circuit:* Visual `AND` / `OR` / `XOR` / `NOR` switchboard where players flip Switch A & B to light the pit lamp.
  4. *Pit Lane Symbol Matrix:* $3 \times 3$ cyclic symbol grid (`★`, `▲`, `●`, etc.)—find the missing `?` tile.
* **Stage 1B — Warm-Up Routing (2 Unique Graphs | 110 pts = $2 \times 55$ pts):**
  * Interactive SVG 6-node race track (`S` $\rightarrow$ `T`) with weighted links. Players click adjacent nodes to trace the **shortest-cost path** and hit **Send Packet**.
  * Valid sub-optimal route earns partial credit: $\lfloor 55 \times \frac{\text{optimal\_cost}}{\text{submitted\_cost}} \rfloor$, or players can try their 2nd attempt to optimize.

---

### Vault 2 — MEDIUM: Cyber Circuit (~12 Minutes | 350 Base Points)
*Goal: Deeper algorithmic thinking, network constraints, and visual debugging without writing syntax.*

* **Stage 2A — Nitro Routing Pro (2 Unique Graphs | 150 pts = $2 \times 75$ pts):**
  * 7–8 node weighted network graphs introducing two twists:
    1. **Piranha-Blocked Links** (impassable red crossed edges).
    2. **Mandatory Pit-Stop Relay Node** (route must pass through a highlighted checkpoint node before reaching Finish).
* **Stage 2B — Pit Crew Bot (3 Block-Coding Missions | 200 pts = $65 + 65 + 70$ pts):**
  * Top-down grid on the left, visual instruction blocks on the right (`MOVE`, `TURN LEFT`, `TURN RIGHT`, `COLLECT KEY`, `OPEN VAULT`, `IF OBSTACLE`, `REPEAT 2x/3x`).
  * Teams reorder or add blocks to repair a buggy robot program and click **RUN**. The server simulates the safe AST step-by-step and returns an animation trace.
  * *Mission 1:* Sequence repair (collect key before opening vault).
  * *Mission 2:* Barrier detour with turns.
  * *Mission 3:* Loop/conditional optimization across a multi-wall track.

---

### Vault 3 — HARD: Castle Vault Heist (~14 Minutes | 400 Base Points)
*Goal: High-stakes multi-stage finale culminating at the Castle Gate.*

* **Stage 3A — Laser Chicane Mazes (2 Playable Mazes | 160 pts = $2 \times 80$ pts):**
  * Arrow-key / on-screen D-pad navigation through a **$5 \times 5$** maze (1 key) and a **$6 \times 6$** maze (2 keys) with walls, laser traps, and a strict **Move Budget**.
  * Scoring per maze: Key(s) collected ($30$ pts) + Exit reached ($30$ pts) + Efficiency bonus ($\lfloor 20 \times \frac{\text{shortest}}{\text{actual}} \rfloor$).
  * *Important UX Rule:* Bumping into a wall simply rejects the move (no 10s breakdown). Breakdown only triggers if they exhaust their move budget or step directly into an active laser trap.
* **Stage 3B — The 4 Castle Locks (4 Checkpoints | 240 pts = $4 \times 60$ pts):**
  1. *Lock 1 — Cipher Terminal:* Decode a 5-letter racing word using a provided Caesar Shift rule and interactive alphabet wheel.
  2. *Lock 2 — Cyber Safety Desk:* Classify 3 realistic campus/tech messages (OTP phishing, fake `.exe` prize, genuine college portal notice) as **SAFE** or **SUSPICIOUS** ($20$ pts each).
  3. *Lock 3 — Turbo Resource Allocation:* Drag/toggle hardware modules to meet minimum Energy & Processing targets without exceeding the Credit budget (0/1 Knapsack puzzle).
  4. *Lock 4 — Master Vault Key Assembly:* Arrange 5–7 glowing Vault Tokens into the exact order using a set of logical precedence clues (e.g., *"NITRO comes immediately after CYBER; PRISM is not last"*).

---

### Soft-Lock Prevention & Scoring Formula
* Every puzzle allows **2 attempts** (3 runs for Pit Crew Bot, 2 resets for Mazes).
* If a team exhausts attempts on a puzzle, it locks at $0$ points and **automatically advances** them so no team gets trapped forever in Vault 1.
* **Total Score Formula:**
  $$\text{Total Score} = \text{Vault Base Points (max 1000)} + \text{DRS/Star Lap Bonuses} + \text{Finish Speed Bonus}$$
  where Finish Speed Bonus (awarded only upon completing Vault 3) is:
  $$\text{Finish Speed Bonus} = \left\lfloor 100 \times \frac{\text{Remaining Seconds}}{2160} \right\rfloor$$
* **Tie-Breaker Order:** Total Score (desc) $\rightarrow$ Vault 3 Score (desc) $\rightarrow$ Fewer Breakdowns (asc) $\rightarrow$ Earlier Finish Timestamp (asc).

---

## 5. Chaos & Power-Up Rules (Balanced for Maximum Fun)

### How Teams Earn Glitch Cards & Shields
1. **First-to-Unlock Vault Bonus (Your Signature Rule):**
   * The **first team** in the batch to complete **Vault 1 (Easy)** OR **Vault 2 (Medium)** immediately earns:
     * **1 Glitch Card** (choose 1 of 3 powers below).
     * **1 Active Shield (`🛡️`)** that blocks the next incoming attack and lasts until they unlock the next Vault.
2. **Hot-Streak `?` Box (Keeps All 36 Minutes Alive):**
   * Any team that lands **4 consecutive correct submissions** without a wrong answer also triggers a `?` Item Box and earns **1 Glitch Card** (without a free Shield, so Vault 1st-unlock stays extra special).
   * Maximum 1 unused Glitch Card held at a time (use it or lose it on the next trigger).

### The 3 Glitch Card Powers
| Power | Target | Duration | Effect on Player PC | Effect on Projector Track |
| :--- | :--- | :--- | :--- | :--- |
| **1. Red Shell (EMP Freeze)** | Any Rival | 10 sec | Inputs completely locked (`FROZEN BY [TEAM]!`) | Animated Red Shell flies across track and spins out rival car |
| **2. Code Glitch (Screen Sabotage)** | Any Rival | 15 sec | Puzzle viewport flips $180^\circ$ upside-down + scanline static | Purple glitch sparks & pixel cloud hover over rival car |
| **3. DRS Nitro Boost (Self-Buff)** | Self | Next Answer | Glowing nitro HUD; **+50% bonus points** on next correct submission | Blue flame exhaust trail erupts behind team's F1 car |

### Anti-Griefing Safeguards
* **Shield Absorption:** If a shielded team is targeted by a Red Shell or Code Glitch, the Shield shatters, the attack is negated, and the Projector displays *"🛡️ [TEAM] BLOCKED [ATTACKER]'s RED SHELL!"*
* **45-Second Immunity Cooldown:** After any team is hit by a Red Shell or Code Glitch, they gain 45 seconds of immunity (`immunity_until`) so 5 teams cannot gang-freeze the leader back-to-back.
* **10-Second Breakdown (Wrong Answer):** Submitting a wrong answer sets `frozen_until = now() + 10 seconds` on the server. The server rejects any submission arriving before `frozen_until`, preventing spam-guessing or DevTools bypasses.

---

## 6. Complete Supabase Database Schema (PostgreSQL)

Run these migrations in your Supabase SQL Editor. Enable **Supabase Realtime** on `batches`, `teams`, and `race_events`.

### 6.1 Core Tables
```sql
-- 1. Batches (One active running batch per lab)
CREATE TABLE batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label TEXT NOT NULL,                              -- e.g. "Batch 1 - 10:00 AM"
  status TEXT NOT NULL DEFAULT 'LOBBY'
    CHECK (status IN ('DRAFT','LOBBY','COUNTDOWN','RUNNING','PAUSED','FINISHED')),
  max_seats INT NOT NULL DEFAULT 20,
  duration_sec INT NOT NULL DEFAULT 2160,           -- 36 minutes active race
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  paused_at TIMESTAMPTZ,
  star_lap_until TIMESTAMPTZ,
  vault1_first_team_id UUID,                        -- Tracks who got Vault 1 1st-unlock
  vault2_first_team_id UUID,                        -- Tracks who got Vault 2 1st-unlock
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Teams (Public game state synced to Projector & Admin)
CREATE TABLE teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  seat_no INT NOT NULL CHECK (seat_no BETWEEN 1 AND 20),
  team_name TEXT NOT NULL,
  player1_name TEXT NOT NULL,
  player2_name TEXT,
  college_name TEXT,
  join_code CHAR(6) NOT NULL UNIQUE,                -- 6-digit numeric seat code
  session_token UUID,                               -- Bound when team clicks "Join Seat"
  livery_index INT NOT NULL CHECK (livery_index BETWEEN 0 AND 19),
  puzzle_seed INT NOT NULL,                         -- Unique deterministic seed per team
  status TEXT NOT NULL DEFAULT 'REGISTERED'
    CHECK (status IN ('REGISTERED','SEATED','RACING','FINISHED')),
  current_vault INT NOT NULL DEFAULT 1 CHECK (current_vault BETWEEN 1 AND 4), -- 4 = Finished
  current_stage INT NOT NULL DEFAULT 0,             -- 0..5
  score INT NOT NULL DEFAULT 0,
  streak INT NOT NULL DEFAULT 0,
  breakdowns INT NOT NULL DEFAULT 0,
  shield_until_vault INT NOT NULL DEFAULT 0,        -- Active if current_vault < shield_until_vault
  pending_glitch_cards INT NOT NULL DEFAULT 0,
  nitro_active BOOLEAN NOT NULL DEFAULT FALSE,
  frozen_until TIMESTAMPTZ,                         -- 10s Breakdown OR Red Shell Freeze
  freeze_reason TEXT,                               -- 'BREAKDOWN' | 'RED_SHELL'
  freeze_by TEXT,                                   -- Attacker team name
  glitch_until TIMESTAMPTZ,                         -- 15s Screen Flip sabotage
  immunity_until TIMESTAMPTZ,                       -- 45s post-hit anti-grief cooldown
  finished_at TIMESTAMPTZ,
  last_seen TIMESTAMPTZ,
  UNIQUE (batch_id, seat_no)
);

-- 3. Private Contacts (Strictly Admin-Only via RLS; never leaked to Projector/Players)
CREATE TABLE team_contacts (
  team_id UUID PRIMARY KEY REFERENCES teams(id) ON DELETE CASCADE,
  phone_number TEXT NOT NULL,
  payment_amount INT NOT NULL DEFAULT 20,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Private Question Bank (Strictly Server-Only; RLS denies all client SELECTs)
CREATE TABLE question_bank (
  id TEXT PRIMARY KEY,                              -- e.g. 'v1_pattern_seq_03'
  vault INT NOT NULL CHECK (vault BETWEEN 1 AND 3),
  stage INT NOT NULL CHECK (stage BETWEEN 0 AND 5),
  puzzle_type TEXT NOT NULL,
  public_payload JSONB NOT NULL,                    -- Sent to player (prompt, options, graph, maze)
  solution_payload JSONB NOT NULL,                  -- NEVER sent to player (canonical answer/optimal)
  max_points INT NOT NULL,
  max_attempts INT NOT NULL DEFAULT 2
);

-- 5. Per-Team Unique Puzzle Assignments (Prevents neighbor copying)
CREATE TABLE team_puzzles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL REFERENCES question_bank(id),
  vault INT NOT NULL,
  stage INT NOT NULL,
  order_index INT NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  best_points INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','SOLVED','EXHAUSTED')),
  solved_at TIMESTAMPTZ,
  UNIQUE (team_id, question_id)
);

-- 6. Idempotent Submission Audit Ledger
CREATE TABLE submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action_id UUID NOT NULL UNIQUE,                   -- Prevents double-click/retry double scoring
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  submitted_payload JSONB NOT NULL,
  is_correct BOOLEAN NOT NULL,
  points_delta INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Live Race Events (Drives Projector Animations, SFX & Action Feed)
CREATE TABLE race_events (
  id BIGSERIAL PRIMARY KEY,
  batch_id UUID NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,                         -- 'SEAT_JOINED','LIGHTS_OUT','VAULT_UNLOCK',
                                                    -- 'RED_SHELL','CODE_GLITCH','NITRO','SHIELD_BLOCK',
                                                    -- 'BREAKDOWN','STAR_LAP','RACE_FINISH'
  actor_team_id UUID REFERENCES teams(id),
  target_team_id UUID REFERENCES teams(id),
  message TEXT NOT NULL,
  meta JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_teams_batch ON teams(batch_id);
CREATE INDEX idx_team_puzzles_team ON team_puzzles(team_id, stage);
CREATE INDEX idx_race_events_batch ON race_events(batch_id, id DESC);
```

### 6.2 Row Level Security (RLS) Policy Matrix
| Table | `anon` (Player / Projector) | `authenticated` (Admin) | Notes |
| :--- | :--- | :--- | :--- |
| `batches` | `SELECT` allowed | Full CRUD | Public race clock & status |
| `teams` | `SELECT` via public view (`teams_public`, hides `join_code` & `session_token`) | Full CRUD | Keeps seat codes secret from other browsers! |
| `team_contacts` | **DENY ALL** | Full CRUD | Protects student phone numbers |
| `question_bank` | **DENY ALL** | Full CRUD | Zero chance of answer key leaks |
| `team_puzzles` | **DENY ALL** (read via RPC only) | Full CRUD | Server returns only the current stage's `public_payload` |
| `race_events` | `SELECT` allowed | Full CRUD | Drives live Projector & ticker |

> **Security Pro-Tip:** Create a PostgreSQL View `teams_public` exposing everything in `teams` *except* `join_code` and `session_token`, and point the Projector Realtime subscription + public queries cleanly without exposing secrets.

---

## 7. Authoritative Server RPC Functions (Game Engine)

Write these 5 PostgreSQL functions (or Supabase Edge Functions) so all critical gameplay logic runs securely server-side:

1. **`rpc_join_seat(p_join_code TEXT)`**
   * Validates the 6-digit code against `teams`.
   * Checks that the team's batch is in `LOBBY`, `COUNTDOWN`, or `RUNNING`.
   * Rejects if already seated on another device (unless Admin cleared `session_token`).
   * Generates a `session_token`, sets `status = 'SEATED'`, logs a `SEAT_JOINED` event, and returns `{ session_token, team, batch, server_now }`.
2. **`rpc_get_player_state(p_session_token UUID)`**
   * Called on page load / refresh / stage advance.
   * Returns authoritative team state, batch timer (`ends_at`, `server_now`), rival list (for Glitch Card targeting), and the **`public_payload` ONLY** of the team's current Vault puzzles (never `solution_payload`).
3. **`rpc_submit_answer(p_session_token UUID, p_action_id UUID, p_question_id TEXT, p_answer JSONB)`**
   * Checks idempotency (`submissions.action_id`), active race timer, and verifies `now() >= frozen_until`.
   * Evaluates `p_answer` against `question_bank.solution_payload` (exact match, Dijkstra shortest-path cost ratio, safe robot trace, maze BFS budget, or knapsack bounds).
   * **On Correct:** Awards points (applying `+50%` if `nitro_active` and Star Lap bonus if active), increments `streak`, checks for 4-streak Glitch Card, checks if all puzzles in the current Vault are done $\rightarrow$ advances `current_vault`. If `batches.vault1_first_team_id IS NULL` (or Vault 2), atomically claims first-unlock, grants `+1 Glitch Card` + `Shield until next Vault`, and inserts a `VAULT_UNLOCK` event!
   * **On Wrong:** Increments `attempts`, resets `streak = 0`, sets `frozen_until = now() + interval '10 seconds'`, `freeze_reason = 'BREAKDOWN'`, increments `breakdowns`, marks puzzle `EXHAUSTED` if attempts hit max, and inserts a `BREAKDOWN` event for the Projector!
4. **`rpc_use_glitch_card(p_session_token UUID, p_power TEXT, p_target_team_id UUID)`**
   * Locks attacker row (`FOR UPDATE`), verifies `pending_glitch_cards > 0`, decrements card count.
   * If `NITRO`: sets `nitro_active = TRUE` and logs `NITRO`.
   * If `RED_SHELL` or `CODE_GLITCH`: locks target row (`FOR UPDATE`).
     * Checks `immunity_until > now()` (rejects gently so player picks another target).
     * Checks Shield (`current_vault < shield_until_vault`): if shielded, sets `shield_until_vault = 0`, logs `SHIELD_BLOCK`, and spares the target!
     * Otherwise sets `frozen_until = now() + 10s` (Red Shell) or `glitch_until = now() + 15s` (Code Glitch), sets `immunity_until = now() + 45s`, and inserts the attack event so the Projector fires the live animation immediately!
5. **`rpc_admin_batch_action(p_batch_id UUID, p_action TEXT)`**
   * Checks `auth.uid()` is an Admin.
   * Handles `START_COUNTDOWN` (sets `status='COUNTDOWN'`, 5s later transitions to `RUNNING` with `starts_at` and `ends_at`), `PAUSE`, `RESUME` (shifts `ends_at` forward by paused duration), `TRIGGER_STAR_LAP` (3 minutes), and `FINALIZE`.

---

## 8. Recommended React Project Folder Structure

```text
code-heist/
├── supabase/
│   ├── migrations/
│   │   ├── 001_schema_and_rls.sql        # Tables, views, indexes, RLS policies
│   │   ├── 002_game_engine_rpcs.sql      # All 5 authoritative RPC functions
│   │   └── 003_seed_question_bank.sql    # Multi-variant Easy/Medium/Hard puzzles
│   └── config.toml
├── src/
│   ├── main.jsx                          # BrowserRouter with /play, /projector, /admin
│   ├── lib/
│   │   ├── supabase.js                   # Supabase client & Realtime helpers
│   │   ├── soundEngine.js                # Offline Web Audio API arcade SFX
│   │   ├── liveries.js                   # 20 F1 car colors + coding nose symbols
│   │   └── clockSync.js                  # Server-offset countdown hook
│   ├── pages/
│   │   ├── PlayerPage.jsx                # /play (Code Entry -> Lobby -> Cockpit)
│   │   ├── ProjectorPage.jsx             # /projector (60 FPS Track + Feed + Audio)
│   │   └── AdminPage.jsx                 # /admin (Check-In, 20-Seat Grid, Controls)
│   ├── components/
│   │   ├── player/
│   │   │   ├── CodeEntryScreen.jsx       # 6-digit code input + "Join Seat" button
│   │   │   ├── WaitingLobby.jsx          # Team F1 card + live seat counter
│   │   │   ├── BreakdownOverlay.jsx      # 10s Piranha / Freeze lockout screen
│   │   │   └── GlitchCardModal.jsx       # 3-Power selector + Rival target picker
│   │   ├── games/
│   │   │   ├── StageTurboPatterns.jsx    # Vault 1A: Sequences, Binary, Logic, Matrix
│   │   │   ├── StageNetworkRoute.jsx     # Vault 1B & 2A: Clickable SVG Shortest Path
│   │   │   ├── StagePitCrewBot.jsx       # Vault 2B: Visual Block Robot Debugger
│   │   │   ├── StageLaserMaze.jsx        # Vault 3A: 5x5 & 6x6 Keyboard F1 Maze
│   │   │   └── StageCastleLocks.jsx      # Vault 3B: Cipher, Safety, Knapsack, Key
│   │   ├── projector/
│   │   │   ├── GrandPrixCanvas.jsx       # 60 FPS animated 20-car track + missiles
│   │   │   ├── LightsOutOverlay.jsx      # Iconic 5-red-lights F1 start sequence
│   │   │   ├── BroadcastBanner.jsx       # Center toast for Vault Unlocks & Attacks
│   │   │   └── PodiumCeremony.jsx        # End-of-race Top 3 reveal
│   │   └── admin/
│   │       ├── CheckInDesk.jsx           # Register team & print/copy 6-digit code
│   │       ├── SeatGridMonitor.jsx       # Live 20-seat PC readiness grid
│   │       └── RaceDirectorBar.jsx       # Start, Pause, Star Lap, End, CSV Export
│   └── index.css                         # Tailwind + racing stripes + glitch keyframes
└── package.json
```

---

## 9. Step-by-Step Build Roadmap (7 Practical Phases)

### Phase 1 — Project & Supabase Setup (Day 1)
1. Scaffold Vite React app (`npm create vite@latest code-heist -- --template react`) and install `@supabase/supabase-js`, `react-router-dom`, `lucide-react`, and `tailwindcss`.
2. Create a Supabase project, run `001_schema_and_rls.sql`, enable Realtime on `batches`, `teams`, and `race_events`, and create 1 Admin user in Supabase Auth.
3. Configure React Router with `/play`, `/projector`, and `/admin` (redirect `/` to `/play`).

### Phase 2 — Admin Check-In, 6-Digit Join & Live Lobby Sync (Day 2)
1. Build `/admin` login + **Create Batch** + **Add/Check-In Team** generating unique 6-digit codes and assigning unique `puzzle_seed` + randomized `team_puzzles`.
2. Build `/play` **6-Digit Code Entry Screen** calling `rpc_join_seat`, saving `session_token` to `localStorage`, and entering the **Waiting Lobby**.
3. Wire Realtime so Admin's 20-seat grid lights up instantly as players join, and clicking **START RACE** triggers the synchronized 5-second F1 Lights Out countdown across all screens.

### Phase 3 — Authoritative Game Engine & Content Bank (Day 3–4)
1. Author and validate `003_seed_question_bank.sql` with **at least 8 equivalent variants** per puzzle type across Vault 1 (Easy), Vault 2 (Medium), and Vault 3 (Hard).
2. Implement `rpc_get_player_state`, `rpc_submit_answer`, and `rpc_use_glitch_card` in PostgreSQL.
3. Test every edge case via SQL/Postman: double-submission with same `action_id`, submitting while frozen, 1st-unlock Glitch Card + Shield race condition (`FOR UPDATE` locking), and 45s immunity cooldown.

### Phase 4 — Build the 5 Playable React Mini-Games (Day 5–7)
1. Build `StageTurboPatterns` (Vault 1A) and `StageNetworkRoute` (Vault 1B & 2A).
2. Build `StagePitCrewBot` (Vault 2B) with smooth step-by-step robot trace animation.
3. Build `StageLaserMaze` (Vault 3A) with keyboard arrows + on-screen D-pad.
4. Build `StageCastleLocks` (Vault 3B) combining Cipher wheel, Safety cards, Resource drag/toggle, and Vault Key ordering.
5. Wire the **10s Breakdown Overlay**, **Glitch Card Modal**, and **15s Screen Flip CSS sabotage**.

### Phase 5 — Projector 60 FPS Grand Prix Track & Arcade Audio (Day 8–9)
1. Build `GrandPrixCanvas.jsx` interpolating each car's smooth X-position from its live score across the 3 Vault Gates to the Castle Finish Line.
2. Add visual animations for Red Shell projectiles, Shield bubbles, Blue DRS Turbo flames, and Piranha Breakdown smoke.
3. Wire `soundEngine.js` (Web Audio API) on the Projector so DS Lab speakers play F1 starting lights, Red Shell sirens, Vault unlock fanfares, and finish fireworks—all 100% offline.

### Phase 6 — DS Lab Rehearsal & Load Testing (Day 10)
1. Open `/admin`, click **Seed 20 Demo Teams**, open `/projector` on the lab projector, and test on **all 20 DS Lab PCs** simultaneously.
2. Verify:
   * Page refresh (`F5`) mid-game restores exact puzzle, score, and active freeze timer.
   * Wrong answer locks the PC for exactly 10 seconds (even if refreshed!).
   * Two neighboring PCs (`PC-01` & `PC-02`) receive completely different questions.
   * Pausing from Admin freezes all 20 timers cleanly and resumes with shifted `ends_at`.
   * Projector displays crisp labels at 1080p and stays locked at 60 FPS with 20 moving cars.

### Phase 7 — Event-Day Lab Checklist
* **Network Stability:** Connect the DS Lab PCs via wired LAN with reliable college internet (or backup 5G router bridged to the lab switch) so Supabase Realtime stays rock-solid. *Pro-tip: If lab internet is flaky, Supabase CLI (`npx supabase start`) lets you run the **exact same Supabase stack 100% offline on a single local DS Lab server PC** with zero code changes!*
* **Monitor Labels:** Tape bold `PC-01` through `PC-20` labels on top of every monitor.
* **Kiosk Launch:** Open `/play` in Chrome fullscreen (`F11`) on all 20 PCs before Batch 1 walks in.
* **Speaker Test:** Click once anywhere on `/projector` before Batch 1 starts to unlock browser Web Audio on the DS Lab speakers.