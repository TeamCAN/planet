import type * as THREE from 'three';

export function snowballsOverlap(
    firstCenter: THREE.Vector3,
    firstRadius: number,
    secondCenter: THREE.Vector3,
    secondRadius: number,
    margin: number,
): boolean {
    const reach = firstRadius + secondRadius + margin;
    return firstCenter.distanceToSquared(secondCenter) <= reach * reach;
}
