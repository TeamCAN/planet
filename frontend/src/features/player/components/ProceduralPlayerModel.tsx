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
  weaponAnchorRef?: RefObject<THREE.Group | null>;
  motionSpeedRef: RefObject<number>;
  jumpMotionRef?: RefObject<{ readonly isGrounded: boolean; verticalVelocity: number } | null>;
  bodyColor?: THREE.ColorRepresentation;
  isDead?: boolean;
  sampleGround?: boolean;
  visualLod?: boolean;
  isInvulnerable?: boolean;
  castShadow?: boolean;
  /**
   * Reuse one shader graph per color instead of building new ones. WebGPU keys compiled shaders by
   * node identity, so per-instance graphs recompile every material on each mount. Shared graphs
   * cannot blink per instance, so only models that never use isInvulnerable may opt in.
   */
  sharedShaders?: boolean;
};

type BlinkShader = ReturnType<typeof createInvulnerabilityBlinkShader>;
const sharedBlinkShaders = new Map<string, BlinkShader>();

function getSharedBlinkShader(baseColor: THREE.ColorRepresentation): BlinkShader {
  const key = new THREE.Color(baseColor).getHexString();
  let shader = sharedBlinkShaders.get(key);
  if (!shader) {
    shader = createInvulnerabilityBlinkShader({ baseColor });
    sharedBlinkShaders.set(key, shader);
  }
  return shader;
}

function useBlinkShader(baseColor: THREE.ColorRepresentation, shared: boolean): BlinkShader {
  return useMemo(
    () => shared ? getSharedBlinkShader(baseColor) : createInvulnerabilityBlinkShader({ baseColor }),
    [baseColor, shared],
  );
}

const EYE_COLOR = '#202a44';
const EYE_HIGHLIGHT_COLOR = '#f8fbfc';
const BODY_SIZE = 1.4;
const BODY_HALF_HEIGHT = BODY_SIZE / 2;
const COLLIDER_BOTTOM = -1;
// Upper-right edge of the body (the model faces +z, so its right side is -x).
const WEAPON_ANCHOR_POSITION: [number, number, number] = [-0.82, 0.5, 0.2];

export const PLAYER_NAME_TAG_HEIGHT = 1.8;

export function ProceduralPlayerModel({
  rootRef,
  primaryMaterialRef,
  weaponAnchorRef,
  motionSpeedRef,
  jumpMotionRef,
  bodyColor = DEFAULT_PLAYER_COLOR,
  isDead = false,
  sampleGround = true,
  visualLod = false,
  isInvulnerable = false,
  castShadow = true,
  sharedShaders = false,
}: ProceduralPlayerModelProps) {
  const slimeRef = useRef<THREE.Group>(null);
  const faceRef = useRef<THREE.Group>(null);
  const bodyBlinkShader = useBlinkShader(bodyColor, sharedShaders);
  const eyeBlinkShader = useBlinkShader(EYE_COLOR, sharedShaders);
  const highlightBlinkShader = useBlinkShader(EYE_HIGHLIGHT_COLOR, sharedShaders);

  useFrame(({ clock }) => {
    // Shared graphs keep their uniforms at rest; writing them here would make every sharer blink.
    if (sharedShaders) return;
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
    visualLod,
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
          castShadow={castShadow}
          receiveShadow
        >
          <StandardNodeMaterial
            ref={primaryMaterialRef}
            colorNode={bodyBlinkShader.colorNode}
            emissive={bodyColor}
            emissiveIntensity={0}
            roughness={0.78}
          />
        </RoundedBox>

        <group ref={weaponAnchorRef} position={WEAPON_ANCHOR_POSITION} />

        <group ref={faceRef} position={[0, 0, BODY_HALF_HEIGHT + 0.006]}>
          <mesh position={[-0.28, 0.14, 0]}>
            <boxGeometry args={[0.18, 0.27, 0.026]} />
            <StandardNodeMaterial
              colorNode={eyeBlinkShader.colorNode}
              roughness={0.72}
            />
          </mesh>
          <mesh position={[0.28, 0.14, 0]}>
            <boxGeometry args={[0.18, 0.27, 0.026]} />
            <StandardNodeMaterial
              colorNode={eyeBlinkShader.colorNode}
              roughness={0.72}
            />
          </mesh>

          <mesh position={[-0.24, 0.21, 0.017]}>
            <boxGeometry args={[0.055, 0.065, 0.012]} />
            <StandardNodeMaterial
              colorNode={highlightBlinkShader.colorNode}
              emissive={EYE_HIGHLIGHT_COLOR}
              emissiveIntensity={0.08}
            />
          </mesh>
          <mesh position={[0.32, 0.21, 0.017]}>
            <boxGeometry args={[0.055, 0.065, 0.012]} />
            <StandardNodeMaterial
              colorNode={highlightBlinkShader.colorNode}
              emissive={EYE_HIGHLIGHT_COLOR}
              emissiveIntensity={0.08}
            />
          </mesh>
        </group>
      </group>
    </group>
  );
}
