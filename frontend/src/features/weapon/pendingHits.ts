import { PendingHits } from "@/features/network/combatProtocol";
import type { HitscanTargetCandidate } from "@/core/events/HitscanHit";
export const pendingHits = new PendingHits<HitscanTargetCandidate>();
