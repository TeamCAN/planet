import type { World } from "koota";
import { usePhysicsRegistry } from "@/common/stores/usePhysicsRegistry";
import { useMeshRegistry } from "@/common/stores/useMeshRegistry";
import { PhysicsBody } from "../traits/PhysicsBody";

export const syncTransformSystem = (kootaWorld: World) => {
    const { bodyMap } = usePhysicsRegistry.getState();
    const { meshMap } = useMeshRegistry.getState();

    kootaWorld.query(PhysicsBody).forEach((entity) => {
        const body = bodyMap.get(entity.id());
        const mesh = meshMap.get(entity.id());

        if (body && mesh) {
            const { x, y, z } = body.translation();
            const { x: rx, y: ry, z: rz, w: rw } = body.rotation();

            mesh.position.set(x, y, z);
            mesh.quaternion.set(rx, ry, rz, rw);
        }
    });
};