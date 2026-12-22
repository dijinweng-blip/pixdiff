import type { Box, Capture } from "./evidence";
import { SPLIT_THRESHOLD } from "./segments";
import { sameOutline } from "./tail";

export const longPair = (
  d: Pick<Capture, "tiles" | "height">,
  a: Pick<Capture, "tiles" | "height">,
) => !!(d.tiles || a.tiles) && Math.max(d.height, a.height) > SPLIT_THRESHOLD;

export function sections(c: Capture, skip = new Set<string>()) {
  return c.boxes
    .filter(
      (b) =>
        !b.ignored &&
        !skip.has(b.key) &&
        Math.abs(b.x) < 2 &&
        Math.abs(b.width - c.width) <= 2 &&
        b.height >= 40 &&
        b.height < c.height * 0.9,
    )
    .sort((l, r) => l.y - r.y || r.height - l.height)
    .filter((b, i, all) => !i || !sameOutline(b, all[i - 1]));
}

// Match increasing section boundaries, carrying the last observed drift forward.
// Only translate candidate coordinates. The original sizes and issue locations stay unchanged.
export function alignment(d: Capture, a: Capture, skip = new Set<string>()) {
  if (!longPair(d, a)) return;
  const right = sections(a, skip);
  const anchors: { left: Box; right: Box }[] = [];
  let drift = 0,
    cursor = 0;
  for (const left of sections(d, skip)) {
    const possible = right
      .slice(cursor)
      .map((r, i) => ({
        r,
        i,
        dy: Math.abs(r.y - left.y - drift),
        dh: Math.abs(r.height - left.height),
      }))
      .filter(
        (v) =>
          v.dh <= left.height * 0.3 && v.dy <= Math.max(24, left.height * 0.45),
      )
      .sort((x, y) => x.dy + x.dh - y.dy - y.dh);
    const best = possible[0],
      next = possible[1];
    if (!best || (next && next.dy + next.dh - best.dy - best.dh < 3)) continue;
    anchors.push({ left, right: best.r });
    cursor += best.i + 1;
    drift = best.r.y + best.r.height - left.y - left.height;
  }
  if (anchors.length < 2) return;
  const dx = (a.width - d.width) / 2;
  function shift(y: number, reverse = false) {
    for (let i = anchors.length - 1; i >= 0; i--) {
      const { left, right } = anchors[i];
      const box = reverse ? left : right;
      if (y < box.y - 1) continue;
      const start = right.y - left.y;
      // Use the closest boundary, including for controls just above the footer.
      return y - box.y < box.height / 2
        ? start
        : start + right.height - left.height;
    }
    return 0;
  }
  return { dx, anchors, shift, shiftY: (b: Box) => shift(b.y) };
}

// Single-screen desktops stretch the middle column. Translate only the
// right rail for matching, never the measurements used in the report.
export function desktopEdges(d: Capture, a: Capture) {
  const narrow = Math.min(d.width, a.width);
  const dx = a.width - d.width;
  if (
    Math.abs(dx) < 1 ||
    narrow < 800 ||
    Math.abs(dx) > narrow / 2 ||
    d.tiles ||
    a.tiles ||
    d.segment ||
    a.segment ||
    Math.max(d.height, a.height) >
      Math.max(1100, Math.min(d.height, a.height) * 1.25)
  )
    return;
  const rail = narrow / 3;
  return {
    dx,
    right: (b: Box, c: Capture) =>
      b.width <= rail && c.width - (b.x + b.width / 2) <= rail,
  };
}
