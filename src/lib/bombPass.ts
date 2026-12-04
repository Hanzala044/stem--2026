export type BombGamePhase =
  | 'LOBBY'
  | 'COUNTDOWN'
  | 'PLAYING'
  | 'EXPLOSION'
  | 'GAME_OVER';

export type BombTensionLevel = 0 | 1 | 2 | 3;
export type BombEliminationReason = 'wrong_answer' | 'fuse' | 'left_room';

export type BombCharacterId = 'spuddy' | 'zappy' | 'sprout' | 'mochi';

export type BombCharacterPose =
  | 'idle'
  | 'waiting'
  | 'holding'
  | 'nervous'
  | 'passing'
  | 'receiving'
  | 'exploded'
  | 'victory'
  | 'eliminated';

export type BombChallengeType =
  | 'QUICK_MATH'
  | 'COLOR_CONFUSION'
  | 'MEMORY_FLASH'
  | 'ODD_ONE_OUT'
  | 'REACTION_TEST'
  | 'SEQUENCE_SNAP'
  | 'KEY_COMBO';

export interface BombPlayer {
  id: string;
  name: string;
  seatNo?: number;
  characterId: BombCharacterId;
  avatarColor: string;
  lives: number;
  isEliminated: boolean;
  eliminatedBy?: BombEliminationReason;
  roundsSurvived: number;
  timesHeldBomb: number;
  passesCompleted: number;
  challengesSolved: number;
  fastestChallengeMs: number | null;
}

export interface BombColorOption {
  id: string;
  label: string;
  hex: string;
}

export interface QuickMathChallenge {
  id: string;
  type: 'QUICK_MATH';
  title: string;
  prompt: string;
  expression: string;
  options: number[];
  answer: number;
}

export interface ColorConfusionChallenge {
  id: string;
  type: 'COLOR_CONFUSION';
  title: string;
  prompt: string;
  displayWord: string;
  displayInkHex: string;
  correctColorId: string;
  options: BombColorOption[];
}

export interface MemoryFlashChallenge {
  id: string;
  type: 'MEMORY_FLASH';
  title: string;
  prompt: string;
  sequence: string[];
  palette: string[];
  flashDurationMs: number;
}

export interface OddOneOutChallenge {
  id: string;
  type: 'ODD_ONE_OUT';
  title: string;
  prompt: string;
  tiles: string[];
  oddIndex: number;
}

export interface ReactionTestChallenge {
  id: string;
  type: 'REACTION_TEST';
  title: string;
  prompt: string;
  waitDelayMs: number;
}

export interface SequenceSnapChallenge {
  id: string;
  type: 'SEQUENCE_SNAP';
  title: string;
  prompt: string;
  items: Array<string | null>;
  missingIndex: number;
  options: string[];
  answer: string;
}

export interface KeyComboChallenge {
  id: string;
  type: 'KEY_COMBO';
  title: string;
  prompt: string;
  steps: Array<'UP' | 'RIGHT' | 'DOWN' | 'LEFT'>;
}

export type BombActiveChallenge =
  | QuickMathChallenge
  | ColorConfusionChallenge
  | MemoryFlashChallenge
  | OddOneOutChallenge
  | ReactionTestChallenge
  | SequenceSnapChallenge
  | KeyComboChallenge;

export interface BombPassingTransfer {
  id: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  startedAt: number;
  durationMs: number;
}

export interface BombRoundSummary {
  roundNumber: number;
  loserId: string;
  loserName: string;
  reason: BombEliminationReason;
}

export interface BombRoomState {
  phase: BombGamePhase;
  players: BombPlayer[];
  roundNumber: number;
  countdownValue: number;
  bombHolderId: string | null;
  fuseEndsAt: number;
  fuseDurationMs: number;
  isPassing: boolean;
  passingTransfer: BombPassingTransfer | null;
  challengeCompleted: boolean;
  activeChallenge: BombActiveChallenge | null;
  holderChallengeLabel: string | null;
  tensionLevel: BombTensionLevel;
  roundPasses: number;
  roundSummary: BombRoundSummary | null;
  winnerId: string | null;
  stageSecondsLeft: number;
}

