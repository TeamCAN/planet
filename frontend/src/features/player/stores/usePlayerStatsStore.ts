import { create } from 'zustand';

// Shape of the player's stats store: core RPG stats plus setters and derived mutation actions.
export interface PlayerStatsState {
  health: number;
  maxHealth: number;
  mana: number;
  maxMana: number;
  stamina: number;
  maxStamina: number;
  experience: number;
  level: number;
  position: [number, number, number];
  nickname: string;
  gold: number;

  isDashing: boolean;
  isInvincible: boolean;
  dashCooldownRemaining: number;

  setHealth: (health: number) => void;
  setMana: (mana: number) => void;
  setStamina: (stamina: number) => void;
  setExperience: (experience: number) => void;
  setLevel: (level: number) => void;
  setPosition: (position: [number, number, number]) => void;
  setNickname: (nickname: string) => void;
  setGold: (gold: number) => void;
  setDashState: (isDashing: boolean, isInvincible: boolean, cooldownRemaining: number) => void;

  takeDamage: (amount: number) => void;
  heal: (amount: number) => void;
  useMana: (amount: number) => void;
  restoreMana: (amount: number) => void;
  useStamina: (amount: number) => void;
  restoreStamina: (amount: number) => void;
  addGold: (amount: number) => void;
  removeGold: (amount: number) => void;
}

// Zustand store for the local player's health/mana/stamina/level/gold/dash state and mutators.
export const usePlayerStatsStore = create<PlayerStatsState>((set) => ({
  health: 100,
  maxHealth: 100,
  mana: 100,
  maxMana: 100,
  stamina: 100,
  maxStamina: 100,
  experience: 0,
  level: 1,
  position: [0, 0, 0],
  nickname: 'Player',
  gold: 0,

  isDashing: false,
  isInvincible: false,
  dashCooldownRemaining: 0,

  setHealth: (health) => set({ health }),
  setMana: (mana) => set({ mana }),
  setStamina: (stamina) => set({ stamina }),
  setExperience: (experience) => set({ experience }),
  setLevel: (level) => set({ level }),
  setPosition: (position) => set({ position }),
  setNickname: (nickname) => set({ nickname }),
  setGold: (gold) => set({ gold }),
  // Skip the state update entirely if nothing actually changed, to avoid needless re-renders.
  setDashState: (isDashing, isInvincible, cooldownRemaining) =>
    set((s) =>
      s.isDashing === isDashing && s.isInvincible === isInvincible && s.dashCooldownRemaining === cooldownRemaining
        ? s
        : { isDashing, isInvincible, dashCooldownRemaining: cooldownRemaining }
    ),

  takeDamage: (amount) =>
    set((state) => ({ health: Math.max(0, state.health - amount) })),

  heal: (amount) =>
    set((state) => ({ health: Math.min(state.maxHealth, state.health + amount) })),

  useMana: (amount) =>
    set((state) => ({ mana: Math.max(0, state.mana - amount) })),

  restoreMana: (amount) =>
    set((state) => ({ mana: Math.min(state.maxMana, state.mana + amount) })),

  useStamina: (amount) =>
    set((state) => ({ stamina: Math.max(0, state.stamina - amount) })),

  restoreStamina: (amount) =>
    set((state) => ({ stamina: Math.min(state.maxStamina, state.stamina + amount) })),

  addGold: (amount) =>
    set((state) => ({ gold: state.gold + amount })),

  removeGold: (amount) =>
    set((state) => ({ gold: Math.max(0, state.gold - amount) })),
}));
