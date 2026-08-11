import { useControls } from "leva";

// 포스트프로세싱 활성화 제어
export const usePostprocessingLeva = () => {
  const isDisabledByQuery = new URLSearchParams(window.location.search).get('postprocessing') === 'false';
  const { isActive } = useControls('Postprocessing', {
    isActive: {
      value: !isDisabledByQuery,
    },
  });

  return { isPostprocessingActive: isActive && !isDisabledByQuery };
}
