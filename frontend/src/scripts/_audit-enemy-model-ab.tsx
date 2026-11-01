import { harness } from './_audit-tps-performance';
import { EnemyRenderer } from '../features/enemy/EnemyRenderer';
import { EnemyRef } from '../core/traits/EnemyRef';
import { latestEnemySnapshots, latestEnemyHits } from '../features/network/networkEventQueue';

export async function auditEnemyModelAb() {
  const fixture = await harness(false);
  const configs = Array.from({ length: 24 }, (_, index) => ({ id: `model-ab-${index}`,
    position: [(index % 6 - 2.5) * 2, 0, -20 - Math.floor(index / 6) * 2] as [number, number, number], isElite: index % 5 === 0 }));
  const samples = [], colliderHandles = new Map<string, number | null>();
  try {
    fixture.camera.position.set(0, 0, 0); fixture.camera.lookAt(0, 0, -1); fixture.camera.updateMatrixWorld();
    for (const config of configs) latestEnemySnapshots.set(config.id, { id: config.id,
      position: { x: config.position[0], y: 0, z: config.position[2] }, rotation: { x: 0, y: 0, z: 0, w: 1 },
      isElite: config.isElite, hp: 100, maxHp: 100, moveSpeed: 3 });
    for (const compact of [false, true, false, true, false]) {
      fixture.render(<group name="audit-enemies">{configs.map(config => <EnemyRenderer key={config.id} {...config} compactVisuals={compact} />)}</group>);
      await new Promise(resolve => setTimeout(resolve, 250));
      const sample = await fixture.measure('baseline', 2000);
      let count = 0;
      fixture.world.query(EnemyRef).updateEach(([enemy]) => {
        count++;
        if (!colliderHandles.has(enemy.id)) colliderHandles.set(enemy.id, enemy.colliderHandle);
        if (colliderHandles.get(enemy.id) !== enemy.colliderHandle) throw new Error('Visual model change replaced a collider');
      });
      const draws = sample.drawsPerFrame['main:enemies'];
      if (count !== 24 || draws !== (compact ? 48 : 120)) throw new Error(`Incorrect model fixture: ${count} bodies, ${draws} submissions`);
      samples.push({ compact, cpuMeanMs: sample.cpuMeanMs, cpuP95Ms: sample.cpuP95Ms, draws, colliders: count });
      console.info('enemy model A/B', compact, sample.cpuMeanMs, draws);
    }
  } finally { await fixture.close(); latestEnemySnapshots.clear(); latestEnemyHits.clear(); }
  return { samples, passed: ['24 persistent enemy colliders and state', '120/48 model submissions', 'alternating old/new/old/new/old'],
    limitations: ['Real EnemyRenderer with interpolation/animation/physics, static snapshots in an isolated WebGPU scene; not full gameplay FPS.'] };
}
