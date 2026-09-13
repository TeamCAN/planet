type Vec3 = { x: number; y: number; z: number };
export interface SlimeFragmentEvent {
  position: Vec3;
  direction: Vec3;
  elite: boolean;
  weapon: string;
  killed: boolean;
  receivedAt: number;
}
const pending: SlimeFragmentEvent[] = [];
const MAX_PENDING = 64;
export function queueSlimeFragments(event: Omit<SlimeFragmentEvent, 'receivedAt'>, now = performance.now()) {
  if (![event.position.x, event.position.y, event.position.z, event.direction.x, event.direction.y, event.direction.z].every(Number.isFinite)) return;
  pending.push({ ...event, position: { ...event.position }, direction: { ...event.direction }, receivedAt: now });
  if (pending.length > MAX_PENDING) pending.shift();
}
export function drainSlimeFragments(now = performance.now()) {
  return pending.splice(0).filter(event => now - event.receivedAt < 300);
}
export function clearSlimeFragments() { pending.length = 0; }

export function fragmentBurst(event: SlimeFragmentEvent) {
  const length = Math.hypot(event.position.x, event.position.y, event.position.z) || 1;
  const up = { x: event.position.x / length, y: event.position.y / length, z: event.position.z / length };
  const directionLength = Math.hypot(event.direction.x, event.direction.y, event.direction.z) || 1;
  const spread = event.killed ? 1 : 0.55;
  const axis = (key: keyof Vec3): [number, number] => {
    const center = (event.killed ? 0 : event.direction[key] / directionLength * 0.85) + up[key] * 0.55;
    return [center - spread, center + spread];
  };
  const strong = event.weapon === 'PISTOL';
  const scale = event.elite ? 1.4 : 1;
  return {
    count: event.killed ? 42 : strong ? 20 : 12,
    overrides: {
      direction: [axis('x'), axis('y'), axis('z')],
      speed: event.killed ? [4, 9] : strong ? [4, 7] : [2.5, 5],
      size: [0.07 * scale, (event.killed ? 0.32 : strong ? 0.24 : 0.18) * scale],
      lifetime: event.killed ? [0.5, 1] : [0.3, 0.7],
      emitterRadius: [0, event.killed ? 0.65 * scale : 0.25 * scale],
    },
  };
}
