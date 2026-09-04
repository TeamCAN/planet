import * as THREE from 'three';

const FOREST_ISLAND_ANGLE = 1.18;
const FOREST_ISLAND_LATITUDE = 0.2;
const forestIslandRadial = Math.sqrt(1 - FOREST_ISLAND_LATITUDE ** 2);
const forestIslandDirection = new THREE.Vector3(
  Math.cos(FOREST_ISLAND_ANGLE) * forestIslandRadial,
  FOREST_ISLAND_LATITUDE,
  Math.sin(FOREST_ISLAND_ANGLE) * forestIslandRadial,
).normalize();

export const ENTRY_PLANET_CONTENT_ORIENTATION = new THREE.Quaternion().setFromUnitVectors(
  forestIslandDirection,
  new THREE.Vector3(0, 1, 0),
);

