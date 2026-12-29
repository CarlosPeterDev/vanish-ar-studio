/** Gesture recognition over hand landmarks (MediaPipe's 21 points per hand, image uv). */
export interface Point { x: number; y: number }
export type Hand = Point[];
/** An id from effects/gestures.json, or 'open' (fist -> open palm), which only ever brings you back. */
export type Gesture = string;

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

export interface GestureDef {
  id: string; title: string; how: string;
  /** thumb, index, middle, ring, little: 1 = out. */
  fingers: string;
  dir: 'up' | 'down' | 'side';
  spread?: boolean; pinch?: boolean; two?: boolean; move?: string; from?: string;
}

/**
 * The 21 points of a hand in the given shape, wrist at (x, y), y down, `size` = wrist to middle knuckle.
 * Used to draw the tutorial and to test that every gesture is recognised as itself and nothing else.
 */
export function poseHand(def: Pick<GestureDef, 'fingers' | 'dir' | 'spread' | 'pinch'>, x = 0, y = 0, size = 1, left = false): Hand {
  const out = def.fingers.split('').map((c) => c === '1');
  const pts: number[][] = [[0, 0]];
  if (def.pinch) pts.push([-0.3, -0.25], [-0.55, -0.5], [-0.62, -0.72], [-0.55, -0.9]);
  else if (out[0]) pts.push([-0.3, -0.25], [-0.6, -0.45], [-0.87, -0.6], [-1.12, -0.74]);
  else pts.push([-0.3, -0.25], [-0.4, -0.55], [-0.25, -0.7], [-0.05, -0.72]);
  const bases = [[-0.36, -0.95], [-0.08, -1], [0.18, -0.95], [0.42, -0.84]];
  const lean = def.spread ? [-0.3, 0.1, 0.18, 0.3] : [-0.06, 0, 0.04, 0.14];
  bases.forEach(([bx, by], i) => {
    if (i === 0 && def.pinch) pts.push([bx, by], [-0.55, -1.22], [-0.62, -1.08], [-0.56, -0.92]);
    else if (out[i + 1]) for (const t of [0, 0.38, 0.65, 0.92]) pts.push([bx + Math.sin(lean[i]) * t, by - Math.cos(lean[i]) * t]);
    else pts.push([bx, by], [bx, by - 0.24], [bx, by - 0.04], [bx, by + 0.22]);
  });
  // Turn the hand so that the part that matters points the way the gesture asks.
  const from = def.fingers === '10000' ? Math.atan2(-0.29, -0.52) : -Math.PI / 2;
  const to = def.dir === 'up' ? -Math.PI / 2 : def.dir === 'down' ? Math.PI / 2 : 0;
  const a = to - from, cos = Math.cos(a), sin = Math.sin(a);
  return pts.map(([px, py]) => {
    const rx = px * cos - py * sin, ry = px * sin + py * cos;
    return { x: x + (left ? -rx : rx) * size, y: y + ry * size };
  });
}

interface Shape { id: string; open: boolean; fist: boolean }

/** Names the still shape of one hand. Points must be in square units (x already multiplied by the aspect). */
export function handShape(h: Hand): Shape {
  const size = dist(h[0], h[9]) || 1;
  const up = [[8, 6], [12, 10], [16, 14], [20, 18]].map(([tip, mid]) => dist(h[tip], h[0]) > dist(h[mid], h[0]) * 1.12);
  const thumb = dist(h[4], h[17]) > dist(h[2], h[17]) * 1.2 && dist(h[4], h[5]) > size * 0.5;
  const code = [thumb, ...up].map(Number).join('');
  const direction = (from: Point, to: Point) => {
    const dx = to.x - from.x, dy = to.y - from.y;
    return Math.abs(dx) > Math.abs(dy) * 1.2 ? 'side' : dy < 0 ? 'up' : 'down';
  };
  const hand = direction(h[0], h[9]);
  const spread = dist(h[8], h[12]) > size * 0.42;
  let id = '';
  if (dist(h[4], h[8]) < size * 0.28 && up[1] && up[2] && up[3]) id = 'ok';
  else if (code === '01000') id = `point-${direction(h[5], h[8])}`;
  else if (code === '01100') id = direction(h[5], h[8]) === 'down' ? 'peace-down' : spread ? 'peace' : 'together';
  else if (code === '10000') id = `thumb-${direction(h[2], h[4])}`;
  else if (code === '11111') id = hand === 'up' ? '' : `palm-${hand}`;
  else id = ({ '01110': 'three', '01111': 'four', '01001': 'rock', '11001': 'love', '10001': 'call', '00001': 'pinky', '11000': 'gun', '11100': 'claw' } as Record<string, string>)[code] ?? '';
  const count = up.filter(Boolean).length;
  return { id, open: count === 4 && thumb, fist: count === 0 && !thumb };
}

const PAIRS: Record<string, string> = { gun: 'frame', 'point-up': 'two-point', peace: 'two-peace', 'thumb-up': 'two-thumbs', ok: 'two-ok', love: 'two-love', rock: 'two-rock', three: 'two-three', call: 'two-call', pinky: 'two-pinky' };

