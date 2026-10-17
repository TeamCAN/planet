import * as THREE from "three";
import { playerSettings } from "@/features/player/constants";

const STANDING_EXTENT = playerSettings.standingCollider.halfHeight + playerSettings.standingCollider.radius;
const MIN_BODY_SCALE = 0.5;

export function clampBodyScale(value: number | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? THREE.MathUtils.clamp(value, MIN_BODY_SCALE, 1) : 1;
}

// 작아지기 증강의 몸 크기를 자세 배율에 곱한다. 몸 중심 기준으로 줄면 발이 뜨므로 줄어든 만큼 내려 땅에 붙인다.
export function applyBodyScale(scale: THREE.Vector3, offset: THREE.Vector3, bodyScale: number) {
  scale.multiplyScalar(bodyScale);
  offset.y -= (1 - bodyScale) * STANDING_EXTENT;
}
