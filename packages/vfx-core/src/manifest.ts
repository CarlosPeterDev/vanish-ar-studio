import type { Timings } from './stateMachine';

export interface EffectManifest {
  id: string;
  name: string;
  /** 'full' effects must obscure the subject before the swap; 'none' swaps immediately. */
  coverage: 'full' | 'none';
  timings: Timings;
}

export function validateManifest(raw: unknown): EffectManifest {
  const m = raw as EffectManifest;
  const fail = (why: string): never => { throw new Error(`Invalid effect manifest "${m?.id ?? '?'}": ${why}`); };
  if (!m || typeof m !== 'object') fail('not an object');
  if (!/^[a-z][a-z0-9-]*$/.test(m.id ?? '')) fail('id must be kebab-case');
  if (!m.name) fail('name is required');
  if (m.coverage !== 'full' && m.coverage !== 'none') fail('coverage must be "full" or "none"');
  for (const k of ['chargeMs', 'coverMs', 'holdMs', 'revealMs'] as const) {
    const v = m.timings?.[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 10000) fail(`timings.${k} must be 0..10000`);
  }
  if (m.coverage === 'full' && (m.timings.coverMs <= 0 || m.timings.holdMs <= 0)) fail('full coverage needs coverMs and holdMs > 0');
  if (m.coverage === 'none' && Object.values(m.timings).some((v) => v !== 0)) fail('"none" coverage must have zero timings');
  return m;
}
