import type { MobileIconShape } from '@/features/ui/components/mobileControlIcons';

export function MobileControlIcon({ shapes }: { shapes: MobileIconShape[] }) {
  return <svg className="mobile-controls__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    {shapes.map((shape, index) => 'd' in shape
      ? <path key={index} d={shape.d} />
      : <circle key={index} cx={shape.cx} cy={shape.cy} r={shape.r} />)}
  </svg>;
}
