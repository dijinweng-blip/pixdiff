import type { Box, Capture } from "./evidence";
import { alignment, desktopEdges } from "./alignment";

export const compact = (s: string) => s.replace(/\s+/gu, "");
export const midY = (b: Pick<Box, "y" | "height">) => b.y + b.height / 2;
export const midX = (b: Pick<Box, "x" | "width">) => b.x + b.width / 2;
export function bounds(boxes: Box[]) {
  const x = Math.min(...boxes.map((b) => b.x)),
    y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  };
}
export function textDiff(left: string, right: string) {
  const l = Array.from(left),
    r = Array.from(right);
  let a = 0,
    z = 0;
  while (a < Math.min(l.length, r.length) && l[a] === r[a]) a++;
  while (
    z < Math.min(l.length, r.length) - a &&
    l[l.length - z - 1] === r[r.length - z - 1]
  )
    z++;
  return [l, r].map(
    (s) =>
      s.slice(0, a).join("") +
      "【" +
      (s.slice(a, s.length - z).join("") || "∅") +
      "】" +
      s.slice(s.length - z).join(""),
  );
}
function closeText(a: string, b: string) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1)
    return false;
  let i = 0;
  while (a[i] === b[i]) i++;
  return (
    a.slice(i + Number(a.length >= b.length)) ===
    b.slice(i + Number(b.length >= a.length))
  );
}
function combined(row: Box[], target: Box) {
  const box: Box = {
    ...row[0],
    ...bounds(row),
    members: row.length,
    text: row.map((b) => b.text).join(""),
  };
  if (compact(box.text!) === compact(target.text!)) box.text = target.text;
  for (const key of [
    "fontSize",
    "color",
    "fontWeight",
    "letterSpacing",
    "lineHeight",
    "background",
    "radius",
  ] as const) {
    if (row.some((b) => b[key] !== box[key])) delete box[key];
  }
  return box;
}
// Reserve exact runs before geometric matching. Never turn one part of a
// compound heading into the bounding box for the whole DOM text node.
export function textPairs(design: Capture, actual: Capture, skip: Set<string>) {
  const matches = new Map<string, Box>();
  const valid = (b: Box) =>
    !!b.text && !b.ignored && !skip.has(b.key) && b.kind === "text";
  const fields = actual.boxes.filter(valid);
  const words = design.boxes.filter(valid).sort((a, b) => a.x - b.x);
  if (!words.length || !fields.length) return { design, matches };
  const bands = alignment(design, actual, skip);
  const edges = desktopEdges(design, actual);
  // A title centred in the growing middle pane moves by half the width
  // delta. Only accept an exact, unique label near that prediction.
  const unique = (items: Box[]) => {
    const byText = new Map<string, Box | null>();
    if (edges)
      for (const b of items) {
        const key = compact(b.text!);
        byText.set(key, byText.has(key) ? null : b);
      }
    return byText;
  };
  const layers = unique(words),
    elements = unique(fields);
  const consumed = new Set<Box>(),
    groups = new Map<Box, Box>();
  const buckets = new Map<number, Box[]>();
  for (const word of words) {
    const i = Math.floor(midY(word) / 64);
    if (!buckets.has(i)) buckets.set(i, []);
    buckets.get(i)!.push(word);
  }
  for (const field of fields.sort((a, b) => b.text!.length - a.text!.length)) {
    const right = edges?.right(field, actual);
    const x = midX(field) - (edges && right ? edges.dx : (bands?.dx ?? 0)),
      y = midY(field) - (bands?.shiftY(field) ?? 0);
    const target = compact(field.text!);
    const same = layers.get(target);
    if (
      edges &&
      same &&
      elements.get(target) === field &&
      !consumed.has(same) &&
      target.length >= 2 &&
      Math.abs(midY(same) - y) <= Math.min(8, field.height * 0.35) &&
      Math.abs(midX(field) - midX(same) - edges.dx / 2) <= 8 &&
      Math.abs(same.height - field.height) <= Math.max(6, same.height * 0.35) &&
      Math.abs(same.width - field.width) <= Math.max(12, same.width * 0.3)
    ) {
      consumed.add(same);
      matches.set(same.key, field);
      continue;
    }
    const nearby: Box[] = [];
    const dy = Math.max(16, field.height * 0.7);
    for (let i = Math.floor((y - dy) / 64); i <= Math.floor((y + dy) / 64); i++)
      for (const b of buckets.get(i) ?? [])
        if (
          !consumed.has(b) &&
          edges?.right(b, design) === right &&
          Math.abs(midY(b) - y) <= dy &&
          Math.abs(midX(b) - x) <= Math.max(48, field.width)
        )
          nearby.push(b);
    nearby.sort((a, b) => a.x - b.x);
    const candidates: { parts: Box[]; score: number }[] = [];
    for (const first of nearby) {
      const parts = [first];
      let s = compact(first.text!);
      while (s.length <= target.length + 1) {
        const box = bounds(parts);
        const distance =
          Math.abs(midX(box) - x) / Math.max(24, box.width) +
          Math.abs(midY(box) - y) / Math.max(20, box.height);
        if (
          closeText(s, target) &&
          distance <= (parts.length > 1 ? 0.42 : 0.85) &&
          (parts.length === 1 ||
            Math.abs(box.width - field.width) <= field.width * 0.26)
        ) {
          candidates.push({
            parts: [...parts],
            score: distance + (s === target ? 0 : 1),
          });
        }
        if (s.length >= target.length || parts.length >= 16) break;
        const last = parts.at(-1)!;
        const next = nearby.find((b) => {
          const gap = b.x - last.x - last.width;
          return (
            b.x > last.x &&
            gap >= -2 &&
            gap <= Math.max(3, Math.min(12, first.height * 0.18)) &&
            Math.min(first.y + first.height, b.y + b.height) -
              Math.max(first.y, b.y) >=
              0.6 * Math.max(first.height, b.height)
          );
        });
        if (!next) break;
        parts.push(next);
        s += compact(next.text!);
      }
    }
    candidates.sort((a, b) => a.score - b.score);
    if (!candidates.length || candidates[1]?.score - candidates[0].score < 0.08)
      continue;
    const { parts } = candidates[0];
    parts.forEach((b) => consumed.add(b));
    if (parts.length > 1) groups.set(parts[0], combined(parts, field));
    matches.set(parts[0].key, field);
  }
  return {
    matches,
    design: {
      ...design,
      boxes: design.boxes.flatMap(
        (b) =>
          groups.get(b) ?? (!consumed.has(b) || matches.has(b.key) ? [b] : []),
      ),
    },
  };
}

export function reflowed(words: Box[], matches: Map<string, Box>) {
  // A word can cross the boundary between two styled spans. Compare the
  // combined copy first, retaining the individual runs for style checks.
  const reflow = new Set<string>();
  const moved = words.filter(
    (w) =>
      w.text && matches.get(w.key)?.text && w.text !== matches.get(w.key)?.text,
  );
  function touches(x: Box, y: Box) {
    return (
      Math.abs(x.x + x.width - y.x) < 4 &&
      Math.abs(midY(x) - midY(y)) <= 0.35 * Math.min(x.height, y.height)
    );
  }
  for (const w of moved) {
    const v = matches.get(w.key)!;
    const next = moved.find(
      (t) => t !== w && touches(w, t) && touches(v, matches.get(t.key)!),
    );
    if (
      next &&
      compact(w.text! + next.text!) ===
        compact(v.text! + matches.get(next.key)!.text!)
    ) {
      reflow.add(w.key);
      reflow.add(next.key);
    }
  }
  return reflow;
}
