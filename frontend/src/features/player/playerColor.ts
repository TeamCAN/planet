export const DEFAULT_PLAYER_COLOR = '#ff684d';

// A fixed range of contrasting hues, with additional shades for a 20-color palette.
export const PLAYER_COLORS = [
  '#ff684d', '#3188ff', '#f5d547', '#9b59e8', '#35c984',
  '#f063bd', '#28c9d4', '#e68130', '#6466e8', '#92c73f',
  '#e94865', '#39a5ad', '#b88828', '#b55ac4', '#4eab62',
  '#e98d95', '#6a9edf', '#c0a64c', '#a77bdb', '#70bfa0',
] as const;

function preferredColorIndex(playerId: string): number {
  let hash = 2166136261;
  for (let index = 0; index < playerId.length; index += 1) {
    hash ^= playerId.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return (hash >>> 0) % PLAYER_COLORS.length;
}

/** All clients derive the same collision-free assignment from the session member list. */
export function assignPlayerColors(memberIds: readonly string[]): Record<string, string> {
  const assignments: Record<string, string> = {};
  const occupied = new Set<number>();
  for (const playerId of [...new Set(memberIds.filter(Boolean))].sort()) {
    const preferred = preferredColorIndex(playerId);
    let index = preferred;
    while (occupied.has(index) && occupied.size < PLAYER_COLORS.length) {
      index = (index + 1) % PLAYER_COLORS.length;
    }
    assignments[playerId] = PLAYER_COLORS[index];
    occupied.add(index);
  }
  return assignments;
}

export function getPlayerColor(playerId: string, assignments: Readonly<Record<string, string>>): string {
  return assignments[playerId] ?? DEFAULT_PLAYER_COLOR;
}
