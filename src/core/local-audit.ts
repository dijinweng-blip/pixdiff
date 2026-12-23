import { alignment } from "./alignment";
import {
  equivalent,
  overlapHeight,
  type Box,
  type Capture,
  type Pair,
  type Issue,
} from "./evidence";
import {
  sample,
  appearance,
  dominant,
  visualSimilarity,
  type Sampler,
} from "./pixels";
import { measureLocal } from "./precise";
import { bounds, midX, midY } from "./text-pairs";
import { labels, format, verified, type Finding } from "./visual";
import type { CoverageItem } from "./coverage";
import type { ZonePlan } from "./layout";

const area = (b: Box) => b.width * b.height;
const inside = (b: Box, c: Box) =>
  b.x >= c.x - 2 &&
  b.y >= c.y - 2 &&
  b.x + b.width <= c.x + c.width + 2 &&
  b.y + b.height <= c.y + c.height + 2;
const midInside = (
  b: Box,
  f: { x: number; y: number; width: number; height: number },
) =>
  midX(b) >= f.x &&
  midX(b) <= f.x + f.width &&
  midY(b) >= f.y &&
  midY(b) <= f.y + f.height;
const united = (boxes: Box[]): Box => ({ ...boxes[0], ...bounds(boxes) });
const center = (c: Capture, b: Box) => ({
  x: midX(b) / c.width,
  y: midY(b) / c.height,
});
const visual = (b: Box) => b.kind === "icon" || b.kind === "image";
const smallVisual = (b: Box) =>
  visual(b) &&
  Math.min(b.width, b.height) >= 10 &&
  Math.max(b.width, b.height) <= 48;

function outerVisuals(boxes: Box[]) {
  const out: Box[] = [];
  for (const b of boxes
    .filter(visual)
    .sort((a, c) => area(c) - area(a))) {
    if (!out.some((o) => inside(b, o))) out.push(b);
  }
  return out;
}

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

function buildCoverageMap(
  actual: Capture,
  usableActual: Box[],
  usableDesign: Box[],
  matched: Map<string, Box>,
  decisions: Map<string, import("./layout").Decision>,
  zones: ZonePlan[],
  finalFindings: Finding[],
): {
  items: CoverageItem[];
  summary: { pass: number; diff: number; unmatched: number; skipped: number };
  visualTotal: number;
} {
  const diffActualKeys = new Set<string>();
  for (const f of finalFindings) {
    if (!verified(f)) continue;
    if (f.bounds?.actual?.key) diffActualKeys.add(f.bounds.actual.key);
    for (const t of f.targets ?? []) if (t.key) diffActualKeys.add(t.key);
  }
  const matchedActual = new Map<Box, { designKey: string; zone: string }>();
  for (const [designKey, dom] of matched) {
    matchedActual.set(dom, {
      designKey,
      zone: decisions.get(designKey)?.zone ?? "页面",
    });
  }
  const outerVisualSet = new Set(outerVisuals(usableActual));
  const isGiant = (b: Box) =>
    b.width >= actual.width * 0.9 && b.height >= actual.height * 0.85;
  const zoneFor = (b: Box) => {
    const hits = zones
      .filter((z) => z.actual && midInside(b, z.actual))
      .sort(
        (u, v) =>
          u.actual!.width * u.actual!.height -
          v.actual!.width * v.actual!.height,
      );
    return hits[0];
  };
  const items: CoverageItem[] = [];
  const summary = { pass: 0, diff: 0, unmatched: 0, skipped: 0 };
  for (const b of usableActual) {
    if (isGiant(b)) continue;
    const isMatched = matchedActual.has(b);
    const isLandmark =
      (b.kind === "text" && !!b.text) ||
      outerVisualSet.has(b) ||
      b.role === "按钮" ||
      b.role === "输入框" ||
      (isMatched && (!!b.background || !!b.radius || !!b.borderWidth));
    if (!isLandmark) continue;
    const z = zoneFor(b);
    const zoneName = matchedActual.get(b)?.zone ?? z?.name ?? "页面";
    const kind = b.kind ?? (b.text ? "text" : "container");
    const label = b.text
      ? b.text.slice(0, 18)
      : kind === "icon"
        ? "图标"
        : kind === "image"
          ? "图片"
          : b.role ?? "控件";
    let status: CoverageItem["status"];
    let reason: string;
    if (diffActualKeys.has(b.key)) {
      status = "diff";
      reason = "已检出差异";
    } else if (isMatched) {
      status = "pass";
      reason = "已核对一致";
    } else if (z?.skipped) {
      status = "skipped";
      reason = z.reason ?? "分区差异过大，已跳过";
    } else {
      status = "unmatched";
      reason = "缺少唯一对应的设计图层，未核对";
    }
    summary[status]++;
    items.push({
      status,
      zone: zoneName,
      kind,
      label,
      reason,
      selector: b.selector,
      box: { x: b.x, y: b.y, width: b.width, height: b.height },
    });
  }
  const visualTotal = outerVisuals(usableDesign).length;
  return { items, summary, visualTotal };
}

