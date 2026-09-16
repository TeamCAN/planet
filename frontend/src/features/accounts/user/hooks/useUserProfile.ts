import { useCallback } from "react";
import { useAsyncAction } from "@/global/hooks/useAsyncAction";
import * as userService from "@/features/accounts/user/services/userService";
import type { UserProfile } from "@/features/accounts/user/types";

// Fetches and updates a user's profile via the user service.
export const useUserProfile = () => {
  const { data, loading, error, execute } = useAsyncAction<UserProfile | null>();

  const fetchProfile = useCallback(
    (uid: string) => execute(() => userService.getProfile(uid)),
    [execute],
  );

  const updateProfile = useCallback(
    (uid: string, updates: Partial<UserProfile>) =>
      execute(async () => {
        await userService.updateProfile(uid, updates);
        return userService.getProfile(uid);
      }),
    [execute],
  );

  return { profile: data, loading, error, fetchProfile, updateProfile };
};
