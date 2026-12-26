import { describe, expect, it } from 'vitest';
import spec from '../spec/state-machine.json';
import bats from '../effects/bats.json';
import instant from '../effects/instant.json';
import ids from '../effects/index.json';
import updates from '../spec/updates.json';
import { existsSync, readFileSync } from 'node:fs';
import { Cooldown, GestureDetector, Governor, TransitionMachine, checksumFor, findUpdate, handWindow, isNewer, lightingGain, personFraction, sceneMismatch, validateManifest } from '../src';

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
    expect(() => [bats, instant].forEach((m) => validateManifest(m))).not.toThrow();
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

describe('every shipped effect', () => {
  const read = (f: string) => new URL(`../${f}`, import.meta.url);
  for (const id of ids) {
    it(`${id} has a valid manifest and its shaders exist`, () => {
      const m = validateManifest(JSON.parse(readFileSync(read(`effects/${id}.json`), 'utf8')));
      expect(m.id).toBe(id);
      for (const f of [m.cover, m.particles?.vert, m.particles?.frag]) if (f) expect(existsSync(read(`shaders/${f}`))).toBe(true);
    });
  }
});

const hand = (x: number, y = 0.5) => Array.from({ length: 21 }, (_, i) => ({ x, y: y - (i % 4 === 0 && i > 4 ? 0.2 : i % 4 === 2 ? 0.1 : 0) }));

describe('gestures', () => {
  it('detects a wave', () => {
    const d = new GestureDetector();
    const seen = [0.4, 0.55, 0.4, 0.55, 0.4, 0.55].map((x, i) => d.update([hand(x)], i * 180));
    expect(seen.filter(Boolean)).toEqual(['wave']);
  });
  it('ignores a hand moving one way', () => {
    const d = new GestureDetector();
    for (let i = 0; i < 20; i++) expect(d.update([hand(0.1 + i * 0.04)], i * 100)).toBeNull();
  });
  it('detects a clap only when the hands come together quickly', () => {
    const d = new GestureDetector();
    d.update([hand(0.2), hand(0.8)], 0);
    expect(d.update([hand(0.48), hand(0.52)], 300)).toBe('clap');
    d.update([hand(0.2), hand(0.8)], 1000);
    expect(d.update([hand(0.48), hand(0.52)], 4000)).toBeNull();
  });
  it('builds a window from two hands only', () => {
    expect(handWindow([hand(0.2)])).toBeNull();
    expect(handWindow([hand(0.2), hand(0.8)])![2]).toBeCloseTo(0.8);
  });
});

describe('governor', () => {
  it('drops on slow frames and recovers slowly', () => {
    const g = new Governor();
    for (let i = 0; i < 20; i++) g.frame(50);
    expect(g.tier).toBe('ultra-lite');
    for (let i = 0; i < 400; i++) g.frame(16);
    expect(g.tier).toBe('balanced');
  });
});

describe('updates', () => {
  for (const [a, b, want] of updates.newer as [string, string, boolean][]) {
    it(`${a} newer than ${b}: ${want}`, () => expect(isNewer(a, b)).toBe(want));
  }
  const url = (n: string) => `https://github.com/CarlosPeterDev/vanish-ar-studio/releases/download/v2.1.0/${n}`;
  const release = (over: object) => ({ tag_name: 'v2.1.0', assets: ['VanishAR-Setup.exe', 'SHA256SUMS.txt'].map((name) => ({ name, size: 1, browser_download_url: url(name) })), ...over });
  it('picks a stable release with a checksum', () => expect(findUpdate([release({})], '2.0.0', '.exe')?.name).toBe('VanishAR-Setup.exe'));
  it('ignores prereleases, drafts, other platforms and other hosts', () => {
    expect(findUpdate([release({ prerelease: true }), release({ draft: true })], '2.0.0', '.exe')).toBeNull();
    expect(findUpdate([release({})], '2.0.0', '.apk')).toBeNull();
    expect(findUpdate([release({ assets: [{ name: 'x.exe', size: 1, browser_download_url: 'https://evil.example/x.exe' }] })], '2.0.0', '.exe')).toBeNull();
  });
  it('reads a checksum line', () => expect(checksumFor(`${'a'.repeat(64)}  VanishAR-Setup.exe\n`, 'VanishAR-Setup.exe')).toBe('a'.repeat(64)));
});
