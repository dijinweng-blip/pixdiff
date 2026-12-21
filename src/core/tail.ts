import type { Box, Capture } from "./evidence";

type Frame = Pick<Capture, "width" | "height" | "segment">;
export function sameTail(d: Frame, a: Frame) {
  const l = d.segment,
    r = a.segment;
  return (
    !!l &&
    !!r &&
    l.total > 1 &&
    l.total === r.total &&
    l.index === l.total &&
    r.index === r.total &&
    l.yStart === r.yStart
  );
}

// A shared slice boundary is not a shared content origin. Only a unique, bottom-attached
// section in both captures can propose a translation. Never scale boxes or measured values.
export function tailOffset(d: Capture, a: Capture, skip: Set<string>) {
  if (
    !sameTail(d, a) ||
    Math.abs(d.height - a.height) < 1 ||
    Math.abs(d.width - a.width) > Math.min(d.width, a.width) * 0.2
  )
    return;
  function footer(c: Capture) {
    const found = c.boxes.filter(
      (b) =>
        !b.ignored &&
        !skip.has(b.key) &&
        Math.abs(b.x) <= 2 &&
        Math.abs(b.width - c.width) <= 2 &&
        b.height >= 40 &&
        b.y > 0 &&
        Math.abs(b.y + b.height - c.height) <= 2,
    );
    return found.length === 1 ? found[0] : undefined;
  }
  const left = footer(d),
    right = footer(a);
  if (
    !left ||
    !right ||
    Math.abs(left.height - right.height) >
      Math.min(left.height, right.height) * 0.2
  )
    return;
  const dx = (a.width - d.width) / 2,
    dy = a.height - d.height;
  return {
    left,
    right,
    dx,
    // The preceding section ends at the footer. Inside the footer use the page bottom.
    shiftY: (b: Box) => (b.y < right.y - 1 ? right.y - left.y : dy),
  };
}

// Sketch can expose an unstyled group and its shape at identical bounds. Never
// choose between distinct styled layers, even if their outlines coincide.
export function sameOutline(l: Box, r: Box) {
  return (["x", "y", "width", "height"] as const).every(
    (p) => Math.abs(l[p] - r[p]) <= 0.5,
  );
}
export function styled(b: Box) {
  return [b.background, b.color, b.fontSize, b.fontWeight, b.radius].some(
    (v) => v != null,
  );
}
