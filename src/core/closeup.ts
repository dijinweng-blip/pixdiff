import { domInsets, measurePage, near, type Measurement } from "./structure";
import { type ScaleChoice } from "./mirror-scale";
import {
  fluidWidth,
  viewportNote,
  overlapHeight,
  type Capture,
} from "./evidence";
import { textDiff } from "./text-pairs";
import { format, labels, type Finding, type Point } from "./visual";

export type Rect = { x: number; y: number; width: number; height: number };
export type Raster = Pick<ImageData, "width" | "height" | "data">;
export type Estimates = Map<Finding, Measurement>;
export function recalibrate(
  raw: Estimates,
  items: Finding[],
  choice: ScaleChoice,
): Estimates {
  if (choice === "auto") return raw;
  const adjusted: Estimates = new Map(raw);
  for (const f of items) {
    const data = raw.get(f);
    if (data?.actual)
      adjusted.set(f, {
        ...data,
        calibration: { factor: choice, basis: "手动校准" },
      });
  }
  return adjusted;
}
export function controlRatios(
  design: Capture,
  items: Finding[],
  measures: Estimates,
) {
  const seenDesign = new Set<string>(),
    seenActual = new Set<string>();
  const ratios: number[] = [];
  for (const f of items) {
    const data = measures.get(f);
    if (!data?.actual) continue;
    const a = sideView(design, f.left, f, "expected", data.design).rect;
    const b = data.actual;
    if (!a) continue;
    const id = (r: Rect) =>
      [r.x, r.y, r.width, r.height].map(Math.round).join(",");
    if (seenDesign.has(id(a)) || seenActual.has(id(b))) continue;
    seenDesign.add(id(a));
    seenActual.add(id(b));
    ratios.push(b.height / a.height);
  }
  return ratios;
}

// Find the four straight edges enclosing a control, not the bounds of its text.
// Reject partial outlines and ambiguous backgrounds. These are screen pixels only.
export function outline(
  { data, width: w, height: h }: Raster,
  p: Point,
  threshold = 20,
): Rect | undefined {
  const x = Math.floor(p.x * w),
    y = Math.floor(p.y * h);
  if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) return;
  function edge(a: number, b: number) {
    for (let i = 0; i < 3; i++)
      if (Math.abs(data[4 * a + i] - data[4 * b + i]) >= threshold) return true;
    return false;
  }
  const horizontal = (u: number, v: number) => edge(v * w + u, (v - 1) * w + u);
  function boundary(dir: number) {
    for (let j = 1; j <= Math.min(720, h * 0.46); j++) {
      const v = y + j * dir;
      if (v < 1 || v >= h) break;
      if (!horizontal(x, v)) continue;
      let l = x,
        r = x;
      while (l > 0 && x - l < 1000 && horizontal(l - 1, v)) l--;
      while (r < w && r - x < 1000 && horizontal(r, v)) r++;
      if (r - l >= Math.max(24, w * 0.013)) return { l, r, v };
    }
  }
  const t = boundary(-1),
    b = boundary(1);
  if (!t || !b || Math.max(Math.abs(t.l - b.l), Math.abs(t.r - b.r)) > 4)
    return;
  const height = b.v - t.v;
  if (height < 14 || height > h * 0.46 || t.r - t.l < height * 0.7) return;
  function side(u: number, dir: number) {
    const inset = Math.floor(height * 0.22);
    for (let step = 0; step <= height * 0.5; step++) {
      const col = u + step * dir;
      if (col <= 0 || col >= w) break;
      let count = 0;
      for (let v = t!.v + inset; v < b!.v - inset; v++)
        if (edge(v * w + col, v * w + col - 1)) count++;
      if (count >= (height - 2 * inset) * 0.85) return col;
    }
  }
  const left = side(t.l, -1),
    right = side(t.r, 1);
  if (
    !left ||
    !right ||
    right - left > w * 0.96 ||
    Math.abs(t.l - left - (right - t.r)) > 4
  )
    return;
  // Include a thin continuous stroke when the first edge is the inner border.
  function outer(
    pos: number,
    dir: number,
    lo: number,
    hi: number,
    vertical: boolean,
  ) {
    const start = Math.floor(lo + (hi - lo) * 0.25),
      end = Math.ceil(hi - (hi - lo) * 0.25);
    for (let d = 1; d <= Math.min(4, height * 0.08); d++) {
      const z = pos + dir * d;
      if (z < 1 || z >= (vertical ? w : h)) break;
      let count = 0;
      for (let i = start; i < end; i++)
        if (vertical ? edge(i * w + z, i * w + z - 1) : horizontal(i, z))
          count++;
      if (count >= (end - start) * 0.9) return z;
    }
    return pos;
  }
  const l = outer(left, -1, t.v, b.v, true),
    r = outer(right, 1, t.v, b.v, true);
  const top = outer(t.v, -1, left, right, false),
    bottom = outer(b.v, 1, left, right, false);
  return { x: l, y: top, width: r - l, height: bottom - top };
}

