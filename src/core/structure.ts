import {
  dividers,
  mirrorScale,
  controlScale,
  type Calibration,
} from "./mirror-scale";
import type { Box, Capture } from "./evidence";
import type { Finding, Point } from "./visual";
import type { Rect, Raster, Estimates } from "./closeup";

type Metric = { label: string; design: number; actual: number };
export type Measurement = {
  design?: Rect;
  actual?: Rect;
  calibration?: Calibration;
  layer?: Box;
  panel?: "width" | "height";
  color?: string;
  spacing?: Metric[];
  independent?: boolean;
};

export function near(a: string, b: string, tolerance = 3) {
  return [1, 3, 5].every(
    (i) =>
      Math.abs(
        parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16),
      ) <= tolerance,
  );
}

// Only report flat fills. Text, shadows and gradients should not contribute a guessed token.
function dominant(frame: Raster, b: Rect) {
  const counts = new Map<number, number>();
  for (let i = 1; i <= 24; i++)
    for (let j = 1; j <= 20; j++) {
      const x = Math.floor(b.x + (b.width * i) / 25),
        y = Math.floor(b.y + (b.height * j) / 21);
      const k = (y * frame.width + x) * 4,
        d = frame.data;
      if (d[k + 3] < 250) continue;
      const rgb = (d[k] << 16) + (d[k + 1] << 8) + d[k + 2];
      counts.set(rgb, (counts.get(rgb) ?? 0) + 1);
    }
  for (const [rgb, count] of counts)
    if (count >= 240) return "#" + rgb.toString(16).padStart(6, "0");
}
export function contains(r: Rect, x: number, y: number) {
  return x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height;
}
export function layerAt(c: Capture, p: Point) {
  return c.boxes
    .filter((b) => !b.ignored && contains(b, c.width * p.x, c.height * p.y))
    .sort((a, b) => a.width * a.height - b.width * b.height);
}
const signature = (b: Rect) => [b.x, b.y, b.width, b.height].join("/");
function bands(lines: number[], length: number) {
  return [0, ...lines]
    .map((start, i) => ({ start, size: (lines[i] ?? length) - start }))
    .filter((b) => b.size >= 16);
}
function distance(a: Rect, b: Rect) {
  if (
    Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) >=
    Math.min(a.width, b.width) * 0.6
  ) {
    const gap = b.y - a.y - a.height;
    if (gap >= 0) return { label: "下方间距", gap };
  }
  if (
    Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) >=
    Math.min(a.height, b.height) * 0.6
  ) {
    const gap = b.x - a.x - a.width;
    if (gap >= 0) return { label: "右侧间距", gap };
  }
}

// Measure nearest neighbours only when both sides have the same directional neighbour.
export function neighborGaps(
  pairs: { design: Rect; actual: Rect; spacing: Metric[] }[],
) {
  for (const a of pairs) {
    for (const label of ["下方间距", "右侧间距"]) {
      function next(side: "design" | "actual") {
        let nearest: typeof a | undefined,
          gap = Infinity;
        for (const b of pairs) {
          const d = distance(a[side], b[side]);
          if (d?.label === label && d.gap < gap) {
            nearest = b;
            gap = d.gap;
          }
        }
        return { nearest, gap };
      }
      const l = next("design"),
        r = next("actual");
      if (
        l.nearest &&
        l.nearest === r.nearest &&
        l.gap <= Math.max(a.design.height, 48)
      )
        a.spacing.push({ label, design: l.gap, actual: r.gap });
    }
  }
}

