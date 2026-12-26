import type { Box } from "./core/evidence";
import { midX, midY } from "./core/text-pairs";

// Match an unlabelled inset only inside an independently verified parent.
// Compare distances from the nearest edges, not the responsive page origin.
function offset(p: Box, q: Box, b: Box, a: Box) {
  const dx =
    midX(b) < midX(p)
      ? b.x - p.x - (a.x - q.x)
      : p.x + p.width - b.x - b.width - (q.x + q.width - a.x - a.width);
  const dy =
    midY(b) < midY(p)
      ? b.y - p.y - (a.y - q.y)
      : p.y + p.height - b.y - b.height - (q.y + q.height - a.y - a.height);
  return Math.abs(dx) <= 5 && Math.abs(dy) <= 5;
}
const contains = (p: Box, b: Box) =>
  b.x >= p.x - 1 &&
  b.y >= p.y - 1 &&
  b.x + b.width <= p.x + p.width + 1 &&
  b.y + b.height <= p.y + p.height + 1;
const square = (b: Box) =>
  b.width >= 16 &&
  b.width <= 96 &&
  Math.abs(b.width - b.height) <= 1 &&
  !b.text;

export function insets(
  mapped: Map<Box, Box>,
  surfaces: Box[],
  nodes: Box[],
  words: Box[],
) {
  const taken = new Set(mapped.values());
  const pairs = new Map<Box, Set<Box>>(),
    reverse = new Map<Box, Set<Box>>();
  for (const [target, frame] of mapped) {
    if (frame.width < 120 || frame.height < 90) continue;
    const children = nodes.filter(
      (a) =>
        !mapped.has(a) &&
        square(a) &&
        a.kind === "container" &&
        a.selector?.startsWith(target.selector + ">") &&
        a.radius != null &&
        contains(target, a),
    );
    for (const b of surfaces) {
      if (
        taken.has(b) ||
        b.radius == null ||
        !square(b) ||
        !contains(frame, b) ||
        words.some(
          (w) =>
            midX(w) >= b.x &&
            midX(w) <= b.x + b.width &&
            midY(w) >= b.y &&
            midY(w) <= b.y + b.height,
        )
      )
        continue;
      for (const a of children) {
        if (
          Math.abs(a.width - b.width) > 2 ||
          Math.abs(a.height - b.height) > 2 ||
          !offset(frame, target, b, a)
        )
          continue;
        if (!pairs.has(b)) pairs.set(b, new Set());
        if (!reverse.has(a)) reverse.set(a, new Set());
        pairs.get(b)!.add(a);
        reverse.get(a)!.add(b);
      }
    }
  }
  const result = new Map<Box, Box>();
  for (const [b, choices] of pairs) {
    const [a] = choices;
    if (choices.size === 1 && reverse.get(a)?.size === 1) result.set(a, b);
  }
  return result;
}

// A row of overlapping tokens beside a matched label is safe to identify
// only as a whole. Require common ancestry and distinct fills in the same
// positions. Repeated monochrome placeholders are not anchors.
export function tokenRows(mapped: Map<Box, Box>, shapes: Box[], nodes: Box[]) {
  const result = new Map<Box, Box>();
  const group = (b: Box) => b.selector?.split(">").slice(0, -1).join(">");
  for (const [anchor, frame] of mapped) {
    if (!anchor.text || !group(anchor)) continue;
    const row = (p: Box, b: Box) =>
      square(b) &&
      b.radius != null &&
      b.background &&
      b.x >= p.x + p.width &&
      Math.abs(midY(b) - midY(p)) <= 2;
    const left = shapes.filter((b) => row(frame, b)).sort((a, b) => a.x - b.x);
    if (
      left.length < 3 ||
      left.length > 12 ||
      new Set(left.map((b) => b.background)).size < 3 ||
      left[0].x - frame.x - frame.width > 32 ||
      left.some((b, i) => i && b.x - left[i - 1].x > b.width + 8)
    )
      continue;
    const right = nodes
      .filter(
        (b) =>
          row(anchor, b) &&
          b.kind === "container" &&
          group(b)?.startsWith(group(anchor) + ">"),
      )
      .sort((a, b) => a.x - b.x);
    if (right.length !== left.length || new Set(right.map(group)).size !== 1)
      continue;
    if (
      left.every((b, i) => {
        const a = right[i];
        return (
          a.background === b.background &&
          Math.abs(a.width - b.width) <= 1 &&
          Math.abs(
            a.x - anchor.x - anchor.width - (b.x - frame.x - frame.width),
          ) <= 2
        );
      })
    )
      left.forEach((b, i) => result.set(right[i], b));
  }
  return result;
}

// Slider contents are dynamic. Their adjacent previous/next buttons can
// still be matched if both arrows, dimensions and spacing agree uniquely.
export function arrows(shapes: Box[], words: Box[], controls: Box[]) {
  const result = new Map<Box, Box>();
  const pair = (boxes: Box[], text: (b: Box) => string | undefined) => {
    const buttons = boxes.filter(
      (b) =>
        b.radius != null &&
        b.width >= 20 &&
        b.width <= 80 &&
        Math.abs(b.height - b.width) <= 1,
    );
    const right = buttons.filter((b) => text(b) === "→");
    return buttons
      .filter((b) => text(b) === "←")
      .flatMap((l) =>
        right
          .filter(
            (r) =>
              Math.abs(midY(l) - midY(r)) <= 1 &&
              Math.abs(l.width - r.width) <= 1 &&
              r.x >= l.x + l.width &&
              r.x - l.x < 2 * l.width,
          )
          .map((r) => [l, r]),
      );
  };
  const design = pair(shapes, (b) => {
    const labels = words.filter((w) => contains(b, w));
    if (labels.length === 1) return labels[0].text;
  });
  const actual = pair(
    controls.filter(
      (b) => b.role === "按钮" && b.selector?.includes(">") && !b.ignored,
    ),
    (b) => b.text,
  );
  if (design.length !== 1 || actual.length !== 1) return result;
  const [l, r] = actual[0],
    [x, y] = design[0];
  if (
    l.selector!.split(">").slice(0, -1).join(">") !==
      r.selector!.split(">").slice(0, -1).join(">") ||
    Math.abs(l.width - x.width) > 1 ||
    Math.abs(r.x - l.x - y.x + x.x) > 1
  )
    return result;
  result.set(l, x);
  result.set(r, y);
  return result;
}

// Media geometry is a manual review hint. Require one preview and one
// nested image in the same relative position of a matched section.
export function preview(frame: Box, target: Box, layers: Box[], nodes: Box[]) {
  const large = (b: Box) =>
    b.kind === "image" && b.width >= 180 && b.height >= 120;
  const images = layers.filter((b) => large(b) && contains(frame, b));
  const dom = nodes.filter(
    (b) =>
      large(b) &&
      contains(target, b) &&
      b.selector?.startsWith(target.selector + ">"),
  );
  if (images.length !== 1 || dom.length !== 1) return;
  const [d] = images,
    [a] = dom;
  if (
    Math.abs(
      (midX(d) - frame.x) / frame.width - (midX(a) - target.x) / target.width,
    ) > 0.08 ||
    Math.abs(
      (midY(d) - frame.y) / frame.height - (midY(a) - target.y) / target.height,
    ) > 0.1 ||
    Math.abs((d.width * a.height) / (a.width * d.height) - 1) > 0.08
  )
    return;
  return { d, a };
}
