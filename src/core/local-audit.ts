import { alignment } from "./alignment";
import {
  equivalent,
  overlapHeight,
  type Box,
  type Capture,
  type Pair,
  type Issue,
} from "./evidence";
import { sample, appearance, dominant, type Sampler } from "./pixels";
import { measureLocal } from "./precise";
import { bounds, midX, midY } from "./text-pairs";
import type { Finding } from "./visual";

const area = (b: Box) => b.width * b.height;
const inside = (b: Box, c: Box) =>
  b.x >= c.x - 2 &&
  b.y >= c.y - 2 &&
  b.x + b.width <= c.x + c.width + 2 &&
  b.y + b.height <= c.y + c.height + 2;
const united = (boxes: Box[]): Box => ({ ...boxes[0], ...bounds(boxes) });
const center = (c: Capture, b: Box) => ({
  x: midX(b) / c.width,
  y: midY(b) / c.height,
});
const visual = (b: Box) => b.kind === "icon" || b.kind === "image";
function rowIcons(boxes: Box[]) {
  const top: Box[] = [];
  for (const b of boxes
    .filter((b) => b.kind === "icon" && Math.min(b.width, b.height) >= 8)
    .sort((a, b) => area(b) - area(a))) {
    if (!top.some((t) => inside(b, t))) top.push(b);
  }
  const rows: Box[][] = [];
  for (const b of top.sort((a, b) => a.x - b.x)) {
    const row = rows.find((items) => {
      const last = items.at(-1)!,
        h = Math.min(b.height, last.height);
      return (
        Math.abs(midY(b) - midY(last)) <= 0.32 * h &&
        Math.max(b.height, last.height) <= 1.45 * h &&
        b.x - last.x - last.width <= Math.max(16, h * 0.7) &&
        b.x - last.x > 0.35 * last.width
      );
    });
    if (row) row.push(b);
    else rows.push([b]);
  }
  return rows;
}
function following(b: Box, rows: Box[][]) {
  return (
    rows.find(
      ([i]) =>
        Math.abs(midY(b) - midY(i)) < Math.max(b.height, i.height) * 0.4 &&
        i.x >= b.x + b.width - 3 &&
        i.x - b.x - b.width < Math.max(24, b.height * 0.75),
    ) ?? []
  );
}
function fill(b: Box, boxes: Box[]) {
  if (b.background) return b;
  return (
    boxes
      .filter(
        (t) =>
          t.background &&
          Math.abs(midX(t) - midX(b)) < 0.25 * b.width &&
          Math.abs(midY(t) - midY(b)) < 0.25 * b.height &&
          t.width >= b.width * 0.85 &&
          t.width <= b.width * 2 &&
          t.height >= b.height * 0.65 &&
          t.height <= b.height * 2,
      )
      .sort((a, b) => area(a) - area(b))[0] ?? b
  );
}
type Compare = {
  design: Box;
  actual: Box;
  row?: [Box[], Box[]];
  words?: [Box, Box];
  artwork?: [Box, Box];
  fills?: [Box, Box];
};
export class NoMatchError extends Error {}
export async function auditLocal(
  pair: Pair,
  signal: AbortSignal,
  read: Sampler = sample,
) {
  signal.throwIfAborted();
  const { matched, coverage, prepared, findings, decisions } = measureLocal(
    pair,
    true,
  );
  const { design, actual } = pair,
    bottom = overlapHeight(design, actual);
  const usable = (c: Capture) =>
    c.boxes.filter(
      (b) =>
        !b.ignored &&
        b.y >= 0 &&
        b.y + b.height <= Math.min(bottom, c.height) + 1 &&
        b.x >= 0 &&
        b.x + b.width <= c.width + 1,
    );
  // Never let the independent visual fallback revive a rejected pairing.
  const gated = [...decisions.values()].some(
    (d) => d.zone !== "页面" || d.slot || d.confidence === "skipped_zone",
  );
  const approved = new Set(matched.values());
  const left = usable(prepared).filter(
      (b) => !gated || (matched.has(b.key) && !decisions.get(b.key)?.slot),
    ),
    right = usable(actual).filter((b) => !gated || approved.has(b)),
    bands = alignment(design, actual);
  const project = (b: Box) => midY(b) + (bands?.shift(midY(b), true) ?? 0);
  const lrows = rowIcons(left),
    rrows = rowIcons(right);
  const regions: Compare[] = [],
    taken = new Set<Box>(),
    reserved = new Set(matched.values());
  // Compare the changing word, its plate and adjacent icon strip as one state.
  const art = (t: Box, all: Box[]) =>
    all.find(
      (v) =>
        v.kind === "image" &&
        v.width > 96 &&
        v.width >= t.width * 0.8 &&
        v.height >= t.height &&
        (inside(t, v) ||
          (Math.abs(midX(t) - midX(v)) < v.width * 0.4 &&
            Math.abs(v.y - t.y - t.height) < Math.max(40, t.height))),
    );
  for (const b of left.filter((b) => b.text && !decisions.get(b.key)?.fluid)) {
    const l = following(b, lrows),
      fl = fill(b, left);
    const target = matched.get(b.key);
    if (!l.length && !fl.background && !target && !b.carousel) continue;
    const score = (v: Box) =>
      Math.abs(midX(b) / design.width - midX(v) / actual.width) +
      Math.abs(project(b) - midY(v)) / b.height;
    const v =
      target ??
      right
        .filter(
          (t) =>
            t.text &&
            !reserved.has(t) &&
            !taken.has(t) &&
            Math.abs(midY(t) - project(b)) < 0.5 * b.height &&
            Math.abs(midX(t) / actual.width - midX(b) / design.width) < 0.22 &&
            Math.abs(
              Number(t.fontSize ?? t.height) / Number(b.fontSize ?? b.height) -
                1,
            ) < 0.24,
        )
        .sort((a, c) => score(a) - score(c))[0];
    if (!v?.text || v.text === b.text || taken.has(v)) continue;
    const r = following(v, rrows),
      fr = fill(v, right);
    const color =
      fl.background &&
      fr.background &&
      !equivalent("background", fl.background, fr.background);
    const lg = art(b, left),
      rg = art(v, right);
    const artwork =
      lg &&
      rg &&
      !l.length &&
      !r.length &&
      Math.abs(lg.width / rg.width - 1) < 0.25
        ? ([lg, rg] as [Box, Box])
        : undefined;
    if (
      !color &&
      !b.carousel &&
      !v.carousel &&
      !(l.length && r.length) &&
      !artwork
    )
      continue;
    regions.push({
      design: united([b, fl, ...l, ...(artwork ? [artwork[0]] : [])]),
      actual: united([v, fr, ...r, ...(artwork ? [artwork[1]] : [])]),
      artwork,
      row: [l, r],
      words: [b, v],
      fills: [fl, fr],
    });
    taken.add(v);
    for (const i of [...l, ...r]) taken.add(i);
  }
  for (const row of gated ? [] : lrows) {
    if (taken.has(row[0])) continue;
    const b = united(row);
    const other = rrows.find((items) => {
      const v = united(items);
      return (
        !taken.has(items[0]) &&
        items.length !== row.length &&
        Math.abs(midY(v) - project(b)) < 0.45 * b.height &&
        Math.abs(midX(v) / actual.width - midX(b) / design.width) < 0.1 &&
        Math.abs(v.height / b.height - 1) < 0.35
      );
    });
    if (!other) continue;
    regions.push({ design: b, actual: united(other), row: [row, other] });
    for (const i of [...row, ...other]) taken.add(i);
  }
  for (const b of left.filter(visual).sort((a, b) => area(b) - area(a))) {
    const v = matched.get(b.key);
    if (
      !v ||
      !visual(v) ||
      !right.includes(v) ||
      taken.has(b) ||
      taken.has(v) ||
      regions.some((p) => inside(b, p.design) && inside(v, p.actual))
    )
      continue;
    regions.push({ design: b, actual: v });
  }
  if (!regions.length && !matched.size && !coverage.notices?.length)
    throw new NoMatchError(
      "未找到可靠的图层与 DOM 配对，请使用 AI 视觉深度复核",
    );
  if (!regions.length) return { findings, coverage };
  // Use adjacent imagery, not the changed glyphs themselves, as independent state evidence.
  const samples = regions.map((r) =>
    r.artwork
      ? { design: r.artwork[0], actual: r.artwork[1] }
      : r.row?.[0].length && r.row[1].length
        ? { design: united(r.row[0]), actual: united(r.row[1]) }
        : { design: r.design, actual: r.actual },
  );
  const plates = new Map<Compare, number>();
  for (const r of regions)
    if (r.fills) {
      plates.set(r, samples.length);
      samples.push({ design: r.fills[0], actual: r.fills[1] });
    }
  let grids: Awaited<ReturnType<Sampler>>[] = [];
  try {
    grids = await Promise.all([
      read(
        design,
        samples.map((r) => r.design),
        signal,
      ),
      read(
        actual,
        samples.map((r) => r.actual),
        signal,
      ),
    ]);
    signal.throwIfAborted();
    coverage.visuals = regions.length;
  } catch (e) {
    signal.throwIfAborted();
    coverage.warning = [
      coverage.warning,
      "未完成像素比对 · " + (e instanceof Error ? e.message : String(e)),
    ]
      .filter(Boolean)
      .join(" · ");
  }
  const changes: Finding[] = [],
    hidden = new Set<Finding>();
  for (const region of regions) {
    const { design: b, actual: v, row, words, fills } = region,
      i = regions.indexOf(region);
    const diff = grids.length
      ? appearance(grids[0][i], grids[1][i], b.kind === "icon" && !row)
      : undefined;
    const details: Issue[] = [];
    const add = (property: string, expected: string, actual: string) =>
      details.push({
        key: b.key,
        id: JSON.stringify([pair.page, b.key, property]),
        x: v.x,
        y: v.y,
        property,
        expected,
        actual,
        status: 3,
        advice: "请核对两侧画面",
      });
    if (fills) {
      const colors = fills.map(
        (t, k) =>
          t.background ??
          (grids.length ? dominant(grids[k][plates.get(region)!]) : undefined),
      );
      if (
        colors[0] &&
        colors[1] &&
        !equivalent("background", colors[0], colors[1])
      )
        add("background", String(colors[0]), String(colors[1]));
    }
    if (row && row[0].length !== row[1].length)
      add("图标数量", row[0].length + " 个", row[1].length + " 个");
    if (
      !details.length &&
      !words?.some((w) => w.carousel) &&
      (!diff ||
        (words && !region.artwork && !(row?.[0].length && row[1].length)))
    )
      continue;
    if (words) {
      add("text", words[0].text!, words[1].text!);
      if (region.artwork && diff) add("配图", "设计原图", "实测" + diff);
      const same = matched.get(b.key);
      if (same?.text) {
        for (const attr of findings.find((f) => f.bounds?.design.key === b.key)
          ?.details ?? [])
          if (
            ["fontSize", "lineHeight", "letterSpacing"].includes(attr.property)
          )
            details.push(attr);
      }
      if (!matched.get(b.key)?.text) {
        coverage.text++;
        if (b.fontSize != null && v.fontSize != null) {
          coverage.fonts += b.members ?? 1;
          if (!equivalent("fontSize", b.fontSize, v.fontSize))
            add("fontSize", String(b.fontSize), String(v.fontSize));
        }
      }
    }
    for (const f of findings) {
      const t = f.bounds?.design;
      if (!t) continue;
      if (
        (words &&
          ((inside(t, b) && (!t.text || t.key === b.key)) ||
            (t.role === "标题" &&
              inside(b, t) &&
              f.details.every((x) =>
                ["width", "height"].includes(x.property),
              )))) ||
        (row && visual(t) && inside(t, b))
      )
        hidden.add(f);
    }
    const caption = decisions.get(b.key)?.caption;
    const label = words
      ? "状态/轮播差异 · " +
        words[0].text!.slice(0, 26) +
        " → " +
        words[1].text!.slice(0, 26)
      : row
        ? "图标组 · " + row[0].length + " 个 → " + row[1].length + " 个"
        : (caption ? "「" + caption + "」旁" : "") +
          (b.kind === "icon" ? "图标" : "图片") +
          " · " +
          diff;
    changes.push({
      id: "region:" + b.key,
      title: label,
      state: !!words,
      pixels: !!grids.length,
      advice: words
        ? "请核对是否处于同一状态，切换至相同轮播或选项卡后再复查。"
        : "距页顶 " + Math.round(b.y) + "px，核对红框内素材与图标排列。",
      bounds: { design: b, actual: v },
      left: center(design, b),
      right: center(actual, v),
      details,
    });
  }
  return {
    coverage,
    findings: [...changes, ...findings.filter((f) => !hidden.has(f))],
  };
}
