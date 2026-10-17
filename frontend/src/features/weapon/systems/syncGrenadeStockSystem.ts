import type { World } from "koota";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { ThrowableRef } from "@/core/traits/ThrowableRef";
import { useProgressionStore } from "@/features/progression/useProgressionStore";

// 수류탄 보유 수는 서버가 센다. 던질 때는 바로 줄여 보이고, 서버 응답이 올 때마다 그 값으로 맞춘다.
// 서버는 던지기를 거부할 때도 현재 보유 수를 돌려주므로, 둘이 어긋난 채로 남지 않는다.
export function syncGrenadeStockSystem(world: World) {
  const { receivedCount, snapshot } = useProgressionStore.getState();
  // 서버 스냅샷을 아직 받지 못했으면 로컬 보유 수를 그대로 둔다.
  if (receivedCount === 0) return;
  world.query(IsPlayer, ThrowableRef).updateEach(([, throwable]) => {
    if (throwable.appliedStockVersion === receivedCount) return;
    throwable.appliedStockVersion = receivedCount;
    throwable.carryCount = snapshot.stats.grenades;
  });
}
