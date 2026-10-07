import assert from 'node:assert/strict';
import { useAuthStore } from '@/features/accounts/auth/stores/useAuthStore';
import { usePlanetUiModeStore } from '@/features/ui/stores/usePlanetUiModeStore';
import { canUseDevelopmentMode } from '@/features/accounts/auth/adminAccess';

const player = { uid: 'player', email: null, displayName: null, photoURL: null, role: 'player' as const };
const admin = { ...player, uid: 'admin', role: 'admin' as const };

assert.equal(canUseDevelopmentMode('admin', false, true), true);
assert.equal(canUseDevelopmentMode('player', false, true), false);
assert.equal(canUseDevelopmentMode(undefined, true, true), false);
assert.equal(canUseDevelopmentMode('admin', false, false), true);
assert.equal(canUseDevelopmentMode('player', false, false), true);
assert.equal(canUseDevelopmentMode(undefined, true, false), true);
assert.equal(canUseDevelopmentMode(undefined, false, false), false);
assert.equal(canUseDevelopmentMode(undefined, false, true, true), true);
assert.equal(canUseDevelopmentMode('player', false, true, true), true);

usePlanetUiModeStore.getState().toggleMode();
assert.equal(usePlanetUiModeStore.getState().mode, 'game');

useAuthStore.getState().setSession({ user: player, useAdmin: true });
usePlanetUiModeStore.getState().setMode('development');
assert.equal(usePlanetUiModeStore.getState().mode, 'game');

useAuthStore.getState().setSession({ user: admin, useAdmin: true });
usePlanetUiModeStore.getState().toggleMode();
assert.equal(usePlanetUiModeStore.getState().mode, 'development');

useAuthStore.getState().setSession({ user: player, useAdmin: true });
assert.equal(usePlanetUiModeStore.getState().mode, 'game');

useAuthStore.getState().clearUser();
useAuthStore.getState().setGuest(true);
useAuthStore.getState().setAdminPolicy(false);
usePlanetUiModeStore.getState().toggleMode();
assert.equal(usePlanetUiModeStore.getState().mode, 'development');

useAuthStore.getState().setAdminPolicy(true);
assert.equal(usePlanetUiModeStore.getState().mode, 'game');
usePlanetUiModeStore.getState().toggleMode();
assert.equal(usePlanetUiModeStore.getState().mode, 'game');

useAuthStore.getState().setAdminPolicy(false);
useAuthStore.getState().setGuest(false);
usePlanetUiModeStore.getState().toggleMode();
assert.equal(usePlanetUiModeStore.getState().mode, 'game');

useAuthStore.getState().setSession({ user: admin, useAdmin: true });
usePlanetUiModeStore.getState().setMode('development');
useAuthStore.getState().clearUser();
assert.equal(usePlanetUiModeStore.getState().mode, 'game');

useAuthStore.getState().setSession({ user: player, useAdmin: false });
usePlanetUiModeStore.getState().toggleMode();
assert.equal(usePlanetUiModeStore.getState().mode, 'development');

useAuthStore.getState().setSession({ user: player, useAdmin: true });
assert.equal(usePlanetUiModeStore.getState().mode, 'game');

useAuthStore.getState().clearUser();
useAuthStore.getState().setBackendUnreachable(true);
usePlanetUiModeStore.getState().toggleMode();
assert.equal(usePlanetUiModeStore.getState().mode, 'development');

useAuthStore.getState().clearUser();
assert.equal(useAuthStore.getState().isBackendUnreachable, true);

useAuthStore.getState().setBackendUnreachable(false);
assert.equal(usePlanetUiModeStore.getState().mode, 'game');
usePlanetUiModeStore.getState().toggleMode();
assert.equal(usePlanetUiModeStore.getState().mode, 'game');

console.log('Admin mode access checks passed.');
