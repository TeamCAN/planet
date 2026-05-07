import { trait } from 'koota';
import type { RapierRigidBody } from '@react-three/rapier';

export const NetworkRef = trait(() => ({}) as unknown as NetworkObject);

export class NetworkObject {
    peerId: string;
    private _rigidBody: RapierRigidBody;

    constructor(peerId: string, rigidBody: RapierRigidBody) {
        this.peerId = peerId;
        this._rigidBody = rigidBody;
    }

    get position() {
        return this._rigidBody.translation();
    }

    get rotation() {
        return this._rigidBody.rotation();
    }

    get rigidBody() {
        return this._rigidBody;
    }
}
