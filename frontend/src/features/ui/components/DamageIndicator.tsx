import { useEffect, useRef } from 'react';
import { Quaternion, Vector3 } from 'three';
import { useCameraStore } from '@/features/camera/stores/useCameraStore';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import { getDamageDirectionAngle } from '@/features/player/damage/damageDirection';
import { subscribeDamageFeedbackResets } from '@/features/player/damage/damageFeedbackLifecycle';
import { getDamageFeedbackOpacity } from '@/features/player/damage/damageFeedbackPresentation';
import { useDamageFeedbackStore } from '@/features/player/damage/useDamageFeedbackStore';
import '@/features/ui/styles/damage-indicator.css';

export function DamageIndicator() {
  const arcs = useRef<Array<SVGPathElement | null>>([]);
  const edge = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const stopResets = subscribeDamageFeedbackResets();
    const up = new Vector3();
    const cameraRotation = new Quaternion();
    let frameId = 0;
    const hide = () => {
      for (const arc of arcs.current) if (arc) arc.style.opacity = '0';
      if (edge.current) edge.current.style.opacity = '0';
    };
    const schedule = () => {
      if (!frameId && !document.hidden && useDamageFeedbackStore.getState().hits.length) {
        frameId = requestAnimationFrame(update);
      }
    };
    const update = (now: number) => {
      frameId = 0;
      if (document.hidden) { hide(); return; }
      const { hits } = useDamageFeedbackStore.getState();
      const cameraState = useCameraStore.getState();
      const camera = cameraState.isDebugCamera
        ? cameraState.debugCameraRef ?? cameraState.basicCameraRef : cameraState.basicCameraRef;
      up.fromArray(usePlayerStatsStore.getState().position);
      if (up.lengthSq() < 1e-8 && camera) up.copy(camera.up);
      up.normalize();
      camera?.getWorldQuaternion(cameraRotation);
      let edgeOpacity = 0;
      let live = false;
      for (let index = 0; index < 3; index++) {
        const arc = arcs.current[index];
        const hit = hits[index];
        if (!arc) continue;
        arc.style.opacity = '0';
        if (!hit) continue;
        const opacity = getDamageFeedbackOpacity(hit, now);
        if (opacity <= 0) continue;
        live = true;
        const intensity = Math.min(1, hit.damage / 50);
        const strength = opacity * (0.65 + intensity * 0.35);
        const angle = hit.direction && camera ? getDamageDirectionAngle(hit.direction, cameraRotation, up) : null;
        if (!hit.direction || (camera && angle === null)) {
          edgeOpacity = Math.max(edgeOpacity, strength);
        } else if (angle !== null) {
          arc.setAttribute('transform', `rotate(${angle * 180 / Math.PI} 80 80)`);
          arc.style.strokeWidth = String(4 + intensity * 3);
          arc.style.opacity = String(strength);
        }
      }
      if (edge.current) edge.current.style.opacity = String(edgeOpacity);
      if (live) schedule();
      else useDamageFeedbackStore.getState().clear();
    };
    const onHitsChanged = () => {
      if (!useDamageFeedbackStore.getState().hits.length) {
        cancelAnimationFrame(frameId);
        frameId = 0;
        hide();
      } else schedule();
    };
    const onVisibilityChanged = () => {
      if (document.hidden) {
        cancelAnimationFrame(frameId);
        frameId = 0;
        hide();
      } else schedule();
    };
    const unsubscribeHits = useDamageFeedbackStore.subscribe(onHitsChanged);
    document.addEventListener('visibilitychange', onVisibilityChanged);
    schedule();
    return () => {
      unsubscribeHits();
      document.removeEventListener('visibilitychange', onVisibilityChanged);
      cancelAnimationFrame(frameId);
      stopResets();
    };
  }, []);

  return (
    <div className="damage-indicator" aria-hidden="true">
      <div ref={edge} className="damage-indicator__edge" />
      <svg className="damage-indicator__ring" viewBox="0 0 160 160">
        {[0, 1, 2].map(index => (
          <path key={index} ref={element => { arcs.current[index] = element; }}
            className="damage-indicator__arc" d="M 49.571 14.746 A 72 72 0 0 1 110.429 14.746" />
        ))}
      </svg>
    </div>
  );
}
