import { describe } from "./describe";
import type { Capture } from "./evidence";
import type { Finding } from "./visual";
import { comparison, differences, type Estimates } from "./closeup";
import { contextReason, rank } from "./priority";
import { layerAt } from "./structure";

function frameKey(c: Capture, p: Finding["left"]) {
  const hits = layerAt(c, p);
  const b = hits.find(
    (v) =>
      v.background &&
      v.height >= 16 &&
      v.height <= c.height * 0.46 &&
      v.width <= c.width * 0.85,
  );
  return b?.key;
}

// Only refute a single scoped claim. A matching width cannot disprove a missing
// icon, different label or a second claim about alignment.
function claim(f: Finding) {
  if (
    /缺失|新增|消失|文案|顺序|圆角|字重|图标|对齐|间距|高度与|宽高|大小|位置|[、，和与]/.test(
      f.title,
    )
  )
    return;
  if (/宽度(占比)?$|变窄$|变宽$/.test(f.title)) return "宽度";
  if (/高度$|变高$|变矮$/.test(f.title)) return "高度";
  if (
    /背景色$|底色$/.test(f.title) ||
    (/选中背景$/.test(f.title) &&
      /色|灰|蓝|偏/.test(f.advice) &&
      !/未选中|缺失|出现|圆角|尺寸/.test(f.advice))
  )
    return "背景色";
}

export function digest(
  design: Capture,
  actual: Capture,
  items: Finding[],
  raw?: Estimates,
) {
  const estimates: Estimates = new Map();
  for (const f of items) {
    const v = raw?.get(f);
    if (v) estimates.set(f, v);
  }
  const excluded: { title: string }[] = [];
  const filtered: { title: string; reason: string; advice: string }[] = [];
  const groups = new Map<string, Finding[]>();
  for (const [i, f] of items.entries()) {
    const m = f.missing ? undefined : raw?.get(f);
    const attribute = claim(f);
    if (attribute) {
      const v = comparison(design, actual, f, raw);
      const row = v.rows.find((r) => r.label === attribute);
      const reliable =
        attribute === "背景色" ||
        !m ||
        m.independent ||
        m.calibration?.basis === "手动校准" ||
        (!m.panel &&
          attribute === "宽度" &&
          m.calibration?.basis.startsWith("分区"));
      if (
        row &&
        !row.changed &&
        row.delta !== "未核对" &&
        reliable &&
        !f.details.some(
          (d) => d.status === 3 && d.property !== "x" && d.property !== "y",
        )
      ) {
        excluded.push({
          title: "#" + (i + 1) + " " + f.title,
        });
        continue;
      }
    }
    const reason = contextReason(f);
    if (reason) {
      filtered.push({
        title: "#" + (i + 1) + " " + f.title,
        reason,
        advice: f.advice,
      });
      continue;
    }
    let key = "single" + i;
    if (m?.layer && m.actual && !m.panel)
      key = JSON.stringify([m.layer.key, m.actual]);
    else if (
      !f.id?.startsWith("responsive:") &&
      !f.affectedRows &&
      actual.boxes.length &&
      f.details.length &&
      !/新增|缺失/.test(f.title)
    ) {
      const d = frameKey(design, f.left),
        a = frameKey(actual, f.right);
      // Don't merge a measured parent with a child that happens to sit at its midpoint.
      if (d && a && (!f.id?.startsWith("local:") || d === f.details[0].key))
        key = JSON.stringify([d, a, f.confidence === "low_confidence"]);
    }
    const group = groups.get(key) ?? [];
    group.push(f);
    groups.set(key, group);
  }
  const mergedFindings = Array.from(groups.values(), (g) => {
    if (g.length === 1) return g[0];
    const base = g.find((f) => /尺寸|大小/.test(f.title)) ?? g[0];
    const details = Array.from(
      new Map(g.flatMap((f) => f.details).map((d) => [d.property, d])).values(),
    );
    const title =
      base.title.replace(/(尺寸与圆角|尺寸|位置|样式|左右边距|文案)$/, "") ||
      base.title;
    const merged = {
      ...base,
      details,
      title: title + " · " + g.length + " 项",
      advice: g
        .map(
          (f) => "#" + (items.indexOf(f) + 1) + " " + f.title + "　" + f.advice,
        )
        .join("\n"),
    };
    const data = raw?.get(base);
    if (data) estimates.set(merged, data);
    return merged;
  });
  let estimatedCount = 0;
  const findings = mergedFindings.map((f) => {
    const { rows } = differences(design, actual, f, estimates);
    const item = { ...describe(design, actual, f), ...rank(f, rows) };
    const data = estimates.get(f);
    if (data) {
      estimates.set(item, data);
      if (rows.length) estimatedCount++;
    }
    return item;
  });
  findings.sort(
    (a, b) =>
      a.priority.localeCompare(b.priority) ||
      Number(b.numeric) - Number(a.numeric),
  );
  return { findings, estimates, filtered, excluded, estimatedCount };
}

export function source(actual: Capture, f: Finding, estimates?: Estimates) {
  if (f.pixels) return f.state ? "本地像素对比与元素属性" : "本地像素对比";
  if (f.details.length && actual.boxes.length) return "真实 DOM 实测";
  const m = estimates?.get(f);
  if (!m?.actual) return "视觉推测";
  const kind =
    "source" in actual && actual.source === "mirror" ? "镜像" : "截图";
  return (
    kind +
    (m.calibration ? " " + Number(m.calibration.factor.toFixed(2)) + "×" : "") +
    " 像素估算"
  );
}
