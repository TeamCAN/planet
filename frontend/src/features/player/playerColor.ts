export const DEFAULT_PLAYER_COLOR = '#ff684d';

/**
 * Produces the same vivid player color on every client without extra network traffic.
 * The full 32-bit hash is mapped onto the hue wheel, making accidental duplicates
 * vanishingly unlikely for the small number of players in a room.
 */
export function getPlayerColor(playerId: string): string {
  if (!playerId) return DEFAULT_PLAYER_COLOR;

  let hash = 2166136261;
  for (let index = 0; index < playerId.length; index += 1) {
    hash ^= playerId.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  const hue = ((hash >>> 0) / 0xffffffff) * 360;
  return hslToHex(hue, 0.65, 0.58);
}

function hslToHex(hue: number, saturation: number, lightness: number): string {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const sector = hue / 60;
  const secondary = chroma * (1 - Math.abs((sector % 2) - 1));
  let red = 0;
  let green = 0;
  let blue = 0;

  if (sector < 1) [red, green] = [chroma, secondary];
  else if (sector < 2) [red, green] = [secondary, chroma];
  else if (sector < 3) [green, blue] = [chroma, secondary];
  else if (sector < 4) [green, blue] = [secondary, chroma];
  else if (sector < 5) [red, blue] = [secondary, chroma];
  else [red, blue] = [chroma, secondary];

  const offset = lightness - chroma / 2;
  const channel = (value: number) => Math.round((value + offset) * 255)
    .toString(16)
    .padStart(2, '0');

  return `#${channel(red)}${channel(green)}${channel(blue)}`;
}
