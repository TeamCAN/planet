import { useCallback, useEffect, useRef } from "react"
import * as THREE from "three"
import { useFrame, useThree } from "@react-three/fiber"
import { CSM } from "three/examples/jsm/csm/CSM.js"

type Props = {
  /** 광원 방향 (정규화 안 해도 됨). default: 위쪽-비스듬한 햇빛. */
  lightDirection?: [number, number, number]
  lightIntensity?: number
  lightColor?: THREE.ColorRepresentation
  /** Cascade 개수. 많을수록 품질↑ 비용↑. 기본 4. */
  cascades?: number
  /** Cascade별 shadow map 해상도. 기본 4096. */
  shadowMapSize?: number
  /** 가까운 cascade부터 적용할 shadow map 해상도. */
  cascadeShadowMapSizes?: number[]
  /** 그림자 적용 최대 거리. 카메라 far보다 작아야 함. 기본 300. */
  maxFar?: number
  shadowBias?: number
  shadowNormalBias?: number
  /** Cascade 분할 방식. */
  mode?: 'uniform' | 'logarithmic' | 'practical'
  /** Cascade 경계에서 그림자 fade. 경계가 보이는 현상 완화. 기본 true. */
  fade?: boolean
  /** 매 프레임 광원 위치, 목표점, 색상과 세기를 제공하는 함수 */
  getLightState?: () => {
    position: THREE.Vector3Like
    target: THREE.Vector3Like
    color?: THREE.ColorRepresentation
    intensity?: number
  }
}

const DEFAULT_CASCADE_SHADOW_MAP_SIZES = [4096, 2048, 2048]

export function CSMProvider({
  lightDirection = [-1, -2, -0.8],
  lightIntensity = 1.2,
  lightColor = '#ffffff',
  cascades = 3,
  shadowMapSize = 4096,
  cascadeShadowMapSizes = DEFAULT_CASCADE_SHADOW_MAP_SIZES,
  maxFar = 150,
  shadowBias = -0.000001,
  shadowNormalBias = 0,
  mode = 'practical',
  fade = false,
  getLightState,
}: Props) {
  const { scene, camera, gl } = useThree()
  const csmRef = useRef<CSM | null>(null)
  const setupRef = useRef<WeakSet<THREE.Material>>(new WeakSet())
  const originalOBCRef = useRef<Map<THREE.Material, THREE.Material['onBeforeCompile']>>(new Map())
  const frameRef = useRef(0)
  const initialCameraRef = useRef(camera)
  const dynamicDirectionRef = useRef(new THREE.Vector3())
  const dynamicPositionRef = useRef(new THREE.Vector3())
  const [lightX, lightY, lightZ] = lightDirection

  // Creates the CSM instance on mount/dependency change, and tears it down (restoring
  // the renderer's previous shadow map settings) on unmount.
  useEffect(() => {
    const initialCamera = initialCameraRef.current
    if (!(initialCamera as THREE.PerspectiveCamera).isPerspectiveCamera) {
      console.warn('[CSMProvider] expects a PerspectiveCamera')
      return
    }

    // CSM용 shadow map 타입 변경 전 기존 설정 보관
    const prevShadowMapType = gl.shadowMap.type
    gl.shadowMap.type = THREE.BasicShadowMap
    gl.shadowMap.needsUpdate = true

    const dir = new THREE.Vector3(
      lightX, lightY, lightZ
    ).normalize()

    const csm = new CSM({
      maxFar,
      cascades,
      shadowMapSize,
      lightDirection: dir,
      camera: initialCamera as THREE.PerspectiveCamera,
      parent: scene,
      mode,
      lightIntensity,
    })

    csm.fade = fade

    csm.lights.forEach((l, index) => {
      l.color.set(lightColor)
      const cascadeSize = cascadeShadowMapSizes[index] ?? shadowMapSize
      l.shadow.mapSize.set(cascadeSize, cascadeSize)
      l.shadow.bias = shadowBias
      l.shadow.normalBias = shadowNormalBias
    })

    csmRef.current = csm

    return () => {
      csm.remove()
      csm.dispose()
      // CSM dispose가 삭제한 기존 material shader hook 복원
      originalOBCRef.current.forEach((onBeforeCompile, material) => {
        material.onBeforeCompile = onBeforeCompile
        material.needsUpdate = true
      })
      csmRef.current = null
      setupRef.current = new WeakSet()
      originalOBCRef.current = new Map()
      gl.shadowMap.type = prevShadowMapType
      gl.shadowMap.needsUpdate = true
    }
  }, [
    scene, gl, cascades, shadowMapSize, cascadeShadowMapSizes, maxFar, lightIntensity, lightColor, mode, fade,
    lightX, lightY, lightZ,
    shadowBias, shadowNormalBias,
  ])

  const setupMaterials = useCallback(() => {
    const csm = csmRef.current
    if (!csm) return
    scene.traverse((c) => {
      const m = c as THREE.Mesh
      if (!m.isMesh) return
      const mats = Array.isArray(m.material) ? m.material : [m.material]
      mats.forEach((mat) => {
        if (!mat || setupRef.current.has(mat)) return
        // 기존 onBeforeCompile 백업
        const prevOBC = mat.onBeforeCompile
        originalOBCRef.current.set(mat, prevOBC)
        csm.setupMaterial(mat)
        const csmOBC = mat.onBeforeCompile
        if (prevOBC && prevOBC !== csmOBC && prevOBC !== THREE.Material.prototype.onBeforeCompile) {
          // CSM이 설치한 핸들러를 wrap해 기존 핸들러도 호출
          mat.onBeforeCompile = function (shader, renderer) {
            csmOBC.call(this, shader, renderer)
            prevOBC.call(this, shader, renderer)
          }
        }
        setupRef.current.add(mat)
        mat.needsUpdate = true
      })
    })
  }, [scene])

  // Runs material setup once immediately and again after a delay, to catch meshes
  // that mount asynchronously after the initial scene traversal.
  useEffect(() => {
    if (!csmRef.current) return
    setupMaterials()
    const id = setTimeout(setupMaterials, 1500)
    return () => clearTimeout(id)
  }, [setupMaterials])

  useFrame(({ camera: currentCamera }) => {
    const csm = csmRef.current
    if (!csm) return
    // Keep CSM tracking whichever camera r3f is currently rendering with.
    if (csm.camera !== currentCamera && (currentCamera as THREE.PerspectiveCamera).isPerspectiveCamera) {
      csm.camera = currentCamera as THREE.PerspectiveCamera
    }
    const lightState = getLightState?.()
    if (lightState) {
      dynamicDirectionRef.current
        .set(lightState.target.x, lightState.target.y, lightState.target.z)
        .sub(dynamicPositionRef.current.set(
          lightState.position.x,
          lightState.position.y,
          lightState.position.z,
        ))
        .normalize()
      csm.lightDirection.copy(dynamicDirectionRef.current)
      csm.lights.forEach((light) => {
        if (lightState.color !== undefined) light.color.set(lightState.color)
        if (lightState.intensity !== undefined) light.intensity = lightState.intensity
      })
    }
    csm.update()
    frameRef.current++
    // 30프레임마다 새 material 발견 시 setupMaterial 적용 (비동기 mount 대응)
    if (frameRef.current % 30 === 0) setupMaterials()
  })

  return null
}
