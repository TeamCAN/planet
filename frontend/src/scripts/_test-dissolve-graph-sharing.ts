import assert from 'node:assert/strict';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { uniform } from 'three/tsl';
import type Node from 'three/src/nodes/core/Node.js';
import { createDissolveUniforms, injectDissolveShader } from '../features/graphic/modifiers/injectDissolveShader';
import { addNodeMaterialEmissive } from '../features/graphic/materials/nodeMaterialUtils';

function contains(root: Node | null, target: Node) {
  let found = false;
  root?.traverse(node => { if (node === target) found = true; });
  return found;
}

const uniforms = createDissolveUniforms();
const materials = Array.from({ length: 5 }, () => new MeshStandardNodeMaterial());
materials.forEach(material => injectDissolveShader(material, uniforms));
assert.ok(materials[0].maskNode);
materials.forEach(material => assert.equal(material.maskNode, materials[0].maskNode,
  'body/eye materials with the same uniforms reuse their dissolve graph'));

const otherUniforms = createDissolveUniforms();
const other = new MeshStandardNodeMaterial();
injectDissolveShader(other, otherUniforms);
assert.notEqual(other.maskNode, materials[0].maskNode, 'different players must not share stateful graphs');
uniforms.uProgress.value = 0.3;
assert.equal(otherUniforms.uProgress.value, 1, 'one player cannot change another player reveal');
assert.ok(contains(materials[0].maskNode, uniforms.uProgress));
assert.ok(!contains(other.maskNode, uniforms.uProgress));

const composed = new MeshStandardNodeMaterial();
const originalMask = uniform(1).greaterThan(0);
const originalEmissive = uniform(0.2);
const laterModifier = uniform(0.4);
composed.maskNode = originalMask;
composed.emissiveNode = originalEmissive;
injectDissolveShader(composed, uniforms);
addNodeMaterialEmissive(composed, laterModifier);
injectDissolveShader(composed, otherUniforms);
assert.ok(contains(composed.maskNode, originalMask), 'existing mask survives injection');
assert.ok(contains(composed.emissiveNode, originalEmissive), 'original emission survives injection');
assert.ok(contains(composed.emissiveNode, laterModifier), 'later modifiers survive subsequent injection');
materials.forEach(material => material.dispose()); other.dispose(); composed.dispose();
console.log('Dissolve graph sharing, per-player uniforms and modifier composition passed');
