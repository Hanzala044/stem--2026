export interface F1Livery {
  index: number;
  name: string;
  primary: string;
  secondary: string;
  accent: string;
  noseSymbol: string;
  textColor: string;
}

/**
 * 20 distinct F1 × Mario Kart Grand Prix liveries & coding nose symbols.
 * Indices 0-3 directly honor the hero cars from the CODE HEIST event poster.
 */
export const F1_LIVERIES: F1Livery[] = [
  { index: 0,  name: 'Apex Silver-Teal',  primary: '#F8FAFC', secondary: '#0D9488', accent: '#0F172A', noseSymbol: '</>', textColor: '#0F172A' },
  { index: 1,  name: 'Scuderia Crimson',  primary: '#E11D48', secondary: '#0EA5E9', accent: '#1E293B', noseSymbol: '{}',  textColor: '#FFFFFF' },
  { index: 2,  name: 'Papaya Overdrive',  primary: '#F59E0B', secondary: '#1E293B', accent: '#FEF3C7', noseSymbol: '[]',  textColor: '#0F172A' },
  { index: 3,  name: 'Cobalt Aero',       primary: '#2563EB', secondary: '#FACC15', accent: '#1E1B4B', noseSymbol: '=>',  textColor: '#FFFFFF' },
  { index: 4,  name: 'Emerald Velocity',  primary: '#10B981', secondary: '#064E3B', accent: '#A7F3D0', noseSymbol: '++',  textColor: '#FFFFFF' },
  { index: 5,  name: 'Hyper Violet',      primary: '#7C3AED', secondary: '#F472B6', accent: '#2E1065', noseSymbol: '&&',  textColor: '#FFFFFF' },
  { index: 6,  name: 'Sunset Coral',      primary: '#F97316', secondary: '#FFF7ED', accent: '#7C2D12', noseSymbol: '||',  textColor: '#FFFFFF' },
  { index: 7,  name: 'Glacier Cyan',      primary: '#06B6D4', secondary: '#0F172A', accent: '#CFFAFE', noseSymbol: '!=',  textColor: '#0F172A' },
  { index: 8,  name: 'Lime Chicane',      primary: '#84CC16', secondary: '#1A2E05', accent: '#ECFCCB', noseSymbol: '::',  textColor: '#0F172A' },
  { index: 9,  name: 'Ruby Turbo',        primary: '#BE123C', secondary: '#FDE047', accent: '#4C0519', noseSymbol: '//',  textColor: '#FFFFFF' },
  { index: 10, name: 'Electric Indigo',   primary: '#4F46E5', secondary: '#38BDF8', accent: '#1E1B4B', noseSymbol: '**',  textColor: '#FFFFFF' },
  { index: 11, name: 'Gold Crown GP',     primary: '#EAB308', secondary: '#111827', accent: '#FEF9C3', noseSymbol: '<<',  textColor: '#0F172A' },
  { index: 12, name: 'Magenta Drift',     primary: '#DB2777', secondary: '#FBCFE8', accent: '#500724', noseSymbol: '>>',  textColor: '#FFFFFF' },
  { index: 13, name: 'Sky Slipstream',    primary: '#0284C7', secondary: '#F8FAFC', accent: '#0C4A6E', noseSymbol: '??',  textColor: '#FFFFFF' },
  { index: 14, name: 'Mint Circuit',      primary: '#14B8A6', secondary: '#FDE68A', accent: '#134E4A', noseSymbol: 'fn',  textColor: '#0F172A' },
  { index: 15, name: 'Carbon Stealth',    primary: '#334155', secondary: '#F43F5E', accent: '#0F172A', noseSymbol: '0x',  textColor: '#FFFFFF' },
  { index: 16, name: 'Tangerine Boost',   primary: '#EA580C', secondary: '#38BDF8', accent: '#431407', noseSymbol: '##',  textColor: '#FFFFFF' },
  { index: 17, name: 'Royal Sapphire',    primary: '#1D4ED8', secondary: '#FB7185', accent: '#172554', noseSymbol: '%%',  textColor: '#FFFFFF' },
  { index: 18, name: 'Orchid Pulse',      primary: '#9333EA', secondary: '#A3E635', accent: '#3B0764', noseSymbol: '~>',  textColor: '#FFFFFF' },
  { index: 19, name: 'Crimson Carbon',    primary: '#DC2626', secondary: '#F8FAFC', accent: '#450A0A', noseSymbol: '@!',  textColor: '#FFFFFF' },
];

export function getLivery(index: number): F1Livery {
  const safeIdx = ((index % F1_LIVERIES.length) + F1_LIVERIES.length) % F1_LIVERIES.length;
  return F1_LIVERIES[safeIdx];
}

export function formatSeatCode(seatNo: number): string {
  return `PC-${String(seatNo).padStart(2, '0')}`;
}

export function formatTeamTag(seatNo: number): string {
  return `T${String(seatNo).padStart(2, '0')}`;
}
