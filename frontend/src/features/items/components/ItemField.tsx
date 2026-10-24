import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import type { World } from 'koota';
import * as THREE from 'three';
import { isCpuFrameProfilerActive, recordCpuSection } from '@/global/utils/cpuFrameProfiler';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { CharacterRef } from '@/core/traits/CharacterRef';
import { SnowballRef } from '@/core/traits/SnowballRef';
import { planetSettings } from '@/features/planet/constants';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { sound } from '@/features/audio/sound';
import { useSpawnStore } from '@/features/spawn/stores/useSpawnStore';
import {
  ITEM_FLOAT_AMPLITUDE,
  ITEM_FLOAT_SPEED,
  ITEM_PICKUP_CHECK_INTERVAL,
  ITEM_PICKUP_RADIUS,
  ITEM_SPIN_SPEED,
  ITEM_TYPES,
} from '../constants';
import { getItemSlots } from '../itemSlots';
import { useItemEffectStore } from '../stores/useItemEffectStore';
import { isSlotActive, useItemSpawnStore } from '../stores/useItemSpawnStore';
import { ItemTypeBatch, type ItemBatchReadyHandler } from './ItemTypeBatch';
import type { ItemSlot, ItemType } from '../types';

// 행성이 시야를 가리는지 판정할 때 쓰는 가림 구 반지름
const OCCLUDER_RADIUS = planetSettings.radius + planetSettings.seaLevel;

const _matrix = new THREE.Matrix4();
const _position = new THREE.Vector3();
const _quaternion = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);
const _playerPosition = new THREE.Vector3();
const _cameraDirection = new THREE.Vector3();
const _slotPosition = new THREE.Vector3();

interface SnowballProbe {
  position: THREE.Vector3;
  radius: number;
}

interface PickupContext {
  playerPosition: THREE.Vector3;
  // 몸과 눈덩이는 한 세트로 판정한다. 눈덩이가 여러 개여도 전부 본다.
  snowballs: SnowballProbe[];
}

interface PreparedSlot extends ItemSlot {
  // 아이템마다 다른 애니메이션 위상
  phase: number;
  // 수평선 컬링용 사전 계산값
  direction: THREE.Vector3;
  cosHorizon: number;
  sinHorizon: number;
}

function prepareSlot(slot: ItemSlot, index: number): PreparedSlot {
  const direction = new THREE.Vector3(...slot.position);
  const length = Math.max(direction.length(), 0.0001);
  direction.divideScalar(length);
  const sinHorizon = Math.min(1, OCCLUDER_RADIUS / length);

  return {
    ...slot,
    phase: (index * 2.399963) % (Math.PI * 2),
    direction,
    sinHorizon,
    cosHorizon: Math.sqrt(Math.max(0, 1 - sinHorizon * sinHorizon)),
  };
}

// 지형 워커가 배치를 넘겨줄 때까지 기다렸다가 슬롯을 확정한다.
function useBaseItemSlots(): ItemSlot[] {
  const [slots, setSlots] = useState<ItemSlot[]>(() => getItemSlots());

  useEffect(() => {
    if (slots.length > 0) return;

    const timer = window.setInterval(() => {
      const next = getItemSlots();
      if (next.length === 0) return;
      window.clearInterval(timer);
      setSlots(next);
    }, 500);

    return () => window.clearInterval(timer);
  }, [slots.length]);

  return slots;
}

/**
 * 행성 표면 아이템 필드.
 *
 * 슬롯 위치는 모든 클라이언트가 같은 절차 배치에서 계산하므로 네트워크로는 획득 사실만 오간다.
 * 렌더링은 타입별 인스턴스 배치 하나씩이고, 픽업 판정은 고정 주기로만 수행한다.
 */
