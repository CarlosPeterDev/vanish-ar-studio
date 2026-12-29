export type Tier = 'performance' | 'balanced' | 'high' | 'ultra';
/** particles: share of each effect's count. inferEvery: frames per tracking run. scale: canvas size against the camera. */
export const TIERS: Record<Tier, { particles: number; inferEvery: number; scale: number }> = {
  performance: { particles: 0.75, inferEvery: 3, scale: 0.5 },
  balanced: { particles: 0.9, inferEvery: 2, scale: 0.75 },
  high: { particles: 1, inferEvery: 1, scale: 1 },
  ultra: { particles: 1.4, inferEvery: 1, scale: 1 },
};
/** The names used before 2.3. */
export const tierOf = (name: string | null | undefined): Tier | null =>
  name === 'ultra-lite' ? 'performance' : name === 'cinematic' ? 'high' : name && name in TIERS ? (name as Tier) : null;
/** Automatic never picks Ultra: it costs more than it shows on most machines. */
const ORDER: Tier[] = ['performance', 'balanced', 'high'];

/** Moves one tier at a time, down quickly when frames are slow and up only after a long good run. */
export class Governor {
  private slow = 0;
  private fast = 0;
  /** Frame time the person asked for. */
  target = 1000 / 30;
  constructor(public tier: Tier = 'balanced') {}
  frame(ms: number): Tier {
    if (ms > this.target * 1.2) { this.slow += ms; this.fast = 0; }
    else if (ms < Math.max(20, this.target * 0.6)) { this.fast += ms; this.slow = 0; }
    else { this.slow = 0; this.fast = 0; }
    const i = ORDER.indexOf(this.tier);
    if (this.slow > 800 && i > 0) { this.tier = ORDER[i - 1]; this.slow = 0; }
    if (this.fast > 6000 && i >= 0 && i < ORDER.length - 1) { this.tier = ORDER[i + 1]; this.fast = 0; }
    return this.tier;
  }
}
