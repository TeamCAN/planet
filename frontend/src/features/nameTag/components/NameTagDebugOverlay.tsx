import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNameTagStore } from "@/features/nameTag/stores/useNameTagStore";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import type { NameTagState } from "@/features/nameTag/types";

// Word lists used to generate random test display names
const ADJECTIVES = ["Swift", "Brave", "Quiet", "Fiery", "Calm", "Bold", "Lazy", "Wise"];
const NOUNS = ["Fox", "Bear", "Hawk", "Wolf", "Lion", "Frog", "Crab", "Duck"];
// Builds a random "AdjectiveNoun" name for quick manual testing
const randomName = () =>
    `${ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)]}${NOUNS[Math.floor(Math.random() * NOUNS.length)]}`;

// Formats the current time as HH:MM:SS for sync log entries
const timestamp = () =>
    new Date().toLocaleTimeString("ko", {
        hour12: false,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
    });

// ─── 디버그 오버레이 내용 ────────────────────────────────────────
// Debug panel showing the name tag registry, name-change controls, test controls, and a live sync log
function DebugPanel() {
    const nameTags = useNameTagStore(state => state.nameTags);
    const localName = useNameTagStore(state => state.localName);
    const setLocalName = useNameTagStore(state => state.setLocalName);
    const syncNameTag = useNetworkStore(state => state.syncNameTag);

    const [syncLog, setSyncLog] = useState<string[]>([]);
    const prevTagsRef = useRef<NameTagState>({});
    const [nameInput, setNameInput] = useState(localName);

    // 스토어 변화를 구독해 수신 이벤트를 로그에 기록
    useEffect(() => {
        const unsub = useNameTagStore.subscribe((state) => {
            const prev = prevTagsRef.current;
            const curr = state.nameTags;
            for (const [peerId, meta] of Object.entries(curr)) {
                const prevMeta = prev[peerId];
                if (!prevMeta || prevMeta.updatedAt !== meta.updatedAt) {
                    const t = timestamp();
                    setSyncLog(log =>
                        [`[${t}] ← "${meta.displayName}"  ${peerId.slice(0, 8)}…`, ...log].slice(0, 20)
                    );
                }
            }
            prevTagsRef.current = { ...curr };
        });
        return unsub;
    }, []);

    // Applies a trimmed name locally and broadcasts it to peers, logging the send
    const applyName = (name: string) => {
        const trimmed = name.trim() || "Player";
        setLocalName(trimmed);
        syncNameTag?.(trimmed);
        const t = timestamp();
        setSyncLog(log =>
            [`[${t}] → SND "${trimmed}"  (local)`, ...log].slice(0, 20)
        );
    };

    // Generates and applies a random test name
    const handleRandomName = () => {
        const name = randomName();
        setNameInput(name);
        applyName(name);
    };

    // 0.1초 간격으로 5개의 이름을 연속 전송 — 타임스탬프 병합 테스트
    const handleFloodTest = () => {
        let i = 0;
        const id = setInterval(() => {
            const name = randomName();
            setNameInput(name);
            applyName(name);
            if (++i >= 5) clearInterval(id);
        }, 100);
    };

    // Resets the local name back to the default "Player"
    const handleReset = () => {
        setNameInput("Player");
        applyName("Player");
    };

    const peerEntries = Object.entries(nameTags);

    return (
        <div style={{
            position: "absolute",
            top: 20,
            right: 20,
            display: "flex",
            flexDirection: "column",
            gap: 8,
            fontFamily: "monospace",
            fontSize: 12,
            zIndex: 1000,
            pointerEvents: "auto",
            width: 300,
        }}>
            {/* ── 레지스트리 패널 ─────────────────────── */}
            <div style={panelStyle}>
                <div style={headerStyle}>NAME TAG REGISTRY</div>

                {/* 로컬 */}
                <div style={rowStyle("#ff8c00")}>
                    <span style={{ flex: 1 }}>▶ {localName}</span>
                    <span style={badgeStyle("#ff8c00")}>you</span>
                </div>

                {/* 원격 */}
                {peerEntries.length === 0 ? (
                    <div style={{ color: "#666", padding: "4px 0" }}>연결된 피어 없음</div>
                ) : (
                    peerEntries.map(([peerId, meta]) => (
                        <div key={peerId} style={rowStyle("#00bcd4")}>
                            <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {meta.displayName}
                            </span>
                            <span style={{ color: "#555", fontSize: 10, marginLeft: 4 }}>
                                {peerId.slice(0, 6)}…
                            </span>
                        </div>
                    ))
                )}
            </div>

            {/* ── 이름 변경 ───────────────────────────── */}
            <div style={panelStyle}>
                <div style={headerStyle}>이름 변경</div>
                <div style={{ display: "flex", gap: 4 }}>
                    <input
                        value={nameInput}
                        maxLength={20}
                        onChange={e => setNameInput(e.target.value)}
                        onKeyDown={e => e.key === "Enter" && applyName(nameInput)}
                        placeholder="닉네임 입력"
                        style={{
                            flex: 1, padding: "5px", borderRadius: 4,
                            border: "none", color: "black", fontSize: 12,
                        }}
                    />
                    <button onClick={() => applyName(nameInput)} style={btnStyle("#4caf50")}>적용</button>
                </div>
            </div>

            {/* ── 테스트 컨트롤 ───────────────────────── */}
            <div style={panelStyle}>
                <div style={headerStyle}>TEST CONTROLS</div>
                <div style={{ display: "flex", gap: 4 }}>
                    <button onClick={handleRandomName} style={btnStyle("#7c4dff")}>
                        Random Name
                    </button>
                    <button onClick={handleFloodTest} style={btnStyle("#f57c00")} title="100ms 간격으로 5회 전송 — 타임스탬프 병합 검증">
                        Flood ×5
                    </button>
                    <button onClick={handleReset} style={btnStyle("#607d8b")}>
                        Reset
                    </button>
                </div>
                <p style={{ margin: "6px 0 0", color: "#888", fontSize: 10 }}>
                    Flood: 100ms 간격으로 5개 이름 전송 → 최신 타임스탬프 승리 검증
                </p>
            </div>

            {/* ── 동기화 로그 ─────────────────────────── */}
            <div style={{ ...panelStyle, maxHeight: 200, overflowY: "auto" }}>
                <div style={headerStyle}>SYNC LOG</div>
                {syncLog.length === 0 ? (
                    <div style={{ color: "#666" }}>이벤트 없음</div>
                ) : (
                    syncLog.map((entry, i) => (
                        <div key={i} style={{
                            padding: "1px 0",
                            color: entry.includes("← ") ? "#80cbc4" : "#ffcc80",
                            borderBottom: "1px solid #1a1a1a",
                        }}>
                            {entry}
                        </div>
                    ))
                )}
            </div>
        </div>
    );
}

