import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, EffectLifecycle, PRESETS, CONTROLS, Profiles, RecoveringTask, applies, parseApp, parseSaved, tierOf, validateManifest, wrapCover, wrapParticles, wrapSprite, type EffectManifest } from '../src';

const file = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const ids = JSON.parse(file('effects/index.json')) as string[];
const all = ids.map((id) => validateManifest(JSON.parse(file(`effects/${id}.json`))));
const fx = (id: string) => all.find((e) => e.id === id)!;
const ORIGINAL = ['instant', 'gold', 'cloak', 'bats', 'water', 'freeze', 'shatter', 'portal', 'dust', 'sand', 'embers', 'smoke', 'lightning', 'glitch', 'hologram', 'ghost', 'melt', 'ripple', 'slices', 'beam', 'ink', 'pixels', 'void', 'bubbles', 'petals', 'butterflies', 'window', 'magic', 'fireball', 'electric', 'orb', 'frost', 'galaxy', 'fairy'];

function setup(opts: { fail?: string[]; blocked?: string[]; slow?: boolean } = {}) {
  const log: string[] = [];
  const gates: (() => void)[] = [];
  const life = new EffectLifecycle(fx('portal'), {
    blocked: (e) => (opts.blocked?.includes(e.id) ? 'no room' : null),
    prepare: (e) => new Promise<void>((ok, no) => {
      const go = () => (opts.fail?.includes(e.id) ? no(new Error('boom')) : ok());
      if (opts.slow) gates.push(go); else go();
    }),
    started: (e, from) => log.push(`${from?.id ?? '-'}>${e.id}`),
    failed: (e, why) => log.push(`fail ${e.id} ${why}`),
  });
  const run = (ms: number) => { for (let t = 0; t < ms; t += 16) life.tick(16); };
  return { life, log, run, gates };
}
const state = (l: EffectLifecycle) => l.machine.frame().state;

describe('effect count and compatibility', () => {
  it('keeps every earlier effect id and adds six', () => {
    for (const id of ORIGINAL) expect(ids).toContain(id);
    expect(ids.length).toBe(40);
    expect(new Set(all.map((e) => e.gesture)).size).toBe(40);
  });
});

describe('effect lifecycle', () => {
  it('activates, then switches to another effect without a stop', async () => {
    const { life, log, run } = setup();
    await life.activate();
    run(3000);
    expect(state(life)).toBe('VANISHED');
    await life.select(fx('gold'));
    expect(life.effect.id).toBe('portal'); // still the old one while it hands over
    expect(state(life)).toBe('RESTORING');
    run(4000);
    expect(state(life)).toBe('VANISHED');
    expect(life.effect.id).toBe('gold');
    expect(log).toEqual(['->portal', 'portal>gold']);
  });
  it('switches during a transition', async () => {
    const { life, run } = setup();
    await life.activate();
    run(500);
    await life.select(fx('water'));
    run(5000);
    expect([life.effect.id, state(life)]).toEqual(['water', 'VANISHED']);
  });
  it('lets the newest request win during rapid switching and slow loading', async () => {
    const { life, log, run, gates } = setup({ slow: true });
    const a = life.activate(fx('gold'));
    const b = life.select(fx('water'));
    const c = life.select(fx('bats'));
    expect(gates.length).toBe(3);
    gates[2](); gates[0](); gates[1]();
    expect(await Promise.all([a, b, c])).toEqual([false, false, true]);
    run(4000);
    expect(life.effect.id).toBe('bats');
    expect(log).toEqual(['->bats']);
  });
  it('survives many switches in a row and ends where it was told to', async () => {
    const { life, run } = setup();
    await life.activate();
    const order = ['gold', 'window', 'bats', 'magic', 'shield', 'optical', 'instant', 'reality'];
    for (let i = 0; i < 60; i++) { await life.select(fx(order[i % order.length])); run(48 + (i % 5) * 200); }
    await life.select(fx('teleport'));
    run(8000);
    expect([life.effect.id, state(life), life.live, life.switching]).toEqual(['teleport', 'VANISHED', null, false]);
  });
  it('moves between live overlays and vanishing effects', async () => {
    const { life, log, run } = setup();
    await life.activate(fx('window'));
    expect(life.live).toBe('window');
    await life.select(fx('shield'));
    expect(life.live).toBe('aura');
    await life.select(fx('gold'));
    expect([life.live, state(life)]).toEqual([null, 'CHARGING']);
    run(4000);
    await life.select(fx('magic'));
    run(4000);
    expect([life.live, state(life), life.effect.id]).toEqual(['hands', 'IDLE', 'magic']);
    expect(log).toEqual(['->window', 'window>shield', 'shield>gold', 'gold>magic']);
  });
  it('keeps the running effect when the next one fails to load', async () => {
    const { life, log, run } = setup({ fail: ['gold'] });
    await life.activate();
    run(3000);
    expect(await life.select(fx('gold'))).toBe(false);
    run(1000);
    expect([life.effect.id, life.choice.id, state(life)]).toEqual(['portal', 'portal', 'VANISHED']);
    expect(log.at(-1)).toBe('fail gold boom');
  });
  it('does nothing to the running effect when the next one cannot run', async () => {
    const { life, run } = setup({ blocked: ['gold'] });
    await life.activate();
    run(3000);
    expect(await life.select(fx('gold'))).toBe(false);
    expect([life.effect.id, state(life)]).toEqual(['portal', 'VANISHED']);
  });
  it('cleans up on stop, including anything still loading', async () => {
    const { life, run, gates } = setup({ slow: true });
    const a = life.activate();
    gates[0]();
    await a;
    run(3000);
    const b = life.select(fx('gold'));
    expect(life.stop()).toBe(true);
    gates[1]();
    expect(await b).toBe(false);
    run(3000);
    expect([state(life), life.active, life.choice.id]).toEqual(['IDLE', false, 'portal']);
  });
  it('only arms an effect chosen while idle', async () => {
    const { life, log } = setup();
    await life.select(fx('gold'));
    expect([life.active, life.effect.id, log.length]).toEqual([false, 'gold', 0]);
  });
  it('recovers after a reset', async () => {
    const { life, run } = setup();
    await life.activate();
    run(500);
    life.reset();
    expect([state(life), life.active]).toEqual(['IDLE', false]);
    await life.activate();
    run(3000);
    expect(state(life)).toBe('VANISHED');
  });
});