export function eliminateBombHolder(
  state: BombRoomState,
  reason: 'wrong_answer' | 'fuse',
): BombRoomState {
  return eliminateBombPlayer(state, state.bombHolderId, reason);
}

export function eliminateBombPlayer(
  state: BombRoomState,
  playerId: string | null,
  reason: BombEliminationReason,
): BombRoomState {
  if (state.phase !== 'PLAYING' || state.isPassing) return state;
  const target = state.players.find((player) => player.id === playerId && !player.isEliminated);
  if (!target) return state;

  const nextLives = reason === 'left_room' ? 0 : Math.max(0, target.lives - 1);
  const nowEliminated = nextLives <= 0;

  return {
    ...state,
    phase: 'EXPLOSION',
    players: state.players.map((player) => {
      if (player.isEliminated) return player;
      if (player.id === target.id) {
        return {
          ...player,
          lives: nextLives,
          isEliminated: nowEliminated,
          eliminatedBy: nowEliminated ? reason : undefined,
        };
      }
      return { ...player, roundsSurvived: player.roundsSurvived + 1 };
    }),
    activeChallenge: null,
    challengeCompleted: false,
    roundSummary: {
      roundNumber: state.roundNumber,
      loserId: target.id,
      loserName: target.name,
      reason,
    },
  };
}

export function advanceBombRound(state: BombRoomState): BombRoomState {
  if (state.phase !== 'EXPLOSION') return state;
  const survivors = state.players.filter((player) => !player.isEliminated);
  if (survivors.length <= 1) {
    return { ...state, phase: 'GAME_OVER', winnerId: survivors[0]?.id ?? null };
  }

  return {
    ...state,
    phase: 'COUNTDOWN',
    roundNumber: state.roundNumber + 1,
    countdownValue: 1,
    bombHolderId: null,
    fuseEndsAt: 0,
    roundPasses: 0,
    tensionLevel: 0,
  };
}

export interface BombRunPayload {
  completed: boolean;
  challenges_solved: number;
  passes_completed: number;
  rounds_survived: number;
  lives_remaining: number;
  won_match: boolean;
}

export const BOMB_STAGE_DURATION_SEC = 15 * 60;

export function createBombRoomToken(bytes = 16): string {
  return Array.from(
    crypto.getRandomValues(new Uint8Array(bytes)),
    (byte) => byte.toString(16).padStart(2, '0'),
  ).join('');
}

export const BOMB_CHARACTER_CYCLE: Array<{ id: BombCharacterId; color: string }> = [
  { id: 'spuddy', color: '#F97316' },
  { id: 'zappy', color: '#3B82F6' },
  { id: 'sprout', color: '#10B981' },
  { id: 'mochi', color: '#EC4899' },
];

const CHALLENGE_POOL: BombChallengeType[] = [
  'QUICK_MATH',
  'COLOR_CONFUSION',
  'MEMORY_FLASH',
  'ODD_ONE_OUT',
  'REACTION_TEST',
  'SEQUENCE_SNAP',
  'KEY_COMBO',
];

const COLORS: BombColorOption[] = [
  { id: 'red', label: 'RED', hex: '#EF4444' },
  { id: 'blue', label: 'BLUE', hex: '#3B82F6' },
  { id: 'green', label: 'GREEN', hex: '#10B981' },
  { id: 'amber', label: 'YELLOW', hex: '#FACC15' },
];

const MEMORY_SYMBOLS = ['STAR', 'BOLT', 'FLAME', 'GEM'];

const ODD_PAIRS: Array<[string, string]> = [
  ['STAR', 'SPARK'],
  ['CIRCLE', 'RING'],
  ['TRI_UP', 'TRI_DOWN'],
  ['SQUARE', 'DIAMOND'],
  ['PLUS', 'CROSS'],
  ['HEX', 'OCT'],
];

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function getChallengeShortLabel(type: BombChallengeType): string {
  switch (type) {
    case 'QUICK_MATH':
      return 'Quick Math';
    case 'COLOR_CONFUSION':
      return 'Color Confusion';
    case 'MEMORY_FLASH':
      return 'Memory Flash';
    case 'ODD_ONE_OUT':
      return 'Odd One Out';
    case 'REACTION_TEST':
      return 'Reaction Test';
    case 'SEQUENCE_SNAP':
      return 'Sequence Snap';
    case 'KEY_COMBO':
      return 'Key Combo';
  }
}

