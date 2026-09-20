import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { MeshStandardNodeMaterial } from 'three/webgpu';
import { StandardNodeMaterial } from '@/features/graphic/materials/StandardNodeMaterial';
import { WATER_DEPTH_EXCLUDED_LAYER } from '@/features/planet/renderLayers';
import { useProceduralPlayerAnimation } from '@/features/player/hooks/useProceduralPlayerAnimation';
import { DEFAULT_PLAYER_COLOR } from '@/features/player/playerColor';
import { createInvulnerabilityBlinkShader } from '@/features/graphic/shader/tsl/invulnerabilityBlinkShader';

type ProceduralPlayerModelProps = {
  rootRef: RefObject<THREE.Group | null>;
  primaryMaterialRef?: RefObject<MeshStandardNodeMaterial | null>;
  motionSpeedRef: RefObject<number>;
  jumpMotionRef?: RefObject<{ readonly isGrounded: boolean; verticalVelocity: number } | null>;
  bodyColor?: THREE.ColorRepresentation;
  isDead?: boolean;
  sampleGround?: boolean;
  isInvulnerable?: boolean;
};

const EYE_COLOR = '#202a44';
const EYE_HIGHLIGHT_COLOR = '#f8fbfc';
const BODY_SIZE = 1.4;
const BODY_HALF_HEIGHT = BODY_SIZE / 2;
const COLLIDER_BOTTOM = -1;

export const PLAYER_NAME_TAG_HEIGHT = 1.8;

export function ProceduralPlayerModel({
  rootRef,
  primaryMaterialRef,
  motionSpeedRef,
  jumpMotionRef,
  bodyColor = DEFAULT_PLAYER_COLOR,
  isDead = false,
  sampleGround = true,
  isInvulnerable = false,
}: ProceduralPlayerModelProps) {
  const slimeRef = useRef<THREE.Group>(null);
  const faceRef = useRef<THREE.Group>(null);
  const bodyBlinkShader = useMemo(
    () => createInvulnerabilityBlinkShader({ baseColor: bodyColor }),
    [bodyColor],
  );
  const eyeBlinkShader = useMemo(
    () => createInvulnerabilityBlinkShader({ baseColor: EYE_COLOR }),
    [],
  );
  const highlightBlinkShader = useMemo(
    () => createInvulnerabilityBlinkShader({ baseColor: EYE_HIGHLIGHT_COLOR }),
    [],
  );

  useFrame(({ clock }) => {
    const enabled = isInvulnerable ? 1 : 0;
    for (const shader of [bodyBlinkShader, eyeBlinkShader, highlightBlinkShader]) {
      shader.uniforms.time.value = clock.elapsedTime;
      shader.uniforms.enabled.value = enabled;
    }
  });

  useProceduralPlayerAnimation({
    rootRef,
    slimeRef,
    faceRef,
    motionSpeedRef,
    jumpMotionRef,
    isDead,
    bodyHalfHeight: BODY_HALF_HEIGHT,
    colliderBottom: COLLIDER_BOTTOM,
    sampleGround,
  });

  useLayoutEffect(() => {
    rootRef.current?.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) {
        object.layers.set(WATER_DEPTH_EXCLUDED_LAYER);
      }
    });
  }, [rootRef]);

  return (
    <group ref={rootRef}>
      <group ref={slimeRef} position={[0, COLLIDER_BOTTOM + BODY_HALF_HEIGHT, 0]}>
        <RoundedBox
          args={[BODY_SIZE, BODY_SIZE, BODY_SIZE]}
          radius={0.09}
          smoothness={2}
          castShadow
          receiveShadow
        >
          <StandardNodeMaterial
            ref={primaryMaterialRef}
            colorNode={bodyBlinkShader.colorNode}
            emissive={bodyColor}
            emissiveIntensity={0}
            roughness={0.78}
            opacityNode={bodyBlinkShader.opacityNode}
            transparent
            depthWrite
          />
        </RoundedBox>

        <group ref={faceRef} position={[0, 0, BODY_HALF_HEIGHT + 0.006]}>
          <mesh position={[-0.28, 0.14, 0]}>
            <boxGeometry args={[0.18, 0.27, 0.026]} />
            <StandardNodeMaterial
              colorNode={eyeBlinkShader.colorNode}
              roughness={0.72}
              opacityNode={eyeBlinkShader.opacityNode}
              transparent
              depthWrite
            />
          </mesh>
          <mesh position={[0.28, 0.14, 0]}>
            <boxGeometry args={[0.18, 0.27, 0.026]} />
            <StandardNodeMaterial
              colorNode={eyeBlinkShader.colorNode}
              roughness={0.72}
              opacityNode={eyeBlinkShader.opacityNode}
              transparent
              depthWrite
            />
          </mesh>

          <mesh position={[-0.24, 0.21, 0.017]}>
            <boxGeometry args={[0.055, 0.065, 0.012]} />
            <StandardNodeMaterial
              colorNode={highlightBlinkShader.colorNode}
              emissive={EYE_HIGHLIGHT_COLOR}
              emissiveIntensity={0.08}
              opacityNode={highlightBlinkShader.opacityNode}
              transparent
              depthWrite
            />
          </mesh>
          <mesh position={[0.32, 0.21, 0.017]}>
            <boxGeometry args={[0.055, 0.065, 0.012]} />
            <StandardNodeMaterial
              colorNode={highlightBlinkShader.colorNode}
              emissive={EYE_HIGHLIGHT_COLOR}
              emissiveIntensity={0.08}
              opacityNode={highlightBlinkShader.opacityNode}
              transparent
              depthWrite
            />
          </mesh>
        </group>
      </group>
    </group>
  );
}
