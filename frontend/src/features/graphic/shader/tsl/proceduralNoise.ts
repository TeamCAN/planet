import type Node from 'three/src/nodes/core/Node.js';
import { dot, floor, fract, mix, sin, vec3 } from 'three/tsl';

function hash3(position: Node): Node {
  return fract(sin(dot(position, vec3(127.1, 311.7, 74.7))).mul(43758.5453123));
}

export function valueNoise3D(position: Node): Node {
  const cell = floor(position);
  const local = fract(position);
  const blend = local.mul(local).mul(local.mul(-2).add(3));

  const x00 = mix(hash3(cell), hash3(cell.add(vec3(1, 0, 0))), blend.x);
  const x10 = mix(hash3(cell.add(vec3(0, 1, 0))), hash3(cell.add(vec3(1, 1, 0))), blend.x);
  const x01 = mix(hash3(cell.add(vec3(0, 0, 1))), hash3(cell.add(vec3(1, 0, 1))), blend.x);
  const x11 = mix(hash3(cell.add(vec3(0, 1, 1))), hash3(cell.add(vec3(1, 1, 1))), blend.x);
  return mix(mix(x00, x10, blend.y), mix(x01, x11, blend.y), blend.z);
}