export function detectControl(frame: Raster, p: Point) {
  return outline(frame, p) ?? outline(frame, p, 6);
}

// Compute only compact overlays in memory, never modify the original history or embed extra bitmaps.
export async function estimateControls(
  shot: Capture,
  side: "design" | "actual",
  items: Finding[],
  result: Estimates,
  mirrorDesign?: Capture,
) {
  items = items.filter((f) => !f.missing);
  if (shot.tiles || shot.boxes.length || !items.length) return;
  if (shot.width * shot.height > 16000000)
    throw Error("原图过大，已跳过截图边界估算");
  const image = new Image();
  image.src = shot.image;
  await image.decode();
  if (image.naturalWidth !== shot.width || image.naturalHeight !== shot.height)
    throw Error("截图尺寸与记录不符，已跳过边界估算");
  const canvas = document.createElement("canvas");
  canvas.width = shot.width;
  canvas.height = shot.height;
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("未能读取截图像素，已跳过边界估算");
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, shot.width, shot.height);

    if (mirrorDesign)
      measurePage(mirrorDesign, pixels, items, result, detectControl);
    else
      for (const f of items) {
        const rect = detectControl(
          pixels,
          side === "design" ? f.left : f.right,
        );
        if (rect) result.set(f, { ...result.get(f), [side]: rect });
      }
  } finally {
    canvas.width = canvas.height = 0;
  }
}

