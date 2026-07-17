import { useState, useRef, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { useChat } from "@/features/social/chat/hooks/useChat";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import { useFriendStore } from "@/features/social/friends/stores/useFriendStore";
import { useNameTagStore } from "@/features/nameTag/stores/useNameTagStore";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import { CHANNEL_LABELS } from "@/features/social/chat/types";
import type { ChatChannel } from "@/features/social/chat/types";

// Debug/test chat UI: channel tabs, whisper target picker, message list, and input box
function ChatPanel() {
  const { messages, activeChannel, setActiveChannel, getMessagesByChannel, sendMessage, sendDM } = useChat();
  const remotePlayers = useRemotePlayerStore((state) => state.remotePlayers);
  const friends = useFriendStore((state) => state.friends);
  const nameTags = useNameTagStore((state) => state.nameTags);
  const localName = useNameTagStore((state) => state.localName);
  const localUser = useAuthStore((state) => state.user);

  // uid → 이름 맵: 친구(users 컬렉션 기준) + 본인
  // DM 표시 시점에 최신 nametag 반영
  const uidNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    friends.forEach((f) => { map[f.uid] = f.displayName; });
    if (localUser?.uid) map[localUser.uid] = localName;
    return map;
  }, [friends, localUser, localName]);
  const [input, setInput] = useState("");
  const [whisperTarget, setWhisperTarget] = useState<string>("");
  const listRef = useRef<HTMLDivElement>(null);

  const peerIds = Object.keys(remotePlayers);
  // Build the whisper target list: connected P2P peers first, then friends
  // not already connected as peers
  const whisperTargets = [
    ...peerIds.map((id) => {
      const name = nameTags[id]?.displayName ?? id.slice(0, 8) + "...";
      return { id, label: `[피어] ${name}`, type: "peer" as const };
    }),
    ...friends
      .filter((f) => !peerIds.includes(f.uid))
      .map((f) => ({ id: f.uid, label: `[친구] ${f.displayName}`, type: "friend" as const })),
  ];
  const filtered = getMessagesByChannel(activeChannel);

  // Auto-scroll the message list to the bottom whenever new messages arrive
  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages]);

  // Default to the first available whisper target when switching to that channel
  useEffect(() => {
    if (activeChannel === "whisper" && !whisperTarget && whisperTargets.length > 0) {
      setWhisperTarget(whisperTargets[0].id);
    }
  }, [activeChannel, whisperTargets.length]);

  // Sends the current input as either a DM (friend target) or a P2P whisper/broadcast message
  const handleSend = () => {
    if (!input.trim()) return;
    if (activeChannel === "whisper" && !whisperTarget) return;

    if (activeChannel === "whisper") {
      const target = whisperTargets.find((t) => t.id === whisperTarget);
      if (target?.type === "friend") {
        sendDM(whisperTarget, input);
      } else {
        sendMessage(input, "whisper", whisperTarget);
      }
    } else {
      sendMessage(input);
    }
    setInput("");
  };

  return (
    <div style={{
      position: "absolute",
      bottom: 20,
      right: 20,
      width: 320,
      height: 400,
      background: "rgba(0,0,0,0.85)",
      color: "white",
      borderRadius: 8,
      display: "flex",
      flexDirection: "column",
      fontFamily: "monospace",
      fontSize: 13,
      zIndex: 1000,
      pointerEvents: "auto",
    }}>
      <div style={{ display: "flex", borderBottom: "1px solid #444", padding: 4, gap: 4 }}>
        {(Object.keys(CHANNEL_LABELS) as ChatChannel[]).map((ch) => (
          <button
            key={ch}
            onClick={() => setActiveChannel(ch)}
            style={{
              flex: 1,
              padding: "6px 0",
              border: "none",
              borderRadius: 4,
              cursor: "pointer",
              fontWeight: activeChannel === ch ? "bold" : "normal",
              background: activeChannel === ch ? "#4CAF50" : "#333",
              color: "white",
              fontSize: 12,
            }}
          >
            {CHANNEL_LABELS[ch]}
          </button>
        ))}
      </div>

      {activeChannel === "whisper" && (
        <div style={{ borderBottom: "1px solid #444", padding: 6 }}>
          {whisperTargets.length === 0 ? (
            <p style={{ color: "#888", margin: 0, fontSize: 11 }}>대상이 없습니다</p>
          ) : (
            <select
              value={whisperTarget}
              onChange={(e) => setWhisperTarget(e.target.value)}
              style={{
                width: "100%",
                padding: 6,
                borderRadius: 4,
                border: "none",
                fontSize: 12,
                color: "black",
              }}
            >
              {whisperTargets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      <div ref={listRef} style={{ flex: 1, overflowY: "auto", padding: 8 }}>
        {filtered.length === 0 && (
          <p style={{ color: "#888", textAlign: "center", marginTop: 20 }}>메시지가 없습니다</p>
        )}
        {filtered.map((msg) => (
          <div key={msg.id} style={{ marginBottom: 6 }}>
            <span style={{
              color: msg.channel === "whisper" ? "#CE93D8" : "#4CAF50",
              fontWeight: "bold",
            }}>
              {uidNameMap[msg.senderId] ?? nameTags[msg.senderId]?.displayName ?? msg.senderName}
            </span>
            {msg.channel === "whisper" && (
              <span style={{ color: "#CE93D8", fontSize: 11 }}> (귓속말)</span>
            )}
            <span style={{ color: "#888", fontSize: 11, marginLeft: 6 }}>
              {new Date(msg.timestamp).toLocaleTimeString()}
            </span>
            <div style={{ marginTop: 2 }}>{msg.content}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", borderTop: "1px solid #444", padding: 4, gap: 4 }}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") handleSend(); }}
          placeholder={activeChannel === "whisper" ? "귓속말 입력..." : "메시지 입력..."}
          style={{
            flex: 1,
            padding: 8,
            border: "none",
            borderRadius: 4,
            color: "black",
            fontSize: 13,
          }}
        />
        <button
          onClick={handleSend}
          disabled={!input.trim() || (activeChannel === "whisper" && !whisperTarget)}
          style={{
            padding: "8px 12px",
            border: "none",
            borderRadius: 4,
            cursor: input.trim() ? "pointer" : "not-allowed",
            background: input.trim() ? "#4CAF50" : "#555",
            color: "white",
            fontWeight: "bold",
          }}
        >
          전송
        </button>
      </div>
    </div>
  );
}

// Mounts ChatPanel into a dedicated portal container appended to document.body
export default function ChatTestUI() {
  const [container, setContainer] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const el = document.createElement("div");
    el.id = "chat-test-ui-container";
    document.body.appendChild(el);
    setContainer(el);

    return () => {
      document.body.removeChild(el);
    };
  }, []);

  return container ? createPortal(<ChatPanel />, container) : null;
}
