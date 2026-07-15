import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { useFriends } from "@/features/social/friends/hooks/useFriends";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import * as userService from "@/features/accounts/user/services/userService";

// Debug/test friend UI: incoming requests, friend list, and search-to-add input
function FriendPanel() {
  const user = useAuthStore((state) => state.user);
  const {
    friends,
    incomingRequests,
    loading,
    loadFriends,
    loadRequests,
    sendRequest,
    acceptRequest,
    rejectRequest,
    removeFriend,
  } = useFriends();
  const [searchInput, setSearchInput] = useState("");
  const [searchError, setSearchError] = useState("");

  // Load friends/requests on mount and poll every 5s to pick up external changes
  useEffect(() => {
    if (!user) return;
    loadFriends();
    loadRequests();

    const interval = setInterval(() => {
      loadFriends();
      loadRequests();
    }, 5000);

    return () => clearInterval(interval);
  }, [user]);

  if (!user) return null;

  // Looks up a user by email or display name and sends them a friend request
  const handleSendRequest = async () => {
    const input = searchInput.trim();
    if (!input) return;
    setSearchError("");

    if (input.includes("@")) {
      const found = await userService.searchByEmail(input);
      if (!found) { setSearchError("유저를 찾을 수 없습니다"); return; }
      if (found.uid === user.uid) { setSearchError("자신에게 요청할 수 없습니다"); return; }
      sendRequest(found.uid);
    } else {
      const results = await userService.searchByDisplayName(input);
      const found = results.find((u) => u.uid !== user.uid);
      if (!found) { setSearchError("유저를 찾을 수 없습니다"); return; }
      sendRequest(found.uid);
    }
    setSearchInput("");
  };

  return (
    <div style={{
      position: "absolute",
      bottom: 20,
      left: 20,
      width: 280,
      maxHeight: 420,
      background: "rgba(0,0,0,0.85)",
      color: "white",
      borderRadius: 8,
      display: "flex",
      flexDirection: "column",
      fontFamily: "monospace",
      fontSize: 12,
      zIndex: 1000,
      pointerEvents: "auto",
      overflow: "hidden",
    }}>
      <div style={{ padding: "10px 12px", borderBottom: "1px solid #444", fontWeight: "bold", fontSize: 13 }}>
        친구 목록
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: 8 }}>
        {incomingRequests.length > 0 && (
          <div style={{ marginBottom: 10 }}>
            <p style={{ color: "#FF9800", fontWeight: "bold", margin: "0 0 6px" }}>
              받은 요청 ({incomingRequests.length})
            </p>
            {incomingRequests.map((req) => (
              <div key={req.fromUid} style={{ display: "flex", alignItems: "center", gap: 4, marginBottom: 4 }}>
                <span style={{ flex: 1, color: "#FFF" }}>{req.fromName}</span>
                <button
                  onClick={() => acceptRequest(req.fromUid)}
                  style={{ padding: "3px 8px", border: "none", borderRadius: 3, background: "#4CAF50", color: "white", cursor: "pointer", fontSize: 11 }}
                >
                  수락
                </button>
                <button
                  onClick={() => rejectRequest(req.fromUid)}
                  style={{ padding: "3px 8px", border: "none", borderRadius: 3, background: "#f44336", color: "white", cursor: "pointer", fontSize: 11 }}
                >
                  거절
                </button>
              </div>
            ))}
          </div>
        )}

        {friends.length === 0 ? (
          <p style={{ color: "#888", textAlign: "center", marginTop: 16 }}>친구가 없습니다</p>
        ) : (
          <div>
            <p style={{ color: "#4CAF50", fontWeight: "bold", margin: "0 0 6px" }}>
              친구 ({friends.length})
            </p>
            {friends.map((f) => (
              <div key={f.uid} style={{ display: "flex", alignItems: "center", marginBottom: 4 }}>
                <span style={{ flex: 1 }}>{f.displayName}</span>
                <button
                  onClick={() => removeFriend(f.uid)}
                  style={{ padding: "3px 8px", border: "none", borderRadius: 3, background: "#555", color: "#ccc", cursor: "pointer", fontSize: 11 }}
                >
                  삭제
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ borderTop: "1px solid #444", padding: 8 }}>
        {searchError && (
          <p style={{ margin: "0 0 4px", fontSize: 11, color: "#f44336" }}>{searchError}</p>
        )}
        <div style={{ display: "flex", gap: 4 }}>
          <input
            value={searchInput}
            onChange={(e) => { setSearchInput(e.target.value); setSearchError(""); }}
            onKeyDown={(e) => { if (e.key === "Enter") handleSendRequest(); }}
            placeholder="이메일 또는 닉네임 입력"
            style={{ flex: 1, padding: 6, border: "none", borderRadius: 4, color: "black", fontSize: 12 }}
          />
          <button
            onClick={handleSendRequest}
            disabled={!searchInput.trim() || loading}
            style={{
              padding: "6px 10px",
              border: "none",
              borderRadius: 4,
              cursor: searchInput.trim() ? "pointer" : "not-allowed",
              background: searchInput.trim() ? "#4CAF50" : "#555",
              color: "white",
              fontWeight: "bold",
              fontSize: 11,
            }}
          >
            추가
          </button>
        </div>
      </div>
    </div>
  );
}

// Mounts FriendPanel into a dedicated portal container appended to document.body
export default function FriendTestUI() {
  const [container, setContainer] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const el = document.createElement("div");
    el.id = "friend-test-ui-container";
    document.body.appendChild(el);
    setContainer(el);

    return () => {
      document.body.removeChild(el);
    };
  }, []);

  return container ? createPortal(<FriendPanel />, container) : null;
}
