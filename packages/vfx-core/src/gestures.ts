/** Gesture recognition over hand landmarks (MediaPipe's 21 points per hand, image uv). */
export interface Point { x: number; y: number }
export type Hand = Point[];
export type Gesture = 'wave' | 'clap' | 'close' | 'open';

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Fingers extended: tips farther from the wrist than the middle joints. */
export function isOpenPalm(h: Hand): boolean {
  return extended(h) >= 3;
}
const extended = (h: Hand) =>
  [[8, 6], [12, 10], [16, 14], [20, 18]].filter(([tip, mid]) => dist(h[tip], h[0]) > dist(h[mid], h[0]) * 1.1).length;

/** Where a magic circle sits on a hand: palm centre, palm length (in picture heights) and how open it is (0..1). */
export function palm(h: Hand, aspect: number): { x: number; y: number; r: number; open: number } {
  const at = (i: number) => ({ x: h[i].x * aspect, y: h[i].y });
  const c = [0, 5, 9, 13, 17].reduce((s, i) => ({ x: s.x + h[i].x / 5, y: s.y + h[i].y / 5 }), { x: 0, y: 0 });
  const r = dist(at(0), at(9));
  const reach = [8, 12, 16, 20].reduce((s, i) => s + dist(at(0), at(i)) / 4, 0) / (r || 1);
  return { x: c.x, y: c.y, r, open: Math.min(1, Math.max(0, (reach - 1) / 0.8)) };
}

export class GestureDetector {
  private turns: number[] = [];
  private lastX: number | null = null;
  private extreme = 0;
  private dir = 0;
  private apartAt = -Infinity;
  private seen: 'open' | 'fist' | null = null;
  private streak = 0;
  private pose: 'open' | 'fist' | null = null;
  private poseAt = -Infinity;
  /** sensitivity 0..1: higher needs a smaller movement. */
  constructor(public sensitivity = 0.5) {}

  /** One hand going open -> fist is 'close'; fist -> open is 'open'. Each pose must hold for two readings. */
  private shape(hands: Hand[], now: number): Gesture | null {
    const n = hands.length === 1 ? extended(hands[0]) : -1;
    const seen = n >= 4 ? 'open' : n >= 0 && n <= 1 ? 'fist' : null;
    this.streak = seen && seen === this.seen ? this.streak + 1 : 1;
    this.seen = seen;
    if (now - this.poseAt > 1200) this.pose = null;
    if (!seen || this.streak < 2) return null;
    const before = this.pose;
    this.pose = seen;
    this.poseAt = now;
    if (before === 'open' && seen === 'fist') return 'close';
    if (before === 'fist' && seen === 'open') return 'open';
    return null;
  }

  update(hands: Hand[], now: number): Gesture | null {
    const shaped = this.shape(hands, now);
    if (shaped) { this.reset(); return shaped; }
    if (hands.length >= 2) {
      const d = dist(hands[0][9], hands[1][9]);
      if (d > 0.3) this.apartAt = now;
      else if (d < 0.08 + 0.06 * this.sensitivity && now - this.apartAt < 900) { this.apartAt = -Infinity; this.reset(); return 'clap'; }
    }
    const hand = hands.length === 1 && isOpenPalm(hands[0]) ? hands[0] : null;
    if (!hand) { if (hands.length !== 0) this.reset(); else if (this.turns.length && now - this.turns[this.turns.length - 1] > 600) this.reset(); return null; }
    const x = hand[9].x;
    const step = 0.09 - 0.05 * this.sensitivity;
    if (this.lastX === null) { this.lastX = this.extreme = x; return null; }
    if (this.dir === 0) {
      if (Math.abs(x - this.extreme) > step) { this.dir = Math.sign(x - this.extreme); this.extreme = x; }
    } else if ((x - this.extreme) * this.dir > 0) this.extreme = x;
    else if (Math.abs(x - this.extreme) > step) { this.dir = -this.dir; this.extreme = x; this.turns.push(now); }
    this.turns = this.turns.filter((t) => now - t < 1300);
    if (this.turns.length >= 3) { this.reset(); return 'wave'; }
    return null;
  }

  reset() { this.turns = []; this.lastX = null; this.dir = 0; }
}

/** Erase window from the thumb and index tips of two hands, or null. Returns [x0, y0, x1, y1]. */
export function handWindow(hands: Hand[]): [number, number, number, number] | null {
  if (hands.length < 2) return null;
  const pts = hands.slice(0, 2).flatMap((h) => [h[4], h[8]]);
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const box: [number, number, number, number] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  return box[2] - box[0] > 0.08 && box[3] - box[1] > 0.05 ? box : null;
}
