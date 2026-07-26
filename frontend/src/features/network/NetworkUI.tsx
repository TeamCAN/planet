import { useState } from 'react';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { useAuth } from '@/features/accounts/auth/hooks/useAuth';
import type { NetworkRole } from '@/features/network/types';

interface NetworkUIProps {
  playerId: string;
  role: NetworkRole;
  roomId: string;
  connectionState: 'disconnected' | 'connecting' | 'connected';
  connectedPeers: string[];
  leaveRoom: () => Promise<void>;
  onOpenSessionSelect?: () => void;
}

export function NetworkUI({ playerId, role, roomId, connectionState, connectedPeers, leaveRoom, onOpenSessionSelect }: NetworkUIProps) {
  const [minimized, setMinimized] = useState(false);
  const [error, setError] = useState('');
  const nameTags = useNameTagStore(state => state.nameTags);
  const syncNameTag = useNetworkStore(state => state.syncNameTag);
  const localName = useNameTagStore(state => state.localName);
  const setLocalName = useNameTagStore(state => state.setLocalName);
  const { logout } = useAuth();
  const leave = async () => { setError(''); try { await leaveRoom(); } catch (caught) { setError(caught instanceof Error ? caught.message : '세션을 나가지 못했습니다.'); } };
  const changeName = () => { const name = window.prompt('표시 이름', localName)?.trim(); if (name) { setLocalName(name); syncNameTag?.(name); } };

  return <aside style={{ position: 'absolute', top: 20, left: 20, zIndex: 1000, minWidth: 260, padding: 12, color: '#fff', background: 'rgba(0,0,0,.85)', borderRadius: 8, fontFamily: 'monospace', pointerEvents: 'auto' }}>
    <header style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <strong>멀티플레이 [{role === 'client' ? '세션 참가 중' : '개인'}]</strong>
      <button onClick={() => setMinimized(value => !value)}>{minimized ? '▼' : '▲'}</button>
      {onOpenSessionSelect && <button onClick={onOpenSessionSelect}>세션</button>}
    </header>
    {!minimized && <>
      <p>상태: {connectionState === 'connected' ? '연결됨' : connectionState === 'connecting' ? '연결 중…' : '연결 안 됨'}</p>
      <p>내 ID: {playerId ? `${playerId.slice(0, 12)}…` : '인증 대기 중'}</p>
      <p>이름: {localName || '미설정'} <button onClick={changeName}>변경</button></p>
      {role === 'client' && <><p>세션: {roomId}</p><button onClick={leave}>세션 나가기</button></>}
      {connectedPeers.length > 0 && <p>참가자: {connectedPeers.map(id => nameTags[id]?.displayName ?? id.slice(0, 8)).join(', ')}</p>}
      {error && <p style={{ color: '#ff8a80' }}>{error}</p>}
      <p><button onClick={() => void logout()}>로그아웃</button></p>
    </>}
  </aside>;
}
