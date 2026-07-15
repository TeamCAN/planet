import { useControls } from "leva";

// Leva debug panel toggle for enabling/disabling postprocessing effects
export const usePostprocessingLeva = () => {
  const { isActive } = useControls('Postprocessing', {
      isActive: true,
    });

  return { isPostprocessingActive: isActive };
}
