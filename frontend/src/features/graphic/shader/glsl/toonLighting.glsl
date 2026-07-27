uniform float uToonEnabled;
uniform float uToonBands;
uniform float uToonSoftness;

void applyToonLighting(inout ReflectedLight light) {
  if (uToonEnabled < 0.5) return;

  vec3 diffuseLight = light.directDiffuse + light.indirectDiffuse;
  float luminance = dot(diffuseLight, vec3(0.2126, 0.7152, 0.0722));
  float clampedLuminance = clamp(luminance, 0.0, 1.0);
  float bandCount = max(uToonBands, 2.0);
  float scaledLight = clampedLuminance * (bandCount - 1.0);
  float band = floor(scaledLight);
  float transition = smoothstep(
    0.5 - uToonSoftness,
    0.5 + uToonSoftness,
    fract(scaledLight)
  );
  float quantizedLight = (band + transition) / (bandCount - 1.0);
  float shadowPreservation = 1.0 - smoothstep(0.08, 0.36, clampedLuminance);
  quantizedLight = mix(
    quantizedLight,
    clampedLuminance,
    shadowPreservation * 0.85
  );
  float lightScale = quantizedLight / max(luminance, 0.0001);

  light.directDiffuse = diffuseLight * lightScale;
  light.indirectDiffuse = vec3(0.0);

  float specularLuminance = dot(light.directSpecular, vec3(0.2126, 0.7152, 0.0722));
  float specularBand = smoothstep(0.28, 0.34, specularLuminance);
  light.directSpecular *= specularBand;
}
