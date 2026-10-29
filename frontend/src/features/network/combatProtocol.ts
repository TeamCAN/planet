export interface SessionEnvelope {
  sessionId: string;
  generation: string;
  sequence: number;
}

/** Socket.IO orders packets; a single watermark also rejects replay across channels. */
export class SessionEventGate {
  sessionId = '';
  generation = '';
  private sequence = 0;
  join(sessionId: string, generation: string) {
    this.sessionId = sessionId;
    this.generation = generation;
    this.sequence = 0;
  }
  clear() { this.join('', ''); }
  accept(value: SessionEnvelope) {
    if (!this.generation || value?.generation !== this.generation || value.sessionId !== this.sessionId
      || !Number.isSafeInteger(value.sequence) || value.sequence <= this.sequence) return false;
    this.sequence = value.sequence;
    return true;
  }
}

export interface HitscanResult {
  shotId: string;
  targetId: string;
  weaponId: string;
  accepted: boolean;
  damage: number;
  hp: number;
  killed: boolean;
  // 저격소총 탄이 약점을 맞혔는지
  weakPoint?: boolean;
}

export class PendingHits<T extends { targetId: string | null; weaponId: string }> {
  private entries = new Map<string, { hit: T; expiresAt: number }>();
  add(id: string, hit: T, now: number) {
    this.prune(now);
    this.entries.set(id, { hit, expiresAt: now + 2000 });
    if (this.entries.size > 128) this.entries.delete(this.entries.keys().next().value!);
  }
  resolve(result: HitscanResult, now: number): T | undefined {
    this.prune(now);
    const pending = this.entries.get(result.shotId);
    this.entries.delete(result.shotId);
    if (!pending || !result.accepted || result.damage <= 0 || pending.hit.targetId !== result.targetId
      || pending.hit.weaponId !== result.weaponId) return;
    return pending.hit;
  }
  prune(now: number) {
    for (const [id, value] of this.entries) if (now >= value.expiresAt) this.entries.delete(id);
  }
  clear() { this.entries.clear(); }
  get size() { return this.entries.size; }
}

// Recent item receipts supplement the connection's monotonic event watermark.
// The server can issue each item once; the bounded cache also tolerates duplicate callbacks.
export class PickupReceipts {
  private ids = new Set<string>();
  accept(id: string) {
    if (this.ids.has(id)) return false;
    this.ids.add(id);
    if (this.ids.size > 2048) this.ids.delete(this.ids.values().next().value!);
    return true;
  }
  clear() { this.ids.clear(); }
}
