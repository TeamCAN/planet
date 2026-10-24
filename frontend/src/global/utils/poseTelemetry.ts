import { getCpuProfilerSession, isCpuFrameProfilerActive, recordCpuMarker, setCpuGauge } from './cpuFrameProfiler';

type Channel = 'look' | 'move' | 'weapon';
type Stage = 'body' | 'camera' | 'weapon input' | 'aim' | 'muzzle';
interface Input { revision: number; at: number }
let session = -1;
const inputs: Record<Channel, Input> = { look: { revision: 0, at: 0 }, move: { revision: 0, at: 0 }, weapon: { revision: 0, at: 0 } };
const stages = new Map<Stage, { revision: number; pose: number[]; input: Input; channel: Channel }>();
const submitted: Record<Channel, number> = { look: 0, move: 0, weapon: 0 };
const EMPTY_POSE: readonly number[] = [];
function active(): boolean {
  if (!isCpuFrameProfilerActive()) return false;
  if (session !== getCpuProfilerSession()) {
    session = getCpuProfilerSession(); stages.clear();
    for (const channel of ['look', 'move', 'weapon'] as const) { inputs[channel] = { revision: 0, at: 0 }; submitted[channel] = 0; }
  }
  return true;
}
export function markPoseInput(channel: Channel): void {
  if (!active()) return;
  inputs[channel] = { revision: inputs[channel].revision + 1, at: performance.now() };
  recordCpuMarker('Pose input', { channel, inputRevision: inputs[channel].revision });
}
export function markPoseStage(stage: Stage, channel: Channel, pose: readonly number[] = EMPTY_POSE): void {
  if (!active()) return;
  const previous = stages.get(stage), input = inputs[channel];
  const changed = !previous || previous.pose.length !== pose.length || pose.some((value, i) => value !== previous.pose[i]);
  const revision = (previous?.revision ?? 0) + Number(changed);
  if (!changed && previous?.input.revision === input.revision) return;
  stages.set(stage, { revision, pose: changed ? [...pose] : previous!.pose, input, channel });
  if (changed || previous?.input.revision !== input.revision) recordCpuMarker('Pose stage', {
    stage, channel, poseRevision: revision, inputRevision: input.revision,
    inputAgeMs: input.revision ? performance.now() - input.at : 0,
  });
}

// GPU 완료·디스플레이 표시와 구분한 최신 소비 입력의 render 제출 지연
export function markPoseRenderSubmit(): void {
  if (!active()) return;
  for (const stage of ['body', 'camera', 'muzzle'] as const) {
    const state = stages.get(stage);
    if (!state || state.input.revision <= submitted[state.channel]) continue;
    submitted[state.channel] = state.input.revision;
    const latency = Math.max(0, performance.now() - state.input.at);
    setCpuGauge(`inputSubmitMs:${state.channel}`, latency);
    recordCpuMarker('Input render submit', { channel: state.channel, inputRevision: state.input.revision, latencyMs: latency,
      bodyRevision: stages.get('body')?.revision ?? 0, cameraRevision: stages.get('camera')?.revision ?? 0, muzzleRevision: stages.get('muzzle')?.revision ?? 0 });
  }
}
