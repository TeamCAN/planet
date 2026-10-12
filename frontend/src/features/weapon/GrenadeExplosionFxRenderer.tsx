import { useLayoutEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { GRENADE_EXPLOSION_FX_MS, useGrenadeFxStore } from "@/features/weapon/stores/useGrenadeFxStore";

const CAPACITY = 8;
const FLASH_COLOR = "#ff9b35";
// 가산 혼합이라 밝은 낮 지형 위에서도 보이도록 충분히 밝게 시작한다.
const FLASH_BRIGHTNESS = 0.85;

/**
 * 폭발마다 메시와 pointLight를 마운트하면 조명 수가 바뀌어 조명 받는 재질 전체가 다시 컴파일되고,
 * 그 순간 화면이 멈춘다. 인스턴스 풀과 항상 떠 있는 조명 하나만 갱신한다.
 */
export function GrenadeExplosionFxRenderer() {
  const flashes = useRef<THREE.InstancedMesh>(null);
  const light = useRef<THREE.PointLight>(null);
  const scratch = useRef({ dummy: new THREE.Object3D(), color: new THREE.Color() });

  // 인스턴스 색상 버퍼를 첫 렌더 전에 만들어 둔다. 첫 폭발 때 만들면 셰이더가 색상 없이 컴파일된 뒤라 반영되지 않을 수 있다.
  useLayoutEffect(() => {
    const mesh = flashes.current;
    if (!mesh) return;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let index = 0; index < CAPACITY; index++) mesh.setColorAt(index, scratch.current.color.set("#000000"));
    if (mesh.instanceColor) mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  }, []);

  useFrame(() => {
    if (!flashes.current || !light.current) return;
    const now = performance.now();
    useGrenadeFxStore.getState().drainExpired(now);
    const { explosions } = useGrenadeFxStore.getState();
    const { dummy, color } = scratch.current;
    const visible = explosions.slice(-CAPACITY);
    visible.forEach((explosion, index) => {
      const t = Math.min(Math.max(0, now - explosion.receivedAt) / GRENADE_EXPLOSION_FX_MS, 1);
      dummy.position.set(explosion.position.x, explosion.position.y, explosion.position.z);
      dummy.scale.setScalar((0.6 + t * 6.5) * explosion.scale);
      dummy.updateMatrix();
      flashes.current!.setMatrixAt(index, dummy.matrix);
      flashes.current!.setColorAt(index, color.set(FLASH_COLOR).multiplyScalar((1 - t) * FLASH_BRIGHTNESS));
    });
    flashes.current.count = visible.length;
    flashes.current.instanceMatrix.needsUpdate = true;
    if (flashes.current.instanceColor) flashes.current.instanceColor.needsUpdate = true;

    const latest = visible[visible.length - 1];
    if (latest) {
      light.current.position.set(latest.position.x, latest.position.y, latest.position.z);
      light.current.intensity = (1 - Math.min((now - latest.receivedAt) / GRENADE_EXPLOSION_FX_MS, 1)) * 18;
    } else {
      light.current.intensity = 0;
    }
  });

  return (
    <>
      <instancedMesh ref={flashes} args={[undefined, undefined, CAPACITY]} count={0} frustumCulled={false}>
        <sphereGeometry args={[1, 24, 16]} />
        <meshBasicMaterial transparent blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </instancedMesh>
      <pointLight ref={light} color={FLASH_COLOR} intensity={0} distance={16} />
    </>
  );
}
