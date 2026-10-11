import { useEffect, useRef } from 'react';
import { button, folder, useControls } from 'leva';
import type { Schema } from 'leva/dist/declarations/src/types';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { useEnemyBalanceStore, type EnemyBalanceSection } from '@/features/enemy/stores/useEnemyBalanceStore';

// Ember enemy balance lives on the server (EnemyBalance). This panel only edits it: values come from
// the server, panel edits are sent back after a short pause, and the server validates, applies and
// saves them to Firestore gameBalance/ember for every room and every later restart.

const SAVE_DEBOUNCE_MS = 400;

interface Field {
  key: string;
  path: string[];
  label: string;
  min: number;
  max: number;
  step: number;
}

const field = (path: string[], label: string, min: number, max: number, step: number): Field => ({
  key: path.join('_'), path, label, min, max, step,
});

const curve = (name: string, label: string, range: [number, number], perLevel: [number, number], step: number, prefix: string[] = []) => [
  field([...prefix, name, 'base'], `${label} Lv1`, range[0], range[1], step),
  field([...prefix, name, 'perLevel'], `${label} /Lv`, perLevel[0], perLevel[1], step / 10),
  field([...prefix, name, 'min'], `${label} Min`, range[0], range[1], step),
  field([...prefix, name, 'max'], `${label} Max`, range[0], range[1], step),
];

const GROUPS: Record<string, Field[]> = {
  Spawn: [
    field(['spawnMinRadius'], 'Spawn Min Dist', 1, 200, 1),
    field(['spawnMaxRadius'], 'Spawn Max Dist', 1, 300, 1),
    field(['aggroRadius'], 'Aggro Radius', 1, 500, 1),
    field(['roomMaxCount'], 'Room Max', 1, 200, 1),
  ],
  'Level Scaling': [
    ...curve('maxPerPlayer', 'Max/Player', [0, 200], [-5, 5], 1),
    ...curve('spawnIntervalMs', 'Interval ms', [100, 20000], [-1000, 1000], 50),
    ...curve('eliteChance', 'Elite', [0, 1], [-0.1, 0.1], 0.01),
    ...curve('hpMultiplier', 'HP x', [0.1, 20], [-1, 1], 0.05),
    ...curve('moveSpeedMultiplier', 'Speed x', [0.1, 5], [-0.5, 0.5], 0.05),
  ],
  'Ranged Spawn': [
    field(['spawnTable', 'RANGED', 'minLevel'], 'Unlock Level', 1, 100, 1),
    ...curve('share', 'Share', [0, 1], [-0.1, 0.1], 0.01, ['spawnTable', 'RANGED']),
  ],
  Ranged: [
    field(['ranged', 'hpMultiplier'], 'HP x', 0.1, 10, 0.05),
    field(['ranged', 'moveSpeed'], 'Move Speed', 0, 20, 0.1),
    field(['ranged', 'preferredMinDistance'], 'Keep Min Dist', 1, 100, 0.5),
    field(['ranged', 'preferredMaxDistance'], 'Keep Max Dist', 1, 150, 0.5),
    field(['ranged', 'fireRange'], 'Fire Range', 1, 200, 0.5),
    field(['ranged', 'fireIntervalMs'], 'Fire Interval ms', 100, 10000, 50),
  ],
  Projectile: [
    field(['projectile', 'speed'], 'Speed', 1, 60, 0.5),
    field(['projectile', 'homingDistance'], 'Homing Dist', 0, 200, 1),
    field(['projectile', 'maxDistance'], 'Max Dist', 1, 300, 1),
    field(['projectile', 'turnRateDegPerSec'], 'Turn deg/s', 0, 720, 5),
    field(['projectile', 'damage'], 'Damage', 0, 200, 1),
    field(['projectile', 'hitRadius'], 'Hit Radius', 0.1, 5, 0.05),
  ],
  'Melee Slots': [
    field(['melee', 'attackRange'], 'Attack Range', 0.5, 10, 0.05),
    field(['melee', 'slotCount'], 'Attack Slots', 1, 16, 1),
    field(['melee', 'slotRadius'], 'Attack Slot Dist', 0.5, 10, 0.05),
    field(['melee', 'waitSlotCount'], 'Wait Slots', 0, 32, 1),
    field(['melee', 'waitRadius'], 'Wait Slot Dist', 1, 50, 0.1),
    field(['melee', 'claimRadius'], 'Claim Radius', 2, 100, 0.5),
  ],
  Targeting: [
    field(['targeting', 'distanceWeight'], 'Distance Weight', 0, 10, 0.1),
    field(['targeting', 'damageWeight'], 'Damage Weight', 0, 10, 0.1),
    field(['targeting', 'threatHalfLifeMs'], 'Threat Half-life ms', 100, 60000, 100),
    field(['targeting', 'switchMargin'], 'Switch Margin', 0, 5, 0.05),
  ],
};
const FIELDS = Object.values(GROUPS).flat();

