import { useRef } from "react"
import * as THREE from "three"
import { useFrame } from "@react-three/fiber"
import { renderSettings } from "@/global/constants"

export function ShadowCaster({ targetRef }: { targetRef: React.MutableRefObject<any> }) {
  const lightRef = useRef<THREE.DirectionalLight>(null!);
  const lightTarget = useRef(new THREE.Object3D());

  // useFrame(() => {
  //   if (!targetRef.current || !lightRef.current) return;

  //   const pos = targetRef.current.translation 
  //               ? targetRef.current.translation() 
  //               : targetRef.current.position;

  //   lightRef.current.position.set(pos.x + 10, pos.y + 20, pos.z + 20);

  //   lightTarget.current.position.set(pos.x, pos.y, pos.z);
  //   lightRef.current.target = lightTarget.current;
    
  //   lightTarget.current.updateMatrixWorld();
  // });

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