export type TripleThreatStagePhase =
  | 'briefing'
  | 'gantry'
  | 'l1'
  | 'intro_2'
  | 'l2'
  | 'intro_3'
  | 'l3'
  | 'terminated'
  | 'final';

export interface RebusPuzzleDef {
  id: string;
  label: string;
  answers: string[];
  hint: string;
}

export interface TripleThreatL2Answer {
  id: string;
  answer: string;
  time_left: number;
  hint_used: boolean;
}

export type TripleThreatL3Event =
  | {
      t: 'slash';
      word: string;
      speed_pts: number;
      bonus: boolean;
    }
  | {
      t: 'drop';
    };

export interface TripleThreatRunPayload {
  l1_round_lives: number[];
  l2_answers: TripleThreatL2Answer[];
  l3_events: TripleThreatL3Event[];
}

export const WORD_NINJA_POOL = [
  'TURBO',
  'NITRO',
  'CODING',
  'MATRIX',
  'ROCKET',
  'GALAXY',
  'PIXEL',
  'NINJA',
  'THUNDER',
  'DRAGON',
  'CIRCUIT',
  'PLANET',
  'ENERGY',
  'SIGNAL',
  'VECTOR',
  'QUANTUM',
  'FUTURE',
  'LAUNCH',
  'ORBIT',
  'SPARK',
  'LASER',
  'ATOM',
  'HEIST',
  'PYTHON',
  'KERNEL',
  'BINARY',
  'SPRINT',
  'SERVER',
  'CIPHER',
  'DRIFT',
] as const;

export const REBUS_CATALOG: Record<string, RebusPuzzleDef> = {
  rb_box: {
    id: 'rb_box',
    label: 'Signal 01',
    answers: ['think outside the box', 'thinking outside the box'],
    hint: 'T _ _ _ K   O _ _ _ _ _ E   T _ E   B _ X',
  },
  rb_moon: {
    id: 'rb_moon',
    label: 'Signal 02',
    answers: ['once in a blue moon'],
    hint: 'O _ _ E   I N   A   B _ _ E   M _ _ N',
  },
  rb_stand: {
    id: 'rb_stand',
    label: 'Signal 03',
    answers: ['i understand', 'understand'],
    hint: 'I   U _ _ _ _ _ _ _ _ D',
  },
  rb_mind: {
    id: 'rb_mind',
    label: 'Signal 04',
    answers: ['mind over matter'],
    hint: 'M _ _ D   O _ _ R   M _ _ _ _ R',
  },
  rb_read: {
    id: 'rb_read',
    label: 'Signal 05',
    answers: ['reading between the lines', 'reading between lines'],
    hint: 'R _ _ _ _ _ G   B _ _ _ _ _ N   T _ E   L _ _ _ S',
  },
  rb_heels: {
    id: 'rb_heels',
    label: 'Signal 06',
    answers: ['head over heels'],
    hint: 'H _ _ D   O _ _ R   H _ _ _ S',
  },
  rb_split: {
    id: 'rb_split',
    label: 'Signal 07',
    answers: ['banana split'],
    hint: 'B _ _ _ _ A   S _ _ _ T',
  },
  rb_cycle: {
    id: 'rb_cycle',
    label: 'Signal 08',
    answers: ['tricycle', 'tri cycle'],
    hint: 'T _ I _ _ C _ E',
  },
};

export const DEFAULT_REBUS_ORDER = ['rb_box', 'rb_moon', 'rb_stand', 'rb_mind', 'rb_read'] as const;

