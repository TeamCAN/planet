// #pragma ICE_PLATE_VERTEX_PARS
varying vec3 vIceLocalPosition;

// #pragma ICE_PLATE_VERTEX_MAIN
vIceLocalPosition = position;

// #pragma ICE_PLATE_FRAGMENT_PARS
varying vec3 vIceLocalPosition;

float iceNoise(vec3 point) {
  vec3 cell = floor(point);
  vec3 local = fract(point);
  local = local * local * (3.0 - 2.0 * local);
  vec4 offsets = vec4(0.0, 1.0, 57.0, 58.0);
  vec4 first = fract(sin(cell.x + cell.y * 57.0 + cell.z * 113.0 + offsets) * 43758.5453);
  vec4 second = fract(sin(cell.x + cell.y * 57.0 + (cell.z + 1.0) * 113.0 + offsets) * 43758.5453);
  vec2 lower = mix(first.xz, first.yw, local.x);
  vec2 upper = mix(second.xz, second.yw, local.x);
  return mix(mix(lower.x, lower.y, local.y), mix(upper.x, upper.y, local.y), local.z);
}

// #pragma ICE_PLATE_ROUGHNESS
float iceBroadNoise = iceNoise(vIceLocalPosition * 0.22);
float iceCrackMask = 0.0;
#ifdef USE_COLOR
  iceCrackMask = smoothstep(0.92, 0.995, min(vColor.r, min(vColor.g, vColor.b)));
#endif
roughnessFactor = clamp(roughnessFactor + (iceBroadNoise - 0.5) * 0.07, 0.35, 0.47);
roughnessFactor = mix(roughnessFactor, 0.82, iceCrackMask);

// #pragma ICE_PLATE_TRANSMISSION
#ifdef USE_COLOR
  transmissionFactor *= 1.0 - smoothstep(0.92, 0.995, min(vColor.r, min(vColor.g, vColor.b)));
#endif
