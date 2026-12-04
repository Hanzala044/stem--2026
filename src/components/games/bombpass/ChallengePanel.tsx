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
  Lock,
  Send,
  Sparkles,
  Star,
  Zap,
} from 'lucide-react';
import type { BombActiveChallenge, BombPlayer } from '../../../lib/bombPass';
import { bombPassSound } from '../../../lib/bombPassSound';

interface ChallengePanelProps {
  challenge: BombActiveChallenge | null;
  challengeCompleted: boolean;
  isPassing: boolean;
  opponents: BombPlayer[];
  selectedTargetId: string | null;
  onSelectTarget: (targetId: string) => void;
  feedback: { ok: boolean; message?: string; seq: number } | null;
  onSubmitChallenge: (challengeId: string, answer: unknown) => void;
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
  isPassing,
  opponents,
  selectedTargetId,
  onSelectTarget,
  feedback,
  onSubmitChallenge,
  onPassBomb,
}: ChallengePanelProps) {
  const [comboProgress, setComboProgress] = useState<string[]>([]);
  const [memoryProgress, setMemoryProgress] = useState<string[]>([]);
  const [memoryVisible, setMemoryVisible] = useState(true);
  const [reactionReady, setReactionReady] = useState(false);
  const [reactionCycle, setReactionCycle] = useState(0);
  const [lockedOut, setLockedOut] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const [targetFilter, setTargetFilter] = useState('');

  // Reset local state when a new challenge arrives
  useEffect(() => {
    setComboProgress([]);
    setMemoryProgress([]);
    setMemoryVisible(true);
    setReactionReady(false);
    setReactionCycle(0);
    setLockedOut(false);
    setTargetFilter('');
  }, [challenge?.id]);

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
  }, [challenge, challengeCompleted, reactionCycle]);

  const triggerWrong = useCallback(() => {
    bombPassSound.playError();
    setShakeKey((k) => k + 1);
    setLockedOut(true);
    setTimeout(() => setLockedOut(false), 380);
  }, []);

  useEffect(() => {
    if (feedback && !feedback.ok) {
      triggerWrong();
    }
  }, [feedback, triggerWrong]);

  // Keyboard support for Quick Math & Key Combo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || isPassing) return;

      if (challengeCompleted) {
        if (e.code === 'Enter' && selectedTargetId) {
          e.preventDefault();
          bombPassSound.playPass();
          onPassBomb(selectedTargetId);
        }
        return;
      }

      if (!challenge || lockedOut) return;

      if (challenge.type === 'QUICK_MATH') {
        const idx = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
        if (idx !== -1 && challenge.options[idx] !== undefined) {
          e.preventDefault();
          onSubmitChallenge(challenge.id, challenge.options[idx]);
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
              onSubmitChallenge(challenge.id, next);
            }
          } else {
            setComboProgress([]);
            triggerWrong();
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
    isPassing,
    lockedOut,
    onPassBomb,
    onSubmitChallenge,
    selectedTargetId,
    triggerWrong,
  ]);

  const selectedOpponent = opponents.find((o) => o.id === selectedTargetId) ?? null;

  return (
    <div className="w-full space-y-4">
      {/* PASSING BANNER WHILE IN FLIGHT */}
      {isPassing && (
        <div className="w-full rounded-2xl bg-orange-500/20 border-2 border-orange-400 p-5 text-center">
          <p className="font-display text-xl font-extrabold text-orange-300">
            PASSING BOMB...
          </p>
        </div>
      )}

      {/* CHALLENGE AREA (or Completed Banner) */}
      {!isPassing && challengeCompleted && (
        <div className="w-full rounded-2xl bg-emerald-950/45 border-2 border-emerald-500 p-5 space-y-4">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
            <div>
              <h3 className="font-display text-xl font-bold text-white">
                Challenge Cleared! Choose a Target
              </h3>
              <p className="text-xs text-emerald-300">
                Click any opponent below (or click their character in the arena), then press PASS!
              </p>
            </div>
          </div>
        </div>
      )}

      {!isPassing && !challengeCompleted && challenge && (
        <div
          key={`${challenge.id}-${shakeKey}`}
          className={`w-full rounded-2xl bg-[#191C24] border-2 border-orange-500/75 p-5 space-y-4 shadow-[0_0_28px_rgba(249,115,22,0.16)] ${
            shakeKey > 0 ? 'animate-wrong-shake' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-orange-400 uppercase tracking-wider">
                {challenge.title}
              </p>
              <h3 className="font-display text-lg sm:text-xl font-bold text-white">
                {challenge.prompt}
              </h3>
            </div>
            {lockedOut && (
              <span className="text-xs font-bold text-red-400 shrink-0">
                Wrong! Try again
              </span>
            )}
          </div>

          {/* 1. QUICK MATH */}
          {challenge.type === 'QUICK_MATH' && (
            <div className="space-y-3.5">
              <div className="rounded-xl bg-[#111318] border border-white/10 py-3.5 text-center">
                <span className="font-mono text-3xl sm:text-4xl font-bold text-white tabular-nums">
                  {challenge.expression} = ?
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {challenge.options.map((opt, idx) => (
                  <button
                    key={opt}
                    type="button"
                    disabled={lockedOut}
                    onClick={() => onSubmitChallenge(challenge.id, opt)}
                    className="relative py-3.5 px-3 rounded-xl bg-[#232733] hover:bg-orange-500 hover:text-slate-950 border border-white/10 text-white font-mono text-2xl font-bold transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <span className="absolute top-1.5 left-2 text-[10px] opacity-50">{idx + 1}</span>
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 2. COLOR CONFUSION */}
          {challenge.type === 'COLOR_CONFUSION' && (
            <div className="space-y-3.5">
              <div className="rounded-xl bg-[#111318] border border-white/10 py-4 text-center">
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
                    disabled={lockedOut}
                    onClick={() => onSubmitChallenge(challenge.id, opt.id)}
                    className="flex items-center justify-center gap-2 py-3.5 px-3 rounded-xl bg-[#232733] hover:bg-[#2E3446] border border-white/10 text-white font-bold text-base transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <span
                      className="w-4 h-4 rounded-sm shrink-0"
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
                <div className="rounded-xl bg-[#111318] border border-amber-500/40 p-4 text-center space-y-3">
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                    <Eye className="w-4 h-4" />
                    <span>MEMORIZE THIS ORDER!</span>
                  </p>
                  <div className="flex items-center justify-center gap-3">
                    {challenge.sequence.map((sym, i) => (
                      <div
                        key={`${sym}-${i}`}
                        className="w-14 h-14 rounded-xl bg-[#1F2430] border border-white/15 flex items-center justify-center"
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
                          className={`w-12 h-12 rounded-xl border flex items-center justify-center ${
                            picked
                              ? 'bg-emerald-500/15 border-emerald-500'
                              : i === memoryProgress.length
                                ? 'bg-orange-500/15 border-orange-400'
                                : 'bg-[#111318] border-white/10'
                          }`}
                        >
                          {picked ? (
                            <MemorySymbol id={picked} className="w-6 h-6" />
                          ) : (
                            <span className="text-xs font-mono text-slate-600">{i + 1}</span>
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
                        disabled={lockedOut}
                        onClick={() => {
                          const expected = challenge.sequence[memoryProgress.length];
                          if (sym === expected) {
                            bombPassSound.playTap();
                            const next = [...memoryProgress, sym];
                            setMemoryProgress(next);
                            if (next.length === challenge.sequence.length) {
                              onSubmitChallenge(challenge.id, next);
                            }
                          } else {
                            setMemoryProgress([]);
                            setMemoryVisible(true);
                            triggerWrong();
                          }
                        }}
                        className="py-4 rounded-xl bg-[#232733] hover:bg-[#2E3446] border border-white/10 flex items-center justify-center transition-colors disabled:opacity-50 cursor-pointer"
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
                  disabled={lockedOut}
                  onClick={() => onSubmitChallenge(challenge.id, idx)}
                  className="min-h-[68px] rounded-xl bg-[#232733] hover:bg-[#2E3446] active:scale-[0.97] border border-white/10 flex items-center justify-center transition-all disabled:opacity-50 cursor-pointer"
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
              onClick={() => {
                if (reactionReady) {
                  bombPassSound.playTap();
                  onSubmitChallenge(challenge.id, true);
                } else {
                  setReactionCycle((c) => c + 1);
                  triggerWrong();
                }
              }}
              className={`w-full py-7 px-6 rounded-xl font-display font-extrabold text-2xl transition-colors cursor-pointer ${
                reactionReady
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-[0_0_28px_rgba(16,185,129,0.45)]'
                  : 'bg-red-950/60 border-2 border-red-500/60 text-red-200 hover:bg-red-950/80'
              }`}
            >
              {reactionReady ? 'GREEN! TAP NOW!' : 'WAIT FOR GREEN...'}
            </button>
          )}

          {/* 6. SEQUENCE SNAP */}
          {challenge.type === 'SEQUENCE_SNAP' && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl bg-[#111318] border border-white/10">
                {challenge.items.map((item, i) => (
                  <div
                    key={i}
                    className={`w-14 h-14 rounded-xl flex items-center justify-center font-mono text-2xl font-bold border ${
                      item === null
                        ? 'bg-orange-500/20 border-orange-400 text-orange-300'
                        : 'bg-[#1F2430] border-white/10 text-white'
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
                    disabled={lockedOut}
                    onClick={() => onSubmitChallenge(challenge.id, opt)}
                    className="py-3.5 px-3 rounded-xl bg-[#232733] hover:bg-orange-500 hover:text-slate-950 border border-white/10 text-white font-mono text-2xl font-bold transition-colors disabled:opacity-50 cursor-pointer"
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
              <div className="flex items-center justify-center gap-2 py-3 px-3 rounded-xl bg-[#111318] border border-white/10">
                {challenge.steps.map((step, i) => {
                  const done = i < comboProgress.length;
                  const current = i === comboProgress.length;
                  return (
                    <div
                      key={`${step}-${i}`}
                      className={`w-11 h-11 rounded-xl flex items-center justify-center border transition-all ${
                        done
                          ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                          : current
                            ? 'bg-orange-500/20 border-orange-400 text-orange-300 scale-105'
                            : 'bg-[#1F2430] border-white/10 text-slate-400'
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
                    disabled={lockedOut}
                    onClick={() => {
                      const expected = challenge.steps[comboProgress.length];
                      if (dir === expected) {
                        bombPassSound.playTap();
                        const next = [...comboProgress, dir];
                        setComboProgress(next);
                        if (next.length === challenge.steps.length) {
                          onSubmitChallenge(challenge.id, next);
                        }
                      } else {
                        setComboProgress([]);
                        triggerWrong();
                      }
                    }}
                    className="py-3.5 rounded-xl bg-[#232733] hover:bg-orange-500 hover:text-slate-950 border border-white/10 text-white flex items-center justify-center transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <DirectionIcon dir={dir} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* PLAYER SELECTION + LARGE PASS ACTION BAR (always visible per §5) */}
      {!isPassing && (
        <div
          className={`rounded-2xl p-4 border transition-all space-y-3 ${
            challengeCompleted
              ? 'bg-[#17231E] border-emerald-500/60'
              : 'bg-[#151821] border-white/10 opacity-85'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-300">
              {challengeCompleted
                ? `1. Pick who receives the bomb (${opponents.length} targets):`
                : 'Target BombPlayer (Unlocks after challenge)'}
            </span>
            {challengeCompleted && opponents.length > 8 && (
              <input
                type="text"
                value={targetFilter}
                onChange={(e) => setTargetFilter(e.target.value)}
                placeholder="Filter player..."
                className="rounded-lg bg-[#111318] border border-white/15 px-2.5 py-1 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
              />
            )}
          </div>

          <div
            className={`grid gap-2 ${
              opponents.length > 6
                ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 max-h-40 overflow-y-auto pr-1'
                : 'grid-cols-1 sm:grid-cols-3'
            }`}
          >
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
                    disabled={!challengeCompleted}
                    onClick={() => {
                      bombPassSound.playTap();
                      onSelectTarget(opp.id);
                    }}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold transition-all ${
                      !challengeCompleted
                        ? 'bg-[#1C202B] border-white/5 text-slate-500 cursor-not-allowed'
                        : selected
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 ring-2 ring-emerald-400/50 cursor-pointer'
                          : 'bg-[#212634] hover:bg-[#2A3042] border-white/10 text-white cursor-pointer'
                    }`}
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
            disabled={!challengeCompleted || !selectedOpponent}
            onClick={() => {
              if (!selectedOpponent) return;
              bombPassSound.playPass();
              onPassBomb(selectedOpponent.id);
            }}
            className={`w-full py-4 px-6 rounded-xl font-display font-extrabold text-lg tracking-wide flex items-center justify-center gap-2.5 transition-all ${
              !challengeCompleted
                ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                : !selectedOpponent
                  ? 'bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 cursor-not-allowed'
                  : 'bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-slate-950 shadow-[0_8px_24px_rgba(16,185,129,0.3)] cursor-pointer'
            }`}
          >
            {!challengeCompleted ? (
              <>
                <Lock className="w-5 h-5" />
                <span>PASS (SOLVE CHALLENGE FIRST)</span>
              </>
            ) : !selectedOpponent ? (
              <>
                <Send className="w-5 h-5" />
                <span>SELECT AN OPPONENT ABOVE</span>
              </>
            ) : (
              <>
                <Send className="w-5 h-5" />
                <span>PASS TO {selectedOpponent.name.toUpperCase()}!</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