export class NoMatchError extends Error {}
export async function auditLocal(
  pair: Pair,
  signal: AbortSignal,
  read: Sampler = sample,
) {
  signal.throwIfAborted();
  const { matched, coverage, prepared, findings, decisions, zones } =
    measureLocal(pair, true);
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
  const allDesign = usable(prepared);
  const allActual = usable(actual);
  const approved = new Set(matched.values());

  // Global visual-identity recovery & shift-correction for unlabelled icons/images in any non-skipped zone
  // (collapsed sidebars, top/bottom toolbars, action strips) using scale-invariant silhouettes.
  // If an extra item shifted icons off-by-one so geometry falsely paired different glyphs,
  // reassign to the unique visual twin (>= 0.74) before measuring size/style defects.
  const recoveredFindings: Finding[] = [];
  const reassignedKeys = new Set<string>();
  const activeZones: ZonePlan[] = zones.length
    ? zones.filter((z) => !z.skipped && z.actual)
    : [
        {
          name: "页面",
          design: { x: 0, y: 0, width: design.width, height: design.height },
          actual: { x: 0, y: 0, width: actual.width, height: actual.height },
        },
      ];
  const dOuterSmall = outerVisuals(allDesign).filter(
    (b) => smallVisual(b) && !decisions.get(b.key)?.caption,
  );
  const aOuterSmall = outerVisuals(allActual).filter((v) => smallVisual(v));
  const textAnchoredActual = new Set<Box>();
  for (const [k, v] of matched)
    if (decisions.get(k)?.caption) textAnchoredActual.add(v);
  if (dOuterSmall.length && aOuterSmall.length) {
    const zoneBuckets: {
      zone: ZonePlan;
      dItems: Box[];
      aItems: Box[];
    }[] = [];
    for (const z of activeZones) {
      const dItems = dOuterSmall
        .filter((b) => midInside(b, z.design))
        .slice(0, 48);
      const aItems = aOuterSmall
        .filter((v) => midInside(v, z.actual!) && !textAnchoredActual.has(v))
        .slice(0, 48);
      if (
        dItems.length &&
        aItems.length &&
        (dItems.some((b) => !matched.has(b.key)) ||
          aItems.some((v) => !approved.has(v)))
      )
        zoneBuckets.push({ zone: z, dItems, aItems });
    }
    if (zoneBuckets.length) {
      const flatD = zoneBuckets.flatMap((b) => b.dItems);
      const flatA = zoneBuckets.flatMap((b) => b.aItems);
      try {
        const [dGrids, aGrids] = await Promise.all([
          read(design, flatD, signal),
          read(actual, flatA, signal),
        ]);
        signal.throwIfAborted();
        const dIndex = new Map(flatD.map((b, i) => [b, i]));
        const aIndex = new Map(flatA.map((v, i) => [v, i]));
        for (const { zone, dItems, aItems } of zoneBuckets) {
          for (const b of dItems) {
            const cur = matched.get(b.key);
            if (!cur || !aIndex.has(cur)) continue;
            const curSim = visualSimilarity(
              dGrids[dIndex.get(b)!],
              aGrids[aIndex.get(cur)!],
            );
            if (curSim >= 0.72) continue;
            const better = aItems.some((v) => {
              if (v === cur) return false;
              const alt = visualSimilarity(
                dGrids[dIndex.get(b)!],
                aGrids[aIndex.get(v)!],
              );
              return alt >= 0.8 && alt - curSim >= 0.22;
            });
            if (better) {
              matched.delete(b.key);
              approved.delete(cur);
              reassignedKeys.add(b.key);
            }
          }
          const usedA = new Set<Box>();
          const candidates: { b: Box; v: Box; sim: number }[] = [];
          for (const b of dItems) {
            if (matched.has(b.key)) continue;
            const scores = aItems
              .filter((v) => {
                if (approved.has(v)) return false;
                const ratio = Math.max(
                  b.width / v.width,
                  v.width / b.width,
                  b.height / v.height,
                  v.height / b.height,
                );
                return ratio <= 2.4;
              })
              .map((v) => ({
                v,
                sim: visualSimilarity(
                  dGrids[dIndex.get(b)!],
                  aGrids[aIndex.get(v)!],
                ),
              }))
              .sort((x, y) => y.sim - x.sim);
            const first = scores[0];
            const second = scores[1];
            if (
              first &&
              first.sim >= 0.74 &&
              (!second || first.sim - second.sim >= 0.1)
            ) {
              candidates.push({ b, v: first.v, sim: first.sim });
            }
          }
          for (const { b, v } of candidates.sort((x, y) => y.sim - x.sim)) {
            if (matched.has(b.key) || approved.has(v) || usedA.has(v)) continue;
            usedA.add(v);
            matched.set(b.key, v);
            approved.add(v);
            decisions.set(b.key, {
              confidence: "verified",
              zone: zone.name,
              target: v,
            });
            const details: Issue[] = [];
            for (const prop of [
              "width",
              "height",
              "radius",
              "borderWidth",
              "borderColor",
            ] as const) {
              const exp = b[prop];
              const obs = v[prop];
              if (exp === undefined || obs === undefined) continue;
              if (!equivalent(prop, exp, obs)) {
                details.push({
                  key: b.key,
                  id: JSON.stringify([pair.page, b.key, prop]),
                  x: v.x,
                  y: v.y,
                  selector: v.selector,
                  property: prop,
                  expected: String(exp),
                  actual: String(obs),
                  status: 3,
                  advice:
                    "建议将" +
                    labels[prop] +
                    "调整为 " +
                    format(String(exp), prop) +
                    "。",
                });
              }
            }
            if (details.length) {
              recoveredFindings.push({
                id: "visual-match:" + b.key,
                confidence: "verified",
                title:
                  zone.name +
                  " · 图标 · " +
                  details.map((d) => labels[d.property]).join("、"),
                advice:
                  "建议将" +
                  details
                    .map(
                      (d) =>
                        labels[d.property] +
                        "调整为 " +
                        format(d.expected, d.property),
                    )
                    .join("，") +
                  "。",
                left: center(design, b),
                right: center(actual, v),
                bounds: { design: b, actual: v },
                details,
              });
            }
          }
        }
      } catch (e) {
        signal.throwIfAborted();
        // Gracefully skip visual recovery if pixel sampling is unavailable.
      }
    }
  }

  // Never let the independent visual fallback revive a rejected pairing.
  const gated = [...decisions.values()].some(
    (d) => d.zone !== "页面" || d.slot || d.confidence === "skipped_zone",
  );
  const left = allDesign.filter(
      (b) => !gated || (matched.has(b.key) && !decisions.get(b.key)?.slot),
    ),
    right = allActual.filter((b) => !gated || approved.has(b)),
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
  const allBaseFindings = [
    ...findings.filter(
      (f) => !f.bounds?.design.key || !reassignedKeys.has(f.bounds.design.key),
    ),
    ...recoveredFindings,
  ];
  if (!regions.length) {
    const map = buildCoverageMap(
      actual,
      allActual,
      allDesign,
      matched,
      decisions,
      zones,
      allBaseFindings,
    );
    coverage.items = map.items;
    coverage.summary = map.summary;
    if (map.visualTotal) coverage.visualTotal = map.visualTotal;
    return { findings: allBaseFindings, coverage };
  }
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
        for (const attr of allBaseFindings.find(
          (f) => f.bounds?.design.key === b.key,
        )?.details ?? [])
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
    for (const f of allBaseFindings) {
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
  const finalFindings = [
    ...changes,
    ...allBaseFindings.filter((f) => !hidden.has(f)),
  ];
  const map = buildCoverageMap(
    actual,
    allActual,
    allDesign,
    matched,
    decisions,
    zones,
    finalFindings,
  );
  coverage.items = map.items;
  coverage.summary = map.summary;
  if (map.visualTotal) coverage.visualTotal = map.visualTotal;
  return {
    coverage,
    findings: finalFindings,
  };
}
