import { useState } from "react";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";

/**
 * NetworkUI 컴포넌트
 * PeerJS 멀티플레이어 네트워크 정보를 표시하는 UI
 * 3D 캔버스 위에 오버레이되어 표시됨
 */
interface NetworkUIProps {
  peerId: string;
  connectTo: (targetId: string) => void;
  connectionState: 'disconnected' | 'connecting' | 'connected';
  connectedPeers: string[];
}

export function NetworkUI({ peerId, connectTo, connectionState, connectedPeers }: NetworkUIProps) {
  const remotePlayers = useRemotePlayerStore(state => state.remotePlayers);
  const [targetId, setTargetId] = useState("");

  const handleConnect = () => {
    if (targetId.trim()) {
      connectTo(targetId.trim());
      setTargetId("");
    }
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
        <input
          value={targetId}
          onChange={(e) => setTargetId(e.target.value)}
          placeholder="상대방 Peer ID 입력"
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
          disabled={!targetId.trim()}
          style={{
            padding: '8px',
            cursor: targetId.trim() ? 'pointer' : 'not-allowed',
            color: 'white',
            background: targetId.trim() ? '#4CAF50' : '#555',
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
