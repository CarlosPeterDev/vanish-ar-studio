import { validateManifest, type EffectManifest, type GestureDef } from '@vanishar/vfx-core';
import gestureList from '../../../packages/vfx-core/effects/gestures.json';
import ids from '../../../packages/vfx-core/effects/index.json';

const manifests = import.meta.glob<unknown>('../../../packages/vfx-core/effects/*.json', { eager: true, import: 'default' });
const sources = import.meta.glob<string>('../../../packages/vfx-core/shaders/*', { eager: true, query: '?raw', import: 'default' });

export const effects: EffectManifest[] = ids.map((id) => validateManifest(manifests[`../../../packages/vfx-core/effects/${id}.json`]));
export const gestureDefs = gestureList as GestureDef[];
export const gestureOf = (e: EffectManifest): GestureDef => gestureDefs.find((g) => g.id === e.gesture)!;
export const shader = (name: string): string => {
  const s = sources[`../../../packages/vfx-core/shaders/${name}`];
  if (s === undefined) throw new Error(`Missing shader ${name}`);
  return s;
};
