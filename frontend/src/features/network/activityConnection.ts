// Keep these values in step with ActivityLeases.java. No client/server wall-clock comparison.
export const ACTIVITY_PROTOCOL_VERSION = 2;
export const ACTIVITY_LEASE_MS = 3000;
export const ACTIVITY_PROBE_INTERVAL_MS = 250;
export const ACTIVITY_MAX_RTT_MS = 2000;

export interface ActivityProbe {
  generation: string;
  revision: number;
  startedAt: number;
}

export const isPlayerActivity = (type: string) => ![
  'chat', 'nameTagSync', 'progressionSelectRequest', 'progressionSyncRequest', 'progressionDebugGrant',
].includes(type);

/** Renew activity leases independently of session membership and local player pose. */
export class ActivityConnection {
  private generation = '';
  private revision = 0;
  private lease: string | null = null;
  private expiresAt = 0;
  private nextProbeAt = 0;
  private acceptedProbeAt = -Infinity;

  begin(generation: string, now: number) {
    this.generation = generation;
    this.revision++;
    this.lease = null;
    this.expiresAt = now + ACTIVITY_LEASE_MS;
    this.nextProbeAt = now;
    this.acceptedProbeAt = -Infinity;
  }

  clear() { this.begin('', 0); }
  expired(now: number) { return Boolean(this.generation) && now >= this.expiresAt; }
  token(now: number) { return this.generation && !this.expired(now) ? this.lease : null; }

  probe(now: number): ActivityProbe | null {
    if (!this.generation || now < this.nextProbeAt) return null;
    this.nextProbeAt = now + ACTIVITY_PROBE_INTERVAL_MS;
    return { generation: this.generation, revision: this.revision, startedAt: now };
  }

  accept(probe: ActivityProbe, generation: string, lease: string, now: number) {
    if (probe.revision !== this.revision || generation !== this.generation || !lease
      || now < probe.startedAt || now - probe.startedAt > ACTIVITY_MAX_RTT_MS
      || probe.startedAt <= this.acceptedProbeAt) return false;
    this.acceptedProbeAt = probe.startedAt;
    this.lease = lease;
    // Count from the request, not the delayed reply, to stay inside the server's expiry.
    this.expiresAt = probe.startedAt + ACTIVITY_LEASE_MS;
    return true;
  }
}
