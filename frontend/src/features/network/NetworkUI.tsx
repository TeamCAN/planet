import { useState, useEffect } from "react";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import * as userService from "@/features/accounts/user/services/userService";
import { useNameTagStore } from "@/features/nameTag/stores/useNameTagStore";
import { useNetworkStore } from "@/features/network/usePeerNetwork";
import { useAuthStore } from "@/features/accounts/auth/stores/useAuthStore";
import { useGamePhaseStore } from "@/scenes/stores/useGamePhaseStore";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import { useAuth } from "@/features/accounts/auth/hooks/useAuth";
import type { NetworkRole } from "@/features/network/types";

// usePeerNetwork에서 내려오는 상태/액션을 그대로 받아 UI로 노출하기 위한 props
interface NetworkUIProps {
  peerId: string;
  role: NetworkRole;
  roomId: string;
  connectTo: (targetId: string) => Promise<void> | void;
  disconnectFrom: (targetId: string) => void;
  connectionState: 'disconnected' | 'connecting' | 'connected';
  connectedPeers: string[];
  createRoom: (roomName: string, options?: { autoMatch?: boolean; inviteOnly?: boolean; invitePassword?: string }) => Promise<string>;
  joinRoom: (roomId: string, invitePassword?: string) => Promise<void>;
  leaveRoom: () => Promise<void>;
  onOpenSessionSelect?: () => void;
}

