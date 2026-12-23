export type GameFormat = 'recreational' | 'positions';

export function isPositionsGame(format: GameFormat): boolean {
  return format === 'positions';
}

export function parseGameFormat(value: string): GameFormat | null {
  if (value === 'recreational' || value === 'positions') {
    return value;
  }
  return null;
}

export const GAME_FORMAT_OPTIONS: { value: GameFormat; label: string }[] = [
  { value: 'recreational', label: 'Recreational game' },
  { value: 'positions', label: 'With positions' },
];
