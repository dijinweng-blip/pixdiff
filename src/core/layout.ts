import { cornerPairs } from "./corners";
import { anchorsIn, toolbars, type StructureCheck } from "./landmarks";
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
  dynamicText?: boolean;
  checkState?: boolean;
  textChecked?: boolean;
  caption?: string;
};
export type ZonePlan = {
  name: string;
  design: Frame;
  actual?: Frame;
  skipped?: boolean;
  reason?: string;
};
export type Plan = {
  decisions: Map<string, Decision>;
  notes: Notice[];
  checks: StructureCheck[];
  zones: ZonePlan[];
};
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
function footer(all: Box[], z: Frame) {
  const gap = (b: Box) => Math.abs(z.y + z.height - b.y - b.height);
  return all
    .filter(
      (b) =>
        b.kind === "container" &&
        b.width >= z.width * 0.88 &&
        Math.abs(b.x - z.x) < 12 &&
        gap(b) <= 12 &&
        b.height >= 28 &&
        b.height <= Math.min(240, z.height * 0.32),
    )
    .sort(
      (a, b) =>
        Number(b.role === "页脚") - Number(a.role === "页脚") ||
        Number(!!b.background) - Number(!!a.background) ||
        gap(a) - gap(b) ||
        b.height - a.height,
    )[0];
}
export function desktopPair(d: Capture, a: Capture) {
  return (
    !d.tiles &&
    !a.tiles &&
    !d.segment &&
    !a.segment &&
    columns(d).length > 1 &&
    columns(a).length > 1
  );
}
function partitions(
  left: Frame,
  right: Frame,
  design: Box[],
  actual: Box[],
  zone: string,
  multi: boolean,
) {
  const bands: {
    l: Frame;
    r: Frame;
    D: Box[];
    A: Box[];
    name: string;
    edge?: string;
  }[] = [];
  let D = design,
    A = actual;
  for (const [label, find] of [
    ["页头", header],
    ["底部栏", footer],
  ] as const) {
    if (!multi) break;
    const l = find(D, left),
      r = find(A, right);
    if (
      !l ||
      !r ||
      Math.max(l.height, r.height) > Math.min(l.height, r.height) * 1.45
    )
      continue;
    const contains = (b: Box, f: Box) =>
      inside(b, f) && b.height <= f.height + 2;
    bands.push({
      l,
      r,
      D: D.filter((b) => contains(b, l)),
      A: A.filter((b) => contains(b, r)),
      name: zone + " · " + label,
      edge: label,
    });
    D = D.filter((b) => !contains(b, l));
    A = A.filter((b) => !contains(b, r));
  }
  bands.push({ l: left, r: right, D, A, name: zone });
  return bands;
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
function sameKind(b: Box, v: Box) {
  if (b.kind === v.kind) return true;
  return (
    (b.kind === "icon" || b.kind === "image") &&
    (v.kind === "icon" || v.kind === "image")
  );
}
function score(b: Box, v: Box, d: Frame, a: Frame) {
  if (!sameKind(b, v) || (b.role && v.role && b.role !== v.role))
    return Infinity;
  const dx = b.x - d.x,
    rx = v.x - a.x,
    dy = b.y - d.y,
    ry = v.y - a.y;
  const height = Math.abs(b.height - v.height);
  const db = d.height - dy - b.height,
    rb = a.height - ry - v.height;
  const deltaY =
    midY(b) - d.y >= d.height * 0.65 && midY(v) - a.y >= a.height * 0.65
      ? Math.min(Math.abs(dy - ry), Math.abs(db - rb))
      : Math.abs(dy - ry);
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
  if (gap > (same ? 20 : wide ? 14 : 12) || deltaY > (same ? 14 : 12))
    return Infinity;
  const width = Math.abs(b.width - v.width);
  const ratio = Math.max(
    b.width / v.width,
    v.width / b.width,
    b.height / v.height,
    v.height / b.height,
  );
  if (
    (!wide && !text && (ratio > 1.85 || width > Math.max(12, b.width * 0.55) || height > Math.max(12, b.height * 0.55))) ||
    ((wide || text) && height > Math.max(8, b.height * 0.45))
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
  return gap + deltaY + height * 0.5 + (wide ? 0 : width * 0.2);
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
  const checks: StructureCheck[] = [];
  const zonePlans: ZonePlan[] = [];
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
        : l === main
          ? right
              .filter((b) => !claimed.has(b) && b.width >= a.width * 0.35)
              .sort((x, y) => area(y) - area(x))[0]
          : right.find(
              (b) =>
                !claimed.has(b) &&
                (Math.abs(l.x - b.x) < 12 ||
                  (index === zones.length - 1 &&
                    Math.abs(
                      l.x + l.width - d.width - (b.x + b.width - a.width),
                    ) < 12)) &&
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
      zonePlans.push({
        name,
        design: l,
        skipped: true,
        reason: "未找到结构对应的分区",
      });
      D.forEach((b) =>
        decisions.set(b.key, { zone: name, confidence: "skipped_zone" }),
      );
      continue;
    }
    claimed.add(r);
    const A = inZone(a, r);
    const bars = multi && l === main ? toolbars(D, A, l, r) : [];
    checks.push(...bars);
    const inTools = (b: Box) =>
      b.kind === "icon" && bars.some((c) => inside(b, c.design));
    const parts = partitions(l, r, D, A, name, multi);
    for (const part of parts) {
      const {
        l: zone,
        r: live,
        D: layers,
        A: nodes,
        name: partName,
        edge,
      } = part;
      matchZone(zone, live, layers, nodes, partName, edge);
    }
    function matchZone(
      l: Frame,
      r: Frame,
      D: Box[],
      A: Box[],
      name: string,
      edge?: string,
    ) {
      const { pairs, locked, used, spacing } = repetition(D, A, l, r, name);
      if (!multi && !locked.size && !used.size) return;
      const matched = new Map<Box, Decision>();
      for (const [b, { target, slot }] of pairs)
        matched.set(b, { target, slot, zone: name, confidence: "verified" });
      const {
        pairs: nav,
        captions,
        ambiguous,
      } = anchorsIn(D, A, l, r, locked, used);
      for (const [b, target] of nav) {
        matched.set(b, {
          confidence: "verified",
          zone: name,
          target,
          fluid: b.kind === "text",
          caption: captions.get(b),
        });
        used.add(target);
      }
      if (edge) {
        matched.set(l as Box, {
          zone: name,
          confidence: "verified",
          target: r as Box,
          fluid: true,
        });
        used.add(r as Box);
        const available = D.filter(
          (b) => !locked.has(b) && !matched.has(b) && !inTools(b),
        );
        for (const [b, pair] of cornerPairs(
          available,
          A.filter((v) => !used.has(v)),
          l,
          r,
        )) {
          matched.set(b, {
            ...pair,
            zone: name,
            confidence: "verified",
            fluid: true,
          });
          used.add(pair.target);
        }
      }
      const candidates = A.filter((v) => !used.has(v));
      // Label-driven fills can change width across locales. Verify their
      // relative padding and typography, not the translated string.
      for (const b of D.filter((b) => b.background && !locked.has(b))) {
        const w = labelIn(b, D);
        if (
          !w ||
          ambiguous.has(w) ||
          locked.has(w) ||
          matched.has(b) ||
          matched.has(w)
        )
          continue;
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
        if (locked.has(b) || ambiguous.has(b) || matched.has(b) || inTools(b))
          continue;
        // Unanchored glyphs next to different labels are not equivalent by geometry.
        if (
          (b.kind === "icon" || b.kind === "image") &&
          D.some(
            (w) =>
              w.text &&
              Math.abs(midY(b) - midY(w)) < 5 &&
              Math.abs(w.x - b.x - b.width) < 24,
          )
        )
          continue;
        const v = localMatch(b, candidates, l, r);
        if (v && !used.has(v))
          proposals.set(v, [...(proposals.get(v) ?? []), b]);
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
        if (b) {
          matched.set(b, {
            target: v,
            confidence: "verified",
            zone: name,
            fluid: b.width >= l.width * 0.83,
          });
          used.add(v);
        }
      }
      // Dynamic text in anchored zones (e.g., "消息13" vs "消息", or username/tenant labels):
      // skip text-copy errors while still verifying fontSize, color, weight, and lineHeight.
      const baseText = (value?: string) =>
        value
          ? compact(value).replace(/[0-9·•.,:()（）[\]【】+\-]/g, "")
          : "";
      const freeTextA = () =>
        A.filter((v) => !used.has(v) && v.kind === "text" && !!v.text);
      const isAnchoredZone = multi && (l !== main || !!edge);
      if (multi) {
        for (const b of D) {
          if (
            locked.has(b) ||
            ambiguous.has(b) ||
            matched.has(b) ||
            b.kind !== "text" ||
            !b.text
          )
            continue;
          const stem = baseText(b.text);
          if (stem.length < 2) continue;
          const byStem = freeTextA().filter(
            (v) =>
              baseText(v.text) === stem &&
              Math.abs(v.x - r.x - (b.x - l.x)) <= 24 &&
              Math.abs(v.y - r.y - (b.y - l.y)) <= 36,
          );
          if (byStem.length === 1) {
            const v = byStem[0];
            matched.set(b, {
              target: v,
              confidence: "verified",
              zone: name,
              fluid: true,
              dynamicText: true,
            });
            used.add(v);
          }
        }
      }
      if (isAnchoredZone) {
        for (const b of D) {
          if (
            locked.has(b) ||
            ambiguous.has(b) ||
            matched.has(b) ||
            b.kind !== "text" ||
            !b.text
          )
            continue;
          const dyTop = b.y - l.y;
          const dyBot = l.height - dyTop - b.height;
          const bottomAnchored = midY(b) - l.y >= l.height * 0.65;
          const bySlot = freeTextA().filter((v) => {
            const vyTop = v.y - r.y;
            const vyBot = r.height - vyTop - v.height;
            const deltaY = bottomAnchored
              ? Math.min(Math.abs(dyTop - vyTop), Math.abs(dyBot - vyBot))
              : Math.abs(dyTop - vyTop);
            return (
              Math.abs(v.x - r.x - (b.x - l.x)) <= 12 &&
              deltaY <= 8 &&
              Math.abs(b.height - v.height) <= Math.max(6, b.height * 0.35)
            );
          });
          if (bySlot.length === 1) {
            const v = bySlot[0];
            matched.set(b, {
              target: v,
              confidence: "verified",
              zone: name,
              fluid: true,
              dynamicText: true,
            });
            used.add(v);
          }
        }
      }
      // Collapsed icon-only sidebar: align icon/button items by shared top/bottom vertical offset,
      // tolerating extra tenant app icons in the live browser without requiring identical counts.
      if (multi && l !== main && !edge && l.width <= 120) {
        const iconLike = (b: Box) =>
          b.kind === "icon" ||
          ((b.kind === "image" || (b.kind === "container" && (b.background || b.radius))) &&
            b.width >= 14 &&
            b.width <= 48 &&
            b.height >= 14 &&
            b.height <= 48);
        const outerIcons = (list: Box[]) =>
          list
            .filter(
              (b) =>
                iconLike(b) &&
                !list.some(
                  (k) =>
                    k !== b &&
                    iconLike(k) &&
                    inside(b, k) &&
                    (area(k) > area(b) ||
                      (area(k) === area(b) && k.key < b.key)),
                ),
            )
            .sort((x, y) => x.y - y.y);
        const dIcons = outerIcons(D).filter(
          (b) => !locked.has(b) && !matched.has(b) && !inTools(b),
        );
        const aIcons = outerIcons(A).filter((v) => !used.has(v));
        const split = (list: Box[], frame: Frame) => [
          list.filter((b) => midY(b) - frame.y < frame.height * 0.75),
          list.filter((b) => midY(b) - frame.y >= frame.height * 0.75),
        ];
        const [dTop, dBot] = split(dIcons, l);
        const [aTop, aBot] = split(aIcons, r);
        const relY = (b: Box, frame: Frame, bottom: boolean) =>
          bottom ? frame.y + frame.height - b.y - b.height : b.y - frame.y;
        for (const [dGroup, aGroup, bottom] of [
          [dTop, aTop, false],
          [dBot, aBot, true],
        ] as const) {
          if (!dGroup.length || !aGroup.length) continue;
          const offsets = new Set<number>([0]);
          for (const b of dGroup.slice(0, 3)) {
            for (const v of aGroup.slice(0, 4)) {
              const dy = relY(v, r, bottom) - relY(b, l, bottom);
              if (Math.abs(dy) <= 28) offsets.add(Math.round(dy));
            }
          }
          let bestPairs: [Box, Box][] = [];
          for (const dy of offsets) {
            const taken = new Set<Box>();
            const pairsNow: [Box, Box][] = [];
            for (const b of dGroup) {
              const targetY = relY(b, l, bottom) + dy;
              const hits = aGroup
                .filter((v) => {
                  if (taken.has(v)) return false;
                  const yErr = Math.abs(relY(v, r, bottom) - targetY);
                  const xErr = Math.abs(v.x - r.x - (b.x - l.x));
                  const sizeRatio = Math.max(
                    b.width / v.width,
                    v.width / b.width,
                    b.height / v.height,
                    v.height / b.height,
                  );
                  return yErr <= 12 && xErr <= 16 && sizeRatio <= 1.9;
                })
                .sort(
                  (u, w) =>
                    Math.abs(relY(u, r, bottom) - targetY) -
                    Math.abs(relY(w, r, bottom) - targetY),
                );
              if (hits[0]) {
                taken.add(hits[0]);
                pairsNow.push([b, hits[0]]);
              }
            }
            if (pairsNow.length > bestPairs.length) bestPairs = pairsNow;
          }
          for (const [b, v] of bestPairs) {
            if (matched.has(b) || used.has(v)) continue;
            matched.set(b, {
              target: v,
              confidence: "verified",
              zone: name,
              fluid: false,
            });
            used.add(v);
          }
        }
      }
      // Count each icon once even when Sketch exposes every vector path.
      const anchors = D.filter(
        (b) =>
          landmark(b) &&
          !inTools(b) &&
          !(
            b.kind === "icon" &&
            !nav.has(b) &&
            D.some(
              (k) =>
                k !== b &&
                k.kind === "icon" &&
                inside(b, k) &&
                (area(k) > area(b) ||
                  (area(k) === area(b) && (nav.has(k) || k.key < b.key))),
            )
          ),
      );
      if (edge) {
        anchors.push(l as Box);
        for (const b of matched.keys())
          if (!anchors.includes(b) && b.background && b.radius) anchors.push(b);
      }
      // A recognised toolbar contributes one structural anchor, never individual icon matches.
      const groups = edge
        ? bars.filter((b) => inside(b.design, l) && inside(b.actual, r)).length
        : 0;
      const hits = anchors.filter((b) => matched.has(b)).length + groups;
      const count = anchors.length + groups;
      const skip = count >= 4 && hits / count < 0.25;
      const missing = count - hits;
      const skipReason =
        (parts.length > 1 && !edge ? "中间内容 · " : "") +
        "页面状态或内容差异过大，已跳过自动比对（结构匹配 " +
        hits +
        "/" +
        count +
        "）";
      zonePlans.push({
        name,
        design: l,
        actual: r,
        skipped: skip,
        ...(skip ? { reason: skipReason } : {}),
      });
      if (!skip) checks.push(...spacing);
      if (skip)
        notes.push({
          zone: name,
          confidence: "skipped_zone",
          count,
          reason: skipReason,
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
  }
  return decisions.size ? { decisions, notes, checks, zones: zonePlans } : undefined;
}
