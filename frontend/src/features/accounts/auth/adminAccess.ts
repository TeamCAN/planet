import type { AuthUser } from '@/features/accounts/auth/types';

export function canUseDevelopmentMode(role: AuthUser['role'] | undefined, isGuest: boolean, useAdmin: boolean): boolean {
  return role === 'admin' || (!useAdmin && (role === 'player' || isGuest));
}
