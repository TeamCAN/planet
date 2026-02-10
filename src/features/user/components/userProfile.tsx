import { useEffect } from "react";
import { useAuthStore } from "@/features/auth/stores/useAuthStore";
import { useUserProfile } from "@/features/user/hooks/useUserProfile";
import { useAuth } from "@/features/auth/hooks/useAuth";

export default function UserProfile() {
  const user = useAuthStore((state) => state.user);
  const { profile, loading, fetchProfile } = useUserProfile();
  const { logout } = useAuth();

  useEffect(() => {
    if (user?.uid) {
      fetchProfile(user.uid);
    }
  }, [user?.uid, fetchProfile]);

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
      <button className="user-profile__logout" onClick={logout} type="button">
        Logout
      </button>
    </div>
  );
}