export function measurePage(
  design: Capture,
  frame: Raster,
  items: Finding[],
  result: Estimates,
  detect: (frame: Raster, p: Point) => Rect | undefined,
) {
  const { width, height } = frame;
  const axes = [dividers(frame, false), dividers(frame, true)];
  const cols = bands(axes[0], width),
    rows = bands(axes[1], height);
  const controls = new Map<string, Rect>(),
    colors = new Map<string, string | undefined>();
  const heights = new Map<string, number>(),
    seen = new Set<string>();
  const groups = new Map<
    string,
    { design: Rect; actual: Rect; spacing: Metric[]; parent?: string }
  >();
  const panels = design.boxes.filter(
    (b) =>
      !b.ignored &&
      b.background &&
      b.height >= design.height * 0.8 &&
      b.width <= design.width * 0.45,
  );
  const readings = items.map((f) => {
    const x = f.right.x * width,
      y = f.right.y * height;
    const matches = layerAt(design, f.left);
    const panel = matches.find((b) => panels.includes(b));
    const col = cols.find((b) => b.start <= x && b.start + b.size > x);
    const row = rows.find((b) => b.start <= y && b.start + b.size > y);
    const box =
      [...controls.values()].find(
        (b) => contains(b, x, y) && b.height <= height * 0.12,
      ) ?? detect(frame, f.right);
    if (box) controls.set(signature(box), box);
    return { f, x, y, matches, panel, col, row, box };
  });
  for (const { f, x, y, matches, panel, col, row, box } of readings) {
    if (/新增|缺失|消失/.test(f.title)) continue;
    const data: Measurement = { ...result.get(f) };
    const bar = matches.find(
      (b) =>
        b.background &&
        b.width >= design.width * 0.8 &&
        b.height <= design.height * 0.35,
    );
    if (
      panel &&
      col &&
      col.size <= width * 0.45 &&
      ((/侧栏|侧边栏|侧边导航|侧边菜单|sidebar/i.test(f.title) &&
        /宽|窄|背景|底色/.test(f.title)) ||
        (!box && f.id === "probe" && matches[0]?.height >= design.height * 0.8))
    ) {
      data.panel = "width";
      data.layer = panel;
      data.actual = { x: col.start, y: 0, width: col.size, height };
    } else if (
      bar &&
      row &&
      row.size <= height * 0.35 &&
      ((/顶栏|底栏|顶部|底部|页头|页脚/.test(f.title) &&
        /高度|背景|底色/.test(f.title)) ||
        (!box && f.id === "probe" && matches[0]?.width >= design.width * 0.8))
    ) {
      data.panel = "height";
      data.layer = bar;
      data.actual = { x: 0, y: row.start, width, height: row.size };
    } else {
      // A second finding can hit the rounded edge of a previously measured control.
      const r = box ?? [...controls.values()].find((t) => contains(t, x, y));
      if (!r) continue;
      const inside = matches[0];
      const layer = matches.find(
        (b) =>
          (b.background || b.radius != null) &&
          b.fontSize == null &&
          b.height >= 16 &&
          b.height <= design.height * 0.46 &&
          b.width >= 16 &&
          b.x <= inside.x + 0.5 &&
          b.y <= inside.y + 0.5 &&
          b.x + b.width >= inside.x + inside.width - 0.5 &&
          b.y + b.height >= inside.y + inside.height - 0.5,
      );
      if (!layer && design.boxes.length) continue;
      data.layer = layer;
      data.actual = r;
      if (layer) {
        const id = signature(layer),
          key = id + "|" + signature(r);
        if (!heights.has(id) && !seen.has(signature(r))) {
          heights.set(id, r.height / layer.height);
          seen.add(signature(r));
        }
        if (!groups.has(key)) {
          const spacing: Metric[] = [];
          if (
            panel &&
            col &&
            col.size <= width * 0.45 &&
            layer.x >= panel.x &&
            layer.x + layer.width <= panel.x + panel.width &&
            r.x >= col.start &&
            r.x + r.width <= col.start + col.size
          ) {
            spacing.push(
              {
                label: "左边距",
                design: layer.x - panel.x,
                actual: r.x - col.start,
              },
              {
                label: "右边距",
                design: panel.x + panel.width - layer.x - layer.width,
                actual: col.start + col.size - r.x - r.width,
              },
            );
          }
          groups.set(key, {
            design: layer,
            actual: r,
            spacing,
            parent: panel && spacing.length ? panel.key : undefined,
          });
        }
        data.spacing = groups.get(key)!.spacing;
      }
    }
    const id = signature(data.actual);
    if (!colors.has(id)) colors.set(id, dominant(frame, data.actual));
    data.color = colors.get(id);
    result.set(f, data);
  }
  for (const parent of new Set([...groups.values()].map((g) => g.parent))) {
    if (parent || !panels.length)
      neighborGaps([...groups.values()].filter((g) => g.parent === parent));
  }
  if (!design.boxes.length)
    for (const f of items) {
      const v = result.get(f);
      if (v?.design && v.actual && !seen.has(signature(v.actual))) {
        heights.set(signature(v.design), v.actual.height / v.design.height);
        seen.add(signature(v.actual));
      }
    }
  const ratios = [...heights.values()];
  const factor = mirrorScale(design, frame, ratios, axes);
  const corroboration = controlScale(ratios);
  for (const f of items) {
    const v = result.get(f);
    if (v?.actual) {
      v.calibration = factor;
      v.independent = !!(
        factor &&
        corroboration &&
        Math.abs(factor.factor - corroboration.factor) < 0.01
      );
    }
  }
}