// ─── 스타일 헬퍼 ────────────────────────────────────────────────
const panelStyle: React.CSSProperties = {
    background: "rgba(10,10,10,0.88)",
    color: "white",
    padding: "10px 12px",
    borderRadius: 8,
    border: "1px solid #333",
};

const headerStyle: React.CSSProperties = {
    color: "#aaa",
    fontSize: 10,
    letterSpacing: 1,
    marginBottom: 6,
    borderBottom: "1px solid #333",
    paddingBottom: 4,
};

const rowStyle = (color: string): React.CSSProperties => ({
    display: "flex",
    alignItems: "center",
    padding: "2px 0",
    color,
});

const badgeStyle = (color: string): React.CSSProperties => ({
    background: color,
    color: "white",
    borderRadius: 3,
    padding: "1px 5px",
    fontSize: 10,
    fontWeight: "bold",
    marginLeft: 4,
});

const btnStyle = (bg: string): React.CSSProperties => ({
    padding: "5px 8px",
    background: bg,
    color: "white",
    border: "none",
    borderRadius: 4,
    cursor: "pointer",
    fontSize: 11,
    fontWeight: "bold",
    flex: 1,
});

// ─── 포털로 DOM에 마운트 ────────────────────────────────────────
export function NameTagDebugOverlay() {
    const [container, setContainer] = useState<HTMLElement | null>(null);

    useEffect(() => {
        const el = document.createElement("div");
        el.id = "nametag-debug-overlay";
        document.body.appendChild(el);
        setContainer(el);
        return () => { document.body.removeChild(el); };
    }, []);

    return container ? createPortal(<DebugPanel />, container) : null;
}
