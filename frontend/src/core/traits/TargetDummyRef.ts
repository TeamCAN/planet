import { trait } from "koota";

export const TargetDummyRef = trait(() => ({
  id: "",
  colliderHandle: null as number | null,
  flashUntil: 0,
  lastHitAt: 0,
}));
