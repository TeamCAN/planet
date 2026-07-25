// ---VERTEX_PARS---
uniform samplerCube uPlanetBounceMap;
uniform vec3 uPlanetCenter;
uniform float uBounceFalloff;
uniform float uBounceStrength;
uniform float uBounceWrap;
uniform float uBounceSaturation;
uniform vec3 uBounceSunDirection;
uniform vec3 uBounceSunColor;
uniform float uBounceSunIntensity;
uniform vec3 uBounceSkyColor;
uniform float uBounceSkyIntensity;
uniform float uSurfaceMinRadius;
uniform float uSurfaceRadiusRange;
varying vec3 vPlanetBounce;

// ---VERTEX_MAIN---
vec4 bounceWorldPosition = vec4(transformed, 1.0);
#ifdef USE_BATCHING
  bounceWorldPosition = batchingMatrix * bounceWorldPosition;
#endif
#ifdef USE_INSTANCING
  bounceWorldPosition = instanceMatrix * bounceWorldPosition;
#endif
bounceWorldPosition = modelMatrix * bounceWorldPosition;

vec3 worldPos = bounceWorldPosition.xyz;
vec3 worldNorm = normalize(inverseTransformDirection(transformedNormal, viewMatrix));

vec3 planetOffset = worldPos - uPlanetCenter;
vec3 planetDirection = normalize(planetOffset);
vec4 surfaceSample = texture(uPlanetBounceMap, planetDirection);
float surfaceRadius = uSurfaceMinRadius + surfaceSample.a * uSurfaceRadiusRange;
float currentVertexAltitude = max(0.0, length(planetOffset) - surfaceRadius);

vec3 toCenter = -planetDirection;
float facingCenter = dot(worldNorm, toCenter);
float bounceFactor = clamp(
  (facingCenter + uBounceWrap) / (1.0 + uBounceWrap),
  0.0,
  1.0
);
float distFactor = 1.0 - clamp(currentVertexAltitude / uBounceFalloff, 0.0, 1.0);
float bounceLuminance = dot(surfaceSample.rgb, vec3(0.2126, 0.7152, 0.0722));
vec3 bounceColor = max(
  vec3(0.0),
  mix(vec3(bounceLuminance), surfaceSample.rgb, uBounceSaturation)
);
float surfaceSunlight = max(dot(planetDirection, uBounceSunDirection), 0.0);
vec3 surfaceIrradiance = (
  uBounceSunColor * uBounceSunIntensity * surfaceSunlight
  + uBounceSkyColor * uBounceSkyIntensity
) * 0.31830988618;
vec3 litBounceColor = bounceColor * surfaceIrradiance;

vPlanetBounce = litBounceColor * bounceFactor * distFactor * uBounceStrength;

// ---FRAGMENT_PARS---
varying vec3 vPlanetBounce;

// ---FRAGMENT_MAIN---
vec3 materialResponse = mix(vec3(1.0), diffuseColor.rgb, 0.65);
outgoingLight += vPlanetBounce * materialResponse;
