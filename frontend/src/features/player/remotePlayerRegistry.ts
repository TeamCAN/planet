import * as THREE from 'three';
import type { NetworkTransform, SnowballSyncPayload } from '@/features/network/types';

// RemotePlayerRenderer가 매 프레임 갱신하는 보간 transform의 공유 레지스트리.
// RemoteSnowballRenderer가 읽어서 눈덩이를 플레이어 기준으로 위치시킨다.
export const remoteInterpolatedPositions = new Map<string, THREE.Vector3>();
export const remoteInterpolatedRotations = new Map<string, THREE.Quaternion>();
export const remoteInterpolatedSnowballPositions = new Map<string, THREE.Vector3>();
export const remoteNetworkTransforms = new Map<string, NetworkTransform>();
export const remoteNetworkSnowballs = new Map<string, SnowballSyncPayload>();
