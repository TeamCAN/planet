import { beginCpuSection, endCpuSection } from '@/global/utils/cpuFrameProfiler';
import { useEffect, useRef } from 'react';
import { useTimeStore } from '@/features/time';
import { useBiomeStore } from '@/features/biome/stores/useBiomeStore';
import { WeatherType, type WeatherType as WeatherKind } from './types';
import { useGroundWeatherStore } from './useGroundWeatherStore';
import {
  WATER_MASK_DELAY_SECONDS,
  WATER_MASK_FILL_SECONDS,
} from '@/features/biome/waterTiming';
import './WeatherScreenOverlay.css';

const FROST_TEXTURE_URL = '/assets/textures/weather/frost-screen-casual.png';
const FROST_TEXTURE_OPACITY = 0.9;
const MAX_PIXEL_RATIO = 1.5;
const WEATHER_EDGE_FROST_STRENGTH = 0.18;

export type FrostScreenMode = 'auto' | 'edge' | 'full';

interface WeatherScreenOverlayProps {
  /**
   * auto: weather freezes the edge and submersion fills the screen.
   * edge/full: force every frost source to use that reveal shape.
   */
  mode?: FrostScreenMode;
}

const vertexShaderSource = `
  attribute vec2 aPosition;
  varying vec2 vUv;

  void main() {
    vUv = aPosition * 0.5 + 0.5;
    gl_Position = vec4(aPosition, 0.0, 1.0);
  }
`;