// Compare container insets only when the two controls have comparable enclosing
// frames. Never treat a change from a sidebar to a content toolbar as padding.
export function domInsets(design: Capture, actual: Capture, f: Finding) {
  function bounds(c: Capture, p: Point) {
    const hits = layerAt(c, p);
    const control = hits.find(
      (b) =>
        b.background &&
        b.width >= 16 &&
        b.height >= 16 &&
        b.height < c.height * 0.5,
    );
    if (!control) return;
    const parent = hits.find(
      (b) =>
        (control.parent ? b.key === control.parent : !!b.background) &&
        b.width > control.width &&
        b.height > control.height &&
        control.x >= b.x &&
        control.x + control.width <= b.x + b.width &&
        control.y >= b.y &&
        control.y + control.height <= b.y + b.height,
    );
    if (!parent) return;
    return {
      parent,
      control,
      left: control.x - parent.x,
      right: parent.x + parent.width - control.x - control.width,
    };
  }
  const d = bounds(design, f.left),
    a = bounds(actual, f.right);
  if (
    !d ||
    !a ||
    Math.abs(d.parent.width - a.parent.width) >
      Math.max(4, d.parent.width * 0.1)
  )
    return [];
  const metrics = [
    { label: "左边距", design: d.left, actual: a.left },
    { label: "右边距", design: d.right, actual: a.right },
  ];
  const siblings = (c: Capture, t: NonNullable<typeof d>) =>
    c.boxes.filter(
      (b) =>
        !b.ignored &&
        b.background &&
        b.height >= 16 &&
        b.width >= 16 &&
        b.x >= t.parent.x &&
        b.y >= t.parent.y &&
        b.x + b.width <= t.parent.x + t.parent.width &&
        b.y + b.height <= t.parent.y + t.parent.height &&
        (!t.control.parent || b.parent === t.control.parent),
    );
  for (const label of ["下方间距", "右侧间距"]) {
    function next(c: Capture, t: NonNullable<typeof d>) {
      return siblings(c, t)
        .flatMap((b) => {
          const gap = distance(t.control, b);
          return gap?.label === label ? [{ b, gap: gap.gap }] : [];
        })
        .sort((l, r) => l.gap - r.gap)[0];
    }
    const l = next(design, d),
      r = next(actual, a);
    if (
      l &&
      r &&
      l.gap <= 48 &&
      r.gap <= 48 &&
      Math.abs(l.b.height - r.b.height) <= 4 &&
      Math.abs(l.b.width - r.b.width) <= 8
    )
      metrics.push({ label, design: l.gap, actual: r.gap });
  }
  return metrics;
}
