import { useEffect } from "react";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import { useGamePhaseStore } from "@/scenes/stores/useGamePhaseStore";
import * as userService from "@/features/accounts/user/services/userService";
import { useNameTagStore } from "@/features/nameTag/stores/useNameTagStore";
import { auth } from "@/db/firebase/config";

/**
 * 인증 상태 변화에 반응해 사용자 프로필을 초기화하고 게임 단계를 갱신.
 * UI는 더 이상 그리지 않음 — 게스트의 "로그인/회원가입" 버튼은 NetworkUI 패널 내부로 이동했음
 * (이전에는 두 오버레이가 좌상단에서 겹쳐 가려지는 문제가 있었음).
 */
export default function AuthManager() {
  const user = useAuthStore((state) => state.user);
  const enterAsUser = useGamePhaseStore((state) => state.enterAsUser);

  useEffect(() => {
    if (!user || auth.currentUser?.isAnonymous) return;

    const initProfile = async () => {
      const profile = await userService.getProfile(user.uid);
      if (useAuthStore.getState().user?.uid !== user.uid || auth.currentUser?.isAnonymous) return;
      const savedName = profile?.displayName?.trim()
        || user.displayName?.trim()
        || user.email?.split("@")[0]
        || "Player";
      useNameTagStore.getState().setLocalName(savedName);
    };

    initProfile().catch(console.error);
    // 게스트 상태에서 로그인 성공 시 자동으로 user 상태 전환
    enterAsUser();
  }, [user, enterAsUser]);

  return null;
}
