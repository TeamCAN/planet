// 수류탄 물리 계수. leva에서 바꾸면 그 뒤에 던지는 수류탄부터 적용된다.
export const grenadePhysics = {
  linearDamping: 0.18,
  // 공 모양 충돌체는 회전이 줄지 않으면 마찰이 회전으로만 바뀌어 끝없이 구른다.
  // 회전을 빨리 죽여 착지 후 미끄러지다 마찰로 곧 멈추게 한다.
  angularDamping: 4,
  friction: 1.2,
  restitution: 0.1,
};

export type GrenadePhysics = typeof grenadePhysics;
