import type { Plugin } from 'vite';

export function patchVfxSpriteGeometry(source: string): string {
  const constructions = [...source.matchAll(/const (\w+) = new [\w$]+\.Sprite\(material\);/g)];
  if (constructions.length !== 1) throw new Error('core-vfx sprite construction changed: review geometry ownership');
  const [construction, name] = constructions[0];
  // core-vfx disposes its default geometry. Three shares Sprite geometry globally,
  // so give this particle system its own buffers before its first GPU upload.
  return source.replace(construction, `${construction}\n    ${name}.geometry = ${name}.geometry.clone();`);
}

export function vfxSpriteGeometryPlugin(): Plugin {
  return {
    name: 'vfx-sprite-geometry-ownership',
    enforce: 'pre',
    transform(source, id) {
      if (!id.split('?')[0].replace(/\\/g, '/').endsWith('/core-vfx/dist/index.js')) return null;
      return { code: patchVfxSpriteGeometry(source), map: null };
    },
  };
}
