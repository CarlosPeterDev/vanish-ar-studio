/** Triangles for one bat: [x, y, wingWeight] per vertex, y down, wingspan about 2 units. */
export function batMesh(): Float32Array {
  const out: number[] = [];
  const v = (x: number, y: number) => out.push(x, y, Math.min(1, Math.max(0, (Math.abs(x) - 0.09) / 0.91)));
  const fan = (pts: [number, number][]) => {
    for (let i = 1; i < pts.length - 1; i++) [pts[0], pts[i], pts[i + 1]].forEach(([x, y]) => v(x, y));
  };
  // body, head, ears, feet
  fan([[0, -0.17], [0.09, -0.06], [0.08, 0.12], [0, 0.25], [-0.08, 0.12], [-0.09, -0.06]]);
  fan([[0, -0.27], [0.07, -0.19], [0, -0.11], [-0.07, -0.19]]);
  for (const s of [-1, 1]) {
    fan([[s * 0.02, -0.23], [s * 0.085, -0.37], [s * 0.07, -0.19]]);
    fan([[s * 0.02, 0.22], [s * 0.06, 0.31], [s * 0.05, 0.2]]);
    // wing: leading edge to the tip, then a scalloped trailing edge
    const top: [number, number][] = [[0.07, -0.09], [0.3, -0.27], [0.5, -0.31], [0.76, -0.24], [1.0, -0.07]];
    const bottom: [number, number][] = [[0.07, 0.12], [0.21, 0.2], [0.31, 0.06], [0.47, 0.22], [0.6, 0.02], [0.77, 0.15], [0.84, -0.04], [1.0, -0.07]];
    const at = (line: [number, number][], x: number) => {
      const i = Math.max(1, line.findIndex((p) => p[0] >= x));
      const [a, b] = [line[i - 1], line[i]];
      return a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
    };
    const xs = [...new Set([...top, ...bottom].map((p) => p[0]))].sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) {
      const [x0, x1] = [xs[i - 1], xs[i]];
      fan([[s * x0, at(top, x0)], [s * x1, at(top, x1)], [s * x1, at(bottom, x1)], [s * x0, at(bottom, x0)]]);
    }
  }
  return new Float32Array(out);
}