export function generateBombChallenge(
  excludeType?: BombChallengeType | null,
  difficultyTier = 1
): BombActiveChallenge {
  const tier = Math.max(1, Math.min(3, difficultyTier));
  const candidates = excludeType ? CHALLENGE_POOL.filter((t) => t !== excludeType) : CHALLENGE_POOL;
  const chosen = candidates[randInt(0, candidates.length - 1)];

  switch (chosen) {
    case 'QUICK_MATH': {
      const opPick = tier === 1 ? randInt(0, 1) : randInt(0, 2);
      let a = 0;
      let b = 0;
      let answer = 0;
      let expression = '';
      if (opPick === 0) {
        a = randInt(5 + tier * 4, 18 + tier * 9);
        b = randInt(4 + tier * 2, 14 + tier * 6);
        answer = a + b;
        expression = `${a} + ${b}`;
      } else if (opPick === 1) {
        a = randInt(16 + tier * 6, 36 + tier * 10);
        b = randInt(5, 14 + tier * 4);
        answer = a - b;
        expression = `${a} - ${b}`;
      } else {
        a = randInt(3, 6 + tier * 2);
        b = randInt(3, 7 + tier);
        answer = a * b;
        expression = `${a} × ${b}`;
      }
      const wrongSet = new Set<number>();
      while (wrongSet.size < 3) {
        const delta = randInt(-8, 8);
        const candidate = answer + (delta === 0 ? 4 : delta);
        if (candidate !== answer && candidate >= 0) wrongSet.add(candidate);
      }
      return {
        id: makeId(),
        type: 'QUICK_MATH',
        title: 'Quick Math',
        prompt: 'Solve the equation as fast as you can!',
        expression,
        options: shuffle([answer, ...Array.from(wrongSet)]),
        answer,
      };
    }
    case 'COLOR_CONFUSION': {
      const wordColor = COLORS[randInt(0, COLORS.length - 1)];
      const otherColors = COLORS.filter((c) => c.id !== wordColor.id);
      const inkColor = otherColors[randInt(0, otherColors.length - 1)];
      return {
        id: makeId(),
        type: 'COLOR_CONFUSION',
        title: 'Color Confusion',
        prompt: 'Tap the actual INK COLOR — ignore the word!',
        displayWord: wordColor.label,
        displayInkHex: inkColor.hex,
        correctColorId: inkColor.id,
        options: shuffle(COLORS),
      };
    }
    case 'MEMORY_FLASH': {
      const length = tier >= 3 ? 4 : 3;
      const sequence = Array.from({ length }, () => MEMORY_SYMBOLS[randInt(0, MEMORY_SYMBOLS.length - 1)]);
      return {
        id: makeId(),
        type: 'MEMORY_FLASH',
        title: 'Memory Flash',
        prompt: 'Memorize the symbols, then tap them in order!',
        sequence,
        palette: MEMORY_SYMBOLS,
        flashDurationMs: tier >= 3 ? 1150 : 1450,
      };
    }
    case 'ODD_ONE_OUT': {
      const [common, odd] = ODD_PAIRS[randInt(0, ODD_PAIRS.length - 1)];
      const count = tier >= 3 ? 8 : 6;
      const oddIndex = randInt(0, count - 1);
      const tiles = Array.from({ length: count }, (_, i) => (i === oddIndex ? odd : common));
      return {
        id: makeId(),
        type: 'ODD_ONE_OUT',
        title: 'Odd One Out',
        prompt: 'Spot and tap the 1 shape that breaks the pattern!',
        tiles,
        oddIndex,
      };
    }
    case 'REACTION_TEST':
      return {
        id: makeId(),
        type: 'REACTION_TEST',
        title: 'Reaction Test',
        prompt: 'Wait for GREEN, then tap immediately!',
        waitDelayMs: randInt(750, 2000),
      };
    case 'SEQUENCE_SNAP': {
      if (Math.random() < 0.65) {
        const start = randInt(1, 9);
        const step = randInt(2, 3 + tier * 2);
        const seq = [0, 1, 2, 3].map((i) => String(start + i * step));
        const missingIndex = randInt(1, 3);
        const answer = seq[missingIndex];
        const items = seq.map((v, i) => (i === missingIndex ? null : v));
        const wrong = new Set<string>();
        while (wrong.size < 3) {
          const cand = String(Number(answer) + randInt(-6, 6));
          if (cand !== answer && Number(cand) > 0) wrong.add(cand);
        }
        return {
          id: makeId(),
          type: 'SEQUENCE_SNAP',
          title: 'Sequence Snap',
          prompt: 'Pick the missing number in the pattern!',
          items,
          missingIndex,
          options: shuffle([answer, ...Array.from(wrong)]),
          answer,
        };
      }
      const patterns: Array<[string, string, string, string]> = [
        ['▲', '●', '▲', '●'],
        ['■', '★', '■', '★'],
        ['◆', '▲', '◆', '▲'],
        ['●', '●', '★', '●'],
      ];
      const chosenPat = patterns[randInt(0, patterns.length - 1)];
      const missingIndex = randInt(1, 3);
      const answer = chosenPat[missingIndex];
      const items = chosenPat.map((v, i) => (i === missingIndex ? null : v));
      const allSymbols = ['▲', '●', '■', '★', '◆'];
      const distractors = shuffle(allSymbols.filter((s) => s !== answer)).slice(0, 3);
      return {
        id: makeId(),
        type: 'SEQUENCE_SNAP',
        title: 'Sequence Snap',
        prompt: 'Pick the missing symbol to complete the pattern!',
        items,
        missingIndex,
        options: shuffle([answer, ...distractors]),
        answer,
      };
    }
    case 'KEY_COMBO': {
      const dirs: Array<'UP' | 'RIGHT' | 'DOWN' | 'LEFT'> = ['UP', 'RIGHT', 'DOWN', 'LEFT'];
      const len = tier >= 3 ? 5 : 4;
      const steps = Array.from({ length: len }, () => dirs[randInt(0, 3)]);
      return {
        id: makeId(),
        type: 'KEY_COMBO',
        title: 'Key Combo',
        prompt: 'Enter the directional combo in order (arrows or buttons)!',
        steps,
      };
    }
  }
}

