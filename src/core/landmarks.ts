import type { Box } from "./evidence";
import { bounds, compact, midX, midY } from "./text-pairs";
import type { Frame } from "./slots";

export type StructureCheck = {
  design: Box;
  actual: Box;
  title: string;
  advice: string;
  metric?: { property: string; expected: number; actual: number };
};
const icons = (boxes: Box[]) => {
  const outer: Box[] = [];
  for (const b of boxes
    .filter(
      (b) =>
        (b.kind === "icon" || b.kind === "image") &&
        Math.min(b.width, b.height) >= 10 &&
        Math.max(b.width, b.height) <= 48,
    )
    .sort((u, v) => v.width * v.height - u.width * u.height)) {
    if (
      !outer.some(
        (o) =>
          Math.abs(midX(b) - midX(o)) < o.width * 0.4 &&
          Math.abs(midY(b) - midY(o)) < o.height * 0.4,
      )
    )
      outer.push(b);
  }
  return outer;
};
function words(boxes: Box[]) {
  const result = new Map<string, Box | null>();
  for (const b of boxes) {
    if (!b.text || b.kind !== "text" || b.ignored || b.textOmitted) continue;
    const label = compact(b.text);
    if (!label) continue;
    result.set(label, result.has(label) ? null : b);
  }
  return result;
}
function beside(word: Box, items: Box[], sign: number) {
  const gap = (b: Box) =>
    sign < 0 ? word.x - b.x - b.width : b.x - word.x - word.width;
  const candidates = items
    .filter(
      (b) =>
        Math.abs(midY(b) - midY(word)) <= Math.max(6, word.height * 0.42) &&
        gap(b) >= -2 &&
        gap(b) <= 36,
    )
    .sort((u, v) => gap(u) - gap(v));
  if (
    !candidates.length ||
    (candidates[1] && gap(candidates[1]) - gap(candidates[0]) < 4)
  )
    return;
  return { b: candidates[0], gap: gap(candidates[0]) };
}
// Uniqueness is scoped to the whole band, before excluding list slots.
export function anchorsIn(
  D: Box[],
  A: Box[],
  d: Frame,
  a: Frame,
  locked: Set<Box>,
  used: Set<Box>,
) {
  const pairs = new Map<Box, Box>(),
    captions = new Map<Box, string>();
  const l = words(D),
    r = words(A);
  const peers = (boxes: Box[]) =>
    icons(boxes).concat(
      boxes.filter(
        (b) =>
          b.kind === "container" &&
          !!b.background &&
          !!b.radius &&
          b.width <= 36 &&
          b.height <= 28,
      ),
    );
  const il = peers(D),
    ir = peers(A);
  const ambiguous = new Set<Box>(),
    candidates = [];
  for (const b of D) {
    if (!b.text || b.kind !== "text" || locked.has(b)) continue;
    const label = compact(b.text),
      v = r.get(label);
    if (!l.get(label) || v === null) {
      ambiguous.add(b);
      continue;
    }
    if (
      !v ||
      used.has(v) ||
      !/[\p{L}]/u.test(label) ||
      b.carousel ||
      v.carousel ||
      (b.role && v.role && b.role !== v.role)
    )
      continue;
    const dx = b.x - d.x,
      rx = v.x - a.x;
    const offset = Math.min(
      Math.abs(dx - rx),
      Math.abs(d.width - dx - b.width - (a.width - rx - v.width)),
      Math.abs(midX(b) - midX(d) - midX(v) + midX(a)),
    );
    if (Math.max(b.height, v.height) > Math.min(b.height, v.height) * 1.8)
      continue;
    candidates.push({ b, v, offset });
  }
  const neighbours = new Map<Box, { target: Box; label: string }[]>();
  for (const { b, v, offset } of candidates) {
    const ordered = candidates.some(
      (q) =>
        q.b !== b &&
        Math.abs(q.b.x - b.x) < 10 &&
        Math.abs(q.v.x - v.x) < 10 &&
        (q.b.y - b.y) * (q.v.y - v.y) > 0,
    );
    const links = [];
    for (const sign of [-1, 1]) {
      const x = beside(b, il, sign),
        y = beside(v, ir, sign);
      if (
        !x ||
        !y ||
        used.has(y.b) ||
        locked.has(x.b) ||
        Math.abs(x.gap - y.gap) > 20 ||
        (x.b.kind === "container") !== (y.b.kind === "container") ||
        Math.max(
          x.b.width / y.b.width,
          y.b.width / x.b.width,
          x.b.height / y.b.height,
          y.b.height / x.b.height,
        ) > 2.4
      )
        continue;
      links.push({ b: x.b, target: y.b });
    }
    if (
      offset > Math.max(18, Math.min(d.width, a.width) * 0.06) &&
      !(offset <= Math.max(42, d.width * 0.16) && (ordered || links.length))
    )
      continue;
    pairs.set(b, v);
    for (const link of links)
      neighbours.set(link.b, [
        ...(neighbours.get(link.b) ?? []),
        { target: link.target, label: b.text! },
      ]);
  }
  const claimed = new Set<Box>(),
    conflicts = new Set<Box>();
  for (const matches of neighbours.values())
    for (const { target } of matches) {
      if (claimed.has(target)) conflicts.add(target);
      claimed.add(target);
    }
  for (const [b, matches] of neighbours) {
    if (matches.length !== 1 || conflicts.has(matches[0].target)) continue;
    pairs.set(b, matches[0].target);
    captions.set(b, matches[0].label);
  }
  return { pairs, captions, ambiguous };
}
function toolbar(boxes: Box[], z: Frame, bottom: boolean) {
  const runs: Box[][] = [];
  const dist = (b: Box) => (bottom ? z.y + z.height - midY(b) : midY(b) - z.y);
  for (const b of icons(boxes)
    .filter((b) => dist(b) >= 5 && dist(b) <= Math.min(64, z.height * 0.13))
    .sort((a, b) => a.x - b.x)) {
    const row = runs.find((group) => {
      const last = group.at(-1)!;
      return (
        Math.abs(midY(last) - midY(b)) < 3 &&
        Math.abs(last.width - b.width) <= 3 &&
        b.x - last.x > last.width &&
        b.x - last.x < last.width * 3.2
      );
    });
    if (row) row.push(b);
    else runs.push([b]);
  }
  const candidates = runs.filter((row) => row.length >= 3);
  if (candidates.length !== 1) return;
  const group = candidates[0],
    first = group[0];
  const step = (group.at(-1)!.x - first.x) / (group.length - 1);
  if (group.some((b, i) => Math.abs(b.x - first.x - step * i) > 4)) return;
  return {
    group,
    first,
    step,
    edge: dist(first),
    frame: { ...first, ...bounds(group), endSelector: group.at(-1)?.selector },
  };
}
// Compare groups independently of the document body. A different action set
// may be intentional, so never infer missing actions from indices alone.
export function toolbars(D: Box[], A: Box[], d: Frame, a: Frame) {
  const checks: StructureCheck[] = [];
  for (const bottom of [false, true]) {
    const l = toolbar(D, d, bottom),
      r = toolbar(A, a, bottom);
    if (
      !l ||
      !r ||
      Math.abs(l.edge - r.edge) > 12 ||
      Math.abs(l.step - r.step) > 6 ||
      Math.abs(l.first.width - r.first.width) > 4
    )
      continue;
    const start = Math.abs(l.first.x - d.x - (r.first.x - a.x));
    const end = Math.abs(
      d.width +
        d.x -
        l.frame.x -
        l.frame.width -
        (a.width + a.x - r.frame.x - r.frame.width),
    );
    if (Math.min(start, end) > 18) continue;
    if (l.group.length !== r.group.length)
      checks.push({
        design: l.frame,
        actual: r.frame,
        title:
          (bottom ? "底部" : "顶部") +
          "工具栏 · " +
          l.group.length +
          " 个图标 → " +
          r.group.length +
          " 个",
        advice: "两侧可见图标数量不同，请先确认页面状态和权限是否一致。",
      });
  }
  return checks;
}
