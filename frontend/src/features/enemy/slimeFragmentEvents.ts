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
  const spread = event.killed ? 1.3 : 0.8;
  const axis = (key: keyof Vec3): [number, number] => {
    const center = (event.killed ? 0 : event.direction[key] / directionLength * 0.85) + up[key] * 0.95;
    return [center - spread, center + spread];
  };
  const strong = event.weapon === 'PISTOL';
  const scale = event.elite ? 1.4 : 1;
  return {
    count: event.killed ? 180 : strong ? 96 : 64,
    overrides: {
      direction: [axis('x'), axis('y'), axis('z')],
      speed: event.killed ? [15, 30] : strong ? [12, 24] : [10, 20],
      size: [0.1 * scale, (event.killed ? 0.65 : strong ? 0.48 : 0.38) * scale],
      lifetime: event.killed ? [0.7, 1.4] : [0.45, 1],
      emitterRadius: [0, event.killed ? 0.65 * scale : 0.25 * scale],
    },
  };
}
