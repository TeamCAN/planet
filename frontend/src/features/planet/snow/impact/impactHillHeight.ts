import { Float32BufferAttribute, Vector3, type BufferGeometry } from 'three';

interface Template { directions: Float64Array; surface: Float64Array; heights: Float32Array; height: number }
const templates = new WeakMap<BufferGeometry, Template>();

// 단위 높이 geometry에서 지형 표면·방향을 보존해 높이만 변경된 snapshot의 재생성 생략
export function updateImpactHillHeight(geometry: BufferGeometry, height: number): void {
  const positions = geometry.getAttribute('position') as Float32BufferAttribute;
  const impact = geometry.getAttribute('aImpactHeight') as Float32BufferAttribute;
  let template = templates.get(geometry);
  if (!template) {
    const direction = new Vector3(), directions = new Float64Array(positions.count * 3), surface = new Float64Array(positions.count);
    for (let i = 0; i < positions.count; i++) {
      direction.fromBufferAttribute(positions, i);
      surface[i] = direction.length() - impact.getX(i);
      direction.normalize().toArray(directions, i * 3);
    }
    template = { directions, surface, heights: Float32Array.from(impact.array), height: 1 };
    templates.set(geometry, template);
  }
  if (template.height === height) return;
  for (let i = 0; i < positions.count; i++) {
    const displacement = template.heights[i] * height, radius = template.surface[i] + displacement;
    positions.setXYZ(i, template.directions[i * 3] * radius, template.directions[i * 3 + 1] * radius, template.directions[i * 3 + 2] * radius);
    impact.setX(i, displacement);
  }
  positions.needsUpdate = true; impact.needsUpdate = true;
  geometry.computeVertexNormals(); geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  template.height = height;
}
