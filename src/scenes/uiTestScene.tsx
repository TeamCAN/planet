import { useEffect } from 'react';
import { Physics } from '@react-three/rapier';
import { UiManager } from '@/features/ui/uiManager';
import { useUiManager } from '@/features/ui/stores/useUiManager';
import { Panel } from '@/features/ui/panel';
import { Button } from '@/features/ui/button';
import PlayerRenderer from '@/features/player/PlayerRenderer';
import CameraRenderer from '@/features/camera/CameraRenderer';
import WorldTick from '@/global/lifecycles/WorldTick';
import GroundRenderer from '@/global/components/GroundRenderer';
import { DynamicSphereObstacle } from '@/global/components/dynamicSphereObstacle';
import { DynamicBoxObstacle } from '@/global/components/dynamicBoxObstacle';
import { useObstacleStore } from '@/features/ui/stores/useObstacleStore';
import { ObstacleLayer } from '@/features/ui/stores/types';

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
  const addObstacle = useObstacleStore((state) => state.addObstacle);
  const clearObstacles = useObstacleStore((state) => state.clearObstacles);

  useEffect(() => {
    clearObstacles();

    addObstacle({
      id: 'sphere-1',
      position: [0, 10, 20],
      size: [10, 10, 10],
      type: 'sphere',
      layer: ObstacleLayer.Default,
    });

    addObstacle({
      id: 'box-1',
      position: [-15, 10, 20],
      size: [1, 1, 1],
      type: 'box',
      layer: ObstacleLayer.Default,
    });
  }, [addObstacle, clearObstacles]);

  return (
    <>
      <Physics gravity={[0, -9.81, 0]} interpolate={true}>
        <WorldTick />
        <CameraRenderer />
        <PlayerRenderer nametag="Player" />
        <GroundRenderer />
        <DynamicSphereObstacle id="sphere-1" position={[0, 10, 20]} />
        <DynamicBoxObstacle id="box-1" position={[-15, 10, 20]} />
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
