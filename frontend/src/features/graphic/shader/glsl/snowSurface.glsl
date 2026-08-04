// snow shell vertex displacement shader
// SnowSurfaceMaterial.tsx가 #pragma SNOW_* 섹션을 추출해서 주입

// #pragma SNOW_VERTEX_PARS
attribute float aSnowable;
varying float vSnowable;
varying float vSnowAmount;
varying float vImpactHillAmount;
varying float vImpactHillScore;
uniform sampler2D uSnowDepth;
uniform mat4 uSnowCamVP;
uniform float uMaxSnowHeight;
uniform float uCarveDepth;
uniform int uImpactHillCount;
uniform vec4 uImpactHillCenterRadius[128];
uniform vec4 uImpactHillParams[128];

// #pragma SNOW_VERTEX_MAIN
{
    vec3 sphereUp = normalize(position);

    // snow cam projection으로 RT UV 계산
    vec3 sWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
    vec4 sSnowClip = uSnowCamVP * vec4(sWorldPos, 1.0);
    vec2 sSnowUv = sSnowClip.xy / sSnowClip.w * 0.5 + 0.5;
    float sInside = step(0.0, sSnowUv.x) * step(sSnowUv.x, 1.0)
                  * step(0.0, sSnowUv.y) * step(sSnowUv.y, 1.0);
    float sDepth = mix(1.0, texture2D(uSnowDepth, sSnowUv).r, sInside);

    // 완전 carve 시 = maxHeight(시각 두께) + carveDepth(행성 아래로)
    float impactHeight = 0.0;
    float impactAmount = 0.0;
    float impactScore = 0.0;
    for (int i = 0; i < 128; i++) {
        if (i >= uImpactHillCount) break;
        vec3 center = uImpactHillCenterRadius[i].xyz;
        float radius = uImpactHillCenterRadius[i].w;
        vec3 centerUp = normalize(center);
        vec3 toVertex = sWorldPos - center;
        vec3 tangentOffset = toVertex - centerUp * dot(toVertex, centerUp);
        float dist = length(tangentOffset);
        float innerR = radius * 0.75;
        float outerR = radius * 1.35;
        float ringCenter = (innerR + outerR) * 0.5;
        float ringHalfWidth = max(0.001, (outerR - innerR) * 0.5);
        float bandDistance = abs(dist - ringCenter) / ringHalfWidth;
        float profile = 1.0 - smoothstep(0.62, 1.0, bandDistance);
        impactHeight += profile * uImpactHillParams[i].x;
        impactAmount = max(impactAmount, profile);
        impactScore = max(impactScore, profile * uImpactHillParams[i].y);
    }
    vSnowable = max(aSnowable, impactAmount);
    vSnowAmount = clamp(sDepth, 0.0, 1.0) * vSnowable;
    impactHeight *= clamp(sDepth, 0.0, 1.0);
    vImpactHillAmount = impactAmount * clamp(sDepth, 0.0, 1.0);
    vImpactHillScore = impactScore * clamp(sDepth, 0.0, 1.0);

    transformed += sphereUp * impactHeight;
    float snowCoverage = aSnowable;
    float trailAmount = clamp(sDepth, 0.0, 1.0);
    vSnowable = max(snowCoverage, impactAmount);
    vSnowAmount = trailAmount * snowCoverage;

    // 눈 군집 가장자리 높이와 trail carve 깊이를 분리한다.
    float targetSnowHeight = snowCoverage * (trailAmount * uMaxSnowHeight - (1.0 - trailAmount) * uCarveDepth);
    transformed += sphereUp * targetSnowHeight;
}

// #pragma SNOW_FRAGMENT_PARS
varying float vSnowable;
varying float vSnowAmount;
varying float vImpactHillAmount;
varying float vImpactHillScore;
uniform vec3 uSnowColor;
uniform vec3 uImpactHillColor;

// #pragma SNOW_FRAGMENT_MAIN
{
    if (vSnowable < 0.05) discard;
    vec3 impactColor = mix(vec3(1.0), uImpactHillColor, clamp(vImpactHillScore, 0.0, 1.0));
    diffuseColor.rgb = mix(uSnowColor, impactColor, clamp(vImpactHillAmount * 0.78, 0.0, 0.78));
}
