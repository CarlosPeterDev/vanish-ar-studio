export type State = 'IDLE' | 'CHARGING' | 'COVERING' | 'VANISHED' | 'RESTORING';
export interface Timings { chargeMs: number; coverMs: number; holdMs: number; revealMs: number }
export interface Frame {
  state: State;
  /** 0 = no cover, 1 = subject fully obscured. */
  coverage: number;
  /** true = the clean plate is beneath the cover instead of live video. */
  plate: boolean;
}
type Phase = 'idle' | 'charge' | 'cover' | 'hold' | 'reveal' | 'vanished' | 'retract';

/**
 * Deterministic transition timeline. `plate` only ever changes during 'hold', where coverage is 1,
 * or instantly for effects whose manifest declares no coverage (all durations zero).
 */
export class TransitionMachine {
  private phase: Phase = 'idle';
  private elapsed = 0;
  private plate = false;
  private restoring = false;
  private retractFrom = 0;
  constructor(private timings: Timings) {}

  setTimings(t: Timings): boolean {
    if (this.phase !== 'idle' && this.phase !== 'vanished') return false;
    this.timings = t;
    return true;
  }

  vanish(): boolean {
    if (this.phase === 'idle') { this.begin(false); return true; }
    if (this.restoring && this.plate) { this.retract(); return true; } // cancel a restore
    return false;
  }

  restore(): boolean {
    if (this.phase === 'vanished') { this.begin(true); return true; }
    if (!this.restoring && this.plate && this.phase === 'reveal') { this.begin(true, this.coverage()); return true; }
    if (!this.restoring && !this.plate && this.phase !== 'idle') { this.retract(); return true; } // cancel a vanish
    return false;
  }

  /** Straight back to idle, raw picture. Only for unrecoverable drawing errors. */
  reset(): void {
    this.phase = 'idle';
    this.elapsed = 0;
    this.plate = false;
    this.restoring = false;
  }

  /** App hidden or camera lost: settle without ever changing what is beneath. */
  suspend(): void {
    this.phase = this.plate ? 'vanished' : 'idle';
    this.elapsed = 0;
    this.restoring = false;
  }

  tick(ms: number): Frame {
    let left = Math.max(0, ms);
    for (;;) {
      if (this.phase === 'idle' || this.phase === 'vanished') break;
      const need = this.duration() - this.elapsed;
      if (left < need) { this.elapsed += left; break; }
      left -= need;
      this.advance();
    }
    return this.frame();
  }

  frame(): Frame {
    const state: State =
      this.phase === 'idle' ? 'IDLE'
      : this.restoring ? 'RESTORING'
      : this.phase === 'charge' ? 'CHARGING'
      : this.phase === 'cover' || this.phase === 'hold' || this.phase === 'retract' ? 'COVERING'
      : 'VANISHED';
    return { state, coverage: this.coverage(), plate: this.plate };
  }

  private begin(restoring: boolean, fromCoverage = 0) {
    this.restoring = restoring;
    this.phase = fromCoverage > 0 ? 'cover' : 'charge';
    this.elapsed = fromCoverage * this.timings.coverMs;
    this.tick(0);
  }

  private retract() {
    this.retractFrom = this.coverage();
    this.phase = 'retract';
    this.elapsed = 0;
    this.restoring = false;
    this.tick(0);
  }

  private duration(): number {
    const t = this.timings;
    switch (this.phase) {
      case 'charge': return t.chargeMs;
      case 'cover': return t.coverMs;
      case 'hold': return t.holdMs;
      case 'reveal': return t.revealMs;
      case 'retract': return t.revealMs * this.retractFrom;
      default: return 0;
    }
  }

  private advance() {
    this.elapsed = 0;
    switch (this.phase) {
      case 'charge': this.phase = 'cover'; break;
      case 'cover': this.phase = 'hold'; break;
      case 'hold': this.plate = !this.restoring; this.phase = 'reveal'; break;
      case 'reveal':
      case 'retract':
        this.phase = this.plate ? 'vanished' : 'idle';
        this.restoring = false;
        break;
    }
  }

  private coverage(): number {
    const d = this.duration();
    const p = d > 0 ? Math.min(1, this.elapsed / d) : 1;
    switch (this.phase) {
      case 'cover': return p;
      case 'hold': return 1;
      case 'reveal': return 1 - p;
      case 'retract': return this.retractFrom * (1 - p);
      default: return 0;
    }
  }
}

/** Debounce for gesture and hotkey triggers. */
export class Cooldown {
  private last = -Infinity;
  constructor(readonly ms = 1500) {}
  tryFire(now: number): boolean {
    if (now - this.last < this.ms) return false;
    this.last = now;
    return true;
  }
}