export function NetworkUI({
  peerId,
  role,
  roomId,
  connectTo,
  connectionState,
  connectedPeers,
  createRoom,
  joinRoom,
  leaveRoom,
  onOpenSessionSelect,
}: NetworkUIProps) {
  const remotePlayers = useRemotePlayerStore(state => state.remotePlayers);
  const [targetInput, setTargetInput] = useState("");
  const [connectError, setConnectError] = useState("");
  const [isMinimized, setIsMinimized] = useState(false);

  const nameTags    = useNameTagStore(state => state.nameTags);
  const localName   = useNameTagStore(state => state.localName);
  const setLocalName = useNameTagStore(state => state.setLocalName);
  const syncNameTag  = useNetworkStore(state => state.syncNameTag);
  const authUser    = useAuthStore(state => state.user);
  const isGuest     = useGamePhaseStore(state => state.isGuest);
  const guestInfo   = useGamePhaseStore(state => state.guestInfo);
  const backToEntry = useGamePhaseStore(state => state.backToEntry);
  const setCurrentScene = useSceneStore(state => state.setCurrentScene);
  const { logout }  = useAuth();

  // 게스트가 "로그인 / 회원가입"을 누르면 게임 단계를 초기화하고 Entry 씬으로 이동한다.
  const handleBackToEntry = () => {
    backToEntry();
    setCurrentScene("ENTRY");
  };

  const [nameInput, setNameInput]     = useState(localName);
  const [nameError, setNameError]     = useState("");
  const [nameLoading, setNameLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  // 내 Peer ID를 클립보드에 복사하고 잠깐 "복사됨" 상태를 표시한다
  const handleCopy = () => {
    if (!peerId) return;
    navigator.clipboard.writeText(peerId).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const [roomNameInput, setRoomNameInput] = useState("");
  const [joinRoomInput, setJoinRoomInput] = useState("");
  const [roomError, setRoomError]         = useState("");
  const [roomLoading, setRoomLoading]     = useState(false);
  const [copiedRoomId, setCopiedRoomId]   = useState(false);

  useEffect(() => {
    setNameInput(localName);
  }, [localName]);

  // ── 닉네임 변경 ──────────────────────────────────────────────
  const handleSetName = async () => {
    const trimmed = nameInput.trim();
    if (!trimmed || trimmed === localName) return;
    setNameError("");
    setNameLoading(true);
    try {
      const takenByPeer = Object.values(nameTags).some(
        m => m.displayName.toLowerCase() === trimmed.toLowerCase()
      );
      if (takenByPeer) {
        setNameError("현재 접속 중인 플레이어가 같은 닉네임을 사용 중입니다");
        return;
      }

      // 2) Firebase 전체 중복 확인 (게스트는 Firebase에 등록되지 않으므로 생략)
      if (!isGuest) {
        const existing = await userService.searchByDisplayName(trimmed);
        const takenGlobally = existing.some(u => u.uid !== authUser?.uid);
        if (takenGlobally) {
          setNameError("이미 사용 중인 닉네임입니다");
          return;
        }
      }
      setLocalName(trimmed);
      syncNameTag?.(trimmed);
      if (authUser) {
        await userService.updateProfile(authUser.uid, { displayName: trimmed });
      }
    } catch {
      setNameError("닉네임 변경 중 오류가 발생했습니다");
    } finally {
      setNameLoading(false);
    }
  };

  // ── 방 만들기 ─────────────────────────────────────────────────
  const handleCreateRoom = async () => {
    setRoomError("");
    setRoomLoading(true);
    try {
      const createdRoomId = await createRoom(roomNameInput.trim() || '내 방');
      setRoomNameInput("");
      await navigator.clipboard.writeText(createdRoomId).catch(() => {});
      setCopiedRoomId(true);
      setTimeout(() => setCopiedRoomId(false), 2000);
    } catch (e: unknown) {
      setRoomError(e instanceof Error ? e.message : "방 생성 중 오류가 발생했습니다");
    } finally {
      setRoomLoading(false);
    }
  };

  // ── 방 참가 ───────────────────────────────────────────────────
  const handleJoinRoom = async () => {
    const id = joinRoomInput.trim();
    if (!id) return;
    setRoomError("");
    setRoomLoading(true);
    try {
      await joinRoom(id);
      setJoinRoomInput("");
    } catch (e: unknown) {
      setRoomError(e instanceof Error ? e.message : "방 참가 중 오류가 발생했습니다");
    } finally {
      setRoomLoading(false);
    }
  };

  // ── 방 나가기 ─────────────────────────────────────────────────
  const handleLeaveRoom = async () => {
    setRoomError("");
    try {
      await leaveRoom();
    } catch (e: unknown) {
      setRoomError(e instanceof Error ? e.message : "방 나가기 중 오류가 발생했습니다");
    }
  };

  // ── 직접 연결 (이메일 / 닉네임 / Peer ID) ─────────────────────
  const handleConnect = async () => {
    const input = targetInput.trim();
    if (!input) return;
    setConnectError("");
    try {
      if (input.includes("@")) {
        const found = await userService.searchByEmail(input);
        if (!found) { setConnectError("유저를 찾을 수 없습니다"); return; }
        const pId = await userService.getPeerId(found.uid);
        if (!pId) { setConnectError("상대방이 오프라인입니다"); return; }
        await connectTo(pId);
      } else if (input.length > 20) {
        await connectTo(input);
      } else {
        const results = await userService.searchByDisplayName(input);
        if (results.length === 0) { setConnectError("유저를 찾을 수 없습니다"); return; }
        if (results.length > 1) { setConnectError("동일한 닉네임이 여럿 있습니다. 이메일로 검색해 주세요"); return; }
        const pId = await userService.getPeerId(results[0].uid);
        if (!pId) { setConnectError("상대방이 오프라인입니다"); return; }
        await connectTo(pId);
      }
      setTargetInput("");
    } catch {
      setConnectError("연결 중 오류가 발생했습니다");
    }
  };

  // 방 ID를 클립보드에 복사하고 잠깐 "복사됨" 상태를 표시한다
  const copyRoomId = async () => {
    await navigator.clipboard.writeText(roomId).catch(() => {});
    setCopiedRoomId(true);
    setTimeout(() => setCopiedRoomId(false), 2000);
  };

  const roleLabel = role === 'host' ? '호스트' : role === 'client' ? '클라이언트' : '개인';
  const roleColor = role === 'host' ? '#FF7043' : role === 'client' ? '#2196F3' : '#888';

  return (
    <div style={{
      position: 'absolute', top: 20, left: 20,
      background: 'rgba(0,0,0,0.85)', color: 'white',
      padding: '15px', borderRadius: '8px',
      fontFamily: 'monospace', minWidth: isMinimized ? 'unset' : '300px', zIndex: 1000,
      pointerEvents: 'auto',
    }}>
      {/* ── 헤더 (항상 표시) ── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: isMinimized ? 0 : '10px', borderBottom: isMinimized ? 'none' : '1px solid #555', paddingBottom: isMinimized ? 0 : '5px' }}>
        <h3 style={{ margin: 0, fontSize: '14px', whiteSpace: 'nowrap' }}>
          멀티플레이어
          <span style={{ marginLeft: '8px', fontSize: '11px', color: roleColor, fontWeight: 'normal' }}>
            [{roleLabel}]
          </span>
        </h3>
        {onOpenSessionSelect && (
          <button
            onClick={onOpenSessionSelect}
            title="세션 선택"
            style={{
              background: 'rgba(255,255,255,0.08)',
              border: '1px solid rgba(255,255,255,0.18)',
              borderRadius: '4px',
              color: '#d7e7ff',
              cursor: 'pointer',
              fontSize: '10px',
              fontWeight: 700,
              letterSpacing: '0',
              padding: '3px 8px',
              lineHeight: '1.4',
              flexShrink: 0,
            }}
          >
            세션
          </button>
        )}
        <button
          onClick={() => setIsMinimized(v => !v)}
          title={isMinimized ? '펼치기' : '최소화'}
          style={{
            background: 'rgba(255,255,255,0.08)',
            border: '1px solid rgba(255,255,255,0.15)',
            borderRadius: '4px',
            color: '#aaa',
            cursor: 'pointer',
            fontSize: '11px',
            padding: '2px 7px',
            lineHeight: '1.4',
            flexShrink: 0,
          }}
        >
          {isMinimized ? '▼' : '▲'}
        </button>
      </div>

      {!isMinimized && (<>

      {/* ── 내 코드 ── */}
      <div style={{ margin: '8px 0' }}>
        <p style={{ margin: '0 0 4px', fontSize: '11px', color: '#aaa' }}>내 코드</p>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <div style={{
            flex: 1,
            background: 'rgba(255,255,255,0.07)',
            border: '1px solid rgba(255,255,255,0.15)',
            borderRadius: '4px',
            padding: '5px 8px',
            fontSize: '11px',
            color: '#4CAF50',
            letterSpacing: '0.5px',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}>
            {peerId || "생성 중..."}
          </div>
          <button
            onClick={handleCopy}
            disabled={!peerId}
            style={{
              padding: '5px 8px',
              background: copied ? '#388E3C' : 'rgba(255,255,255,0.1)',
              color: copied ? '#fff' : '#aaa',
              border: '1px solid rgba(255,255,255,0.15)',
              borderRadius: '4px',
              cursor: peerId ? 'pointer' : 'not-allowed',
              fontSize: '11px',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            {copied ? '복사됨 ✓' : '복사'}
          </button>
        </div>
      </div>

      {/* ── 닉네임 설정 ── */}
      <div style={{ marginTop: '8px' }}>
        <p style={{ margin: '0 0 4px', fontSize: '11px', color: '#aaa' }}>
          닉네임: <strong style={{ color: '#CE93D8' }}>{localName}</strong>
        </p>
        {nameError && <p style={{ margin: '0 0 4px', fontSize: '11px', color: '#f44336' }}>{nameError}</p>}
        <div style={{ display: 'flex', gap: '4px' }}>
          <input
            value={nameInput}
            onChange={e => { setNameInput(e.target.value); setNameError(""); }}
            placeholder="새 닉네임 입력"
            maxLength={20}
            disabled={nameLoading}
            style={{ flex: 1, padding: '5px', color: 'black', borderRadius: '4px', border: 'none', fontSize: '12px', opacity: nameLoading ? 0.6 : 1 }}
            onKeyDown={e => { if (e.key === 'Enter') handleSetName(); }}
          />
          <button
            type="button"
            onClick={handleSetName}
            disabled={nameLoading || !nameInput.trim() || nameInput.trim() === localName}
            style={{ padding: '5px 8px', background: nameLoading ? '#555' : '#7C4DFF', color: 'white', border: 'none', borderRadius: '4px', cursor: nameLoading ? 'not-allowed' : 'pointer', fontSize: '11px', fontWeight: 'bold', minWidth: '42px' }}
          >
            {nameLoading ? '…' : '적용'}
          </button>
        </div>
      </div>

      {/* ── 방 섹션 ── */}
      <div style={{ marginTop: '12px', paddingTop: '10px', borderTop: '1px solid #555' }}>
        {roomError && <p style={{ margin: '0 0 6px', fontSize: '11px', color: '#f44336' }}>{roomError}</p>}

        {/* Solo: 방 만들기 / 방 참가 */}
        {role === 'solo' && (
          <>
            <div style={{ display: 'flex', gap: '4px', marginBottom: '6px' }}>
              <input
                value={roomNameInput}
                onChange={e => { setRoomNameInput(e.target.value); setRoomError(""); }}
                placeholder="방 이름 (선택)"
                disabled={roomLoading}
                style={{ flex: 1, padding: '5px', color: 'black', borderRadius: '4px', border: 'none', fontSize: '12px' }}
                onKeyDown={e => { if (e.key === 'Enter') handleCreateRoom(); }}
              />
              <button
                type="button"
                onClick={handleCreateRoom}
                disabled={roomLoading}
                style={{ padding: '5px 8px', background: roomLoading ? '#555' : '#FF7043', color: 'white', border: 'none', borderRadius: '4px', cursor: roomLoading ? 'not-allowed' : 'pointer', fontSize: '11px', fontWeight: 'bold', whiteSpace: 'nowrap' }}
              >
                방 만들기
              </button>
            </div>
            <div style={{ display: 'flex', gap: '4px' }}>
              <input
                value={joinRoomInput}
                onChange={e => { setJoinRoomInput(e.target.value); setRoomError(""); }}
                placeholder="방 ID 입력"
                disabled={roomLoading}
                style={{ flex: 1, padding: '5px', color: 'black', borderRadius: '4px', border: 'none', fontSize: '12px' }}
                onKeyDown={e => { if (e.key === 'Enter') handleJoinRoom(); }}
              />
              <button
                type="button"
                onClick={handleJoinRoom}
                disabled={roomLoading || !joinRoomInput.trim()}
                style={{ padding: '5px 8px', background: joinRoomInput.trim() && !roomLoading ? '#2196F3' : '#555', color: 'white', border: 'none', borderRadius: '4px', cursor: !joinRoomInput.trim() || roomLoading ? 'not-allowed' : 'pointer', fontSize: '11px', fontWeight: 'bold', whiteSpace: 'nowrap' }}
              >
                방 참가
              </button>
            </div>
          </>
        )}

        {/* Host: 방 ID 공유 */}
        {role === 'host' && (
          <div>
            <p style={{ margin: '0 0 4px', fontSize: '11px', color: '#aaa' }}>방 ID (참가자에게 공유):</p>
            <div style={{ display: 'flex', gap: '4px', marginBottom: '6px' }}>
              <input
                readOnly
                value={roomId}
                title="방 ID"
                aria-label="방 ID"
                style={{ flex: 1, padding: '5px', color: '#333', background: '#ddd', borderRadius: '4px', border: 'none', fontSize: '10px' }}
              />
              <button
                type="button"
                onClick={copyRoomId}
                style={{ padding: '5px 8px', background: copiedRoomId ? '#4CAF50' : '#607D8B', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '11px', whiteSpace: 'nowrap' }}
              >
                {copiedRoomId ? '복사됨!' : '복사'}
              </button>
            </div>
            <button
              type="button"
              onClick={handleLeaveRoom}
              style={{ padding: '5px', background: '#B71C1C', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '11px', width: '100%' }}
            >
              방 닫기
            </button>
          </div>
        )}

        {/* Client: 방 나가기 */}
        {role === 'client' && (
          <button
            type="button"
            onClick={handleLeaveRoom}
            style={{ padding: '5px', background: '#B71C1C', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '11px', width: '100%' }}
          >
            방 나가기
          </button>
        )}
      </div>

      {/* ── 연결 상태 ── */}
      <p style={{ margin: '10px 0 5px' }}>
        상태: <span style={{ color: connectionState === 'connected' ? '#4CAF50' : '#FF9800', fontWeight: 'bold' }}>
          {connectionState === 'connected' ? '연결됨' : connectionState === 'connecting' ? '연결 중…' : '대기 중'}
        </span>
      </p>

      {/* ── 연결된 플레이어 목록 ── */}
      {connectedPeers.length > 0 && (
        <div style={{ marginTop: '8px' }}>
          <p style={{ margin: '0 0 4px', fontWeight: 'bold', fontSize: '12px' }}>
            연결된 플레이어 ({connectedPeers.length}명)
          </p>
          <ul style={{ margin: 0, paddingLeft: '16px', fontSize: '12px' }}>
            {connectedPeers.map(id => {
              const name = nameTags[id]?.displayName ?? id.slice(0, 10) + '…';
              return (
                <li key={id} style={{ color: '#00BCD4', marginBottom: '2px' }}>
                  {name}
                  <span style={{ color: '#555', fontSize: '10px', marginLeft: '4px' }}>
                    ({id.slice(0, 6)}…)
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {Object.keys(remotePlayers).length > 0 && (
        <p style={{ margin: '6px 0 0', fontSize: '11px', color: '#888' }}>
          렌더링된 원격 플레이어: {Object.keys(remotePlayers).length}명
        </p>
      )}

      {/* ── 연결하기 (닉네임 / 이메일 / Peer ID) ── */}
      <div style={{ marginTop: '12px', paddingTop: '10px', borderTop: '1px solid #555' }}>
        {isGuest && (
          <p style={{ margin: '0 0 6px', fontSize: '11px', color: '#FF9800' }}>
            ⚠ 게스트는 Peer ID로만 연결 가능합니다
          </p>
        )}
        {connectError && (
          <p style={{ margin: '0 0 5px', fontSize: '11px', color: '#f44336' }}>{connectError}</p>
        )}
        <input
          value={targetInput}
          onChange={e => { setTargetInput(e.target.value); setConnectError(""); }}
          placeholder={isGuest ? "상대방 Peer ID 입력" : "닉네임, 이메일 또는 Peer ID"}
          style={{
            padding: '8px',
            color: 'black',
            width: '100%',
            marginBottom: '5px',
            borderRadius: '4px',
            border: 'none',
            boxSizing: 'border-box',
          }}
          onKeyDown={e => { if (e.key === 'Enter') handleConnect(); }}
        />
        <button
          onClick={handleConnect}
          disabled={!targetInput.trim()}
          style={{
            padding: '8px',
            cursor: targetInput.trim() ? 'pointer' : 'not-allowed',
            color: 'white',
            background: targetInput.trim() ? '#4CAF50' : '#555',
            border: 'none',
            borderRadius: '4px',
            width: '100%',
            fontWeight: 'bold',
          }}
        >
          연결하기
        </button>
      </div>

      {/* ── 게스트 계정 섹션 ── */}
      {isGuest && (
        <div style={{ marginTop: '12px', paddingTop: '10px', borderTop: '1px solid #555' }}>
          <p style={{ margin: '0 0 4px', fontSize: '11px', color: '#aaa', letterSpacing: '0.06em' }}>
            게스트 ID
          </p>
          <div style={{
            background: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(255,255,255,0.10)',
            borderRadius: '4px',
            padding: '5px 8px',
            fontSize: '11px',
            color: '#FFB74D',
            fontFamily: 'monospace',
            marginBottom: '8px',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}>
            {guestInfo?.guestId || '연결 대기 중...'}
          </div>
          <button
            onClick={handleBackToEntry}
            style={{
              width: '100%',
              padding: '8px',
              background: '#1976D2',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              fontWeight: 'bold',
              fontSize: '12px',
            }}
          >
            로그인 / 회원가입
          </button>
        </div>
      )}

      {/* ── 로그아웃 ── */}
      {!isGuest && (
        <div style={{ marginTop: '12px', paddingTop: '10px', borderTop: '1px solid #555' }}>
          <button
            onClick={logout}
            style={{
              width: '100%',
              padding: '8px',
              background: '#c62828',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              fontWeight: 'bold',
              fontSize: '12px',
            }}
          >
            로그아웃
          </button>
        </div>
      )}
      </>)}
    </div>
  );
}
