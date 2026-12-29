/** Everything the person can adjust, the built-in presets and their saved profiles. Stored as one JSON document. */

export interface Look {
  /** Custom colours as #rrggbb, mixed into the effect by `tint` (0 keeps the original colours). */
  primary: string; secondary: string; accent: string; tint: number;
  brightness: number; glow: number; opacity: number;
  speed: number; vanishTime: number; appearTime: number;
  particleDensity: number; particleSize: number; particleSpeed: number; spread: number; windX: number; windY: number;
  /** Only for effects that list them in their manifest. */
  edge: number; distortion: number; intensity: number;
}

export interface Control { key: keyof Look; label: string; section: 'appearance' | 'animation' | 'particles'; min: number; max: number; step: number; help: string; needs?: string }

export const CONTROLS: Control[] = [
  { key: 'tint', label: 'Colour strength', section: 'appearance', min: 0, max: 1, step: 0.05, help: 'How much your three colours replace the original ones.' },
  { key: 'brightness', label: 'Brightness', section: 'appearance', min: 0.5, max: 1.6, step: 0.05, help: 'Brightness of the effect, not of the camera.' },
  { key: 'glow', label: 'Glow', section: 'appearance', min: 0, max: 1.5, step: 0.05, help: 'Extra light on the bright parts.' },
  { key: 'opacity', label: 'Particle and magic opacity', section: 'appearance', min: 0.2, max: 1, step: 0.05, help: 'Never applies to the part that hides you.' },
  { key: 'edge', label: 'Edge light', section: 'appearance', min: 0, max: 2, step: 0.05, help: 'Strength of the lit outline.', needs: 'edge' },
  { key: 'distortion', label: 'Distortion', section: 'appearance', min: 0, max: 2, step: 0.05, help: 'How strongly the picture bends or breaks.', needs: 'distortion' },
  { key: 'intensity', label: 'Hologram and energy', section: 'appearance', min: 0, max: 2, step: 0.05, help: 'Scan lines, grid and energy patterns.', needs: 'intensity' },
  { key: 'speed', label: 'Animation speed', section: 'animation', min: 0.4, max: 2, step: 0.05, help: 'Speed of the moving patterns.' },
  { key: 'vanishTime', label: 'Disappear duration', section: 'animation', min: 0.4, max: 2.5, step: 0.05, help: 'Times the usual length.' },
  { key: 'appearTime', label: 'Reappear duration', section: 'animation', min: 0.4, max: 2.5, step: 0.05, help: 'Times the usual length.' },
  { key: 'particleDensity', label: 'Density', section: 'particles', min: 0.25, max: 2, step: 0.05, help: 'How many particles.' },
  { key: 'particleSize', label: 'Size', section: 'particles', min: 0.4, max: 2.5, step: 0.05, help: 'Size of each particle.' },
  { key: 'particleSpeed', label: 'Speed', section: 'particles', min: 0.3, max: 2.5, step: 0.05, help: 'How fast they move.' },
  { key: 'spread', label: 'Spread', section: 'particles', min: 0.5, max: 2, step: 0.05, help: 'How far from you they reach.' },
  { key: 'windX', label: 'Drift sideways', section: 'particles', min: -1, max: 1, step: 0.05, help: 'Pushes them left or right.' },
  { key: 'windY', label: 'Drift up or down', section: 'particles', min: -1, max: 1, step: 0.05, help: 'Pushes them down or up.' },
];

export const DEFAULT_LOOK: Look = {
  primary: '#38c6ff', secondary: '#7a3cff', accent: '#ffffff', tint: 0, brightness: 1, glow: 0, opacity: 1,
  speed: 1, vanishTime: 1, appearTime: 1, particleDensity: 1, particleSize: 1, particleSpeed: 1, spread: 1, windX: 0, windY: 0,
  edge: 1, distortion: 1, intensity: 1,
};

/** Whether a control does anything for an effect. */
export function applies(c: Control, e: { coverage: string; particles?: unknown; controls?: string[] }): boolean {
  if (e.coverage === 'none' || e.coverage === 'window') return c.key === 'vanishTime' || c.key === 'appearTime' ? e.coverage === 'none' : false;
  if (c.needs) return !!e.controls?.includes(c.needs);
  if (c.section === 'particles') return !!e.particles;
  if (e.coverage !== 'full' && (c.key === 'vanishTime' || c.key === 'appearTime')) return false;
  if (c.key === 'opacity') return !!e.particles || e.coverage !== 'full';
  return true;
}

