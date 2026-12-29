/**
 * The Universal Effect Lifecycle Manager: one owner for "which effect is running".
 * Selecting another effect while one runs prepares it first, takes the old one away and starts the new one.
 * It never touches the camera. The newest request always wins.
 */
import { TransitionMachine, type Frame, type Timings } from './stateMachine';
import type { EffectManifest } from './manifest';

export type LiveMode = 'window' | 'hands' | 'aura';
export const liveMode = (e: { coverage: string }): LiveMode | null =>
  e.coverage === 'window' || e.coverage === 'hands' || e.coverage === 'aura' ? e.coverage : null;

export interface LifecycleHooks {
  /** Loads models and compiles shaders. May be slow; the current effect keeps running meanwhile. */
  prepare(e: EffectManifest): Promise<void>;
  /** Why this effect cannot run now, or null. */
  blocked?(e: EffectManifest): string | null;
  timings?(e: EffectManifest, restoring: boolean): Timings;
  /** The effect has taken over the picture. `from` is what was running before, if anything. */
  started?(e: EffectManifest, from: EffectManifest | null): void;
  failed?(e: EffectManifest, reason: string): void;
}

/** The old effect leaves this much faster when another one is waiting. */
const HANDOVER_SPEED = 2;

export class EffectLifecycle {
  readonly machine: TransitionMachine;
  private selected: EffectManifest;
  private running: EffectManifest | null = null;
  private queued: EffectManifest | null = null;
  private previous: EffectManifest | null = null;
  private liveNow: LiveMode | null = null;
  private token = 0;
  private preparing = 0;

  constructor(first: EffectManifest, private hooks: LifecycleHooks) {
    this.selected = first;
    this.machine = new TransitionMachine(first.timings);
  }

  /** The effect whose pictures are being drawn (or would be, when idle). */
  get effect(): EffectManifest { return this.running ?? this.selected; }
  /** The effect the person last asked for. */
  get choice(): EffectManifest { return this.selected; }
  get live(): LiveMode | null { return this.liveNow; }
  get active(): boolean { return this.liveNow !== null || this.machine.frame().state !== 'IDLE'; }
  get busy(): boolean { return this.active || this.preparing > 0; }
  get switching(): boolean { return this.queued !== null; }

  /** Chooses an effect. While another is running (or loading) this switches to it without stopping anything. */
  select(e: EffectManifest): Promise<boolean> {
    if (!this.busy) { this.selected = e; return Promise.resolve(true); }
    if (e.id === this.selected.id) return Promise.resolve(true);
    return this.activate(e);
  }

  /** Prepares and runs an effect (by default the chosen one). False if it failed or was replaced by a newer request. */
  async activate(e: EffectManifest = this.selected): Promise<boolean> {
    const why = this.hooks.blocked?.(e);
    if (why) { this.hooks.failed?.(e, why); return false; }
    const token = ++this.token;
    const before = this.selected;
    this.selected = e;
    this.queued = null;
    this.preparing++;
    try {
      await this.hooks.prepare(e);
    } catch (err) {
      if (token === this.token) {
        // Whatever was running carries on; the chooser goes back to it.
        this.selected = this.running ?? before;
        this.hooks.failed?.(e, err instanceof Error ? err.message : String(err));
      }
      return false;
    } finally {
      this.preparing--;
    }
    if (token !== this.token) return false;
    this.queued = e;
    this.advance();
    return true;
  }

  /** Bring the person back, or end a live overlay. Also cancels anything waiting. */
  stop(): boolean {
    this.token++;
    this.queued = null;
    if (this.running) this.selected = this.running;
    if (this.liveNow) { this.liveNow = null; this.running = null; return true; }
    return this.restore();
  }

  tick(ms: number): Frame {
    const frame = this.machine.tick(this.queued ? ms * HANDOVER_SPEED : ms);
    if (frame.state === 'IDLE' && !this.liveNow) {
      if (this.queued) { this.advance(); return this.machine.frame(); }
      this.running = null;
    }
    return frame;
  }

  /** App hidden or camera lost: settle without changing what is beneath. */
  suspend(): void { this.machine.suspend(); }

  /** After an unrecoverable drawing error: everything off, raw camera. */
  reset(): void {
    this.token++;
    this.queued = null;
    this.liveNow = null;
    this.running = null;
    this.machine.reset();
  }

  private restore(): boolean {
    if (this.running && this.machine.frame().state === 'VANISHED') this.machine.setTimings(this.timings(this.running, true));
    return this.machine.restore();
  }

  private timings(e: EffectManifest, restoring: boolean): Timings {
    return this.hooks.timings?.(e, restoring) ?? e.timings;
  }

  private advance(): void {
    const next = this.queued;
    if (!next) return;
    if (this.liveNow) {
      if (this.running?.id === next.id) { this.queued = null; return; }
      this.previous = this.running;
      this.liveNow = null;
      this.running = null;
    }
    const state = this.machine.frame().state;
    if (state !== 'IDLE') {
      // Already gone with this very effect (or going): nothing to hand over.
      if (this.running?.id === next.id && state !== 'RESTORING') { this.queued = null; return; }
      this.previous = this.running;
      if (state !== 'RESTORING') this.restore();
      return; // tick() calls again once the person is back
    }
    this.queued = null;
    const from = this.previous ?? (this.running?.id === next.id ? null : this.running);
    this.previous = null;
    this.running = next;
    const live = liveMode(next);
    if (live) this.liveNow = live;
    else {
      this.machine.setTimings(this.timings(next, false));
      this.machine.vanish();
    }
    this.hooks.started?.(next, from);
  }
}
