// 동일 snapshot의 큰 byte 비교를 나누고 비교 중 발생한 로컬 변경을 보수적으로 무효화
export async function snowSnapshotDiff(previous: Uint8Array, next: Uint8Array, revision: () => number, cancelled: () => boolean): Promise<boolean | null> {
  const initialRevision = revision();
  for (let start = 0; start < next.length; start += 65536) {
    if (cancelled()) return null;
    const end = Math.min(next.length, start + 65536);
    for (let i = start; i < end; i++) if (previous[i] !== next[i]) return true;
    if (end < next.length) await new Promise<void>(resolve => setTimeout(resolve, 0));
  }
  return revision() !== initialRevision;
}
