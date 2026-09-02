import { TIME_FOG_COLORS } from '@/features/time/constants';

export function SnowAtmosphere() {
  return (
    <fog
      attach="fog"
      args={[TIME_FOG_COLORS.day, 60, 340]}
    />
  );
}
