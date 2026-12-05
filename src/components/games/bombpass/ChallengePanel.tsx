import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Diamond,
  Eye,
  Flame,
  Send,
  Sparkles,
  Star,
  Zap,
} from 'lucide-react';
import { validateBombChallenge, type BombActiveChallenge, type BombPlayer } from '../../../lib/bombPass';
import { bombPassSound } from '../../../lib/bombPassSound';

interface ChallengePanelProps {
  challenge: BombActiveChallenge | null;
  challengeCompleted: boolean;
  opponents: BombPlayer[];
  selectedTargetId: string | null;
  onSelectTarget: (targetId: string) => void;
  onSubmitChallenge: (challengeId: string, answer: unknown) => void;
  onWrongAnswer: (challengeId: string) => void;
  onPassBomb: (targetPlayerId: string) => void;
}

function MemorySymbol({ id, className = 'w-7 h-7' }: { id: string; className?: string }) {
  switch (id) {
    case 'STAR':
      return <Star className={`${className} text-amber-400 fill-amber-400/20`} />;
    case 'BOLT':
      return <Zap className={`${className} text-sky-400 fill-sky-400/20`} />;
    case 'FLAME':
      return <Flame className={`${className} text-orange-400 fill-orange-400/20`} />;
    default:
      return <Diamond className={`${className} text-emerald-400 fill-emerald-400/20`} />;
  }
}

function ShapeSymbol({ id }: { id: string }) {
  switch (id) {
    case 'STAR':
      return <Star className="w-8 h-8 text-amber-300 fill-amber-300" />;
    case 'SPARK':
      return <Sparkles className="w-8 h-8 text-amber-300" />;
    case 'CIRCLE':
      return (
        <svg viewBox="0 0 40 40" className="w-8 h-8">
          <circle cx="20" cy="20" r="13" fill="#38BDF8" />
        </svg>
      );
    case 'RING':
      return (
        <svg viewBox="0 0 40 40" className="w-8 h-8">
          <circle cx="20" cy="20" r="12" fill="none" stroke="#38BDF8" strokeWidth="5" />
        </svg>
      );
    case 'TRI_UP':
      return (
        <svg viewBox="0 0 40 40" className="w-8 h-8">
          <polygon points="20,6 34,32 6,32" fill="#34D399" />
        </svg>
      );
    case 'TRI_DOWN':
      return (
        <svg viewBox="0 0 40 40" className="w-8 h-8">
          <polygon points="6,8 34,8 20,34" fill="#34D399" />
        </svg>
      );
    case 'SQUARE':
      return (
        <svg viewBox="0 0 40 40" className="w-8 h-8">
          <rect x="8" y="8" width="24" height="24" rx="3" fill="#F472B6" />
        </svg>
      );
    case 'DIAMOND':
      return (
        <svg viewBox="0 0 40 40" className="w-8 h-8">
          <polygon points="20,5 35,20 20,35 5,20" fill="#F472B6" />
        </svg>
      );
    case 'PLUS':
      return (
        <svg viewBox="0 0 40 40" className="w-8 h-8">
          <path d="M20 7 V33 M7 20 H33" stroke="#FB923C" strokeWidth="6" strokeLinecap="round" />
        </svg>
      );
    case 'CROSS':
      return (
        <svg viewBox="0 0 40 40" className="w-8 h-8">
          <path d="M10 10 L30 30 M30 10 L10 30" stroke="#FB923C" strokeWidth="6" strokeLinecap="round" />
        </svg>
      );
    case 'HEX':
      return (
        <svg viewBox="0 0 40 40" className="w-8 h-8">
          <polygon points="20,5 33,12 33,28 20,35 7,28 7,12" fill="#A78BFA" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 40 40" className="w-8 h-8">
          <polygon points="14,6 26,6 34,14 34,26 26,34 14,34 6,26 6,14" fill="#A78BFA" />
        </svg>
      );
  }
}

