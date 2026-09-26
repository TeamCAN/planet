export const DEFAULT_PLAYER_COLOR = '#ff684d';

// A fixed range of contrasting hues, with additional shades for a 20-color palette.
export const PLAYER_COLORS = [
  '#ff684d', '#3188ff', '#f5d547', '#9b59e8', '#35c984',
  '#f063bd', '#28c9d4', '#e68130', '#6466e8', '#92c73f',
  '#e94865', '#39a5ad', '#b88828', '#b55ac4', '#4eab62',
  '#e98d95', '#6a9edf', '#c0a64c', '#a77bdb', '#70bfa0',
] as const;

/** Convert the server's stable session slots to display colors. */
export function resolvePlayerColors(slots: Readonly<Record<string, number>>): Record<string, string> {
  const assignments: Record<string, string> = {};
  for (const [playerId, slot] of Object.entries(slots)) {
    if (Number.isInteger(slot) && slot >= 0) {
      assignments[playerId] = PLAYER_COLORS[slot % PLAYER_COLORS.length];
    }
  }
  return assignments;
}

export function getPlayerColor(playerId: string, assignments: Readonly<Record<string, string>>): string {
  return assignments[playerId] ?? DEFAULT_PLAYER_COLOR;
}