const round = (n: number) => Number(n.toFixed(2));
export function crop(c: Capture, p: Point, box?: Rect) {
  if (box && (box.width >= c.width * 0.7 || box.height * 2 > c.width)) {
    const h = Math.min(c.height, Math.max(box.height * 1.12, c.width / 2));
    const y = Math.max(0, Math.min(c.height - h, box.y + (box.height - h) / 2));
    return [0, y, c.width, h].map(round).join(" ");
  }
  const aspect = 2;
  const width = Math.min(
    c.width,
    c.height * aspect,
    Math.max(
      Math.min(c.width * 0.22, c.height * 0.36, 480),
      (box?.width ?? 0) * 1.34,
      (box?.height ?? 0) * aspect * 1.65,
    ),
  );
  const height = width / aspect;
  const center = box
    ? { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    : { x: p.x * c.width, y: p.y * c.height };
  const x = Math.min(c.width - width, Math.max(0, center.x - width / 2)),
    y = Math.min(c.height - height, Math.max(0, center.y - height / 2));
  return [x, y, width, height].map(round).join(" ");
}

function sideView(
  c: Capture,
  p: Point,
  f: Finding,
  side: "expected" | "actual",
  estimate?: Rect,
) {
  if (f.missing === (side === "expected" ? "design" : "actual"))
    return {
      caption: "未定位到对应元素，仅示意参照区域",
      estimated: false,
      rect: undefined,
      viewBox: crop(c, p, undefined),
    };
  const x = p.x * c.width,
    y = p.y * c.height;
  const hits = c.boxes
    .filter(
      (b) =>
        !b.ignored &&
        x >= b.x &&
        x < b.x + b.width &&
        y >= b.y &&
        y < b.y + b.height,
    )
    .sort((a, b) => a.width * a.height - b.width * b.height);
  const dims = f.details.filter((d) =>
    ["width", "height"].includes(d.property),
  );
  // The midpoint of a measured section may be inside a smaller child button.
  // Use the measured layer and original DOM bounds before any visual hit test.
  const issue = f.details[0];
  const recorded =
    (side === "expected" ? f.bounds?.design : f.bounds?.actual) ??
    (f.id?.startsWith("local:") && issue
      ? c.boxes.find((b) =>
          side === "expected"
            ? b.key === issue.key
            : b.x === issue.x &&
              b.y === issue.y &&
              b.selector === issue.selector &&
              dims.every(
                (d) => b[d.property as "width" | "height"] === Number(d.actual),
              ),
        )
      : undefined);
  const measured =
    recorded ??
    (dims.length === 2
      ? hits.find((b) =>
          dims.every(
            (d) => b[d.property as "width" | "height"] === Number(d[side]),
          ),
        )
      : undefined);
  const isControl =
    !measured &&
    hits.some(
      (b) =>
        b.background &&
        b.width >= b.height &&
        b.height >= 16 &&
        b.height <= c.height * 0.22,
    );
  const fills = isControl
    ? hits.filter(
        (b) =>
          b.background &&
          b.width >= b.height &&
          b.height <= c.height * 0.22 &&
          b.height >= 16,
      )
    : [];
  const fill = fills
    .filter(
      (b) =>
        b.height === fills[0].height && b.background === fills[0].background,
    )
    .at(-1);
  const box = measured ?? (isControl ? fill : hits[0]);
  const rect = box ?? estimate;
  const local =
    recorded ??
    (rect &&
    (isControl || rect.width <= c.width * 0.72) &&
    rect.height <= c.height * 0.46
      ? rect
      : undefined);
  const size = rect ? round(rect.width) + " × " + round(rect.height) : "";
  const caption =
    estimate && !box
      ? "截图估算 ≈ " + size + " 像素"
      : box
        ? (side === "expected" ? "设计图层 " : "网页元素 ") + size + " px"
        : "未取得元素尺寸";
  return {
    viewBox: crop(c, p, local),
    caption,
    rect: local,
    estimated: !!estimate && !box,
  };
}

export function comparison(
  design: Capture,
  actual: Capture,
  f: Finding,
  estimates?: Estimates,
) {
  const data = estimates?.get(f);
  const designView = sideView(design, f.left, f, "expected", data?.design);
  if (data?.layer) {
    const b = data.layer;
    designView.caption =
      "Sketch 图层 " + round(b.width) + " × " + round(b.height) + " px";
    designView.rect = data.panel ? undefined : b;
    designView.viewBox = crop(design, f.left, designView.rect);
    designView.estimated = false;
  }
  const actualView = sideView(
    actual,
    f.right,
    f,
    "actual",
    estimates?.get(f)?.actual,
  );
  const rows = f.details.map((d) => {
    const value =
      d.property === "text"
        ? NaN
        : round(Number(d.actual) - Number(d.expected));
    const delta =
      d.status === 0
        ? "未核对"
        : Number.isFinite(value)
          ? (value > 0 ? "+" : "") +
            value +
            (d.property === "fontWeight" ? "" : "px")
          : d.status === 2
            ? "相同"
            : "不同";
    return {
      label: labels[d.property] ?? d.property,
      design:
        d.property === "text" && d.status === 3
          ? textDiff(d.expected, d.actual)[0]
          : format(d.expected, d.property),
      actual:
        d.property === "text" && d.status === 3
          ? textDiff(d.expected, d.actual)[1]
          : format(d.actual, d.property),
      delta,
      changed: d.status === 3,
    };
  });
  if (
    rows.length &&
    actual.boxes.length &&
    !("sourceKind" in design && design.sourceKind === "figma") &&
    f.details.some((d) => d.property === "width")
  ) {
    for (const m of domInsets(design, actual, f)) {
      const delta = round(m.actual - m.design);
      rows.push({
        label: m.label,
        design: round(m.design) + "px",
        actual: round(m.actual) + "px",
        delta: (delta > 0 ? "+" : "") + delta + "px",
        changed: Math.abs(delta) > 0.5,
      });
    }
  }
  const calibration = estimates?.get(f)?.calibration;
  const target = data?.layer ?? designView.rect,
    frame = data?.actual ?? actualView.rect;
  if (
    calibration &&
    calibration.factor > 0 &&
    Number.isFinite(calibration.factor) &&
    !rows.length &&
    frame &&
    actualView.estimated
  ) {
    const { factor, basis } = calibration;
    const width = round(frame.width / factor),
      height = round(frame.height / factor);
    actualView.caption =
      "≈ " + width + " × " + height + " px（按 " + round(factor) + "× 估算）";
    const logical = {
      width: actual.width / factor,
      height: actual.height / factor,
    };
    const mismatch = viewportNote(design, logical);
    const end = overlapHeight(design, logical);
    const reference = designView.estimated ? "设计截图以原图像素为基准。" : "";
    const note =
      reference +
      "按 " +
      round(factor) +
      "× 估算（" +
      basis +
      "）。原框 " +
      frame.width +
      " × " +
      frame.height +
      " 像素。" +
      mismatch;
    if (!target || target.y >= end || frame.y / factor >= end)
      return { designView, actualView, rows, summary: "", note };
    const skipWidth =
      !!mismatch &&
      (fluidWidth(design, target.width) || fluidWidth(logical, width));
    const summary = (["width", "height"] as const)
      .filter((key) => !data?.panel || data.panel === key)
      .filter((key) =>
        key === "width"
          ? !skipWidth
          : target.y + target.height <= end &&
            (frame.y + frame.height) / factor <= end,
      )
      .map((key) => {
        const actualSize = key === "width" ? width : height;
        const delta = round(actualSize - target[key]);
        rows.push({
          label: labels[key],
          design: format(String(target[key])),
          actual: "≈ " + actualSize + "px",
          delta: (delta > 0 ? "+" : "") + delta + "px",
          changed: Math.abs(delta) > 0.5,
        });
        if (Math.abs(delta) <= 0.5) return "";
        const direction =
          key === "width" ? (delta > 0 ? "宽" : "窄") : delta > 0 ? "高" : "矮";
        return direction + " " + Math.abs(delta) + " px";
      })
      .filter(Boolean)
      .join(" · ");
    for (const m of data?.spacing ?? []) {
      const value = round(m.actual / factor),
        delta = round(value - m.design);
      rows.push({
        label: m.label,
        design: round(m.design) + "px",
        actual: "≈ " + value + "px",
        delta: (delta > 0 ? "+" : "") + delta + "px",
        changed: Math.abs(delta) > 0.5,
      });
    }
    if (typeof data?.layer?.background === "string" && data.color) {
      const changed = !near(data.layer.background, data.color);
      rows.push({
        label: "背景色",
        design: data.layer.background,
        actual: "≈ " + data.color,
        delta: changed ? "不同" : "容差内",
        changed,
      });
    }
    return {
      designView,
      actualView,
      rows,
      summary,
      note,
    };
  }
  const note =
    designView.estimated || actualView.estimated
      ? "截图估算为原图像素，缩放倍率未知，不能直接计算逻辑尺寸差。"
      : !rows.length
        ? !actual.boxes.length || !design.boxes.length
          ? "截图缺少图层或网页数据，仅展示可读取的单侧尺寸。"
          : "两侧视口或元素未可靠匹配，尺寸仅供对照。"
        : "";
  return {
    designView,
    actualView,
    rows,
    note:
      (design.boxes.length && actual.boxes.length
        ? viewportNote(design, actual)
        : "") + note,
    summary: "",
  };
}

// Keep all readings for verification and recalibration, but only show actionable deltas.
export function differences(
  design: Capture,
  actual: Capture,
  f: Finding,
  estimates?: Estimates,
) {
  const { designView, actualView, rows, summary } = comparison(
    design,
    actual,
    f,
    estimates,
  );
  const changed = rows.filter((r) => r.changed);
  return { designView, actualView, rows: changed, summary };
}
