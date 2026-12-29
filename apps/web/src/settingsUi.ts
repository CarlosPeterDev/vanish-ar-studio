import { CONTROLS, DEFAULT_APP, PRESETS, applies, type AppSettings, type EffectLifecycle, type EffectManifest, type Look, type Profiles } from '@vanishar/vfx-core';
import { gestureOf } from './effects';

export interface SettingsContext {
  app: AppSettings;
  profiles: Profiles;
  effects: EffectManifest[];
  lifecycle: EffectLifecycle;
  save(): void;
  run(e: EffectManifest): void;
  stop(): void;
  /** Camera choices changed: reopen it. */
  camera(): void;
  cameras(): Promise<{ id: string; name: string }[]>;
  diagnostics(): [string, string][];
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '') => { const e = document.createElement(tag); e.textContent = text; return e; };
const button = (text: string, onClick: () => void) => { const b = make('button', text); b.type = 'button'; b.onclick = onClick; return b; };
/** Sections that edit one effect. */
const PER_EFFECT = ['effects', 'appearance', 'animation', 'profiles'];

export function settingsUi(ctx: SettingsContext) {
  const dialog = $<HTMLDialogElement>('settings');
  const picker = $<HTMLSelectElement>('s-effect');
  let effect = ctx.lifecycle.choice;
  let tab = 'general';
  let undo: { effect: string; look: Look } | null = null;
  let timer = 0;

  const revert = () => {
    if (!undo) return;
    ctx.profiles.set(undo.effect, undo.look);
    undo = null;
  };
  const keep = () => { undo = null; ctx.save(); };

  // ---- App-wide controls ----
  const bind = <K extends keyof AppSettings>(key: K, then?: () => void) => {
    const el = $<HTMLInputElement>(`s-${key}`) ?? $<HTMLInputElement>(key);
    const read = () => (el.type === 'checkbox' ? el.checked : typeof DEFAULT_APP[key] === 'number' ? Number(el.value) : el.value) as AppSettings[K];
    if (el.type === 'checkbox') el.checked = ctx.app[key] as boolean;
    else el.value = String(ctx.app[key]);
    el.onchange = () => { ctx.app[key] = read(); ctx.save(); then?.(); };
  };
  for (const k of ['sensitivity', 'transition', 'transitionMs', 'maskSmoothing', 'handSmoothing', 'targetFps', 'batterySaver'] as const) bind(k);
  for (const k of ['resolution', 'cameraFps', 'mirror'] as const) bind(k, () => ctx.camera());
  const cameraPick = $<HTMLSelectElement>('s-camera');
  cameraPick.onchange = () => { ctx.app.camera = cameraPick.value; ctx.save(); ctx.camera(); };
  const listCameras = async () => {
    const found = await ctx.cameras().catch(() => []);
    cameraPick.replaceChildren(new Option('Default camera', ''), ...found.map((c) => new Option(c.name, c.id)));
    cameraPick.value = found.some((c) => c.id === ctx.app.camera) ? ctx.app.camera : '';
  };
  $('s-virtual').textContent = (window as unknown as { vanishCamera?: unknown }).vanishCamera
    ? 'Choose "VanishAR Camera" once in Zoom, Meet or Teams. It keeps running while you switch effects, and shows your picture unmirrored, fitted into 1280 × 720 at up to 30 frames a second.'
    : 'The virtual camera is part of the Windows app. In a browser, share this tab or window instead.';

  // ---- One effect ----
  picker.replaceChildren(...ctx.effects.map((e) => new Option(e.name, e.id)));
  picker.onchange = () => { revert(); effect = ctx.effects.find((e) => e.id === picker.value)!; render(); };
  $('s-run').onclick = () => { if (ctx.lifecycle.active && ctx.lifecycle.choice.id === effect.id) ctx.stop(); else ctx.run(effect); };
  $('s-reset').onclick = () => { undo = null; ctx.profiles.reset(effect.id); ctx.save(); render(); };

  const slider = (c: (typeof CONTROLS)[number]) => {
    const label = make('label', c.label), input = make('input');
    label.title = c.help;
    Object.assign(input, { type: 'range', min: String(c.min), max: String(c.max), step: String(c.step) });
    input.value = String(ctx.profiles.look(effect.id)[c.key]);
    input.dataset.look = c.key;
    // The running effect reads the look every frame, so the camera and the effect carry on.
    input.oninput = () => { undo = null; ctx.profiles.set(effect.id, { [c.key]: Number(input.value) }); ctx.save(); };
    label.append(input);
    return label;
  };

  function presets() {
    const rows = PRESETS.map((p) => {
      const row = make('div');
      row.className = 'entry';
      const name = make('span', p.name);
      name.append(make('small', `${ctx.effects.find((e) => e.id === p.effect)?.name ?? p.effect}. ${p.about}`));
      const target = ctx.effects.find((e) => e.id === p.effect)!;
      row.append(name,
        button('Preview', () => {
          revert();
          undo = { effect: p.effect, look: { ...ctx.profiles.look(p.effect) } };
          ctx.profiles.applyPreset(p);
          effect = target;
          render();
          ctx.run(target);
        }),
        button('Apply', () => { revert(); ctx.profiles.applyPreset(p); ctx.save(); effect = target; render(); }));
      if (undo?.effect === p.effect) row.append(button('Keep', () => { keep(); render(); }), button('Undo', () => { revert(); render(); }));
      return row;
    });
    $('s-presets').replaceChildren(...rows);
  }

  function saved() {
    const id = effect.id;
    const done = () => { ctx.save(); render(); };
    const rows = ctx.profiles.list(id).map((name) => {
      const row = make('div');
      row.className = 'entry';
      row.append(make('span', `${ctx.profiles.active(id) === name ? '● ' : ''}${name}`),
        button('Use', () => { undo = null; ctx.profiles.use(id, name); done(); }),
        button('Update', () => { ctx.profiles.save(id, name); done(); }),
        button('Rename', () => { const to = $<HTMLInputElement>('s-name').value; if (ctx.profiles.rename(id, name, to)) { $<HTMLInputElement>('s-name').value = ''; done(); } else $<HTMLInputElement>('s-name').focus(); }),
        button('Duplicate', () => { ctx.profiles.duplicate(id, name); done(); }),
        button('Delete', () => { ctx.profiles.remove(id, name); done(); }));
      return row;
    });
    $('s-profiles').replaceChildren(...(rows.length ? rows : [make('p', 'None yet. To rename one, type the new name above and press Rename.')]));
  }
  $('s-save').onclick = () => {
    undo = null;
    ctx.profiles.save(effect.id, $<HTMLInputElement>('s-name').value || 'My profile');
    $<HTMLInputElement>('s-name').value = '';
    ctx.save();
    render();
  };

  function render() {
    picker.value = effect.id;
    $('for-effect').hidden = !PER_EFFECT.includes(tab);
    const usable = CONTROLS.filter((c) => applies(c, effect));
    for (const box of dialog.querySelectorAll<HTMLElement>('[data-controls]')) {
      const mine = usable.filter((c) => c.section === box.dataset.controls);
      box.replaceChildren(...mine.map(slider));
    }
    const coloured = usable.some((c) => c.key === 'tint');
    const colours = (['primary', 'secondary', 'accent'] as const).map((key) => {
      const label = make('label', { primary: 'Main colour', secondary: 'Shadow colour', accent: 'Highlight colour' }[key]), input = make('input');
      input.type = 'color';
      input.value = ctx.profiles.look(effect.id)[key];
      // Picking a colour should be visible at once.
      input.oninput = () => { undo = null; ctx.profiles.set(effect.id, { [key]: input.value, tint: ctx.profiles.look(effect.id).tint || 0.7 }); ctx.save(); const t = dialog.querySelector<HTMLInputElement>('[data-look="tint"]'); if (t) t.value = String(ctx.profiles.look(effect.id).tint); };
      label.append(input);
      return label;
    });
    $('s-colours').replaceChildren(...(coloured ? colours : [make('p', `${effect.name} has no colours to change.`)]));
    const g = gestureOf(effect);
    $('s-about').textContent = `${effect.name}. Gesture: ${g.title}. ${g.how}`;
    $('s-available').textContent = usable.length ? `Adjustable: ${usable.map((c) => c.label.toLowerCase()).join(', ')}.` : 'This effect has nothing to adjust.';
    presets();
    saved();
  }

  const show = (name: string) => {
    tab = name;
    for (const b of dialog.querySelectorAll<HTMLButtonElement>('#tabs button')) b.setAttribute('aria-selected', String(b.dataset.tab === name));
    for (const p of dialog.querySelectorAll<HTMLElement>('section[data-panel]')) p.hidden = p.dataset.panel !== name;
    render();
  };
  for (const b of dialog.querySelectorAll<HTMLButtonElement>('#tabs button')) b.onclick = () => show(b.dataset.tab!);

  const diagnose = () => {
    if (tab !== 'diagnostics') return;
    $('s-diagnostics').replaceChildren(...ctx.diagnostics().map(([k, v]) => { const tr = make('tr'); tr.append(make('td', k), make('td', v)); return tr; }));
  };
  dialog.addEventListener('close', () => { window.clearInterval(timer); revert(); });

  return {
    open() {
      effect = ctx.lifecycle.choice;
      show(tab);
      void listCameras();
      window.clearInterval(timer);
      timer = window.setInterval(diagnose, 500);
      diagnose();
      dialog.show(); // beside the picture, so changes can be watched
    },
    refresh() { if (dialog.open) render(); },
  };
}
