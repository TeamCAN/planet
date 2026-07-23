import { trait } from 'koota';
import * as THREE from "three";

// Koota trait attaching a THREE.Object3D (the visual/scene-graph representation) to an ECS entity
export const ThreeRef = trait(() => new THREE.Object3D());