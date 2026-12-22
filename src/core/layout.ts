import type { Box, Capture } from "./evidence";
import { labelIn, differentScript } from "./paint";
import { compact, midX, midY } from "./text-pairs";
import { repetition, type Frame, type Slot } from "./slots";

export type Confidence = "verified" | "low_confidence" | "skipped_zone";
export type Notice = {
  confidence: Exclude<Confidence, "verified">;
  zone: string;
  reason: string;
  count: number;
};
export type Decision = {
  confidence: Confidence;
  zone: string;
  target?: Box;
  slot?: Slot;
  fluid?: boolean;
  textChecked?: boolean;
};
export type Plan = { decisions: Map<string, Decision>; notes: Notice[] };
const area = (b: Frame) => b.width * b.height;
const inside = (b: Frame, r: Frame) =>
  midX(b) >= r.x &&
  midX(b) < r.x + r.width &&
  midY(b) >= r.y &&
  midY(b) < r.y + r.height;
function columns(c: Capture) {
  const out: Box[] = [];
  const items = c.boxes.filter(
    (b) =>
      b.kind === "container" &&
      !b.ignored &&
      b.height >= c.height * 0.65 &&
      b.y >= -2 &&
      b.y < c.height * 0.2 &&
      b.width >= c.width * 0.04 &&
      b.width < c.width * 0.96 &&
      b.x >= -2 &&
      b.x + b.width <= c.width + 2,
  );
  // Nested scroll bodies lose to the full-height column at the same origin.
  for (const b of items.sort(
    (l, r) =>
      l.x - r.x || l.width - r.width || l.y - r.y || r.height - l.height,
  )) {
    if (!out.length || out.at(-1)!.x + out.at(-1)!.width <= b.x + 4)
      out.push(b);
  }
  return out.length >= 2 && out.reduce((s, b) => s + b.width, 0) > c.width * 0.8
    ? out
    : [];
}
function inZone(c: Capture, z: Frame) {
  return c.boxes.filter(
    (b) =>
      !b.ignored &&
      inside(b, z) &&
      b.width <= z.width + 6 &&
      b.height <= z.height + 6,
  );
}
// A page header is the region-spanning band at the top, not its inner text wrapper.
function header(all: Box[], z: Frame) {
  return all
    .filter(
      (b) =>
        b.kind === "container" &&
        b.width >= z.width * 0.88 &&
        Math.abs(b.x - z.x) <= 12 &&
        Math.abs(b.y - z.y) < 12 &&
        b.height >= 28 &&
        b.height <= Math.min(140, z.height * 0.22),
    )
    .sort(
      (a, b) =>
        Number(b.role === "页头") - Number(a.role === "页头") ||
        Math.abs(a.y - z.y) - Math.abs(b.y - z.y) ||
        Number(!!b.background) - Number(!!a.background) ||
        b.width - a.width ||
        a.height - b.height,
    )[0];
}
function landmark(b: Box) {
  return (
    b.kind === "text" ||
    b.kind === "icon" ||
    b.kind === "image" ||
    b.role === "按钮" ||
    b.role === "输入框"
  );
}
function score(b: Box, v: Box, d: Frame, a: Frame) {
  if (b.kind !== v.kind || (b.role && v.role && b.role !== v.role))
    return Infinity;
  const dx = b.x - d.x,
    rx = v.x - a.x,
    dy = b.y - d.y,
    ry = v.y - a.y;
  const height = Math.abs(b.height - v.height);
  const wide = b.width >= d.width * 0.83;
  if (wide !== v.width >= a.width * 0.83) return Infinity;
  const gap = wide
    ? Math.abs(dx - rx)
    : Math.min(
        Math.abs(dx - rx),
        Math.abs(d.width - dx - b.width - (a.width - rx - v.width)),
        Math.abs(midX(b) - midX(d) - midX(v) + midX(a)),
      );
  const text = b.kind === "text",
    same = text && b.text && v.text && compact(b.text) === compact(v.text);
  if (text && !same) return Infinity;
  if (gap > (same ? 18 : wide ? 12 : 5) || Math.abs(dy - ry) > (same ? 12 : 5))
    return Infinity;
  const width = Math.abs(b.width - v.width);
  if (
    height > Math.max(6, b.height * 0.3) ||
    (!wide && !text && width > Math.max(4, b.width * 0.12))
  )
    return Infinity;
  if (
    b.kind === "container" &&
    !wide &&
    !b.background &&
    !b.radius &&
    !b.borderWidth &&
    !b.role
  )
    return Infinity;
  return gap + Math.abs(dy - ry) + height * 0.5 + (wide ? 0 : width * 0.2);
}
function localMatch(b: Box, candidates: Box[], d: Frame, a: Frame) {
  const options = candidates
    .map((v) => ({ v, score: score(b, v, d, a) }))
    .filter((o) => Number.isFinite(o.score))
    .sort((l, r) => l.score - r.score);
  const [first, next] = options;
  if (!first || (next && next.score - first.score < 1.5)) return;
  return first.v;
}
// Build a one-to-one map in local coordinates, returning original rectangles
// for pixel sampling and annotation. A sparse match is not proof of a defect.
export function layoutPlan(d: Capture, a: Capture): Plan | undefined {
  if (d.tiles || a.tiles || d.segment || a.segment) return;
  const left = columns(d),
    right = columns(a);
  const multi = left.length > 1 && right.length > 1;
  const full = (c: Capture) => ({
    x: 0,
    y: 0,
    width: c.width,
    height: c.height,
  });
  const zones = multi ? left : [full(d)];
  const main = zones.reduce((best, b) => (area(b) > area(best) ? b : best));
  const decisions = new Map<string, Decision>(),
    notes: Notice[] = [];
  const claimed = new Set<Frame>();
  for (const [index, l] of zones.entries()) {
    const name = multi
      ? l === main
        ? "主内容区"
        : index === 0
          ? "左侧栏"
          : index === zones.length - 1
            ? "右侧栏"
            : "第 " + (index + 1) + " 栏"
      : "页面";
    const r = multi
      ? left.length === right.length
        ? right[index]
        : right.find(
            (b) =>
              !claimed.has(b) &&
              Math.abs(l.x - b.x) < 12 &&
              Math.abs(l.width - b.width) < 20,
          )
      : full(a);
    const D = inZone(d, l);
    if (!r) {
      notes.push({
        confidence: "skipped_zone",
        zone: name,
        count: D.length,
        reason: "未找到结构对应的分区",
      });
      D.forEach((b) =>
        decisions.set(b.key, { zone: name, confidence: "skipped_zone" }),
      );
      continue;
    }
    claimed.add(r);
    const A = inZone(a, r);
    const { pairs, locked, used } = repetition(D, A, l, r, name);
    if (!multi && !locked.size && !used.size) return;
    const matched = new Map<Box, Decision>();
    for (const [b, { target, slot }] of pairs)
      matched.set(b, { target, slot, zone: name, confidence: "verified" });
    const top = header(D, l),
      bar = header(A, r);
    if (
      top &&
      bar &&
      !locked.has(top) &&
      !used.has(bar) &&
      Math.abs(top.height - bar.height) <= top.height * 0.35
    ) {
      matched.set(top, {
        zone: name + " · 页头",
        confidence: "verified",
        target: bar,
        fluid: true,
      });
      used.add(bar);
    }
    const candidates = A.filter((v) => !used.has(v));
    // Label-driven fills can change width across locales. Verify their
    // relative padding and typography, not the translated string.
    for (const b of D.filter((b) => b.background && !locked.has(b))) {
      const w = labelIn(b, D);
      if (!w || locked.has(w) || matched.has(b) || matched.has(w)) continue;
      const options = candidates.filter(
        (v) =>
          v.background &&
          Math.abs(v.x - r.x - (b.x - l.x)) <= 4 &&
          Math.abs(v.y - r.y - (b.y - l.y)) <= 4 &&
          Math.abs(b.height - v.height) <= 5 &&
          labelIn(v, A),
      );
      if (options.length !== 1) continue;
      const v = options[0],
        t = labelIn(v, A)!;
      if (
        !used.has(v) &&
        !used.has(t) &&
        (w.text === t.text || differentScript(w.text!, t.text!))
      ) {
        matched.set(b, {
          confidence: "verified",
          zone: name,
          target: v,
          fluid: true,
        });
        matched.set(w, {
          confidence: "verified",
          zone: name,
          target: t,
          fluid: true,
        });
        used.add(v);
        used.add(t);
      }
    }
    const proposals = new Map<Box, Box[]>();
    for (const b of D) {
      if (locked.has(b) || matched.has(b)) continue;
      const inBar =
        top && bar && b !== top && inside(b, top) && b.height <= top.height;
      const v = inBar
        ? localMatch(
            b,
            candidates.filter((v) => inside(v, bar)),
            top,
            bar,
          )
        : localMatch(b, candidates, l, r);
      if (v && !used.has(v)) proposals.set(v, [...(proposals.get(v) ?? []), b]);
    }
    for (const [v, choices] of proposals) {
      const painted = choices.filter(
        (b) => b.background || b.borderWidth || b.radius,
      );
      const b =
        choices.length === 1
          ? choices[0]
          : painted.length === 1
            ? painted[0]
            : undefined;
      if (b)
        matched.set(b, {
          target: v,
          confidence: "verified",
          zone: name,
          fluid: b.width >= l.width * 0.83,
        });
    }
    const anchors = D.filter(landmark);
    const hits = anchors.filter((b) => matched.has(b)).length;
    const skip = anchors.length >= 4 && hits / anchors.length < 0.25;
    const missing = anchors.length - hits;
    if (skip)
      notes.push({
        zone: name,
        confidence: "skipped_zone",
        count: anchors.length,
        reason:
          "页面状态或内容差异过大，已跳过自动比对（结构匹配 " +
          hits +
          "/" +
          anchors.length +
          "）",
      });
    else if (missing)
      notes.push({
        zone: name,
        confidence: "low_confidence",
        count: missing,
        reason: "缺少唯一对应的控件或文字槽位，未核对",
      });
    for (const b of D) {
      const choice = matched.get(b);
      const result: Decision = skip
        ? { confidence: "skipped_zone", zone: name }
        : (choice ?? { confidence: "low_confidence", zone: name });
      decisions.set(b.key, result);
    }
  }
  return { decisions, notes };
}
