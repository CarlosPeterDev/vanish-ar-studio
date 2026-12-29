/**
 * Keeps a video vision task (segmenter, hand tracker) usable for the whole session.
 * Such a task rejects a timestamp that is not later than the one before, and after any error it stays broken.
 * So there is one clock per task, and a task that throws is thrown away and made again.
 */
export class RecoveringTask<T, F, R> {
  private task: T | null = null;
  private loading: Promise<void> | null = null;
  private last = 0;
  errors = 0;

  constructor(
    private make: () => Promise<T>,
    private call: (task: T, frame: F, stamp: number) => R,
    private dispose: (task: T) => void = () => {},
    private clock: () => number = () => performance.now(),
  ) {}

  get ready(): boolean { return this.task !== null; }

  ensure(): Promise<void> {
    if (this.task) return Promise.resolve();
    this.loading ??= this.make().then((t) => { this.task = t; this.last = 0; }).finally(() => { this.loading = null; });
    return this.loading;
  }

  /** The result, or null while the task is loading or right after it failed. Never throws. */
  run(frame: F): R | null {
    const task = this.task;
    if (!task) { void this.ensure().catch(() => {}); return null; }
    this.last = Math.max(this.last + 1, Math.ceil(this.clock()));
    try {
      return this.call(task, frame, this.last);
    } catch (e) {
      console.warn('vision task failed, rebuilding', e);
      this.errors++;
      this.task = null;
      try { this.dispose(task); } catch { /* already broken */ }
      return null;
    }
  }
}
