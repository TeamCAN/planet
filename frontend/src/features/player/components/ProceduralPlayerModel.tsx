import { CharacterEyes, CharacterHat } from './CharacterPresets';
import { queuePlayerHitParticles } from '../damage/playerHitParticleEvents';
import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { MeshStandardNodeMaterial } from 'three/webgpu';
import { StandardNodeMaterial } from '@/features/graphic/materials/StandardNodeMaterial';
import { WATER_DEPTH_EXCLUDED_LAYER } from '@/features/planet/renderLayers';
import { useProceduralPlayerAnimation } from '@/features/player/hooks/useProceduralPlayerAnimation';
import { usePlayerHitStore, PLAYER_HIT_DURATION_MS, PLAYER_HIT_FLASH_MS } from '../damage/usePlayerHitStore';
import { DEFAULT_PLAYER_COLOR } from '@/features/player/playerColor';
import { appearanceScale, DEFAULT_APPEARANCE, normalizeAppearance, type CharacterAppearance } from '../customization';
import { BlinkMaterialState, createInvulnerabilityBlinkShader } from '@/features/graphic/shader/tsl/invulnerabilityBlinkShader';
import type { RemoteAvatarVisualState } from '../remoteAvatarCulling';
import { getEnemyBodyGeometry, getEnemyFaceGeometry } from '@/features/enemy/enemyVisualGeometry';
import { attribute } from 'three/tsl';

type ProceduralPlayerModelProps = {
  appearance?: CharacterAppearance;
  hitPlayerId?: string;
  rootRef: RefObject<THREE.Group | null>;
  primaryMaterialRef?: RefObject<MeshStandardNodeMaterial | null>;
  weaponAnchorRef?: RefObject<THREE.Group | null>;
  motionSpeedRef: RefObject<number>;
  jumpMotionRef?: RefObject<{ readonly isGrounded: boolean; verticalVelocity: number } | null>;
  bodyColor?: THREE.ColorRepresentation;
  isDead?: boolean;
  animationKey?: string | number;
  sampleGround?: boolean;
  visualLod?: boolean;
  isInvulnerable?: boolean;
  castShadow?: boolean;
  /** Skip per-frame blink state updates for models that never become invulnerable. */
  sharedShaders?: boolean;
  visualStateRef?: RefObject<RemoteAvatarVisualState>;
  compactEnemy?: boolean;
};

type BlinkShader = ReturnType<typeof createInvulnerabilityBlinkShader>;
// Color is a material uniform: new enemy/player colors reuse the prepared graph.
const sharedBlinkShader: BlinkShader = createInvulnerabilityBlinkShader({
  baseColor: '#ffffff', materialState: true, useMaterialColor: true,
});

const EYE_COLOR = '#202a44';
const EYE_HIGHLIGHT_COLOR = '#f8fbfc';
const enemyEyeEmission = attribute('enemyEyeEmission', 'vec3');
const BODY_SIZE = 1.4;
const BODY_HALF_HEIGHT = BODY_SIZE / 2;
const COLLIDER_BOTTOM = -1;
// Upper-right edge of the body (the model faces +z, so its right side is -x).
const WEAPON_ANCHOR_POSITION: [number, number, number] = [-0.82, 0.5, 0.2];

export const PLAYER_NAME_TAG_HEIGHT = 1.8;

