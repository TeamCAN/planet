import { useRef } from 'react';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { useFrame } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import { useRapier } from '@react-three/rapier';
import { Ray } from '@dimforge/rapier3d-compat';
import type { World as RapierWorld } from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { CharacterRef } from '@/core/traits/CharacterRef';
import { SnowballRef } from '@/core/traits/SnowballRef';
import { planetSettings, COLLISION_GROUPS } from '@/global/constants';
import { ITEM_SPAWN, ITEM_TYPES, ITEM_PICKUP_RADIUS, ITEM_EFFECTS } from '../constants';
import { calculateSnowballScoreValue } from '@/features/snowball/score';
import { useSnowballStore } from '@/features/snowball/stores/useSnowballStore';
import { useItemEffectStore } from '../stores/useItemEffectStore';
import { useItemSpawnStore } from '../stores/useItemSpawnStore';
import { ItemRenderer } from './ItemRenderer';
import type { SpawnedItem } from '../types';

const _up = new THREE.Vector3();
const _arbitrary = new THREE.Vector3();
const _tangent1 = new THREE.Vector3();
const _tangent2 = new THREE.Vector3();
const _tangentDir = new THREE.Vector3();
const _newDir = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _hitPos = new THREE.Vector3();
const _playerPos = new THREE.Vector3();
const _snowballPos = new THREE.Vector3();
const _itemPos = new THREE.Vector3();

// Computes a random spawn point on the planet's surface within a ring around the player,
// raycasting down onto the ground to place the item at the correct height with its surface normal.
function generateSpawnPosition(
  playerPos: THREE.Vector3,
  rapierWorld: RapierWorld,
): { position: [number, number, number]; up: [number, number, number] } {
  const dist = ITEM_SPAWN.minRadius + Math.random() * (ITEM_SPAWN.maxRadius - ITEM_SPAWN.minRadius);
  const angle = dist / planetSettings.radius;
  const azimuth = Math.random() * Math.PI * 2;

  _up.copy(playerPos).normalize();
  _arbitrary.set(Math.abs(_up.y) < 0.9 ? 0 : 1, Math.abs(_up.y) < 0.9 ? 1 : 0, 0);
  _tangent1.crossVectors(_up, _arbitrary).normalize();
  _tangent2.crossVectors(_up, _tangent1).normalize();

  _tangentDir
    .copy(_tangent1).multiplyScalar(Math.cos(azimuth))
    .addScaledVector(_tangent2, Math.sin(azimuth));

  _newDir
    .copy(_up).multiplyScalar(Math.cos(angle))
    .addScaledVector(_tangentDir, Math.sin(angle));

  _rayOrigin.copy(_newDir).multiplyScalar(planetSettings.radius + 15);
  _rayDir.copy(_newDir).negate();

  const ray = new Ray(_rayOrigin, _rayDir);
  const hit = rapierWorld.castRay(ray, 30, true, undefined, COLLISION_GROUPS.GROUND_RAY_FILTER);

  if (hit) {
    _hitPos.copy(_rayOrigin).addScaledVector(_rayDir, hit.timeOfImpact);
    _hitPos.addScaledVector(_newDir, ITEM_SPAWN.floatHeight);
    return {
      position: [_hitPos.x, _hitPos.y, _hitPos.z],
      up: [_newDir.x, _newDir.y, _newDir.z],
    };
  }

  _hitPos.copy(_newDir).multiplyScalar(planetSettings.radius + ITEM_SPAWN.floatHeight);
  return {
    position: [_hitPos.x, _hitPos.y, _hitPos.z],
    up: [_newDir.x, _newDir.y, _newDir.z],
  };
}

// Builds a new SpawnedItem with a random type and a generated spawn position/orientation.
function createItem(id: string, playerPos: THREE.Vector3, rapierWorld: RapierWorld): SpawnedItem {
  const type = ITEM_TYPES[Math.floor(Math.random() * ITEM_TYPES.length)];
  const { position, up } = generateSpawnPosition(playerPos, rapierWorld);
  return { id, type, position, up, active: true, respawnAt: null };
}

// Local-only item sandbox used by test scenes. Networked Ember gameplay renders and
// picks up server-authoritative drops through EnemyDropItemBridge instead.
export function LocalTestItemSpawner() {
  const kootaWorld = useWorld();
  const { world: rapierWorld } = useRapier();
  const spawnedRef = useRef(false);
  const hasSnowballRef = useRef(false);

  const items = useItemSpawnStore(s => s.items);

  useFrame((_, delta) => {
    // This fixture is only for the offline snow test scene.
    if (useNetworkStore.getState().roomId) return;
    useItemEffectStore.getState().tick(delta);

    const { setItems, pickUpItem, respawnItem } = useItemSpawnStore.getState();

    // 플레이어 위치 갱신
    let playerFound = false;
    kootaWorld.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
      _playerPos.set(ctrl.position.x, ctrl.position.y, ctrl.position.z);
      playerFound = true;
    });
    if (!playerFound || _playerPos.lengthSq() < 0.001) return;

    // 눈덩이 위치 갱신
    hasSnowballRef.current = false;
    kootaWorld.query(SnowballRef).updateEach(([snowball]) => {
      _snowballPos.copy(snowball.targetPosition);
      hasSnowballRef.current = true;
    });

    // 최초 스폰
    if (!spawnedRef.current) {
      const initialItems: SpawnedItem[] = Array.from({ length: ITEM_SPAWN.count }, (_, i) =>
        createItem(`item-${i}`, _playerPos, rapierWorld)
      );
      setItems(initialItems);
      spawnedRef.current = true;
      return;
    }

    // 거리 기반 픽업 — 플레이어 또는 눈덩이가 닿으면 적용
    const currentItems = useItemSpawnStore.getState().items;
    currentItems.forEach(item => {
      if (!item.active) return;

      _itemPos.set(item.position[0], item.position[1], item.position[2]);

      const distPlayer = _playerPos.distanceTo(_itemPos);
      const distSnowball = hasSnowballRef.current ? _snowballPos.distanceTo(_itemPos) : Infinity;

      if (Math.min(distPlayer, distSnowball) < ITEM_PICKUP_RADIUS) {
        useItemEffectStore.getState().applyEffect(item.type);

        if (item.type === 'SNOWBALL_GROW') {
          kootaWorld.query(SnowballRef).updateEach(([snowball]) => {
            snowball.setScore(calculateSnowballScoreValue(snowball.radius + ITEM_EFFECTS.SNOWBALL_GROW));
            useSnowballStore.getState().setScore(snowball.score);
          });
        }

        pickUpItem(item.id);
      }
    });

    // 리스폰 체크
    const now = Date.now() / 1000;
    currentItems.forEach(item => {
      if (
        !item.active &&
        item.respawnable !== false &&
        item.respawnAt !== null &&
        now - item.respawnAt >= ITEM_SPAWN.respawnDelay
      ) {
        const { position, up } = generateSpawnPosition(_playerPos, rapierWorld);
        respawnItem(item.id, position, up);
      }
    });
  });

  // Render only currently active (not picked-up) items.
  return (
    <>
      {items.filter(item => item.active).map(item => (
        <ItemRenderer key={item.id} item={item} />
      ))}
    </>
  );
}
