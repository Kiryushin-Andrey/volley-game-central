export type GameFormat = 'recreational' | 'positions';

export const GAME_FORMATS: GameFormat[] = ['recreational', 'positions'];

export function isPositionsGame(format: GameFormat): boolean {
  return format === 'positions';
}

export function parseGameFormat(value: unknown): GameFormat | null {
  if (typeof value !== 'string') {
    return null;
  }
  return GAME_FORMATS.includes(value as GameFormat) ? (value as GameFormat) : null;
}

export function asGameFormat(value: string): GameFormat {
  return parseGameFormat(value) ?? 'recreational';
}
