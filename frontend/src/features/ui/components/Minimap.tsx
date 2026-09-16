import { useEffect, useRef } from 'react';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import { useObstacleStore } from '@/features/ui/stores/useObstacleStore';
import { useCameraStore } from '@/features/camera/stores/useCameraStore';
import * as THREE from 'three';
import '@/features/ui/styles/minimap.css';

export type MapMode = 'flat' | 'spherical';

export interface MinimapProps {
  size?: number;
  scale?: number;
  mode?: MapMode;
}

const _up = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _surfaceQuat = new THREE.Quaternion();
const _yawQuat = new THREE.Quaternion();
const _combinedQuat = new THREE.Quaternion();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _rel = new THREE.Vector3();
const _tempUp = new THREE.Vector3();
const _yawEuler = new THREE.Euler();

// Canvas-based circular minimap showing the player at the center, nearby obstacles projected into
// the player's local (forward/right) coordinate frame, and a direction indicator.
export function Minimap({ size = 150, scale = 2, mode = 'flat' }: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animFrameRef = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const center = size / 2;

    const draw = () => {
      // React 리렌더링 없이 직접 상태 읽기
      const { position } = usePlayerStatsStore.getState();
      const { obstacles, visibleLayers } = useObstacleStore.getState();
      const { rotation } = useCameraStore.getState();
      const [px, py, pz] = position;

      // 플레이어 forward 방향 계산
      // updateCameraPosition.ts와 동일한 쿼터니언 로직 사용
      if (mode === 'spherical') {
        _up.set(px, py, pz).normalize();
      } else {
        _up.set(0, 1, 0);
      }

      // 표면 쿼터니언: world up → local up
      _surfaceQuat.setFromUnitVectors(_worldUp, _up);

      // Yaw 쿼터니언 (pitch 제외, 탑뷰이므로)
      _yawEuler.set(0, rotation.yaw, 0, 'YXZ');
      _yawQuat.setFromEuler(_yawEuler);

      // 결합 쿼터니언 (카메라 시스템과 동일)
      _combinedQuat.multiplyQuaternions(_surfaceQuat, _yawQuat);

      // 카메라가 +Z 오프셋에 있으므로 플레이어 forward = -Z 방향
      _forward.set(0, 0, -1).applyQuaternion(_combinedQuat);
      _right.set(1, 0, 0).applyQuaternion(_combinedQuat);

      // tangent plane에 투영 (up 성분 제거)
      _tempUp.copy(_up).multiplyScalar(_forward.dot(_up));
      _forward.sub(_tempUp).normalize();
      _tempUp.copy(_up).multiplyScalar(_right.dot(_up));
      _right.sub(_tempUp).normalize();

      // ========== 그리기 시작 ==========
      ctx.clearRect(0, 0, size, size);

      // 원형 클리핑 + 배경
      ctx.save();
      ctx.beginPath();
      ctx.arc(center, center, center, 0, Math.PI * 2);
      ctx.clip();

      ctx.fillStyle = 'rgba(20, 20, 30, 0.8)';
      ctx.fill();

      // 원형 그리드
      ctx.strokeStyle = 'rgba(100, 100, 120, 0.3)';
      ctx.lineWidth = 1;
      for (let r = 20; r < center; r += 20) {
        ctx.beginPath();
        ctx.arc(center, center, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 장애물 표시 (레이어 필터링 적용)
      ctx.fillStyle = 'rgba(200, 50, 50, 0.7)';
      for (let i = 0; i < obstacles.length; i++) {
        const obs = obstacles[i];

        // visibleLayers에 포함된 레이어만 표시
        if (!visibleLayers.has(obs.layer)) continue;

        const [ox, oy, oz] = obs.position;

        // 플레이어 기준 상대 위치
        _rel.set(ox - px, oy - py, oz - pz);

        // 플레이어 로컬 좌표계로 투영
        const localRight = _rel.dot(_right);
        const localForward = _rel.dot(_forward);

        // 미니맵 좌표 (forward = 12시 방향 = 화면 위쪽)
        const mx = center + localRight * scale;
        const my = center - localForward * scale;

        // 원 밖이면 스킵
        const dist = Math.sqrt((mx - center) ** 2 + (my - center) ** 2);
        if (dist > center - 2) continue;

        const w = Math.max(obs.size[0] * scale, 3);
        const h = Math.max(obs.size[2] * scale, 3);
        ctx.fillRect(mx - w / 2, my - h / 2, w, h);
      }

      ctx.restore();

      // 플레이어 (항상 중앙)
      ctx.fillStyle = '#00ff88';
      ctx.beginPath();
      ctx.arc(center, center, 4, 0, Math.PI * 2);
      ctx.fill();

      // 방향 삼각형 (항상 12시 방향)
      ctx.beginPath();
      ctx.moveTo(center, center - 10);
      ctx.lineTo(center - 5, center - 2);
      ctx.lineTo(center + 5, center - 2);
      ctx.closePath();
      ctx.fill();

      // 원형 테두리
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(center, center, center - 1, 0, Math.PI * 2);
      ctx.stroke();

      animFrameRef.current = requestAnimationFrame(draw);
    };

    animFrameRef.current = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(animFrameRef.current);
    };
  }, [size, scale, mode]);

  return (
    <div className="minimap-container">
      <div className="minimap-title">Map</div>
      <canvas
        ref={canvasRef}
        width={size}
        height={size}
        className="minimap-canvas"
        style={{ borderRadius: '50%' }}
      />
    </div>
  );
}
