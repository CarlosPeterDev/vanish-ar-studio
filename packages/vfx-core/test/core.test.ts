import { describe, expect, it } from 'vitest';
import spec from '../spec/state-machine.json';
import bats from '../effects/bats.json';
import instant from '../effects/instant.json';
import ids from '../effects/index.json';
import updates from '../spec/updates.json';
import gestures from '../effects/gestures.json';
import { existsSync, readFileSync } from 'node:fs';
import { Cooldown, GestureDetector, Governor, poseHand, type GestureDef, TransitionMachine, buildPlate, checksumFor, palm, stackBurst, findUpdate, handWindow, isNewer, lightingGain, personFraction, sceneMismatch, validateManifest } from '../src';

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

const hand = (x: number, y = 0.5) => poseHand({ fingers: '11111', dir: 'up' }, x, y, 0.12);

/** Acts a gesture out in a 16:9 picture that is not mirrored, one reading every 80 ms. */
function perform(def: GestureDef, aspect = 16 / 9): string[] {
  const d = new GestureDetector();
  d.aspect = aspect;
  const seen: string[] = [];
  let t = 0;
  const feed = (hands: { x: number; y: number }[][]) => {
    const g = d.update(hands.map((h) => h.map((p) => ({ x: p.x / aspect, y: p.y }))), (t += 80));
    if (g) seen.push(g);
  };
  const at = (x: number, y: number, shape: Partial<GestureDef> = def, left = false) => poseHand({ ...def, ...shape } as GestureDef, x, y, 0.13, left);
  const two = (gap: number) => [at(0.9 - gap / 2, 0.6, {}, true), at(0.9 + gap / 2, 0.6)];
  const times = (n: number, make: (i: number) => { x: number; y: number }[][]) => { for (let i = 0; i < n; i++) feed(make(i)); };
  if (def.move === 'in') { times(5, () => two(0.9)); times(3, () => two(0.12)); }
  else if (def.move === 'out') { times(5, () => two(0.12)); times(3, () => two(0.9)); }
  else if (def.move === 'wave') times(12, (i) => [at(0.9 + (Math.floor(i / 2) % 2) * 0.22, 0.6)]);
  else if (def.move) {
    const [dx, dy] = { up: [0, -1], down: [0, 1], left: [1, 0], right: [-1, 0] }[def.move as 'up']!;
    const start = [0.9 - dx * 0.2, 0.6 - dy * 0.2];
    times(6, () => [at(start[0], start[1])]);
    times(4, (i) => [at(start[0] + dx * 0.11 * (i + 1), start[1] + dy * 0.11 * (i + 1))]);
    times(5, () => [at(start[0] + dx * 0.44, start[1] + dy * 0.44)]);
  } else if (def.from) { times(6, () => [at(0.9, 0.6, { fingers: def.from! })]); times(6, () => [at(0.9, 0.6)]); }
  else times(20, () => (def.two ? two(0.6) : [at(0.9, 0.6)]));
  return seen;
}

describe('gestures', () => {
  it('every effect has its own gesture, and there are at least 30', () => {
    const used = ids.map((id) => JSON.parse(readFileSync(new URL(`../effects/${id}.json`, import.meta.url), 'utf8')).gesture);
    expect(new Set(used).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(30);
    expect([...used].sort()).toEqual(gestures.map((g) => g.id).sort());
  });
  for (const def of gestures as GestureDef[]) {
    it(`${def.id}: recognised as itself and nothing else`, () => expect(perform(def)).toEqual([def.id]));
    if (!def.move) it(`${def.id}: also in a tall phone picture`, () => expect(perform(def, 9 / 16)).toEqual([def.id]));
  }
  it('does nothing for a still open hand', () => expect(perform({ fingers: '11111', dir: 'up' } as GestureDef)).toEqual([]));
  it('fist then open palm is "open"', () => expect(perform({ fingers: '11111', dir: 'up', from: '00000' } as GestureDef)).toEqual(['open']));
  it('builds a window from two hands only', () => {
    expect(handWindow([hand(0.2)])).toBeNull();
    expect(handWindow([hand(0.2), hand(0.8)])![2]).toBeGreaterThan(0.75);
  });
  it('knows how open a palm is', () => {
    expect(palm(hand(0.5), 1).open).toBe(1);
    expect(palm(poseHand({ fingers: '00000', dir: 'up' }, 0.5, 0.5, 0.12), 1).open).toBe(0);
  });
});

describe('governor', () => {
  it('drops on slow frames and recovers slowly', () => {
    const g = new Governor();
    for (let i = 0; i < 20; i++) g.frame(50);
    expect(g.tier).toBe('performance');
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

describe('multi-picture room', () => {
  const W = 40, H = 20;
  // A plain grey room with a red "person" covering columns x0..x1.
  const picture = (x0: number, x1: number, light = 1) => {
    const rgba = new Uint8ClampedArray(W * H * 4), mask = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      const x = i % W, here = x >= x0 && x < x1;
      rgba.set(here ? [220, 20, 20, 255] : [100 * light, 110 * light, 120 * light, 255], i * 4);
      mask[i] = here ? 255 : 0;
    }
    return { rgba, mask };
  };
  it('fills the room from pictures taken while standing in different places', () => {
    const room = buildPlate([picture(2, 14), picture(24, 36)], W, H, 1);
    expect(room.clean).toBe(1);
    for (let i = 0; i < W * H; i++) expect(Math.abs(room.rgba[i * 4] - 100)).toBeLessThan(3);
  });
  it('reports what it never saw and fills it from around', () => {
    const room = buildPlate([picture(10, 20)], W, H, 0);
    expect(room.clean).toBeCloseTo(0.75);
    expect(room.missing[15]).toBe(255);
    expect(room.rgba[15 * 4]).toBe(100);
  });
  it('matches the light of a later picture to the first', () => {
    const room = buildPlate([picture(2, 14), picture(24, 36, 1.2)], W, H, 1);
    expect(Math.abs(room.rgba[5 * 4 + 1] - 110)).toBeLessThan(4);
  });
  it('drops something that moved during a burst', () => {
    const burst = stackBurst([picture(0, 0), picture(5, 9), picture(0, 0)].map((p) => ({ rgba: p.rgba, mask: null })));
    expect(burst.rgba[6 * 4]).toBe(100);
  });
});
