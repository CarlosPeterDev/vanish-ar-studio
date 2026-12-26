import { describe, expect, it } from 'vitest';
import spec from '../spec/state-machine.json';
import bats from '../effects/bats.json';
import instant from '../effects/instant.json';
import { Cooldown, TransitionMachine, lightingGain, personFraction, sceneMismatch, validateManifest } from '../src';

describe('state machine conformance vectors', () => {
  for (const v of spec.vectors) {
    it(v.name, () => {
      const m = new TransitionMachine(spec.timings);
      for (const [op, ms] of v.steps) {
        if (op === 'tick') m.tick(ms as number);
        else m[op as 'vanish' | 'restore' | 'suspend']();
      }
      expect(m.frame()).toMatchObject(v.expect);
    });
  }

  it('never changes the plate below full coverage under random input', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const m = new TransitionMachine(spec.timings);
    let prev = m.frame();
    for (let i = 0; i < 20000; i++) {
      const r = rnd();
      if (r < 0.03) m.vanish();
      else if (r < 0.06) m.restore();
      else if (r < 0.062) m.suspend();
      const f = m.tick(16);
      // The swap happens inside the hold: coverage just before it was essentially complete.
      if (f.plate !== prev.plate) expect(prev.coverage).toBeGreaterThan(0.98);
      prev = f;
    }
  });

  it('instant effect toggles immediately', () => {
    const m = new TransitionMachine(instant.timings);
    m.vanish();
    expect(m.frame()).toMatchObject({ state: 'VANISHED', plate: true });
    m.restore();
    expect(m.frame()).toMatchObject({ state: 'IDLE', plate: false });
  });
});

describe('manifests', () => {
  it('accepts shipped manifests', () => {
    expect(() => [bats, instant].forEach(validateManifest)).not.toThrow();
  });
  it('rejects a covering effect with no hold', () => {
    expect(() => validateManifest({ ...bats, timings: { ...bats.timings, holdMs: 0 } })).toThrow(/holdMs/);
  });
});

describe('cooldown', () => {
  it('ignores repeats inside 1.5 s', () => {
    const c = new Cooldown();
    expect([c.tryFire(0), c.tryFire(1499), c.tryFire(1500)]).toEqual([true, false, true]);
  });
});

describe('clean plate', () => {
  const solid = (v: number) => new Uint8ClampedArray(400).fill(v);
  const empty = new Uint8Array(100);
  it('detects a person', () => expect(personFraction(new Uint8Array(100).fill(255, 0, 30))).toBeCloseTo(0.3));
  it('compensates a lighting change', () => expect(lightingGain(solid(110), solid(100), empty)[0]).toBeCloseTo(1.1, 1));
  it('treats a lighting change as the same scene', () => expect(sceneMismatch(solid(120), solid(100), empty)).toBe(0));
  it('flags a moved camera', () => {
    const stripes = (o: number) => Uint8ClampedArray.from({ length: 400 }, (_, i) => ((((i >> 2) + o) % 10) < 5 ? 20 : 220));
    expect(sceneMismatch(stripes(5), stripes(0), empty)).toBeGreaterThan(0.5);
  });
});
