import { useEffect, useRef } from "react"
import * as THREE from "three"
import { createPortal, useFrame, useThree } from "@react-three/fiber"

type CommonProps = {
  lightPosition: [number, number, number];
  lightDistance?: number;
  intensity?: number;
  frustumSize?: number;
  mapSize?: number;
  shadowBias?: number;
  shadowNormalBias?: number;
};

type DynamicProps = CommonProps & {
  type: 'dynamic';
};

type StaticProps = CommonProps & {
  type: 'static';
  bakeDelayMs?: number;
};

export type ShadowCasterProps = DynamicProps | StaticProps;

export function ShadowCaster(props: ShadowCasterProps) {
  if (props.type === 'static') return <StaticShadowCaster {...props} />;
  return <DynamicShadowCaster {...props} />;
}

const _dir = new THREE.Vector3();
function computeLightPos(
  out: THREE.Vector3,
  tx: number, ty: number, tz: number,
  lightPosition: [number, number, number],
  lightDistance: number,
) {
  _dir.set(
    lightPosition[0] - tx,
    lightPosition[1] - ty,
    lightPosition[2] - tz,
  );
  if (_dir.lengthSq() < 1e-8) _dir.set(0, 1, 0);
  else _dir.normalize();
  out.set(tx, ty, tz).addScaledVector(_dir, lightDistance);
}

type CasterMesh = THREE.Mesh & {
  userData: {
    __scOwner?: THREE.Camera;
    __scSavedMV?: THREE.Matrix4;
  };
};

function sharedOnBeforeShadow(
  _renderer: THREE.WebGLRenderer,
  obj: THREE.Object3D,
  _camera: THREE.Camera,
  shadowCamera: THREE.Camera,
) {
  const m = obj as CasterMesh;
  const owner = m.userData.__scOwner;
  if (!owner || owner !== shadowCamera) {
    m.userData.__scSavedMV = m.modelViewMatrix.clone();
    m.modelViewMatrix.makeScale(0, 0, 0);
  }
}

function sharedOnAfterShadow(
  _renderer: THREE.WebGLRenderer,
  obj: THREE.Object3D,
) {
  const m = obj as CasterMesh;
  if (m.userData.__scSavedMV) {
    m.modelViewMatrix.copy(m.userData.__scSavedMV);
    delete m.userData.__scSavedMV;
  }
}

function installSharedHandlers(scene: THREE.Object3D) {
  scene.traverse((c) => {
    const m = c as CasterMesh;
    if (!m.isMesh || !m.castShadow) return;
    if (m.onBeforeShadow !== sharedOnBeforeShadow) {
      m.onBeforeShadow = sharedOnBeforeShadow;
      m.onAfterShadow = sharedOnAfterShadow;
    }
  });
}

const staticRebakeFns = new Set<() => void>();
function notifyStaticRebake() {
  staticRebakeFns.forEach((fn) => fn());
}

function countTaggedMeshes(scene: THREE.Object3D): number {
  let n = 0;
  scene.traverse((c) => {
    const m = c as CasterMesh;
    if (m.isMesh && m.castShadow && m.onBeforeShadow === sharedOnBeforeShadow) n++;
  });
  return n;
}

function useShadowOwnerTagging(
  selfRef: React.RefObject<THREE.Group>,
  lightRef: React.RefObject<THREE.DirectionalLight>,
) {
  const { scene } = useThree();
  const ownedRef = useRef<CasterMesh[]>([]);
  const frameRef = useRef(0);

  useEffect(() => {
    const apply = () => {
      const light = lightRef.current;
      const self = selfRef.current;
      if (!light || !self) return;
      const myShadowCamera = light.shadow.camera;

      const parent = self.parent;
      if (parent) {
        parent.traverse((c) => {
          const m = c as CasterMesh;
          if (!m.isMesh || !m.castShadow) return;
          m.userData.__scOwner = myShadowCamera;
          if (!ownedRef.current.includes(m)) ownedRef.current.push(m);
        });
      }

      installSharedHandlers(scene);
    };

    apply();
    notifyStaticRebake();
    const id = setTimeout(() => {
      apply();
      notifyStaticRebake();
    }, 1500);

    return () => {
      clearTimeout(id);
      ownedRef.current.forEach((m) => {
        delete m.userData.__scOwner;
        delete m.userData.__scSavedMV;
      });
      ownedRef.current = [];
      notifyStaticRebake();
    };
  }, [scene]);

  useFrame(() => {
    frameRef.current++;
    if (frameRef.current % 30 !== 0) return;
    const before = countTaggedMeshes(scene);
    installSharedHandlers(scene);
    const after = countTaggedMeshes(scene);
    if (after !== before) notifyStaticRebake();
  });
}

