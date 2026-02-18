import { useState } from "react";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import * as userService from "@/features/accounts/user/services/userService";

interface NetworkUIProps {
  peerId: string;
  connectTo: (targetId: string) => void;
  connectionState: 'disconnected' | 'connecting' | 'connected';
  connectedPeers: string[];
}

export function NetworkUI({ peerId, connectTo, connectionState, connectedPeers }: NetworkUIProps) {
  const remotePlayers = useRemotePlayerStore(state => state.remotePlayers);
  const [targetInput, setTargetInput] = useState("");
  const [error, setError] = useState("");

  const handleConnect = async () => {
    const input = targetInput.trim();
    if (!input) return;
    setError("");

    if (input.includes("@")) {
      const found = await userService.searchByEmail(input);
      if (!found) { setError("유저를 찾을 수 없습니다"); return; }
      const pId = await userService.getPeerId(found.uid);
      if (!pId) { setError("상대방이 오프라인입니다"); return; }
      connectTo(pId);
    } else if (input.length > 20) {
      connectTo(input);
    } else {
      const results = await userService.searchByDisplayName(input);
      if (results.length === 0) { setError("유저를 찾을 수 없습니다"); return; }
      const pId = await userService.getPeerId(results[0].uid);
      if (!pId) { setError("상대방이 오프라인입니다"); return; }
      connectTo(pId);
    }
    setTargetInput("");
  };

  return (
    <div style={{
      position: 'absolute',
      top: 20,
      left: 20,
      background: 'rgba(0,0,0,0.8)',
      color: 'white',
      padding: '15px',
      borderRadius: '8px',
      fontFamily: 'monospace',
      minWidth: '300px',
      zIndex: 1000,
      pointerEvents: 'auto'
    }}>
      <h3 style={{ margin: '0 0 10px 0', borderBottom: '1px solid #555', paddingBottom: '5px' }}>
        PeerJS 멀티플레이어
      </h3>

      <p style={{ margin: '5px 0' }}>
        내 ID: <strong style={{ color: '#4CAF50' }}>{peerId || "생성 중..."}</strong>
      </p>

      <p style={{ margin: '5px 0' }}>
        상태: <span style={{
          color: connectionState === 'connected' ? '#4CAF50' : '#FF9800',
          fontWeight: 'bold'
        }}>
          {connectionState === 'connected' ? '연결됨' : '대기 중'}
        </span>
      </p>

      {connectedPeers.length > 0 && (
        <div style={{ marginTop: '10px' }}>
          <p style={{ margin: '5px 0', fontWeight: 'bold' }}>
            연결된 플레이어 ({connectedPeers.length}명):
          </p>
          <ul style={{ margin: '5px 0', paddingLeft: '20px', fontSize: '12px' }}>
            {connectedPeers.map(id => (
              <li key={id} style={{ color: '#00BCD4' }}>{id}</li>
            ))}
          </ul>
        </div>
      )}

      {Object.keys(remotePlayers).length > 0 && (
        <div style={{ marginTop: '10px' }}>
          <p style={{ margin: '5px 0', fontWeight: 'bold' }}>
            렌더링된 원격 플레이어: {Object.keys(remotePlayers).length}명
          </p>
        </div>
      )}

      <div style={{ marginTop: '15px', paddingTop: '10px', borderTop: '1px solid #555' }}>
        {error && (
          <p style={{ margin: '0 0 5px', fontSize: '11px', color: '#f44336' }}>{error}</p>
        )}
        <input
          value={targetInput}
          onChange={(e) => { setTargetInput(e.target.value); setError(""); }}
          placeholder="이메일, 닉네임 또는 Peer ID"
          style={{
            padding: '8px',
            color: 'black',
            width: '100%',
            marginBottom: '5px',
            borderRadius: '4px',
            border: 'none'
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleConnect();
          }}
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
            fontWeight: 'bold'
          }}
        >
          연결하기
        </button>
      </div>
    </div>
  );
}