function DirectionIcon({ dir }: { dir: string }) {
  switch (dir) {
    case 'UP':
      return <ArrowUp className="w-6 h-6" />;
    case 'DOWN':
      return <ArrowDown className="w-6 h-6" />;
    case 'LEFT':
      return <ArrowLeft className="w-6 h-6" />;
    default:
      return <ArrowRight className="w-6 h-6" />;
  }
}

export function ChallengePanel({
  challenge,
  challengeCompleted,
  opponents,
  selectedTargetId,
  onSelectTarget,
  onSubmitChallenge,
  onWrongAnswer,
  onPassBomb,
}: ChallengePanelProps) {
  const [comboProgress, setComboProgress] = useState<string[]>([]);
  const [memoryProgress, setMemoryProgress] = useState<string[]>([]);
  const [memoryVisible, setMemoryVisible] = useState(true);
  const [reactionReady, setReactionReady] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [wrongMsg, setWrongMsg] = useState<string | null>(null);
  const [wrongShake, setWrongShake] = useState(false);
  const [targetFilter, setTargetFilter] = useState('');

  const triggerWrongRetry = useCallback((msg = 'Wrong answer! Try another option.') => {
    bombPassSound.playWrong();
    setWrongMsg(msg);
    setWrongShake(true);
    window.setTimeout(() => setWrongShake(false), 400);
    if (challenge) onWrongAnswer(challenge.id);
  }, [challenge, onWrongAnswer]);

  const submitAnswer = useCallback((id: string, answer: unknown) => {
    if (submitted || !challenge) return;
    const { solved } = validateBombChallenge(challenge, answer);
    if (!solved) {
      triggerWrongRetry();
      return;
    }
    setWrongMsg(null);
    setSubmitted(true);
    bombPassSound.playCorrect();
    onSubmitChallenge(id, answer);
  }, [challenge, onSubmitChallenge, submitted, triggerWrongRetry]);

  // Memory Flash reveal timer
  useEffect(() => {
    if (!challenge || challenge.type !== 'MEMORY_FLASH' || challengeCompleted || !memoryVisible) {
      return;
    }
    const timer = setTimeout(() => {
      setMemoryVisible(false);
    }, challenge.flashDurationMs);
    return () => clearTimeout(timer);
  }, [challenge, challengeCompleted, memoryVisible]);

  // Reaction Test green-light timer
  useEffect(() => {
    if (!challenge || challenge.type !== 'REACTION_TEST' || challengeCompleted) return;
    setReactionReady(false);
    const timer = setTimeout(() => {
      setReactionReady(true);
      bombPassSound.playTap();
    }, challenge.waitDelayMs);
    return () => clearTimeout(timer);
  }, [challenge, challengeCompleted]);

  // Keyboard support for Quick Math & Key Combo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement) return;

      if (challengeCompleted) {
        if (e.code === 'Enter' && selectedTargetId) {
          e.preventDefault();
          bombPassSound.playPass();
          onPassBomb(selectedTargetId);
        }
        return;
      }

      if (!challenge || submitted) return;

      if (challenge.type === 'QUICK_MATH') {
        const idx = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
        if (idx !== -1 && challenge.options[idx] !== undefined) {
          e.preventDefault();
          submitAnswer(challenge.id, challenge.options[idx]);
        }
      } else if (challenge.type === 'KEY_COMBO') {
        const dirMap: Record<string, 'UP' | 'DOWN' | 'LEFT' | 'RIGHT'> = {
          ArrowUp: 'UP',
          KeyW: 'UP',
          ArrowDown: 'DOWN',
          KeyS: 'DOWN',
          ArrowLeft: 'LEFT',
          KeyA: 'LEFT',
          ArrowRight: 'RIGHT',
          KeyD: 'RIGHT',
        };
        const dir = dirMap[e.code];
        if (dir) {
          e.preventDefault();
          const expected = challenge.steps[comboProgress.length];
          if (dir === expected) {
            bombPassSound.playTap();
            const next = [...comboProgress, dir];
            setComboProgress(next);
            if (next.length === challenge.steps.length) {
              submitAnswer(challenge.id, next);
            }
          } else {
            setComboProgress([]);
            triggerWrongRetry('Wrong arrow! Combo reset — try again.');
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    challenge,
    challengeCompleted,
    comboProgress,
    submitted,
    onPassBomb,
    submitAnswer,
    selectedTargetId,
  ]);

  const selectedOpponent = opponents.find((o) => o.id === selectedTargetId) ?? null;

  return (
    <div className="bp-challenge-stack">
      {challengeCompleted && (
        <div className="bp-cleared">
          <div className="flex items-center gap-3">
            <CheckCircle2 size={20} className="shrink-0" />
            <div>
              <h3 className="font-display text-xl font-extrabold text-slate-900">
                Challenge cleared!
              </h3>
              <p className="text-sm font-medium text-slate-600">
                Pick any rival team below and tap Pass Bomb.
              </p>
            </div>
          </div>
        </div>
      )}

      {!challengeCompleted && challenge && (
        <div className={`bp-challenge ${wrongShake ? 'animate-wrong-shake' : ''}`}>
          <div>
            <p className="bp-challenge-label font-extrabold uppercase tracking-wider">{challenge.title}</p>
            <h3 className="font-display text-xl font-extrabold text-slate-900">
              {challenge.type === 'COLOR_CONFUSION'
                ? 'Tap the INK COLOR of the word (not what the word says!)'
                : challenge.type === 'ODD_ONE_OUT'
                  ? 'Tap the 1 DIFFERENT shape!'
                  : challenge.type === 'MEMORY_FLASH'
                    ? 'Memorize the symbols, then tap them in the SAME order!'
                    : challenge.prompt}
            </h3>
            {wrongMsg && (
              <p role="alert" className="mt-2 rounded-lg bg-rose-100 border border-rose-300 px-3 py-1.5 text-xs font-extrabold text-rose-800">
                {wrongMsg}
              </p>
            )}
          </div>

          {/* 1. QUICK MATH */}
          {challenge.type === 'QUICK_MATH' && (
            <div className="space-y-3.5">
              <div className="rounded-xl bg-slate-100 border-2 border-slate-200 py-3.5 text-center">
                <span className="font-mono text-3xl sm:text-4xl font-extrabold text-slate-900 tabular-nums">
                  {challenge.expression} = ?
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {challenge.options.map((opt, idx) => (
                  <button
                    key={opt}
                    type="button"
                    disabled={submitted}
                    onClick={() => submitAnswer(challenge.id, opt)}
                    className="relative py-3.5 px-3 rounded-xl bg-white hover:bg-amber-100 border-2 border-slate-300 border-b-4 active:border-b-2 text-slate-900 font-mono text-2xl font-extrabold transition-all disabled:opacity-50 cursor-pointer"
                  >
                    <span className="absolute top-1.5 left-2 text-[10px] text-slate-400">{idx + 1}</span>
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 2. COLOR CONFUSION */}
          {challenge.type === 'COLOR_CONFUSION' && (
            <div className="space-y-3.5">
              <div className="rounded-xl bg-slate-900 border-2 border-slate-900 py-4 text-center">
                <span
                  className="font-display text-4xl sm:text-5xl font-extrabold tracking-wider"
                  style={{ color: challenge.displayInkHex }}
                >
                  {challenge.displayWord}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {challenge.options.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={submitted}
                    onClick={() => submitAnswer(challenge.id, opt.id)}
                    className="flex items-center justify-center gap-2 py-3.5 px-3 rounded-xl bg-white hover:bg-amber-50 border-2 border-slate-300 border-b-4 active:border-b-2 text-slate-900 font-extrabold text-base transition-all disabled:opacity-50 cursor-pointer"
                  >
                    <span
                      className="w-4 h-4 rounded-sm border border-slate-900/20 shrink-0"
                      style={{ backgroundColor: opt.hex }}
                    />
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 3. MEMORY FLASH */}
          {challenge.type === 'MEMORY_FLASH' && (
            <div className="space-y-4">
              {memoryVisible ? (
                <div className="rounded-xl bg-amber-50 border-2 border-amber-400 p-4 text-center space-y-3">
                  <p className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-800">
                    <Eye className="w-4 h-4" />
                    <span>MEMORIZE THIS ORDER!</span>
                  </p>
                  <div className="flex items-center justify-center gap-3">
                    {challenge.sequence.map((sym, i) => (
                      <div
                        key={`${sym}-${i}`}
                        className="w-14 h-14 rounded-xl bg-white border-2 border-slate-300 flex items-center justify-center shadow-xs"
                      >
                        <MemorySymbol id={sym} className="w-8 h-8" />
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-center gap-2.5 py-2">
                    {challenge.sequence.map((_, i) => {
                      const picked = memoryProgress[i];
                      return (
                        <div
                          key={i}
                          className={`w-12 h-12 rounded-xl border-2 flex items-center justify-center ${
                            picked
                              ? 'bg-emerald-100 border-emerald-500'
                              : i === memoryProgress.length
                                ? 'bg-amber-100 border-amber-500'
                                : 'bg-slate-100 border-slate-300'
                          }`}
                        >
                          {picked ? (
                            <MemorySymbol id={picked} className="w-6 h-6" />
                          ) : (
                            <span className="text-xs font-mono font-bold text-slate-500">{i + 1}</span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-4 gap-2.5">
                    {challenge.palette.map((sym) => (
                      <button
                        key={sym}
                        type="button"
                        aria-label={sym.toLowerCase()}
                        disabled={submitted}
                        onClick={() => {
                          const expected = challenge.sequence[memoryProgress.length];
                          if (sym === expected) {
                            bombPassSound.playTap();
                            const next = [...memoryProgress, sym];
                            setMemoryProgress(next);
                            if (next.length === challenge.sequence.length) {
                              submitAnswer(challenge.id, next);
                            }
                          } else {
                            setMemoryProgress([]);
                            triggerWrongRetry('Wrong symbol! Sequence reset — try again.');
                          }
                        }}
                        className="py-4 rounded-xl bg-white hover:bg-amber-50 border-2 border-slate-300 border-b-4 active:border-b-2 flex items-center justify-center transition-all disabled:opacity-50 cursor-pointer"
                      >
                        <MemorySymbol id={sym} className="w-8 h-8" />
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* 4. ODD ONE OUT */}
          {challenge.type === 'ODD_ONE_OUT' && (
            <div className={`grid gap-2.5 ${challenge.tiles.length > 6 ? 'grid-cols-4' : 'grid-cols-3'}`}>
              {challenge.tiles.map((sym, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={sym.toLowerCase()}
                  disabled={submitted}
                  onClick={() => submitAnswer(challenge.id, idx)}
                  className="min-h-[68px] rounded-xl bg-white hover:bg-amber-50 active:scale-[0.97] border-2 border-slate-300 border-b-4 flex items-center justify-center transition-all disabled:opacity-50 cursor-pointer"
                >
                  <ShapeSymbol id={sym} />
                </button>
              ))}
            </div>
          )}

          {/* 5. REACTION TEST */}
          {challenge.type === 'REACTION_TEST' && (
            <button
              type="button"
              disabled={submitted}
              onClick={() => {
                if (reactionReady) {
                  bombPassSound.playTap();
                  submitAnswer(challenge.id, true);
                } else {
                  triggerWrongRetry('Too early! Wait for GREEN.');
                }
              }}
              className={`w-full py-7 px-6 rounded-xl font-display font-extrabold text-2xl border-2 border-b-4 transition-colors cursor-pointer ${
                reactionReady
                  ? 'bg-emerald-500 hover:bg-emerald-400 border-emerald-700 text-white'
                  : 'bg-rose-100 border-rose-400 text-rose-800 hover:bg-rose-200'
              }`}
            >
              {reactionReady ? 'TAP NOW!' : 'WAIT FOR GREEN…'}
            </button>
          )}

          {/* 6. SEQUENCE SNAP */}
          {challenge.type === 'SEQUENCE_SNAP' && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl bg-slate-100 border-2 border-slate-200">
                {challenge.items.map((item, i) => (
                  <div
                    key={i}
                    className={`w-14 h-14 rounded-xl flex items-center justify-center font-mono text-2xl font-extrabold border-2 ${
                      item === null
                        ? 'bg-amber-100 border-amber-500 text-amber-800'
                        : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  >
                    {item ?? '?'}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {challenge.options.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    disabled={submitted}
                    onClick={() => submitAnswer(challenge.id, opt)}
                    className="py-3.5 px-3 rounded-xl bg-white hover:bg-amber-100 border-2 border-slate-300 border-b-4 active:border-b-2 text-slate-900 font-mono text-2xl font-extrabold transition-all disabled:opacity-50 cursor-pointer"
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 7. KEY COMBO */}
          {challenge.type === 'KEY_COMBO' && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-center gap-2 py-3 px-3 rounded-xl bg-slate-100 border-2 border-slate-200">
                {challenge.steps.map((step, i) => {
                  const done = i < comboProgress.length;
                  const current = i === comboProgress.length;
                  return (
                    <div
                      key={`${step}-${i}`}
                      className={`w-11 h-11 rounded-xl flex items-center justify-center border-2 transition-all ${
                        done
                          ? 'bg-emerald-100 border-emerald-500 text-emerald-700'
                          : current
                            ? 'bg-amber-100 border-amber-500 text-amber-800 scale-105'
                            : 'bg-white border-slate-300 text-slate-500'
                      }`}
                    >
                      <DirectionIcon dir={step} />
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-4 gap-2.5">
                {(['LEFT', 'UP', 'DOWN', 'RIGHT'] as const).map((dir) => (
                  <button
                    key={dir}
                    type="button"
                    aria-label={dir.toLowerCase()}
                    disabled={submitted}
                    onClick={() => {
                      const expected = challenge.steps[comboProgress.length];
                      if (dir === expected) {
                        bombPassSound.playTap();
                        const next = [...comboProgress, dir];
                        setComboProgress(next);
                        if (next.length === challenge.steps.length) {
                          submitAnswer(challenge.id, next);
                        }
                      } else {
                        setComboProgress([]);
                        triggerWrongRetry('Wrong arrow! Combo reset — try again.');
                      }
                    }}
                    className="py-3.5 rounded-xl bg-white hover:bg-amber-100 border-2 border-slate-300 border-b-4 active:border-b-2 text-slate-900 flex items-center justify-center transition-all disabled:opacity-50 cursor-pointer"
                  >
                    <DirectionIcon dir={dir} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {challengeCompleted && (
        <div className="bp-targets">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-700">
              Choose a target
            </span>
            {opponents.length > 8 && (
              <input
                type="text"
                value={targetFilter}
                onChange={(e) => setTargetFilter(e.target.value)}
                placeholder="Find a team"
                aria-label="Find a team"
                className="rounded-lg bg-white border-2 border-slate-300 px-2.5 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
              />
            )}
          </div>

          <div className="bp-target-grid">
            {opponents
              .filter((o) =>
                targetFilter.trim()
                  ? o.name.toLowerCase().includes(targetFilter.trim().toLowerCase())
                  : true
              )
              .map((opp) => {
                const selected = selectedTargetId === opp.id;
                return (
                  <button
                    key={opp.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      bombPassSound.playTap();
                      onSelectTarget(opp.id);
                    }}
                    className="bp-target"
                  >
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: opp.avatarColor }}
                    />
                    <span className="truncate">{opp.name}</span>
                  </button>
                );
              })}
          </div>

          <button
            type="button"
            disabled={!selectedOpponent}
            onClick={() => {
              if (!selectedOpponent) return;
              bombPassSound.playPass();
              onPassBomb(selectedOpponent.id);
            }}
            className="bp-primary w-full"
          >
            <Send size={16} />
            {selectedOpponent ? `Pass to ${selectedOpponent.name}` : 'Select a team to pass'}
          </button>
        </div>
      )}
    </div>
  );
}
