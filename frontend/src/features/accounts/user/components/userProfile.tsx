import { useEffect, useState } from "react";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import { useUserProfile } from "@/features/accounts/user/hooks/useUserProfile";
import { useAuth } from "@/features/accounts/auth/hooks/useAuth";
import HtmlButton from "@/features/ui/components/HtmlButton";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";

// Shows the logged-in user's avatar/name/email, their peer code (copyable), and a logout button.
export default function UserProfile() {
  const user = useAuthStore((state) => state.user);
  const { profile, loading, fetchProfile } = useUserProfile();
  const { logout } = useAuth();
  const playerId = useNetworkStore((state) => state.playerId);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (user?.uid) {
      fetchProfile(user.uid);
    }
  }, [user?.uid, fetchProfile]);

  // Copies the peer id to the clipboard and briefly shows a "copied" confirmation.
  const handleCopy = () => {
    if (!playerId) return;
    navigator.clipboard.writeText(playerId).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  if (!user) return null;

  return (
    <div className="user-profile">
      <div className="user-profile__header">
        {(profile?.photoURL || user.photoURL) && (
          <img
            className="user-profile__avatar"
            src={profile?.photoURL || user.photoURL || ""}
            alt="avatar"
          />
        )}
        <div className="user-profile__info">
          <p className="user-profile__name">
            {loading ? "..." : profile?.displayName || user.displayName || "User"}
          </p>
          <p className="user-profile__email">{user.email}</p>
        </div>
      </div>

      <div className="user-profile__code">
        <span className="user-profile__code-label">내 코드</span>
        <div className="user-profile__code-row">
          <span className="user-profile__code-value">{playerId || "생성 중..."}</span>
          <button className="user-profile__code-copy" onClick={handleCopy} disabled={!playerId}>
            {copied ? "✓" : "복사"}
          </button>
        </div>
      </div>

      <HtmlButton variant="danger" size="sm" fullWidth type="button" onClick={logout}>
        로그아웃
      </HtmlButton>
    </div>
  );
}
