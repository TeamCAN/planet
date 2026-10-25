import { create } from 'zustand';

// Server vitality: base 100 + 40 per rank, capped at rank 5.
export const MAX_PLAYER_HEALTH = 300;

export interface PlayerStatsState {
  serverHealthRevision: number;
  health: number;
  maxHealth: number;
  mana: number;
  maxMana: number;
  stamina: number;
  maxStamina: number;
  position: [number, number, number];

  isDashing: boolean;
  isInvincible: boolean;
  dashCooldownRemaining: number;

  setPosition: (position: [number, number, number]) => void;
  setDashState: (isDashing: boolean, isInvincible: boolean, cooldownRemaining: number) => void;
  applyDamage: (damage: number) => number;
  resetHealth: () => void;
}

export const usePlayerStatsStore = create<PlayerStatsState>((set) => ({
  serverHealthRevision: -1,
  health: 100,
  maxHealth: 100,
  mana: 100,
  maxMana: 100,
  stamina: 100,
  maxStamina: 100,
  position: [0, 0, 0],

  isDashing: false,
  isInvincible: false,
  dashCooldownRemaining: 0,

  setPosition: (position) =>
    set((state) => (
      state.position[0] === position[0]
      && state.position[1] === position[1]
      && state.position[2] === position[2]
        ? state
        : { position }
    )),
  setDashState: (isDashing, isInvincible, cooldownRemaining) =>
    set((state) =>
      state.isDashing === isDashing
      && state.isInvincible === isInvincible
      && state.dashCooldownRemaining === cooldownRemaining
        ? state
        : { isDashing, isInvincible, dashCooldownRemaining: cooldownRemaining }
    ),
  applyDamage: (damage) => {
    let nextHealth = 0;
    set((state) => {
      if (damage <= 0 || state.health <= 0) {
        nextHealth = state.health;
        return state;
      }

      nextHealth = Math.max(0, state.health - damage);
      return { health: nextHealth };
    });
    return nextHealth;
  },
  resetHealth: () => set((state) => (
    state.health === state.maxHealth ? state : { health: state.maxHealth }
  )),
}));
