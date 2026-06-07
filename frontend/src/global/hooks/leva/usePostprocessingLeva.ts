import { useControls } from "leva";

export const usePostprocessingLeva = () => {
  const { isActive } = useControls('Postprocessing', {
      isActive: true,
    });

  return { isPostprocessingActive: isActive };
}
