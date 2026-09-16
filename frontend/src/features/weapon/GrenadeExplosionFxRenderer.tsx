import { useFrame } from "@react-three/fiber";
import { useGrenadeFxStore } from "@/features/weapon/stores/useGrenadeFxStore";

export function GrenadeExplosionFxRenderer() {
  const explosions = useGrenadeFxStore((state) => state.explosions);
  const renderedAt = useGrenadeFxStore((state) => state.renderedAt);

  useFrame(() => {
    useGrenadeFxStore.getState().drainExpired(performance.now());
  });

  return (
    <>
      {explosions.map((explosion) => {
        const age = Math.max(0, renderedAt - explosion.receivedAt);
        const t = Math.min(age / 650, 1);
        const scale = 0.6 + t * 6.5;
        return (
          <group key={explosion.id} position={[explosion.position.x, explosion.position.y, explosion.position.z]}>
            <mesh scale={scale}>
              <sphereGeometry args={[1, 24, 16]} />
              <meshBasicMaterial color="#ff9b35" transparent opacity={(1 - t) * 0.32} depthWrite={false} />
            </mesh>
            <pointLight color="#ff9b35" intensity={(1 - t) * 18} distance={16} />
          </group>
        );
      })}
    </>
  );
}