export function normalizeRebusPhrase(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveRebusSequence(publicPayload?: Record<string, unknown>): RebusPuzzleDef[] {
  const rawIds = Array.isArray(publicPayload?.rebus_ids) ? publicPayload.rebus_ids : null;
  const ids = rawIds
    ? rawIds.map((item) => String(item)).filter((id) => Boolean(REBUS_CATALOG[id]))
    : [...DEFAULT_REBUS_ORDER];
  if (ids.length === 0) {
    return DEFAULT_REBUS_ORDER.map((id) => REBUS_CATALOG[id]);
  }
  return ids.map((id) => REBUS_CATALOG[id]);
}

export function classifyTripleThreat(rawTotal: number): string {
  if (rawTotal >= 4800) return 'CLASS S // GRAND PRIX MASTER';
  if (rawTotal >= 3400) return 'CLASS A // APEX OPERATOR';
  if (rawTotal >= 2000) return 'CLASS B // CIRCUIT RUNNER';
  return 'CLASS C // QUALIFIER';
}

export function scaleTripleThreatPoints(rawTotal: number, maxPoints = 75): number {
  if (rawTotal <= 0) return 0;
  const scaled = 15 + Math.floor((rawTotal / 5200) * Math.max(1, maxPoints - 15));
  return Math.min(maxPoints, Math.max(15, scaled));
}

export function evaluateTripleThreatRun(
  run: TripleThreatRunPayload,
  rebusIds: readonly string[],
  maxPoints = 75
): {
  l1Score: number;
  l2Score: number;
  l2Solved: number;
  l3Score: number;
  l3Slashed: number;
  l3Drops: number;
  l3MaxCombo: number;
  rawTotal: number;
  points: number;
} {
  let l1Score = 0;
  for (let i = 0; i < Math.min(5, run.l1_round_lives.length); i++) {
    const seqLen = i + 3;
    const livesAtEnd = run.l1_round_lives[i];
    l1Score += seqLen * 100 + (livesAtEnd === 3 ? 50 : 0);
  }

  let l2Score = 0;
  let l2Solved = 0;
  const seen = new Set<string>();
  const allowedRebus = new Set(rebusIds);
  for (const ans of run.l2_answers) {
    if (seen.has(ans.id) || !allowedRebus.has(ans.id)) continue;
    seen.add(ans.id);
    const puzzle = REBUS_CATALOG[ans.id];
    if (!puzzle) continue;
    const norm = normalizeRebusPhrase(ans.answer);
    if (!puzzle.answers.some((ok) => normalizeRebusPhrase(ok) === norm)) continue;
    const left = Math.max(0, Math.min(30, ans.time_left));
    l2Score += Math.max(60, 100 + Math.ceil(left) * 5 - (ans.hint_used ? 15 : 0));
    l2Solved++;
  }

  const wordSet = new Set<string>(WORD_NINJA_POOL);
  let l3Score = 0;
  let combo = 0;
  let l3Slashed = 0;
  let l3Drops = 0;
  let l3MaxCombo = 0;
  for (const ev of run.l3_events) {
    if (ev.t === 'drop') {
      l3Drops++;
      combo = 0;
      l3Score = Math.max(0, l3Score - 50);
    } else if (wordSet.has(ev.word.toUpperCase())) {
      combo++;
      l3Slashed++;
      if (combo > l3MaxCombo) l3MaxCombo = combo;
      const mult = combo >= 8 ? 3 : combo >= 4 ? 2 : 1;
      const spd = Math.max(0, Math.min(100, Math.round(ev.speed_pts)));
      const base = (100 + spd) * (ev.bonus ? 1.5 : 1);
      l3Score += Math.round(base * (mult === 1 ? 1 : mult === 2 ? 1.25 : 1.5));
    }
  }

  const rawTotal = l1Score + l2Score + l3Score;
  const clearedL1 = run.l1_round_lives.length >= 5 && (run.l1_round_lives[4] ?? 0) >= 1;
  const points = clearedL1 ? scaleTripleThreatPoints(rawTotal, maxPoints) : 0;

  return {
    l1Score,
    l2Score,
    l2Solved,
    l3Score,
    l3Slashed,
    l3Drops,
    l3MaxCombo,
    rawTotal,
    points,
  };
}