export function ProceduralPlayerModel({
  appearance = DEFAULT_APPEARANCE,
  rootRef,
  hitPlayerId,
  primaryMaterialRef,
  weaponAnchorRef,
  motionSpeedRef,
  jumpMotionRef,
  bodyColor = DEFAULT_PLAYER_COLOR,
  isDead = false,
  animationKey = 0,
  sampleGround = true,
  visualLod = false,
  isInvulnerable = false,
  castShadow = true,
  sharedShaders = false,
  visualStateRef,
  compactEnemy = false,
}: ProceduralPlayerModelProps) {
  const look = normalizeAppearance(appearance);
  const hitRef = useRef<THREE.Group>(null);
  const emittedHit = useRef<unknown>(null);
  const hitPosition = useMemo(() => new THREE.Vector3(), []);
  const hitDirection = useMemo(() => new THREE.Vector3(), []);
  const inverseRotation = useMemo(() => new THREE.Quaternion(), []);
  const slimeRef = useRef<THREE.Group>(null);
  const faceRef = useRef<THREE.Group>(null);
  const bodyBlinkShader = sharedBlinkShader;
  const eyeBlinkShader = sharedBlinkShader;
  const highlightBlinkShader = sharedBlinkShader;

  // Each material refers to this model's state, while all models reuse color graphs.
  const blinkState = useMemo(() => new BlinkMaterialState(), []);
  useFrame(({ clock }) => {
    if (visualStateRef && !visualStateRef.current.visible) return;
    if (!sharedShaders) blinkState.update(clock.elapsedTime, isInvulnerable);
    const hit = hitPlayerId ? usePlayerHitStore.getState().hits[hitPlayerId] : undefined;
    const age = hit ? Math.max(0, performance.now() - hit.createdAt) : PLAYER_HIT_DURATION_MS;
    const active = !isDead && age < PLAYER_HIT_DURATION_MS;
    if (active && hit && emittedHit.current !== hit && rootRef.current) {
      emittedHit.current = hit;
      rootRef.current.getWorldPosition(hitPosition);
      queuePlayerHitParticles(hitPosition, hit.direction, bodyColor, hit.strength);
    }
    blinkState.setHitFlash(active && hit ? Math.max(0, 1 - age / PLAYER_HIT_FLASH_MS) * hit.strength : 0);
    const group = hitRef.current;
    if (!group) return;
    group.rotation.set(0, 0, 0);
    group.scale.set(1, 1, 1);
    if (active && hit?.direction) {
      const pulse = Math.sin(Math.PI * age / PLAYER_HIT_DURATION_MS) * hit.strength;
      group.scale.set(1 + pulse * 0.035, 1 - pulse * 0.04, 1 + pulse * 0.035);
      if (hit.direction && rootRef.current) {
        rootRef.current.getWorldQuaternion(inverseRotation).invert();
        hitDirection.copy(hit.direction).applyQuaternion(inverseRotation);
        group.rotation.x = -hitDirection.z * pulse * 0.07;
        group.rotation.z = hitDirection.x * pulse * 0.07;
      }
    }
  });

  useProceduralPlayerAnimation({
    rootRef,
    slimeRef,
    faceRef,
    motionSpeedRef,
    jumpMotionRef,
    isDead,
    resetKey: animationKey,
    bodyHalfHeight: BODY_HALF_HEIGHT,
    colliderBottom: COLLIDER_BOTTOM,
    sampleGround,
    visualLod,
    visualStateRef,
  });

  useLayoutEffect(() => {
    rootRef.current?.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) {
        object.layers.set(WATER_DEPTH_EXCLUDED_LAYER);
      }
    });
  }, [rootRef, look.hat, look.eyes]);

  return (
    <group ref={rootRef}>
      <group ref={slimeRef} position={[0, COLLIDER_BOTTOM + BODY_HALF_HEIGHT, 0]}>
        <group scale={appearanceScale(look.height)} position={[0, BODY_HALF_HEIGHT * (look.height - 1), 0]}>
          <group ref={hitRef} name="player-hit-reaction">
            {compactEnemy ? <mesh geometry={getEnemyBodyGeometry()} castShadow={castShadow} userData={{ remoteAvatarShadow: castShadow }} receiveShadow>
              <StandardNodeMaterial color={bodyColor} userData={{ blink: blinkState }} ref={primaryMaterialRef}
                colorNode={bodyBlinkShader.colorNode} emissiveNode={bodyBlinkShader.hitEmissiveNode} emissiveIntensity={1} roughness={0.78} />
            </mesh> : <RoundedBox
              args={[BODY_SIZE, BODY_SIZE, BODY_SIZE]}
              radius={0.09}
              smoothness={2}
              castShadow={castShadow}
              userData={{ remoteAvatarShadow: castShadow }}
              receiveShadow
            >
              <StandardNodeMaterial
                color={bodyColor}
                userData={{ blink: blinkState }}
                ref={primaryMaterialRef}
                colorNode={bodyBlinkShader.colorNode}
                emissiveNode={bodyBlinkShader.hitEmissiveNode}
                emissiveIntensity={1}
                roughness={0.78}
              />
            </RoundedBox>}
            <group ref={faceRef} position={[0, 0, BODY_HALF_HEIGHT + 0.006]} userData={{ remoteAvatarDetail: true }}>
              {compactEnemy && look.eyes === 'classic' ? <mesh geometry={getEnemyFaceGeometry()}>
                <StandardNodeMaterial color="white" vertexColors emissiveNode={enemyEyeEmission} roughness={0.72} />
              </mesh> : <CharacterEyes preset={look.eyes}
                material={<StandardNodeMaterial color={EYE_COLOR} userData={{ blink: blinkState }} colorNode={eyeBlinkShader.colorNode} roughness={0.72} />}
                highlight={<StandardNodeMaterial color={EYE_HIGHLIGHT_COLOR} userData={{ blink: blinkState }} colorNode={highlightBlinkShader.colorNode} emissive={EYE_HIGHLIGHT_COLOR} emissiveIntensity={0.08} roughness={0.72} />}
              />}
            </group>
            <group position={[0, BODY_HALF_HEIGHT, 0]} userData={{ remoteAvatarDetail: true }}><CharacterHat preset={look.hat} /></group>
          </group>
          <group ref={weaponAnchorRef} position={WEAPON_ANCHOR_POSITION} />
        </group>
      </group>
    </group>
  );
}