export function validateBombChallenge(
  challenge: BombActiveChallenge,
  answer: unknown
): { solved: boolean } {
  switch (challenge.type) {
    case 'QUICK_MATH':
      return { solved: Number(answer) === challenge.answer };
    case 'COLOR_CONFUSION':
      return { solved: String(answer) === challenge.correctColorId };
    case 'MEMORY_FLASH': {
      const seq = Array.isArray(answer) ? answer.map(String) : [];
      return {
        solved:
          seq.length === challenge.sequence.length &&
          seq.every((val, idx) => val === challenge.sequence[idx]),
      };
    }
    case 'ODD_ONE_OUT':
      return { solved: Number(answer) === challenge.oddIndex };
    case 'REACTION_TEST':
      return { solved: answer === true };
    case 'SEQUENCE_SNAP':
      return { solved: String(answer) === challenge.answer };
    case 'KEY_COMBO': {
      const seq = Array.isArray(answer) ? answer.map(String) : [];
      return {
        solved:
          seq.length === challenge.steps.length &&
          seq.every((val, idx) => val === challenge.steps[idx]),
      };
    }
  }
}

export function evaluateBombPassRun(run: BombRunPayload, maxPoints = 75): number {
  if (!run.completed) return 0;
  const pts =
    35 +
    Math.min(18, run.challenges_solved * 3) +
    Math.min(10, run.rounds_survived * 2) +
    Math.min(6, run.lives_remaining * 2) +
    (run.won_match ? 6 : 0);
  return Math.min(maxPoints, Math.max(35, pts));
}
