import { useIsScopedIn } from "@/features/weapon/heldWeaponAim";
import "@/features/ui/styles/weapon-hud.css";

// 조준경으로 조준하는 동안 화면 가장자리를 가리고 십자선을 그린다.
export function SniperScopeOverlay() {
  const scoped = useIsScopedIn();
  if (!scoped) return null;
  return (
    <div className="sniper-scope" aria-hidden="true">
      <span className="sniper-scope__line sniper-scope__line--horizontal" />
      <span className="sniper-scope__line sniper-scope__line--vertical" />
    </div>
  );
}