function DynamicShadowCaster({
  lightPosition,
  lightDistance = 30,
  intensity = 1.2,
  frustumSize = 60,
  mapSize = 4096,
  shadowBias = -0.0005,
  shadowNormalBias = 0.05,
}: DynamicProps) {
  const { scene } = useThree();
  const selfRef = useRef<THREE.Group>(null!);
  const lightRef = useRef<THREE.DirectionalLight>(null!);
  const lightTarget = useRef(new THREE.Object3D());
  const wp = useRef(new THREE.Vector3());

  useShadowOwnerTagging(selfRef, lightRef);

  useFrame(() => {
    if (!selfRef.current || !lightRef.current) return;
    selfRef.current.updateWorldMatrix(true, false);
    selfRef.current.getWorldPosition(wp.current);

    computeLightPos(
      lightRef.current.position,
      wp.current.x, wp.current.y, wp.current.z,
      lightPosition, lightDistance,
    );
    lightTarget.current.position.copy(wp.current);
    lightRef.current.target = lightTarget.current;
    lightTarget.current.updateMatrixWorld();
  });

  return (
    <>
      <group ref={selfRef} />
      {createPortal(
        <>
          <primitive object={lightTarget.current} />
          <directionalLight
            ref={lightRef}
            castShadow
            intensity={intensity}
            shadow-mapSize={[mapSize, mapSize]}
            shadow-camera-left={-frustumSize}
            shadow-camera-right={frustumSize}
            shadow-camera-top={frustumSize}
            shadow-camera-bottom={-frustumSize}
            shadow-camera-near={0.5}
            shadow-camera-far={lightDistance * 2 + frustumSize}
            shadow-bias={shadowBias}
            shadow-normalBias={shadowNormalBias}
          />
        </>,
        scene,
      )}
    </>
  );
}

function StaticShadowCaster({
  lightPosition,
  lightDistance = 30,
  intensity = 1.0,
  frustumSize = 60,
  mapSize = 4096,
  shadowBias = -0.0005,
  shadowNormalBias = 0.05,
  bakeDelayMs = 1000,
}: StaticProps) {
  const { scene } = useThree();
  const selfRef = useRef<THREE.Group>(null!);
  const lightRef = useRef<THREE.DirectionalLight>(null!);
  const lightTarget = useRef(new THREE.Object3D());

  useShadowOwnerTagging(selfRef, lightRef);

  useEffect(() => {
    const light = lightRef.current;
    if (!light) return;

    light.shadow.autoUpdate = false;
    light.shadow.camera.updateProjectionMatrix();

    const updateAndBake = () => {
      if (!selfRef.current || !lightRef.current) return;
      selfRef.current.updateWorldMatrix(true, false);
      const wp = new THREE.Vector3();
      selfRef.current.getWorldPosition(wp);

      computeLightPos(
        lightRef.current.position,
        wp.x, wp.y, wp.z,
        lightPosition, lightDistance,
      );
      lightTarget.current.position.copy(wp);
      lightTarget.current.updateMatrixWorld();
      lightRef.current.target = lightTarget.current;
      lightRef.current.shadow.needsUpdate = true;
    };

    updateAndBake();
    const id = setTimeout(updateAndBake, bakeDelayMs);

    staticRebakeFns.add(updateAndBake);
    return () => {
      clearTimeout(id);
      staticRebakeFns.delete(updateAndBake);
    };
  }, [
    lightPosition[0], lightPosition[1], lightPosition[2],
    lightDistance,
    bakeDelayMs,
  ]);

  return (
    <>
      <group ref={selfRef} />
      {createPortal(
        <>
          <primitive object={lightTarget.current} />
          <directionalLight
            ref={lightRef}
            castShadow
            intensity={intensity}
            shadow-mapSize={[mapSize, mapSize]}
            shadow-camera-left={-frustumSize}
            shadow-camera-right={frustumSize}
            shadow-camera-top={frustumSize}
            shadow-camera-bottom={-frustumSize}
            shadow-camera-near={0.5}
            shadow-camera-far={lightDistance * 2 + frustumSize}
            shadow-bias={shadowBias}
            shadow-normalBias={shadowNormalBias}
          />
        </>,
        scene,
      )}
    </>
  );
}
