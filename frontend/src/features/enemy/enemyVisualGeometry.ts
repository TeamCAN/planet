import { BoxGeometry, BufferAttribute, Color, ExtrudeGeometry, Shape, type BufferGeometry } from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

let body: BufferGeometry | undefined, face: BufferGeometry | undefined;

/** Same rounded extrusion parameters as the existing Drei RoundedBox, shared by all enemies. */
export function getEnemyBodyGeometry(): BufferGeometry {
  if (body) return body;
  const size = 1.4, radius = .09, epsilon = .00001, inset = radius - epsilon;
  const shape = new Shape();
  shape.absarc(epsilon, epsilon, epsilon, -Math.PI / 2, -Math.PI, true);
  shape.absarc(epsilon, size - inset * 2, epsilon, Math.PI, Math.PI / 2, true);
  shape.absarc(size - inset * 2, size - inset * 2, epsilon, Math.PI / 2, 0, true);
  shape.absarc(size - inset * 2, epsilon, epsilon, 0, -Math.PI / 2, true);
  const geometry = new ExtrudeGeometry(shape, { depth: size - radius * 2, bevelEnabled: true,
    bevelSegments: 8, steps: 1, bevelSize: inset, bevelThickness: radius, curveSegments: 2 });
  geometry.center();
  body = toCreasedNormals(geometry, .4);
  body.name = 'shared-enemy-body';
  return body;
}

/** Merge the four classic eye/highlight boxes, retaining their colors and highlight emission. */
export function getEnemyFaceGeometry(): BufferGeometry {
  if (face) return face;
  const pieces: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    for (const highlight of [false, true]) {
      const geometry = highlight ? new BoxGeometry(.045, .055, .012) : new BoxGeometry(.18, .27, .026);
      geometry.translate(side * .28 + (highlight ? .035 : 0), .14 + (highlight ? .06 : 0), highlight ? .02 : 0);
      const tint = new Color(highlight ? '#f8fbfc' : '#202a44');
      const count = geometry.getAttribute('position').count;
      const colors = new Float32Array(count * 3), emission = new Float32Array(count * 3);
      for (let index = 0; index < count; index++) {
        tint.toArray(colors, index * 3);
        if (highlight) tint.clone().multiplyScalar(.08).toArray(emission, index * 3);
      }
      geometry.setAttribute('color', new BufferAttribute(colors, 3));
      geometry.setAttribute('enemyEyeEmission', new BufferAttribute(emission, 3));
      pieces.push(geometry);
    }
  }
  const merged = mergeGeometries(pieces);
  if (!merged) throw new Error('Enemy eye geometry merge failed');
  pieces.forEach(piece => piece.dispose());
  face = merged; face.name = 'shared-enemy-classic-eyes';
  return face;
}
