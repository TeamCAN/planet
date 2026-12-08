import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, atan, cos, float, mix, mx_noise_float, sin, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';

/** Flowing fire is shaded continuously across the entire terrain-conforming disk. */
export function createFireFieldMaterials() {
  const clock = uniform(0);
  const life = attribute('fireLife', 'vec3');
  const valid = attribute('fireVisible', 'float');
  const age = clock.sub(life.x).max(0);
  const fade = age.div(.2).min(1).min(life.y.sub(age).div(.5).clamp(0, 1));
  const p = uv().sub(.5).mul(2);
  const radius = p.length();
  const angle = atan(p.y, p.x);
  const t = age.mul(.6).add(life.z);
  const warp = vec2(
    mx_noise_float(vec3(p.mul(2.7), t.mul(.23))),
    mx_noise_float(vec3(p.mul(2.7).add(17.3), t.mul(.23))),
  );
  const swirlAngle = angle.add(radius.mul(2.2)).sub(t.mul(.16));
  const flow = vec2(cos(swirlAngle), sin(swirlAngle)).mul(radius).add(warp.mul(.22));
  const marble = mx_noise_float(vec3(flow.mul(5.2), t.mul(.32)));
  const veins = float(1).sub(smoothstep(.025, .12, marble.abs()));
  const fine = mx_noise_float(vec3(flow.mul(10.5), t.mul(.4)));
  const filaments = float(1).sub(smoothstep(.015, .055, fine.abs())).mul(.2);
  const edgeNoise = mx_noise_float(vec3(p.mul(11), t.mul(.8))).mul(.022)
    .add(sin(angle.mul(15).add(t.mul(2))).mul(.009));
  const distance = radius.add(edgeNoise).div(fade.max(.001));
  const mask = float(1).sub(smoothstep(.955, 1, distance)).mul(fade).mul(valid);
  const rim = smoothstep(.78, .95, distance).mul(float(1).sub(smoothstep(.96, 1, distance)));
  const rimCore = smoothstep(.924, .958, distance).mul(float(1).sub(smoothstep(.966, .995, distance)));
  const heat = veins.mul(.62).add(filaments).mul(smoothstep(.08, .38, radius).mul(.65).add(.35))
    .add(rim.mul(.72)).clamp(0, 1);
  const base = mix(vec3(.035, .006, .009), vec3(.19, .018, .006), marble.mul(.5).add(.5));
  const fireColor = mix(base, vec3(1.65, .22, .008), smoothstep(.14, .85, heat));
  const gold = veins.pow(5).mul(.18).add(rimCore.mul(.7)).clamp(0, 1);
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false,
    side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
  material.colorNode = mix(fireColor, vec3(2.5, .82, .075), gold);
  material.opacityNode = mask.mul(.92);

  // Short, soft wisps around the rim, without solid polygonal flame meshes.
  const wispUV = uv();
  const wobble = mx_noise_float(vec3(wispUV.mul(vec2(4, 3)).sub(vec2(0, clock.mul(1.8))), 3.7));
  const width = float(.3).mul(float(1).sub(wispUV.y).pow(.8));
  const center = wispUV.x.sub(.5).add(wobble.mul(.16).mul(wispUV.y));
  const silhouette = float(1).sub(smoothstep(width.mul(.35), width.max(.001), center.abs()));
  const wisp = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
  wisp.colorNode = mix(vec3(2, .38, .015), vec3(1.2, .09, .003), wispUV.y);
  wisp.opacityNode = silhouette.mul(smoothstep(0, .12, wispUV.y))
    .mul(float(1).sub(smoothstep(.35, 1, wispUV.y))).mul(.6);
  return { material, wisp, clock };
}