function readPath(source: EnemyBalanceSection, path: string[]): number | undefined {
  let node: unknown = source;
  for (const part of path) node = (node as Record<string, unknown> | undefined)?.[part];
  return typeof node === 'number' ? node : undefined;
}

function toSection(values: Record<string, number>): EnemyBalanceSection {
  const section: EnemyBalanceSection = {};
  for (const { key, path } of FIELDS) {
    let node = section as Record<string, unknown>;
    path.slice(0, -1).forEach((part) => {
      node[part] ??= {};
      node = node[part] as Record<string, unknown>;
    });
    node[path[path.length - 1]] = values[key];
  }
  return section;
}

const renderInEmber = (get: (path: string) => unknown) => get('Runtime.scene') === 'EMBER_PLANET';

export function useEnemyBalanceLeva() {
  const values = useRef<Record<string, number>>({});
  const saveTimer = useRef(0);

  const [, set] = useControls('Ember Balance', () => {
    const schema: Schema = {
      status: { value: 'waiting for server…', editable: false, label: 'Status' },
    };
    for (const [group, fields] of Object.entries(GROUPS)) {
      schema[group] = folder(Object.fromEntries(fields.map((entry) => [entry.key, {
        label: entry.label, value: entry.min, min: entry.min, max: entry.max, step: entry.step,
        onChange: (value: number, _path: string, context: { fromPanel: boolean }) => {
          values.current[entry.key] = value;
          // Only send once the server values are loaded, so placeholders can never overwrite the balance.
          if (!context.fromPanel || !useEnemyBalanceStore.getState().enemy) return;
          window.clearTimeout(saveTimer.current);
          saveTimer.current = window.setTimeout(
            () => useNetworkStore.getState().saveBalance?.(toSection(values.current)),
            SAVE_DEBOUNCE_MS,
          );
        },
      }])), { collapsed: true });
    }
    schema.resetToDefaults = button(() => {
      window.clearTimeout(saveTimer.current);
      useNetworkStore.getState().saveBalance?.(null);
    });
    schema.reloadFromServer = button(() => useNetworkStore.getState().requestBalanceSync?.());
    return schema;
  }, { collapsed: true, render: renderInEmber });

  // Mirror every server balance (own edits, other editors, Firestore console) into the panel.
  useEffect(() => {
    const apply = (enemy: EnemyBalanceSection | null, error: string | null) => {
      if (!enemy) return;
      const next: Record<string, number> = {};
      for (const { key, path } of FIELDS) {
        const value = readPath(enemy, path);
        if (value !== undefined) next[key] = value;
      }
      values.current = { ...values.current, ...next };
      set({ ...next, status: error ? `rejected: ${error}` : `synced ${new Date().toLocaleTimeString()}` });
    };
    const initial = useEnemyBalanceStore.getState();
    apply(initial.enemy, initial.error);
    return useEnemyBalanceStore.subscribe((state, previous) => {
      if (state.receivedAt !== previous.receivedAt) apply(state.enemy, state.error);
    });
  }, [set]);

  // Ask for the current balance whenever a socket connection is (re)established.
  const connectionState = useNetworkStore((state) => state.connectionState);
  const requestBalanceSync = useNetworkStore((state) => state.requestBalanceSync);
  useEffect(() => {
    if (connectionState === 'connected') requestBalanceSync?.();
  }, [connectionState, requestBalanceSync]);

  useEffect(() => () => window.clearTimeout(saveTimer.current), []);
}
