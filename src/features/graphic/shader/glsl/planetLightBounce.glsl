// ---VERTEX_PARS---
uniform vec3 uBounceColor;
uniform float uFalloff;
uniform float uStrength;
uniform float uPlanetRadius;
varying vec3 vPlanetBounce;

// ---VERTEX_MAIN---
vec3 worldPos = (modelMatrix * vec4(position, 1.0)).xyz;
vec3 worldNorm = normalize(mat3(modelMatrix) * normal);

float currentVertexAltitude = max(0.0, length(worldPos) - uPlanetRadius);

vec3 toCenter = normalize(-worldPos);

// 법선이 행성 중심쪽을 향할 때 반사광 계산
float facingCenter = max(0.0, dot(worldNorm, toCenter));
float bounceFactor = facingCenter * facingCenter;

// 고도에 따른 감쇠
float distFactor = 1.0 - clamp(currentVertexAltitude / uFalloff, 0.0, 1.0);

vPlanetBounce = uBounceColor * bounceFactor * distFactor * uStrength;

// ---FRAGMENT_PARS---
varying vec3 vPlanetBounce;

// ---FRAGMENT_MAIN---
gl_FragColor.rgb += vPlanetBounce;