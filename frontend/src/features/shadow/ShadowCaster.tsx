import { useRef } from "react"
import * as THREE from "three"
import { useFrame } from "@react-three/fiber"
import { renderSettings } from "@/global/constants"

// Directional light that follows a target object (e.g. the player) so shadows
// stay cast onto/around it regardless of where it moves in the scene.
export function ShadowCaster({ targetRef }: { targetRef: React.MutableRefObject<any> }) {
  const lightRef = useRef<THREE.DirectionalLight>(null!);
  const lightTarget = useRef(new THREE.Object3D());

  // Each frame, reposition the light (offset above/behind the target) and its
  // target object to follow the tracked object's current position.
  useFrame(() => {
    if (!targetRef.current || !lightRef.current) return;

    // Support both physics-body refs (with a translation() getter) and plain Object3D refs.
    const pos = targetRef.current.translation
                ? targetRef.current.translation()
                : targetRef.current.position;

    lightRef.current.position.set(pos.x + 10, pos.y + 50, pos.z + 20);

    lightTarget.current.position.set(pos.x, pos.y, pos.z);
    lightRef.current.target = lightTarget.current;

    lightTarget.current.updateMatrixWorld();
  });

  return (
    <>
      <primitive object={lightTarget.current} />
      <directionalLight
        ref={lightRef}
        castShadow
        shadow-mapSize={renderSettings.shadowMapSize}
        shadow-radius={renderSettings.shadowRadius}
        shadow-blurSamples={renderSettings.shadowBlurSamples}
        shadow-camera-left={-renderSettings.shadowCastingRange}
        shadow-camera-right={renderSettings.shadowCastingRange}
        shadow-camera-top={renderSettings.shadowCastingRange}
        shadow-camera-bottom={-renderSettings.shadowCastingRange}
        shadow-camera-far={renderSettings.shadowCameraFar}
        intensity={3}
      />
    </>
  );
}