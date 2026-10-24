import type { Plugin } from 'vite';

export function patchVfxUpdate(source: string): string {
  const original = 'void system.update(delta);';
  const setup = 'const spawn = useCallback(';
  if (source.split(original).length !== 2) throw new Error('r3f-vfx update hook changed: review the dormancy adapter');
  if (source.split(setup).length !== 2) throw new Error('r3f-vfx spawn hook changed: review the dormancy adapter');
  return `import { prepareVfxDormancy, updateDormantVfx } from '@/features/graphic/effects/vfxDormancy';\n${source
    .replace(setup, `prepareVfxDormancy(system);\n    ${setup}`)
    .replace(original, 'void updateDormantVfx(system, delta);')}`;
}

// 설치 파일 수정 없이 검증한 r3f-vfx 프레임 훅 하나에만 adapter 연결
export function vfxDormancyPlugin(): Plugin {
  return {
    name: 'vfx-runtime-dormancy',
    enforce: 'pre',
    transform(source, id) {
      if (!id.split('?')[0].replace(/\\/g, '/').endsWith('/r3f-vfx/dist/index.js')) return null;
      return { code: patchVfxUpdate(source), map: null };
    },
  };
}
