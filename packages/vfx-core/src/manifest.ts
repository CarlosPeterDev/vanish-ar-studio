import type { Timings } from './stateMachine';

export interface Particles { vert: string; frag: string; mesh: 'bat' | 'quad'; count: number; minCount?: number; blend: 'over' | 'add' }
export interface EffectManifest {
  id: string;
  name: string;
  /** The hand gesture that starts it (an id from effects/gestures.json). */
  gesture: string;
  /** 'full' obscures the subject before the swap; 'none' swaps at once; 'window' and 'hands' are live overlays that follow the hands; 'aura' is a live overlay around the body. */
  coverage: 'full' | 'none' | 'window' | 'hands' | 'aura';
  /** Extra settings this effect's shaders respond to. */
  controls?: ('edge' | 'distortion' | 'intensity')[];
  timings: Timings;
  cover?: string;
  particles?: Particles;
}

export function validateManifest(raw: unknown): EffectManifest {
  const m = raw as EffectManifest;
  const fail = (why: string): never => { throw new Error(`Invalid effect manifest "${m?.id ?? '?'}": ${why}`); };
  if (!m || typeof m !== 'object') fail('not an object');
  if (!/^[a-z][a-z0-9-]*$/.test(m.id ?? '')) fail('id must be kebab-case');
  if (!m.name) fail('name is required');
  if (!m.gesture) fail('gesture is required');
  if (!['full', 'none', 'window', 'hands', 'aura'].includes(m.coverage)) fail('coverage must be "full", "none", "window", "hands" or "aura"');
  for (const k of ['chargeMs', 'coverMs', 'holdMs', 'revealMs'] as const) {
    const v = m.timings?.[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 10000) fail(`timings.${k} must be 0..10000`);
  }
  if (m.coverage === 'full') {
    if (m.timings.coverMs <= 0 || m.timings.holdMs <= 0) fail('full coverage needs coverMs and holdMs > 0');
    if (!m.cover && !m.particles) fail('full coverage needs a cover shader or particles');
  } else if (Object.values(m.timings).some((v) => v !== 0)) fail(`"${m.coverage}" coverage must have zero timings`);
  const p = m.particles;
  if (p && (!p.vert || !p.frag || !['bat', 'quad'].includes(p.mesh) || !['over', 'add'].includes(p.blend) || !(p.count > 0 && p.count <= 20000))) fail('bad particles');
  return m;
}