export class GestureDetector {
  private trail: { t: number; x: number; y: number }[] = [];
  private turns: number[] = [];
  private dir = 0;
  private extreme: number | null = null;
  private held = '';
  private since = 0;
  private fired = '';
  private openAt = -Infinity;
  private fistAt = -Infinity;
  private apartAt = -Infinity;
  private togetherAt = -Infinity;
  private quietUntil = -Infinity;
  /** Width over height of the camera picture. */
  aspect = 16 / 9;
  /** True when the picture given to the tracker is not mirrored, so the person's left is towards larger x. */
  unmirrored = true;
  /** sensitivity 0..1: higher needs smaller movements and shorter holds. */
  constructor(public sensitivity = 0.5) {}

  update(raw: Hand[], now: number): Gesture | null {
    const hands = raw.slice(0, 2).map((h) => h.map((p) => ({ x: p.x * this.aspect, y: p.y })));
    const found = this.motion(hands, now) ?? this.pose(hands, now);
    if (found) { this.quietUntil = now + 500; this.trail = []; this.turns = []; this.extreme = null; this.dir = 0; }
    return found;
  }

  private motion(hands: Hand[], now: number): Gesture | null {
    const shapes = hands.map(handShape);
    if (hands.length === 2) {
      this.trail = []; this.extreme = null;
      const d = dist(hands[0][9], hands[1][9]);
      const size = (dist(hands[0][0], hands[0][9]) + dist(hands[1][0], hands[1][9])) / 2;
      const together = d < size * 1.3, apart = d > size * 3.2;
      // Clap: apart, then quickly together. Pull apart: together for a moment, then quickly apart.
      if (together && now - this.apartAt < 700) { this.apartAt = -Infinity; this.togetherAt = -Infinity; return 'clap'; }
      if (apart && now - this.togetherAt < 700) { this.togetherAt = -Infinity; this.apartAt = -Infinity; return 'stretch'; }
      if (apart) this.apartAt = now;
      if (together) this.togetherAt = now;
      return null;
    }
    if (hands.length !== 1) return null;
    const s = shapes[0], p = hands[0][9];
    if (s.fist && now - this.openAt < 900) { this.openAt = -Infinity; this.fistAt = now; return 'close'; }
    if (s.open && now - this.fistAt < 1800 && now > this.quietUntil) { this.fistAt = -Infinity; return 'open'; }
    if (s.fist) this.fistAt = now;
    const flat = handShape(hands[0]);
    if (!(flat.open && flat.id === '')) { this.trail = []; this.extreme = null; this.dir = 0; return null; }
    this.openAt = now;
    if (now < this.quietUntil) return null;

    const step = 0.13 - 0.07 * this.sensitivity;
    if (this.extreme === null) this.extreme = p.x;
    else if (this.dir === 0) { if (Math.abs(p.x - this.extreme) > step) { this.dir = Math.sign(p.x - this.extreme); this.extreme = p.x; } }
    else if ((p.x - this.extreme) * this.dir > 0) this.extreme = p.x;
    else if (Math.abs(p.x - this.extreme) > step) { this.dir = -this.dir; this.extreme = p.x; this.turns.push(now); }
    this.turns = this.turns.filter((t) => now - t < 1400);
    if (this.turns.length >= 3) return 'wave';

    this.trail.push({ t: now, x: p.x, y: p.y });
    this.trail = this.trail.filter((q) => now - q.t <= 420);
    const first = this.trail[0];
    // A swipe is a long, straight, one-way stroke that then stops.
    const last = this.trail[this.trail.length - 2];
    const dx = p.x - first.x, dy = p.y - first.y;
    const far = 0.34 - 0.12 * this.sensitivity;
    if (this.turns.length === 0 && last && Math.hypot(p.x - last.x, p.y - last.y) < 0.05 && Math.hypot(dx, dy) > far) {
      if (Math.abs(dy) > Math.abs(dx) * 1.8) return dy < 0 ? 'swipe-up' : 'swipe-down';
      if (Math.abs(dx) > Math.abs(dy) * 1.8) return (dx > 0) === this.unmirrored ? 'swipe-left' : 'swipe-right';
    }
    return null;
  }

  /** A shape held still. It fires once; change the shape before it can fire again. */
  private pose(hands: Hand[], now: number): Gesture | null {
    const shapes = hands.map(handShape);
    let id = '';
    if (shapes.length === 1) id = shapes[0].id;
    else if (shapes.length === 2) {
      const [a, b] = shapes;
      if (a.fist && b.fist) id = 'both-fists';
      else if (a.open && b.open && !a.id && !b.id) id = 'both-open';
      else if (a.id === b.id) id = PAIRS[a.id] ?? '';
    }
    const where = hands.length ? `${id}:${hands.length}` : '';
    const moved = hands.length && this.anchor ? dist(hands[0][9], this.anchor) > 0.07 : false;
    if (where !== this.held || moved) {
      if (where !== this.held) this.fired = '';
      this.held = where; this.since = now; this.anchor = hands[0]?.[9] ?? null;
      return null;
    }
    const hold = 900 - 500 * this.sensitivity;
    if (!id || this.fired === where || now - this.since < hold) return null;
    this.fired = where;
    return id;
  }
  private anchor: Point | null = null;

  reset() { this.trail = []; this.turns = []; this.extreme = null; this.dir = 0; this.held = ''; this.fired = ''; }
}

/** Erase window from the thumb and index tips of two hands, or null. Returns [x0, y0, x1, y1]. */
export function handWindow(hands: Hand[]): [number, number, number, number] | null {
  if (hands.length < 2) return null;
  const pts = hands.slice(0, 2).flatMap((h) => [h[4], h[8]]);
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const box: [number, number, number, number] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  return box[2] - box[0] > 0.08 && box[3] - box[1] > 0.05 ? box : null;
}
