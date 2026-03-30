// Vertex Shader 부분
#ifdef VERTEX_SHADER
  varying vec3 vPosition;
  varying vec3 vNormal;
  uniform float uTime;
  uniform float uWaveSpeed;
  uniform float uWaveStrength;

  void main() {
    vNormal = normal;
    
    // 파동 계산
    float wave = sin(position.x * 2.0 + uTime * uWaveSpeed) 
               * cos(position.y * 2.0 + uTime * uWaveSpeed) 
               * sin(position.z * 2.0 + uTime * uWaveSpeed);
    
    vec3 newPosition = position + normal * (wave * uWaveStrength);
    vPosition = newPosition;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(newPosition, 1.0);
  }
#endif

// Fragment Shader 부분
#ifdef FRAGMENT_SHADER
  varying vec3 vPosition;
  varying vec3 vNormal;
  uniform vec3 uColor;

  void main() {
    // 로우폴리
    // normal 계산
    vec3 fNormal = normalize(cross(dFdx(vPosition), dFdy(vPosition)));
    
    // 조명 계산
    float light = max(dot(fNormal, vec3(1.0, 1.0, 1.0)), 0.4);
    
    gl_FragColor = vec4(uColor * light, 0.8);
  }
#endif