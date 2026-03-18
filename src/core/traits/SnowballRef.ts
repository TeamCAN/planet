import { trait } from "koota";
import type { RapierRigidBody } from "@react-three/rapier";

export const SnowballRef = trait(() => ({
    rigidBody: null as RapierRigidBody | null
}));
