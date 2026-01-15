import { physicsSettings } from "@/common/defs/physicsSettings.ts";
import { usePhysicsRegistry } from '@/common/stores/usePhysicsRegistry.ts';
import { PhysicsBody } from '@/common/traits/PhysicsBody';
import { GravityScale } from '@/common/traits/GravityScale.ts';
import type { World } from 'koota';

export const applyGlobalGravity = (world: World) => {
  const { bodyMap } = usePhysicsRegistry.getState();

  world.query(GravityScale, PhysicsBody).updateEach(([gravity], entity) => {
    const rb = bodyMap.get(entity.id());

    if (rb && rb.isDynamic()) {
        const force = physicsSettings.gravity * rb.mass() * gravity.multiplier;
        rb.applyImpulse({ x: 0, y: force, z: 0 }, true);
    }
  });
};