const fragmentShaderSource = `
  precision highp float;

  varying vec2 vUv;
  uniform sampler2D uFrostTexture;
  uniform vec2 uResolution;
  uniform float uTextureAspect;
  uniform float uEdgeProgress;
  uniform float uFullProgress;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), f.x),
      f.y
    );
  }

  float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    for (int i = 0; i < 4; i++) {
      value += amplitude * valueNoise(p);
      p = p * 2.03 + vec2(17.1, 9.2);
      amplitude *= 0.5;
    }
    return value;
  }

  void main() {
    // Cover the viewport without stretching the authored artwork.
    float viewportAspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 textureUv = vUv;
    if (viewportAspect > uTextureAspect) {
      float scale = uTextureAspect / viewportAspect;
      textureUv.y = (textureUv.y - 0.5) * scale + 0.5;
    } else {
      float scale = viewportAspect / uTextureAspect;
      textureUv.x = (textureUv.x - 0.5) * scale + 0.5;
    }

    vec4 frost = texture2D(uFrostTexture, textureUv);
    vec2 noiseUv = vUv * vec2(viewportAspect, 1.0);
    float broadNoise = fbm(noiseUv * 3.4 + vec2(2.7, 8.1));
    float detailNoise = fbm(noiseUv * 10.5 + vec2(31.0, 4.0));
    float growthNoise = broadNoise * 0.72 + detailNoise * 0.28;

    float edgeDistance = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));

    // Edge mode grows only through the outer band. Noise makes the frontier organic.
    float edgeFrontier = 0.015 + uEdgeProgress * 0.12;
    float noisyEdgeDistance = edgeDistance + (growthNoise - 0.5) * 0.045;
    float edgeMask = 1.0 - smoothstep(edgeFrontier, edgeFrontier + 0.09, noisyEdgeDistance);
    edgeMask *= smoothstep(0.0, 0.035, uEdgeProgress);

    // Full mode reveals independent noise islands across the entire viewport.
    // Lowering the threshold over time fills gaps without favouring the centre.
    float fullThreshold = mix(0.78, 0.05, uFullProgress);
    float fullMask = smoothstep(fullThreshold - 0.08, fullThreshold + 0.08, growthNoise);
    fullMask *= smoothstep(0.0, 0.035, uFullProgress);

    float reveal = max(edgeMask * uEdgeProgress, fullMask * uFullProgress);
    float alpha = frost.a * reveal;
    gl_FragColor = vec4(frost.rgb * alpha, alpha);
  }
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('서리 셰이더를 생성하지 못했습니다.');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) ?? '알 수 없는 셰이더 컴파일 오류';
    gl.deleteShader(shader);
    throw new Error(message);
  }
  return shader;
}

function createProgram(gl: WebGLRenderingContext) {
  const vertexShader = compileShader(gl, gl.VERTEX_SHADER, vertexShaderSource);
  const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, fragmentShaderSource);
  const program = gl.createProgram();
  if (!program) throw new Error('서리 셰이더 프로그램을 생성하지 못했습니다.');
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);
  gl.deleteShader(vertexShader);
  gl.deleteShader(fragmentShader);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(program) ?? '알 수 없는 셰이더 링크 오류';
    gl.deleteProgram(program);
    throw new Error(message);
  }
  return program;
}

function moveTowards(current: number, target: number, maximumDelta: number) {
  if (Math.abs(target - current) <= maximumDelta) return target;
  return current + Math.sign(target - current) * maximumDelta;
}

function getWeatherFrostStrength(weather: WeatherKind) {
  return weather === WeatherType.Blizzard ? WEATHER_EDGE_FROST_STRENGTH : 0;
}

export default function WeatherScreenOverlay({ mode = 'auto' }: WeatherScreenOverlayProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isNight = useTimeStore((state) => state.phase === 'night');

  useEffect(() => {
    const canvas = canvasRef.current;
    const root = rootRef.current;
    const gl = canvas?.getContext('webgl', {
      alpha: true,
      antialias: false,
      depth: false,
      powerPreference: 'low-power',
      premultipliedAlpha: true,
    });
    if (!canvas || !root || !gl) return undefined;

    let program: WebGLProgram;
    try {
      program = createProgram(gl);
    } catch (error) {
      console.error('서리 화면 효과 초기화 실패', error);
      return undefined;
    }

    const positionBuffer = gl.createBuffer();
    const texture = gl.createTexture();
    if (!positionBuffer || !texture) {
      gl.deleteProgram(program);
      return undefined;
    }

    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1, -1, 1, -1, -1, 1,
      -1, 1, 1, -1, 1, 1,
    ]), gl.STATIC_DRAW);
    const positionLocation = gl.getAttribLocation(program, 'aPosition');
    gl.enableVertexAttribArray(positionLocation);
    gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0,
      gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]),
    );
    gl.uniform1i(gl.getUniformLocation(program, 'uFrostTexture'), 0);

    const image = new Image();
    let textureAspect = 700 / 392;
    image.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      textureAspect = image.naturalWidth / image.naturalHeight;
      needsDraw = true;
      schedule();
    };
    image.src = FROST_TEXTURE_URL;

    const edgeUniform = gl.getUniformLocation(program, 'uEdgeProgress');
    const fullUniform = gl.getUniformLocation(program, 'uFullProgress');
    const resolutionUniform = gl.getUniformLocation(program, 'uResolution');
    const textureAspectUniform = gl.getUniformLocation(program, 'uTextureAspect');
    let edgeProgress = 0;
    let fullProgress = 0;
    let previousTime = performance.now();
    let animationFrame = 0;
    let idleTimer = 0;
    let overlayVisible = false;
    let needsDraw = true;
    let sizeDirty = true;
    let previousPixelRatio = 0;
    let width = 1;
    let height = 1;
    const cssValues = new Map<string, string>();
    const writeCss = (name: string, value: string) => {
      if (cssValues.get(name) === value) return;
      cssValues.set(name, value);
      root.style.setProperty(name, value);
    };
    root.style.visibility = 'hidden';

    const schedule = () => {
      window.clearTimeout(idleTimer);
      if (animationFrame === 0) animationFrame = window.requestAnimationFrame(render);
    };
    const resize = () => { sizeDirty = true; needsDraw = true; schedule(); };

    const render = (now: number) => {
      const cpuOverlay = beginCpuSection('Weather DOM overlay');
      try {
      animationFrame = 0;
      if (document.visibilityState === 'hidden') return;
      const delta = Math.min((now - previousTime) / 1000, 0.1);
      previousTime = now;
      const weatherState = useGroundWeatherStore.getState();
      const effectiveWeather = weatherState.groundWeather
        ? weatherState.weather
        : weatherState.manualWeather;
      const weatherStrength = getWeatherFrostStrength(effectiveWeather);
      const biome = useBiomeStore.getState();
      const waterStrength = biome.isWater
        ? Math.min(1, Math.max(
          0,
          (biome.underwaterElapsed - WATER_MASK_DELAY_SECONDS) / WATER_MASK_FILL_SECONDS,
        ))
        : 0;

      let edgeTarget = 0;
      let fullTarget = 0;
      if (mode === 'auto') {
        edgeTarget = weatherStrength;
        fullTarget = waterStrength;
      } else if (mode === 'edge') {
        edgeTarget = Math.max(weatherStrength, waterStrength);
      } else {
        fullTarget = Math.max(weatherStrength, waterStrength);
      }

      const nextEdge = moveTowards(edgeProgress, edgeTarget, delta * (edgeTarget > edgeProgress ? 0.32 : 0.62));
      const nextFull = moveTowards(fullProgress, fullTarget, delta * (fullTarget > fullProgress ? 0.5 : 0.72));
      needsDraw ||= nextEdge !== edgeProgress || nextFull !== fullProgress;
      edgeProgress = nextEdge;
      fullProgress = nextFull;
      const totalProgress = Math.max(edgeProgress, fullProgress);
      writeCss('--frost-edge', edgeProgress.toFixed(4));
      writeCss('--frost-full', fullProgress.toFixed(4));
      writeCss('--frost-total', totalProgress.toFixed(4));

      const visible = totalProgress > 0 || edgeTarget > 0 || fullTarget > 0;
      if (visible !== overlayVisible) {
        overlayVisible = visible;
        root.style.visibility = visible ? 'visible' : 'hidden';
      }
      if (!visible) {
        idleTimer = window.setTimeout(schedule, 100);
        return;
      }

      const pixelRatio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
      if (sizeDirty || pixelRatio !== previousPixelRatio) {
        sizeDirty = false;
        previousPixelRatio = pixelRatio;
        width = Math.max(1, Math.round(canvas.clientWidth * pixelRatio));
        height = Math.max(1, Math.round(canvas.clientHeight * pixelRatio));
        needsDraw = true;
      }
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }

      if (needsDraw) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(program);
        gl.uniform1f(edgeUniform, edgeProgress);
        gl.uniform1f(fullUniform, fullProgress);
        gl.uniform2f(resolutionUniform, width, height);
        gl.uniform1f(textureAspectUniform, textureAspect);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        needsDraw = false;
      }
      if (edgeProgress === edgeTarget && fullProgress === fullTarget) idleTimer = window.setTimeout(schedule, 100);
      else schedule();
      } finally { endCpuSection(cpuOverlay); }
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', schedule);
    const unsubscribeWeather = useGroundWeatherStore.subscribe(schedule);
    const unsubscribeBiome = useBiomeStore.subscribe(schedule);
    schedule();

    return () => {
      window.cancelAnimationFrame(animationFrame);
      window.clearTimeout(idleTimer);
      observer.disconnect();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', schedule);
      unsubscribeWeather();
      unsubscribeBiome();
      image.onload = null;
      gl.deleteBuffer(positionBuffer);
      gl.deleteTexture(texture);
      gl.deleteProgram(program);
    };
  }, [mode]);

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className={`weather-screen-overlay${isNight ? ' weather-screen-overlay--night' : ''}`}
      data-frost-mode={mode}
      style={{ opacity: FROST_TEXTURE_OPACITY }}
    >
      <div className="weather-screen-overlay__edge-blur" />
      <div className="weather-screen-overlay__full-haze" />
      <canvas ref={canvasRef} className="weather-screen-overlay__frost" />
    </div>
  );
}
