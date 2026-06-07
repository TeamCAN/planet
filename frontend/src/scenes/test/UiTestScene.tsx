import { Physics } from '@react-three/rapier';
import { UiManager } from '@/features/ui/UiManager';
import { useUiManager } from '@/features/ui/stores/useUiManager';
import { Panel } from '@/features/ui/components/Panel';
import { Button } from '@/features/ui/components/Button';
import PlayerRenderer from '@/features/player/PlayerRenderer';
import BasicCameraRenderer from '@/features/camera/BasicCameraRenderer';
import WorldTick from '@/global/lifecycles/WorldTick';
import GroundRenderer from '@/global/components/canvas/models/GroundRenderer';
import { DynamicSphereObstacle } from '@/global/components/canvas/models/DynamicSphereObstacle';
import { DynamicBoxObstacle } from '@/global/components/canvas/models/DynamicBoxObstacle';
import { ObstacleLayer } from '@/features/ui/stores/types';
import { Html } from '@react-three/drei';
import type { MapMode } from '@/features/ui/components/Minimap';
import { Hud } from '@/features/ui/Hud';

function TestControls() {
  const { togglePanel, showPanel } = useUiManager();

  return (
    <Panel id="controls" position={[0, -1, 0]} size={[3.5, 2]} rotateMode="billboard" color="#2a2a3e">
      <Button label="Toggle Billboard" onClick={() => togglePanel('billboard')} position={[0, 0.5, 0]} size={[2.8, 0.5]} />
      <Button label="Toggle Fixed" onClick={() => togglePanel('fixed')} position={[0, -0.1, 0]} size={[2.8, 0.5]} />
      <Button label="Show Both" onClick={() => { showPanel('billboard'); showPanel('fixed'); }} position={[0, -0.7, 0]} size={[2.8, 0.5]} />
    </Panel>
  );
}

function BillboardPanel() {
  const { hidePanel } = useUiManager();

  return (
    <Panel id="billboard" position={[-6, -3, -4]} size={[3, 2]} rotateMode="billboard" color="#1a3a2e">
      <Button label="Billboard" onClick={() => {}} position={[0, 0.6, 0]} size={[2, 0.4]} />
      <Button label="Close" onClick={() => hidePanel('billboard')} position={[0, -0.2, 0]} size={[1.5, 0.4]} />
    </Panel>
  );
}

function FixedPanel() {
  const { hidePanel } = useUiManager();

  return (
    <Panel id="fixed" position={[6, -3, -4]} size={[3, 2]} rotation={[0, -0.8, 0]} color="#3a1a2e">
      <Button label="Fixed" onClick={() => {}} position={[0, 0.6, 0]} size={[2, 0.4]} />
      <Button label="Close" onClick={() => hidePanel('fixed')} position={[0, -0.2, 0]} size={[1.5, 0.4]} />
    </Panel>
  );
}

export default function UiTestScene() {
  // Determine map mode based on scene
  // Use 'spherical' for planet-based scenes, 'flat' for test/flat scenes
  const getMapMode = (sceneName: string): MapMode => {
    if (sceneName.toLowerCase().includes('planet')) {
      return 'spherical';
    }
    return 'flat';
  };

  const mapMode = getMapMode("planet");
  return (
    <>
      <Html>
        <Hud mapMode={mapMode} />
      </Html>
      <Physics gravity={[0, -9.81, 0]} interpolate={true}>
        <WorldTick />
        <BasicCameraRenderer />
        <PlayerRenderer nametag="Player" />
        <GroundRenderer />
        <DynamicSphereObstacle id="sphere-1" position={[0, 10, 20]} layer={ObstacleLayer.Default} />
        <DynamicBoxObstacle id="box-1" position={[-15, 10, 20]} layer={ObstacleLayer.Default} />
      </Physics>
      <UiManager>
        <TestControls />
        <BillboardPanel />
        <FixedPanel />
      </UiManager>
      <ambientLight color={"white"} intensity={1} />
    </>
  );
}
