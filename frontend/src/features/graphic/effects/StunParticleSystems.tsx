import { memo, useEffect, useMemo } from "react";
import * as THREE from "three";
import { Appearance, Blending, EmitterShape, Lighting, VFXParticles } from "r3f-vfx";

export const STUN_STAR_PARTICLES = "stun-star-shards";
export const STUN_GLOW_PARTICLES = "stun-orbit-glow";

function createShardGeometry() {
  const shape = new THREE.Shape();
  for (let index = 0; index < 10; index += 1) {
    const angle = Math.PI / 2 + index * Math.PI / 5;
    const radius = index % 2 === 0 ? 0.5 : 0.22;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

export const StunParticleSystems = memo(function StunParticleSystems() {
  const shardGeometry = useMemo(createShardGeometry, []);
  useEffect(() => () => shardGeometry.dispose(), [shardGeometry]);

  return (
    <>
      <VFXParticles
        name={STUN_STAR_PARTICLES}
        geometry={shardGeometry}
        maxParticles={384}
        autoStart={false}
        emitterShape={EmitterShape.SPHERE}
        emitterRadius={[0.02, 0.17]}
        size={[0.08, 0.17]}
        speed={[1.1, 2.7]}
        direction={[[-1, 1], [-0.3, 1], [-1, 1]]}
        lifetime={[0.35, 0.7]}
        friction={{ intensity: 2.2 }}
        gravity={[0, 0, 0]}
        colorStart={["#fff8cf", "#ffe46a", "#ffbb18"]}
        colorEnd={["#ffc72c", "#ff941b"]}
        fadeSize={[1, 0.2]}
        fadeOpacity={[1, 0]}
        rotation={[[0, Math.PI * 2], [0, Math.PI * 2], [0, Math.PI * 2]]}
        rotationSpeed={[[-4, 4], [-4, 4], [-8, 8]]}
        appearance={Appearance.DEFAULT}
        lighting={Lighting.BASIC}
        blending={Blending.ADDITIVE}
        depthTest
      />
      <VFXParticles
        name={STUN_GLOW_PARTICLES}
        maxParticles={768}
        autoStart={false}
        emitterShape={EmitterShape.SPHERE}
        emitterRadius={[0, 0.04]}
        appearance={Appearance.GRADIENT}
        size={[0.035, 0.09]}
        speed={[0.15, 0.65]}
        direction={[[-1, 1], [-0.25, 0.8], [-1, 1]]}
        lifetime={[0.28, 0.58]}
        friction={{ intensity: 1.8 }}
        gravity={[0, 0, 0]}
        colorStart={["#fffad5", "#ffe776", "#ffc428"]}
        colorEnd={["#ffad26", "#ffd76a"]}
        fadeSize={[0.9, 0]}
        fadeOpacity={[0.8, 0]}
        intensity={1.7}
        blending={Blending.ADDITIVE}
        depthTest
      />
    </>
  );
});
