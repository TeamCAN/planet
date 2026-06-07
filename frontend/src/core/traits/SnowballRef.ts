import { trait } from 'koota';
import type { RapierRigidBody } from '@react-three/rapier';
import { snowballSettings } from '@/features/snowball/constants';

export const SnowballRef = trait(() => ({}) as unknown as SnowballObject);

export class SnowballObject {
    snowballId: string;
    private _rigidBody: RapierRigidBody;
    radius: number;

    constructor(snowballId: string, rigidBody: RapierRigidBody) {
        this.snowballId = snowballId;
        this._rigidBody = rigidBody;
        this.radius = snowballSettings.initialRadius;
    }

    get position() {
        return this._rigidBody.translation();
    }

    get rigidBody() {
        return this._rigidBody;
    }
}