describe('vision task recovery (the Portal freeze)', () => {
  it('always gives a later timestamp, even when the clock has not moved or steps back', async () => {
    const seen: number[] = [];
    let now = 100;
    const task = new RecoveringTask<object, null, number>(async () => ({}), (_t, _f, stamp) => { seen.push(stamp); return stamp; }, () => {}, () => now);
    await task.ensure();
    task.run(null); task.run(null); now = 90; task.run(null); now = 200; task.run(null);
    expect(seen).toEqual([100, 101, 102, 200]);
  });
  it('rebuilds a broken task instead of throwing', async () => {
    let made = 0, closed = 0;
    const task = new RecoveringTask<number, null, number>(async () => ++made, (t) => { if (t === 1) throw new Error('Graph has errors'); return t; }, () => closed++);
    await task.ensure();
    expect(task.run(null)).toBeNull();
    await task.ensure();
    expect(task.run(null)).toBe(2);
    expect([task.errors, closed]).toEqual([1, 1]);
  });
  it('can be retried after a failed load', async () => {
    let n = 0;
    const task = new RecoveringTask<number, null, number>(async () => { if (!n++) throw new Error('offline'); return 1; }, (t) => t);
    await expect(task.ensure()).rejects.toThrow('offline');
    await task.ensure();
    expect(task.run(null)).toBe(1);
  });
});

describe('settings and profiles', () => {
  it('saves, renames, duplicates, deletes, restores and switches profiles', () => {
    const p = new Profiles();
    p.set('gold', { glow: 1 });
    expect(p.save('gold', 'Night')).toBe('Night');
    p.set('gold', { glow: 0.2 });
    expect(p.save('gold', 'Day')).toBe('Day');
    expect(p.duplicate('gold', 'Night')).toBe('Night copy');
    expect(p.rename('gold', 'Night copy', 'Day')).toBe('Day 2');
    expect(p.use('gold', 'Night')).toBe(true);
    expect(p.look('gold').glow).toBe(1);
    p.remove('gold', 'Night');
    expect([p.list('gold'), p.active('gold')]).toEqual([['Day', 'Day 2'], null]);
    p.reset('gold');
    expect(p.look('gold')).toEqual(DEFAULT_LOOK);
  });
  it('round-trips through storage and tolerates damaged or partial data', () => {
    const p = new Profiles();
    p.set('portal', { primary: '#ff0000', tint: 5, speed: -1 });
    p.save('portal', 'Red');
    const back = new Profiles(parseSaved(JSON.stringify(p.data)));
    expect(back.look('portal')).toEqual({ ...DEFAULT_LOOK, primary: '#ff0000', tint: 1, speed: 0.4 });
    expect(back.active('portal')).toBe('Red');
    for (const bad of [null, '', '{', '[]', '{"looks":{"gold":null}}', '{"looks":{"gold":{"look":{"glow":"x"},"profiles":7}}}']) expect(new Profiles(parseSaved(bad)).look('gold')).toEqual(DEFAULT_LOOK);
    expect(parseApp('{"targetFps":999,"transition":"nope","mirror":false}')).toMatchObject({ targetFps: 60, transition: 'effect', mirror: false });
    expect([tierOf('ultra-lite'), tierOf('cinematic'), tierOf('balanced'), tierOf('auto'), tierOf(null)]).toEqual(['performance', 'high', 'balanced', null, null]);
  });
  it('has built-in presets that change real settings of a real effect', () => {
    for (const preset of PRESETS) {
      const e = fx(preset.effect);
      const p = new Profiles();
      p.applyPreset(preset);
      const usable = CONTROLS.filter((c) => applies(c, e)).map((c) => c.key as string);
      for (const key of Object.keys(preset.look)) {
        expect(p.look(e.id)[key as keyof typeof DEFAULT_LOOK]).not.toBeUndefined();
        if (!['primary', 'secondary', 'accent'].includes(key)) expect(usable, `${preset.name}: ${key} does nothing for ${e.id}`).toContain(key);
      }
    }
  });
});

describe('shader adjustments', () => {
  it('matches the shared vectors that Android checks too', () => {
    const v = JSON.parse(file('spec/shader-wrap.json'));
    expect({ cover: wrapCover(v.common, v.grade, v.cover, false), overlay: wrapCover(v.common, v.grade, v.cover, true), particles: wrapParticles(v.common, v.vert), sprite: wrapSprite(v.grade, v.frag) }).toEqual(v.expect);
  });
  const common = file('shaders/common.glsl'), grade = file('shaders/grade.glsl');
  it('wraps every effect shader', () => {
    for (const e of all) {
      if (e.cover) expect(wrapCover(common, grade, file(`shaders/${e.cover}`), e.coverage !== 'full')).toContain('effectMain();');
      if (!e.particles) continue;
      const v = wrapParticles(common, file(`shaders/${e.particles.vert}`));
      expect(v).toContain('effectMain();');
      expect(v).not.toContain('in vec3 aPos;');
      const f = wrapSprite(grade, file(`shaders/${e.particles.frag}`));
      expect(f.match(/precision highp float;/g)).toHaveLength(1);
    }
  });
});
