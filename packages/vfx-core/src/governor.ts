export type Tier = 'ultra-lite' | 'balanced' | 'cinematic';
export const TIERS: Record<Tier, { particles: number; inferEvery: number; scale: number }> = {
  'ultra-lite': { particles: 0.75, inferEvery: 3, scale: 0.5 },
  balanced: { particles: 0.9, inferEvery: 2, scale: 0.75 },
  cinematic: { particles: 1, inferEvery: 1, scale: 1 },
};
const ORDER: Tier[] = ['ultra-lite', 'balanced', 'cinematic'];

/** Moves one tier at a time, down quickly when frames are slow and up only after a long good run. */
export class Governor {
  private slow = 0;
  private fast = 0;
  constructor(public tier: Tier = 'balanced') {}
  frame(ms: number): Tier {
    if (ms > 40) { this.slow += ms; this.fast = 0; }
    else if (ms < 20) { this.fast += ms; this.slow = 0; }
    else { this.slow = 0; this.fast = 0; }
    const i = ORDER.indexOf(this.tier);
    if (this.slow > 800 && i > 0) { this.tier = ORDER[i - 1]; this.slow = 0; }
    if (this.fast > 6000 && i < 2) { this.tier = ORDER[i + 1]; this.fast = 0; }
    return this.tier;
  }
}
