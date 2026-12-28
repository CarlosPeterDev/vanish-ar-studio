/** The tutorial pictures, drawn from the same hand shapes the detector is tested with. */
import { poseHand, type GestureDef, type Hand, type Point } from './gestures';

const n = (v: number) => Math.round(v * 100) / 100;
const path = (pts: Point[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${n(p.x)} ${n(p.y)}`).join(' ');

function handSvg(h: Hand, fingers: string): string {
  const chain = (ids: number[]) => path(ids.map((i) => h[i]));
  const palm = `<path d="${chain([0, 1, 5, 9, 13, 17])}Z" fill="currentColor" stroke="currentColor" stroke-width=".36" stroke-linejoin="round"/>`;
  return palm + [0, 1, 2, 3, 4].map((f) => {
    const base = 1 + f * 4;
    const line = (ids: number[], colour: string, width: number) => `<path d="${chain(ids.map((i) => base + i))}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
    const finger = line([0, 1, 2, 3], 'currentColor', f ? 0.25 : 0.3);
    // A folded finger gets a dark crease where it curls back over the palm.
    return fingers[f] === '1' ? finger : finger + line([1, 2, 3], '#9a6a45', 0.08);
  }).join('');
}

function arrow(x0: number, y0: number, x1: number, y1: number, both = false): string {
  const head = (x: number, y: number, fromX: number, fromY: number) => {
    const a = Math.atan2(y - fromY, x - fromX);
    const side = (d: number) => `${n(x - 0.34 * Math.cos(a + d))} ${n(y - 0.34 * Math.sin(a + d))}`;
    return `M${side(0.6)} L${n(x)} ${n(y)} L${side(-0.6)}`;
  };
  return `<path d="M${n(x0)} ${n(y0)} L${n(x1)} ${n(y1)} ${head(x1, y1, x0, y0)}${both ? ` ${head(x0, y0, x1, y1)}` : ''}" fill="none" stroke="#ffc24d" stroke-width=".14" stroke-linecap="round" stroke-linejoin="round"/>`;
}

/** An inline SVG of the gesture, as the person sees it in the mirrored preview. */
export function gestureSvg(def: GestureDef): string {
  const hands: { pts: Hand; fingers: string }[] = [];
  const arrows: string[] = [];
  const add = (x: number, y: number, fingers = def.fingers, left = false, dir = def.dir) =>
    hands.push({ pts: poseHand({ fingers, dir, spread: def.spread, pinch: def.pinch && fingers === def.fingers }, x, y, 1, left), fingers });
  if (def.from) {
    add(-1.7, 0, def.from);
    add(1.7, 0);
    arrows.push(arrow(-0.45, -0.7, 0.75, -0.7));
  } else if (def.two) {
    // The left of the picture is the person's left hand: its thumb points right, towards the middle.
    const apart = def.move === 'in' ? 2.2 : def.move === 'out' ? 0.9 : 1.5;
    add(-apart, 0, def.fingers, true);
    add(apart, 0);
    if (def.move === 'in') arrows.push(arrow(-1.25, -2.35, -0.15, -2.35), arrow(1.25, -2.35, 0.15, -2.35));
    if (def.move === 'out') arrows.push(arrow(-0.15, -2.35, -1.25, -2.35), arrow(0.15, -2.35, 1.25, -2.35));
  } else {
    add(0, 0);
    if (def.move === 'up') arrows.push(arrow(1.55, 0, 1.55, -2));
    if (def.move === 'down') arrows.push(arrow(1.55, -2, 1.55, 0));
    if (def.move === 'left') arrows.push(arrow(1.1, -2.35, -1.1, -2.35));
    if (def.move === 'right') arrows.push(arrow(-1.1, -2.35, 1.1, -2.35));
    if (def.move === 'wave') arrows.push(arrow(-1.1, -2.35, 1.1, -2.35, true));
  }
  const xs = hands.flatMap((h) => h.pts.map((p) => p.x)), ys = hands.flatMap((h) => h.pts.map((p) => p.y));
  if (def.move === 'up' || def.move === 'down') xs.push(1.75), ys.push(-2, 0);
  else if (def.move && !def.from) xs.push(-1.2, 1.2), ys.push(-2.5);
  const pad = 0.3, x = Math.min(...xs) - pad, y = Math.min(...ys) - pad;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(x)} ${n(y)} ${n(Math.max(...xs) + pad - x)} ${n(Math.max(...ys) + pad - y)}" aria-hidden="true">${hands.map((h) => handSvg(h.pts, h.fingers)).join('')}${arrows.join('')}</svg>`;
}