/** Accepts anything (old, partial or damaged data) and returns a usable look. */
export function cleanLook(raw: unknown): Look {
  const look: Look = { ...DEFAULT_LOOK };
  const r = (raw ?? {}) as Record<string, unknown>;
  for (const key of ['primary', 'secondary', 'accent'] as const) if (typeof r[key] === 'string' && /^#[0-9a-f]{6}$/i.test(r[key] as string)) look[key] = r[key] as string;
  for (const c of CONTROLS) {
    const v = r[c.key];
    if (typeof v === 'number' && Number.isFinite(v)) (look[c.key] as number) = Math.min(c.max, Math.max(c.min, v));
  }
  return look;
}

export interface Preset { id: string; name: string; effect: string; about: string; look: Partial<Look> }

export const PRESETS: Preset[] = [
  { id: 'armor', name: 'Armor Mode', effect: 'armorscan', about: 'Gold and red scan of a powered suit.', look: { primary: '#ffb21e', secondary: '#b3140c', accent: '#fff2c4', tint: 0.85, edge: 1.5, intensity: 1.3, speed: 1.2, glow: 0.4, vanishTime: 1.2 } },
  { id: 'ghost', name: 'Ghost Mode', effect: 'ghost', about: 'Slow, pale and drifting.', look: { primary: '#bfe8ff', secondary: '#24506e', accent: '#ffffff', tint: 0.6, speed: 0.6, vanishTime: 1.8, appearTime: 1.8, glow: 0.3 } },
  { id: 'hologram', name: 'Advanced Hologram', effect: 'disintegrate', about: 'Dense blue particles and bright scan lines.', look: { primary: '#28d7ff', secondary: '#0a2a8c', accent: '#d8fbff', tint: 0.7, intensity: 1.6, edge: 1.6, particleDensity: 1.6, particleSize: 0.8, glow: 0.5, vanishTime: 1.4 } },
  { id: 'cloak', name: 'Cinematic Cloaking', effect: 'optical', about: 'A long, heavy bend of light.', look: { distortion: 1.5, edge: 0.8, speed: 0.8, vanishTime: 1.7, appearTime: 1.5 } },
  { id: 'quantum', name: 'Quantum Mode', effect: 'teleport', about: 'Violet energy, fast and far.', look: { primary: '#a66bff', secondary: '#1c0860', accent: '#7ffff0', tint: 0.75, distortion: 1.5, particleDensity: 1.5, particleSpeed: 1.5, spread: 1.4, speed: 1.3, glow: 0.5 } },
];

export interface Profile { name: string; look: Look }
export interface Saved {
  version: 1;
  /** Per effect id: the look in use, the saved profiles, and which of them is selected. */
  looks: Record<string, { look: Look; profiles: Profile[]; active: string | null }>;
}

export const emptySaved = (): Saved => ({ version: 1, looks: {} });

export function parseSaved(json: string | null | undefined): Saved {
  const out = emptySaved();
  if (!json) return out;
  try {
    const raw = JSON.parse(json) as { looks?: Record<string, { look?: unknown; profiles?: { name?: unknown; look?: unknown }[]; active?: unknown }> };
    for (const [id, v] of Object.entries(raw.looks ?? {})) {
      const profiles = (Array.isArray(v?.profiles) ? v.profiles : []).filter((p) => typeof p?.name === 'string' && p.name)
        .map((p) => ({ name: p.name as string, look: cleanLook(p.look) }));
      out.looks[id] = { look: cleanLook(v?.look), profiles, active: profiles.some((p) => p.name === v?.active) ? (v.active as string) : null };
    }
  } catch { /* damaged storage: start fresh rather than fail */ }
  return out;
}

export class Profiles {
  constructor(public data: Saved = emptySaved()) {}
  private entry(effect: string) { return (this.data.looks[effect] ??= { look: { ...DEFAULT_LOOK }, profiles: [], active: null }); }
  look(effect: string): Look { return this.data.looks[effect]?.look ?? DEFAULT_LOOK; }
  list(effect: string): string[] { return this.data.looks[effect]?.profiles.map((p) => p.name) ?? []; }
  active(effect: string): string | null { return this.data.looks[effect]?.active ?? null; }
  set(effect: string, patch: Partial<Look>): void { const e = this.entry(effect); e.look = cleanLook({ ...e.look, ...patch }); }
  reset(effect: string): void { const e = this.entry(effect); e.look = { ...DEFAULT_LOOK }; e.active = null; }
  applyPreset(p: Preset): void { const e = this.entry(p.effect); e.look = cleanLook({ ...DEFAULT_LOOK, ...p.look }); e.active = null; }

  private free(effect: string, wanted: string): string {
    const taken = this.list(effect), base = wanted.trim().slice(0, 40) || 'My profile';
    let name = base;
    for (let i = 2; taken.includes(name); i++) name = `${base} ${i}`;
    return name;
  }

  /** Saves the current look. An existing name is overwritten. */
  save(effect: string, name: string): string {
    const e = this.entry(effect);
    const found = e.profiles.find((p) => p.name === name.trim());
    if (found) { found.look = { ...e.look }; return (e.active = found.name); }
    const fresh = this.free(effect, name);
    e.profiles.push({ name: fresh, look: { ...e.look } });
    return (e.active = fresh);
  }

  use(effect: string, name: string): boolean {
    const e = this.entry(effect), p = e.profiles.find((x) => x.name === name);
    if (!p) return false;
    e.look = { ...p.look };
    e.active = name;
    return true;
  }

  rename(effect: string, from: string, to: string): string | null {
    const e = this.entry(effect), p = e.profiles.find((x) => x.name === from);
    if (!p || !to.trim()) return null;
    if (to.trim() === from) return from;
    const name = this.free(effect, to);
    if (e.active === from) e.active = name;
    return (p.name = name);
  }

  duplicate(effect: string, from: string): string | null {
    const e = this.entry(effect), p = e.profiles.find((x) => x.name === from);
    if (!p) return null;
    const name = this.free(effect, `${from} copy`);
    e.profiles.push({ name, look: { ...p.look } });
    return name;
  }

  remove(effect: string, name: string): void {
    const e = this.entry(effect);
    e.profiles = e.profiles.filter((p) => p.name !== name);
    if (e.active === name) e.active = null;
  }
}

/** App-wide choices. The older `effect`, `quality`, `gestures` and `seenTutorial` keys stay as they were. */
export interface AppSettings {
  transition: 'effect' | 'fade' | 'dissolve' | 'particles' | 'holographic';
  transitionMs: number;
  sensitivity: number;
  /** How much of the last person mask is kept, to stop edges flickering. */
  maskSmoothing: number;
  handSmoothing: number;
  targetFps: number;
  batterySaver: boolean;
  camera: string;
  resolution: '640x480' | '1280x720' | '1920x1080';
  cameraFps: number;
  mirror: boolean;
}

export const DEFAULT_APP: AppSettings = {
  transition: 'effect', transitionMs: 350, sensitivity: 0.5, maskSmoothing: 0.55, handSmoothing: 0.35,
  targetFps: 30, batterySaver: false, camera: '', resolution: '1280x720', cameraFps: 30, mirror: true,
};

export function parseApp(json: string | null | undefined): AppSettings {
  const out: AppSettings = { ...DEFAULT_APP };
  let r: Record<string, unknown> = {};
  try { r = (JSON.parse(json || '{}') ?? {}) as Record<string, unknown>; } catch { /* damaged: defaults */ }
  const num = (k: 'transitionMs' | 'sensitivity' | 'maskSmoothing' | 'handSmoothing' | 'targetFps' | 'cameraFps', min: number, max: number) => {
    const v = r[k];
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.min(max, Math.max(min, v));
  };
  num('transitionMs', 100, 1500); num('sensitivity', 0, 1); num('maskSmoothing', 0, 0.85); num('handSmoothing', 0, 0.85); num('targetFps', 20, 60); num('cameraFps', 15, 60);
  if (['effect', 'fade', 'dissolve', 'particles', 'holographic'].includes(r.transition as string)) out.transition = r.transition as AppSettings['transition'];
  if (['640x480', '1280x720', '1920x1080'].includes(r.resolution as string)) out.resolution = r.resolution as AppSettings['resolution'];
  if (typeof r.camera === 'string') out.camera = r.camera;
  if (typeof r.batterySaver === 'boolean') out.batterySaver = r.batterySaver;
  if (typeof r.mirror === 'boolean') out.mirror = r.mirror;
  return out;
}
