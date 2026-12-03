import {
  ArrowRight,
  Award,
  CheckCircle2,
  Flag,
  KeyRound,
  LockKeyhole,
  Radio,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { F1CarSvg } from '../shared/F1CarSvg';
import { formatSeatCode, getLivery } from '../../lib/liveries';
import './VaultOneKey.css';

export const VAULT_ONE_GAMES = 5;
const PRACTICE_GAME_IDS = ['robo_circuit_1', 'gravity_rush', 'mars_rover_crew', 'lapdoku', 'triple_threat'];

export function practiceKeyFragments(results: Record<string, number>) {
  return PRACTICE_GAME_IDS.map((game, i) => results[game] === undefined ? null : 'DRIVE'[i]);
}

export interface ScoreboardStanding {
  id: string;
  seat_no: number;
  team_name: string;
  livery_index: number;
  score: number;
  isSelf?: boolean;
}

export function buildStageStandings(
  team: { id: string; seat_no: number; team_name: string; livery_index: number; score: number },
  rivals: ReadonlyArray<{ id: string; seat_no: number; team_name: string; livery_index: number; score: number }>,
  overrideScore?: number
): ScoreboardStanding[] {
  return [
    ...rivals
      .filter((r) => r.id !== team.id)
      .map((r) => ({
        id: r.id,
        seat_no: r.seat_no,
        team_name: r.team_name,
        livery_index: r.livery_index,
        score: r.score,
        isSelf: false,
      })),
    {
      id: team.id,
      seat_no: team.seat_no,
      team_name: team.team_name,
      livery_index: team.livery_index,
      score: overrideScore ?? team.score,
      isSelf: true,
    },
  ].sort((a, b) => b.score - a.score || a.seat_no - b.seat_no);
}

class CarPreviewBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function useAnimatedCount(target: number, startFrom: number) {
  const [display, setDisplay] = useState(startFrom);
  useEffect(() => {
    if (startFrom === target) {
      setDisplay(target);
      return;
    }
    const duration = 650;
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(startFrom + (target - startFrom) * eased));
      if (progress < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, startFrom]);
  return display;
}

export function VaultOneKey({
  fragments,
  earnedIndex,
  pending = false,
}: {
  fragments: readonly (string | null | undefined)[];
  earnedIndex?: number;
  pending?: boolean;
}) {
  const count = fragments.filter(Boolean).length;
  return (
    <section aria-label="Vault 1 key" className="vault-key">
      <div className="vault-key-header">
        <h2>
          <KeyRound size={16} aria-hidden="true" />
          <span>Vault 1 Ignition Key</span>
        </h2>
        <span className="vault-key-badge" data-pending={pending}>
          {pending ? 'SYNCING TELEMETRY…' : `${count} / ${VAULT_ONE_GAMES} UNLOCKED`}
        </span>
      </div>

      <ol className="vault-key-tray">
        {Array.from({ length: VAULT_ONE_GAMES }, (_, index) => {
          const fragment = fragments[index];
          const status = fragment
            ? index === earnedIndex
              ? 'earned'
              : 'collected'
            : pending && index === earnedIndex
              ? 'pending'
              : 'locked';
          return (
            <li
              key={index}
              data-status={status}
              aria-label={`Game ${index + 1}: ${
                fragment ?? (status === 'pending' ? 'fragment syncing' : 'fragment locked')
              }`}
            >
              <span className="vault-key-slot-idx">G{index + 1}</span>
              <span className="vault-key-slot-val">
                {fragment ??
                  (status === 'pending' ? (
                    <span className="vault-key-dots" aria-hidden="true">
                      •••
                    </span>
                  ) : (
                    <LockKeyhole size={15} aria-hidden="true" />
                  ))}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="vault-key-meter" aria-hidden="true">
        {Array.from({ length: VAULT_ONE_GAMES }, (_, index) => (
          <span
            key={index}
            data-filled={Boolean(fragments[index])}
            data-syncing={pending && index === earnedIndex && !fragments[index]}
          />
        ))}
      </div>

      <p className="vault-key-note">
        {pending
          ? 'Your points are locked in. Confirming key fragment with race control.'
          : earnedIndex !== undefined && fragments[earnedIndex]
            ? `Fragment ${earnedIndex + 1} forged for clearing Game ${earnedIndex + 1}.`
            : 'Clear all 5 stages to forge the Vault 1 master key.'}
      </p>
    </section>
  );
}

export function RaceResultFrame({
  title,
  label,
  seatNo,
  teamName,
  earned,
  children,
}: {
  title: string;
  label: string;
  seatNo?: number;
  teamName?: string;
  earned?: number;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <main className="race-results" aria-labelledby="race-results-title">
      <div className="f1-kerb-stripe h-2.5 w-full shrink-0" aria-hidden="true" />

      <div className="race-results-masthead">
        <div className="race-results-brand">
          <span className="race-results-flag-pill">
            <Flag size={14} aria-hidden="true" />
            <span>CODE HEIST</span>
          </span>
          <span className="race-results-subbrand">GRAND PRIX TELEMETRY</span>
        </div>

        <div className="race-results-pilot">
          {seatNo !== undefined && (
            <span className="race-results-seat">{formatSeatCode(seatNo)}</span>
          )}
          <span>{teamName ?? 'Pit Wall Timing'}</span>
        </div>
      </div>

      <div className="race-results-content">
        <section className="race-result-board">
          <header className="race-result-heading">
            <div className="race-result-title-group">
              <div className="race-result-eyebrow">
                <CheckCircle2 size={14} aria-hidden="true" />
                <span>{label}</span>
              </div>
              <h1 ref={heading} tabIndex={-1} id="race-results-title">
                {title}
              </h1>
            </div>

            <div className="race-result-heading-right">
              {earned !== undefined && (
                <div className="race-result-delta-pill">
                  <Sparkles size={14} aria-hidden="true" />
                  <span>+{earned.toLocaleString()} PTS</span>
                </div>
              )}
              <div className="race-result-flag" aria-hidden="true" />
            </div>
          </header>

          {children}
        </section>
      </div>
    </main>
  );
}

export function StageResult({
  title,
  earned,
  total,
  rank,
  fragments,
  earnedIndex,
  fragmentPending,
  seatNo,
  teamName,
  liveryIndex = 0,
  nitroActive = false,
  shielded = false,
  standings,
  children,
}: {
  title: string;
  earned: number;
  total: number;
  rank: number;
  fragments?: readonly (string | null | undefined)[];
  earnedIndex?: number;
  fragmentPending?: boolean;
  seatNo?: number;
  teamName?: string;
  liveryIndex?: number;
  nitroActive?: boolean;
  shielded?: boolean;
  standings?: ScoreboardStanding[];
  children: ReactNode;
}) {
  const label =
    earnedIndex !== undefined
      ? `Vault 1 · Stage ${earnedIndex + 1} Cleared`
      : title === 'Vault 1 opened'
        ? 'Vault Cleared'
        : 'Stage Cleared';

  const startScore = Math.max(0, total - Math.max(0, earned));
  const animatedTotal = useAnimatedCount(total, startScore);
  const livery = getLivery(liveryIndex);

  const podiumTone =
    rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : 'field';

  const topStandings = standings && standings.length > 0 ? standings.slice(0, 4) : null;

  return (
    <RaceResultFrame
      title={title}
      label={label}
      seatNo={seatNo}
      teamName={teamName}
      earned={earned}
    >
      <div className="race-result-data" data-has-key={Boolean(fragments)}>
        {/* LEFT COLUMN: Pit-Garage Car Showcase + Score Odometer + Podium Rank */}
        <div className="race-pit-bay">
          <div className="race-pit-showcase">
            <div className="race-pit-car">
              <CarPreviewBoundary
                fallback={
                  <div className="race-pit-car-fallback" style={{ borderColor: livery.primary }}>
                    <Trophy size={28} />
                  </div>
                }
              >
                <div className="animate-car-idle">
                  <F1CarSvg
                    liveryIndex={liveryIndex}
                    width={176}
                    nitro={nitroActive}
                    shielded={shielded}
                  />
                </div>
              </CarPreviewBoundary>
              <span className="race-pit-livery">
                <i style={{ background: livery.primary }} aria-hidden="true" />
                {livery.name}
              </span>
            </div>

            <div className="race-pit-metrics">
              <div className="race-result-total">
                <span className="race-metric-label">TOTAL RACE SCORE</span>
                <div className="race-total-value">
                  <strong>{animatedTotal.toLocaleString()}</strong>
                  <span>PTS</span>
                </div>
              </div>

              <div className="race-metric-row">
                <div className="race-metric-cell">
                  <span className="race-metric-label">STAGE GAIN</span>
                  <strong className="race-gain-value">+{earned.toLocaleString()}</strong>
                </div>
                <div className="race-metric-cell" data-podium={podiumTone}>
                  <span className="race-metric-label">GRID POSITION</span>
                  <strong className="race-rank-value">
                    {rank <= 3 && <Award size={16} aria-hidden="true" />}
                    P{rank}
                  </strong>
                </div>
              </div>
            </div>
          </div>

          {topStandings && (
            <div className="race-mini-tower" aria-label="Live race standings">
              <div className="race-mini-tower-head">
                <span>
                  <Radio size={12} aria-hidden="true" /> LIVE TIMING TOWER
                </span>
                <span>{standings?.length ?? 1} RACERS</span>
              </div>
              <div className="race-mini-tower-list">
                {topStandings.map((row, idx) => {
                  const rowLivery = getLivery(row.livery_index);
                  return (
                    <div
                      key={row.id}
                      className="race-mini-tower-row"
                      data-self={Boolean(row.isSelf)}
                    >
                      <span className="race-mini-pos">P{idx + 1}</span>
                      <span
                        className="race-mini-stripe"
                        style={{ backgroundColor: rowLivery.primary }}
                        aria-hidden="true"
                      />
                      <span className="race-mini-name">{row.team_name}</span>
                      <span className="race-mini-score">{Math.round(row.score)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Vault 1 Ignition Key Cartridge */}
        {fragments && (
          <VaultOneKey
            fragments={fragments}
            earnedIndex={earnedIndex}
            pending={fragmentPending}
          />
        )}
      </div>

      <div className="race-result-actions">{children}</div>
    </RaceResultFrame>
  );
}

export function StageContinue({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="race-result-continue"
    >
      <span>{children}</span>
      <ArrowRight size={18} aria-hidden="true" />
    </button>
  );
}