export function ItemField({ active = true }: { active?: boolean }) {
  const world = useWorld();
  const camera = useThree(state => state.camera);
  const baseSlots = useBaseItemSlots();
  // Leva 디버그 패널로 띄운 아이템도 같은 파이프라인을 탄다.
  const debugSlots = useItemSpawnStore(state => state.debugSlots);
  const slots = useMemo(
    () => [...baseSlots, ...debugSlots].map(prepareSlot),
    [baseSlots, debugSlots],
  );

  const slotsByType = useMemo(() => {
    const grouped = new Map<ItemType, PreparedSlot[]>();
    for (const type of ITEM_TYPES) grouped.set(type, []);
    for (const slot of slots) grouped.get(slot.type)?.push(slot);
    return grouped;
  }, [slots]);

  const bodyRefs = useRef(new Map<ItemType, THREE.InstancedMesh | null>());
  const glowRefs = useRef(new Map<ItemType, THREE.InstancedMesh | null>());

  // 배치가 마운트된 뒤(=렌더 밖에서) 메시 핸들을 받아둔다.
  const handleBatchReady = useCallback<ItemBatchReadyHandler>((type, body, glow) => {
    bodyRefs.current.set(type, body);
    glowRefs.current.set(type, glow);
  }, []);
  const elapsedRef = useRef(0);
  const checkAccRef = useRef(0);
  const preparedSlotsRef = useRef<PreparedSlot[] | null>(null);

  // 씬을 떠날 때 획득 기록과 진행 중인 효과를 비운다.
  useEffect(() => () => {
    useItemSpawnStore.getState().reset();
    useItemEffectStore.getState().reset();
  }, []);

  useFrame((_, delta) => {
    const profiling = isCpuFrameProfilerActive();
    const startedAt = profiling ? performance.now() : 0;
    if (!active && (preparedSlotsRef.current === slots || !ITEM_TYPES.every((type) => bodyRefs.current.get(type) && glowRefs.current.get(type)))) return;
    if (active) useItemEffectStore.getState().tick(delta);
    if (slots.length === 0) {
      if (profiling) recordCpuSection('Item field', performance.now() - startedAt);
      return;
    }

    const landingPosition = active ? null : useSpawnStore.getState().landingPosition;
    if (!active && !landingPosition) {
      if (profiling) recordCpuSection('Item field', performance.now() - startedAt);
      return;
    }

    elapsedRef.current += delta;
    const elapsed = elapsedRef.current;
    const now = Date.now() / 1000;
    const { pickups } = useItemSpawnStore.getState();

    if (active) checkAccRef.current += delta;
    const shouldCheckPickup = active && checkAccRef.current >= ITEM_PICKUP_CHECK_INTERVAL;
    if (shouldCheckPickup) checkAccRef.current = 0;
    const pickupContext = shouldCheckPickup ? readPickupContext(world) : null;

    if (landingPosition) _cameraDirection.fromArray(landingPosition);
    else camera.getWorldPosition(_cameraDirection);
    const cameraLength = Math.max(_cameraDirection.length(), 0.0001);
    const cameraSin = Math.min(1, OCCLUDER_RADIUS / cameraLength);
    const cameraCos = Math.sqrt(Math.max(0, 1 - cameraSin * cameraSin));
    _cameraDirection.divideScalar(cameraLength);

    for (const type of ITEM_TYPES) {
      const typeSlots = slotsByType.get(type);
      const body = bodyRefs.current.get(type);
      const glow = glowRefs.current.get(type);
      if (!typeSlots?.length || !body || !glow) continue;

      let visibleCount = 0;

      for (const slot of typeSlots) {
        if (!isSlotActive(pickups, slot.id, now)) continue;
        if (pickupContext) tryPickup(slot, pickupContext, now);

        // 행성 반대편이면 그리지 않는다 (두 점의 수평선 각도 합 비교)
        const alignment = slot.direction.dot(_cameraDirection);
        if (alignment < slot.cosHorizon * cameraCos - slot.sinHorizon * cameraSin) continue;

        const float = Math.sin(elapsed * ITEM_FLOAT_SPEED + slot.phase) * ITEM_FLOAT_AMPLITUDE;
        _position
          .set(slot.position[0], slot.position[1], slot.position[2])
          .addScaledVector(slot.direction, float);

        // 본체는 표면 법선을 축으로 회전, 글로우는 항상 카메라를 향하는 빌보드
        _quaternion.setFromAxisAngle(slot.direction, elapsed * ITEM_SPIN_SPEED + slot.phase);
        body.setMatrixAt(visibleCount, _matrix.compose(_position, _quaternion, _scale));
        glow.setMatrixAt(visibleCount, _matrix.compose(_position, camera.quaternion, _scale));
        visibleCount += 1;
      }

      body.count = visibleCount;
      glow.count = visibleCount;
      if (visibleCount > 0) for (const mesh of [body, glow]) {
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, visibleCount * 16);
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
    if (!active) preparedSlotsRef.current = slots;
    if (profiling) recordCpuSection('Item field', performance.now() - startedAt);
  });

  return (
    <group name="item-field" visible={active}>
      {ITEM_TYPES.map(type => (
        <ItemTypeBatch
          key={type}
          type={type}
          capacity={Math.max(1, slotsByType.get(type)?.length ?? 0)}
          onReady={handleBatchReady}
        />
      ))}
    </group>
  );
}

const _pickupContext: PickupContext = {
  playerPosition: _playerPosition,
  snowballs: [],
};

// 픽업 판정에 필요한 로컬 플레이어/눈덩이 상태를 한 번만 모은다.
function readPickupContext(world: World): PickupContext | null {
  let hasPlayer = false;
  world.query(IsPlayer, CharacterRef).updateEach(([, controller]) => {
    _playerPosition.set(controller.position.x, controller.position.y, controller.position.z);
    hasPlayer = true;
  });
  if (!hasPlayer || _playerPosition.lengthSq() < 0.001) return null;

  _pickupContext.snowballs.length = 0;
  world.query(SnowballRef).updateEach(([snowball]) => {
    _pickupContext.snowballs.push({
      position: snowball.targetPosition,
      radius: snowball.radius,
    });
  });

  return _pickupContext;
}

function tryPickup(slot: PreparedSlot, context: PickupContext, now: number): void {
  _slotPosition.set(slot.position[0], slot.position[1], slot.position[2]);

  const bodyReachSq = ITEM_PICKUP_RADIUS * ITEM_PICKUP_RADIUS;
  let picked = context.playerPosition.distanceToSquared(_slotPosition) < bodyReachSq;

  if (!picked) {
    for (const snowball of context.snowballs) {
      // 눈덩이는 커질수록 표면이 멀어지므로 현재 반지름을 더해준다.
      const reach = ITEM_PICKUP_RADIUS + snowball.radius;
      if (snowball.position.distanceToSquared(_slotPosition) < reach * reach) {
        picked = true;
        break;
      }
    }
  }
  if (!picked) return;

  // 타입별 처리는 전부 applyEffect 안에 있다(SNOWBALL_GROW의 점수 보상 포함).
  useItemEffectStore.getState().applyEffect(slot.type);
  void sound.play('itemGet', { volume: 0.65 });

  // 디버그 아이템도 스폰 자체가 공유되므로(debugSlots.ts) 획득도 똑같이 알린다.
  const { playerId, syncItemPickup } = useNetworkStore.getState();
  useItemSpawnStore.getState().registerPickup(slot.id, now, playerId || null);
  syncItemPickup?.({ slotId: slot.id, pickedAt: now });
}
