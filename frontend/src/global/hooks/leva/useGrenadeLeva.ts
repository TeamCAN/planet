import { useControls } from "leva";
import { grenadePhysics, type GrenadePhysics } from "@/features/weapon/grenadePhysics";

const slider = (key: keyof GrenadePhysics, label: string, max: number, step: number) => ({
  label,
  value: grenadePhysics[key],
  min: 0,
  max,
  step,
  onChange: (value: number) => { grenadePhysics[key] = value; },
});

// 수류탄 물리 계수. 바꾼 뒤 새로 던지는 수류탄부터 적용된다.
export function useGrenadeLeva() {
  useControls("Grenade Physics", () => ({
    linearDamping: slider("linearDamping", "Linear Damping", 3, 0.01),
    angularDamping: slider("angularDamping", "Angular Damping", 20, 0.1),
    friction: slider("friction", "Friction", 3, 0.05),
    restitution: slider("restitution", "Restitution", 1, 0.01),
  }), { collapsed: true });
}
