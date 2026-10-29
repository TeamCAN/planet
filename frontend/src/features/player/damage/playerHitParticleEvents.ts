import { Color, Vector3, type ColorRepresentation } from 'three';

const pending: { position: Vector3; direction: Vector3; color: string; strength: number; time: number }[] = [];
export function queuePlayerHitParticles(position: Vector3, direction: Vector3 | null, color: ColorRepresentation, strength: number) {
  pending.push({ position: position.clone(), direction: direction?.clone().negate() ?? new Vector3(),
    color: `#${new Color(color).getHexString()}`, strength, time: performance.now() });
  if (pending.length > 64) pending.shift();
}
export function clearPlayerHitParticles() { pending.length = 0; }
export function drainPlayerHitParticles() {
  return pending.splice(0).filter(event => performance.now() - event.time < 300).slice(-12);
}
