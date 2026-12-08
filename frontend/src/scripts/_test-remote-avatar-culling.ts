import assert from 'node:assert/strict';
import { Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { avatarBehindPlanet, avatarDistancePolicy, registerRemoteAvatar, setRemoteAvatarCullingEnabled,
  updateRemoteAvatarCulling, withRemoteAvatarCulling } from '../features/player/remoteAvatarCulling';

const main = new PerspectiveCamera(70, 1, .1, 500);
const rear = new PerspectiveCamera(70, 1, .1, 500); rear.rotation.y = Math.PI;
const root = new Group(), detail = new Group(), label = new Group(), body = new Mesh();
detail.userData.remoteAvatarDetail = true;
label.userData.remoteAvatarLabel = true;
body.castShadow = true;
body.userData.remoteAvatarShadow = true;
root.add(detail, label, body);
const state = { visible: true, animationInterval: 0 };
const unregister = registerRemoteAvatar(root, () => true, state);
try {
  root.position.set(0, 0, -20);
  updateRemoteAvatarCulling(main);
  assert(root.visible && detail.visible && body.castShadow, 'near visible avatars retain appearance and shadows');
  root.position.z = -150;
  updateRemoteAvatarCulling(main);
  assert(root.visible && !detail.visible && !body.castShadow, 'distant avatars retain a body silhouette');
  assert(label.visible, 'names remain visible beyond the accessory detail range');
  root.position.z = -230; updateRemoteAvatarCulling(main); assert(!label.visible);
  root.position.z = -210; updateRemoteAvatarCulling(main); assert(!label.visible, 'name hysteresis prevents flicker');
  root.position.z = -180; updateRemoteAvatarCulling(main); assert(label.visible, 'names return inside 187.5 meters');
  root.position.z = -84; updateRemoteAvatarCulling(main);
  assert(!detail.visible, 'distance hysteresis prevents detail flicker');
  root.position.z = -70; updateRemoteAvatarCulling(main);
  assert(detail.visible, 'detail returns on approach');
  root.position.z = 15; updateRemoteAvatarCulling(main);
  assert(root.visible && body.castShadow && !detail.visible, 'near offscreen casters retain useful shadows');
  assert.equal(state.visible, false);
  assert.equal(state.animationInterval, 1 / 15);
  root.position.z = 150; updateRemoteAvatarCulling(main);
  assert(!root.visible && !body.castShadow);
  assert.equal(state.animationInterval, Infinity);
  for (const fail of [false, true]) {
    const render = () => withRemoteAvatarCulling(rear, () => {
      assert(root.visible && !detail.visible && label.visible && !body.castShadow, 'main-hidden peers and names must be visible to the mirror');
      if (fail) throw new Error('mirror render failed');
    });
    if (fail) assert.throws(render, /mirror render failed/); else render();
    assert(!root.visible && !detail.visible && !label.visible && !body.castShadow, 'main flags restored after either mirror outcome');
  }
  root.position.z = -20; updateRemoteAvatarCulling(main);
  assert(root.visible && detail.visible && body.castShadow, 'returning peers recover all visual flags');
  setRemoteAvatarCullingEnabled(false);
  root.position.z = 150; updateRemoteAvatarCulling(main);
  assert(root.visible && detail.visible && body.castShadow, 'A/B override restores original visuals');
  setRemoteAvatarCullingEnabled(true);
  updateRemoteAvatarCulling(main);
  assert(!root.visible);
  assert.deepEqual(avatarDistancePolicy(50 ** 2, true, true), { detailed: true, shadowed: true });
  assert.deepEqual(avatarDistancePolicy(50 ** 2, false, false), { detailed: true, shadowed: false });
  assert(avatarBehindPlanet(new Vector3(0, 510, 0), new Vector3(0, -500, 0)));
  assert(!avatarBehindPlanet(new Vector3(0, 510, 0), new Vector3(20, 500, 0)));
  assert(!avatarBehindPlanet(new Vector3(0, 510, 0), new Vector3(433, 250, 0)), 'a visible horizon silhouette must survive');
  assert(!avatarBehindPlanet(new Vector3(0, 0, 0), new Vector3(0, -500, 0)), 'disable core occlusion inside the planet');
} finally { unregister(); setRemoteAvatarCullingEnabled(true); }
// Unregistered/inactive preparation objects must never be hidden by a stale registry entry.
root.visible = true; updateRemoteAvatarCulling(main); assert(root.visible);
const unregisterInactive = registerRemoteAvatar(root, () => false, state);
updateRemoteAvatarCulling(main); assert(root.visible);
unregisterInactive();
root.visible = detail.visible = body.castShadow = false;
const unregisterPreparation = registerRemoteAvatar(root, () => false, state);
assert(root.visible && detail.visible && body.castShadow, 'inactive GPU preparation restores previously culled details and casters');
unregisterPreparation();
const pose = new Vector3(0, 0, -150);
const unregisterPose = registerRemoteAvatar(root, () => true, state, () => pose);
updateRemoteAvatarCulling(main); assert(root.visible, 'current interpolated pose supplies culling bounds');
pose.z = 150; updateRemoteAvatarCulling(main); assert(!root.visible, 'pose changes are reflected without a hierarchy walk');
unregisterPose();
console.log('Remote avatar frustum/distance/horizon culling, shadow retention, hysteresis, rear-pass restoration and re-entry passed');
