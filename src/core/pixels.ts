import type { Box, Capture } from "./evidence";
import { tilesIn } from "./tiles";

const side = 32,
  stride = 4 * side * side;
export type Grid = Uint8ClampedArray;
export type Sampler = (
  c: Capture,
  boxes: Box[],
  signal: AbortSignal,
) => Promise<Grid[]>;

// Decode one tile at a time. The atlas contains only small crops, including seam crossings.
export const sample: Sampler = async (c, boxes, signal) => {
  if (!boxes.length) return [];
  // Bound temporary atlas size, not the number of compared elements.
  if (boxes.length > 512) {
    const output: Grid[] = [];
    for (let i = 0; i < boxes.length; i += 512)
      output.push(...(await sample(c, boxes.slice(i, i + 512), signal)));
    return output;
  }
  const canvas = document.createElement("canvas");
  canvas.width = side * 16;
  canvas.height = Math.ceil(boxes.length / 16) * side;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw Error("无法初始化本机像素对比");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  try {
    for (const t of tilesIn(c)) {
      signal.throwIfAborted();
      if (!boxes.some((b) => b.y < t.yEnd && b.y + b.height > t.yStart))
        continue;
      if (!/^data:image\/(png|jpeg|webp);base64,/.test(t.image))
        throw Error("像素对比仅支持本机截图");
      const bitmap = await createImageBitmap(
        await (await fetch(t.image, { signal })).blob(),
      );
      try {
        const sx = bitmap.width / c.width,
          sy = bitmap.height / (t.yEnd - t.yStart);
        boxes.forEach((b, i) => {
          const start = Math.max(b.y, t.yStart),
            end = Math.min(b.y + b.height, t.yEnd);
          if (start >= end) return;
          const top = Math.round(((start - b.y) * side) / b.height),
            bottom = Math.round(((end - b.y) * side) / b.height);
          ctx.drawImage(
            bitmap,
            b.x * sx,
            (start - t.yStart) * sy,
            b.width * sx,
            (end - start) * sy,
            (i % 16) * side,
            Math.floor(i / 16) * side + top,
            side,
            bottom - top,
          );
        });
      } finally {
        bitmap.close();
      }
    }
    return boxes.map(
      (_, i) =>
        ctx.getImageData((i % 16) * side, Math.floor(i / 16) * side, side, side)
          .data,
    );
  } finally {
    canvas.width = canvas.height = 0;
  }
};
export function dominant(grid: Grid) {
  const bins = new Map<number, number[]>();
  for (let i = 0; i < stride; i += 4) {
    const r = grid[i],
      g = grid[i + 1],
      b = grid[i + 2],
      key = (r >> 3) * 1024 + (g >> 3) * 32 + (b >> 3);
    const bin = bins.get(key) ?? [0, 0, 0, 0];
    bin[0]++;
    bin[1] += r;
    bin[2] += g;
    bin[3] += b;
    bins.set(key, bin);
  }
  const [n, ...rgb] = [...bins.values()].sort((a, b) => b[0] - a[0])[0];
  if (n < side * side * 0.22) return;
  return (
    "#" +
    rgb
      .map((v) =>
        Math.round(v / n)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
// For glyphs the exported layer may be tight while the DOM image includes padding.
// Normalize the ink, preserving its aspect ratio. Compare silhouettes symmetrically
// within one grid cell to absorb rasterization differences, not a different symbol.
function ink(grid: Grid) {
  let x0 = side,
    y0 = side,
    x1 = -1,
    y1 = -1;
  const points: number[] = [],
    sums = [0, 0, 0];
  for (let i = 0; i < stride; i += 4) {
    if (Math.max(...[0, 1, 2].map((k) => Math.abs(grid[i + k] - grid[k]))) < 80)
      continue;
    const x = (i / 4) % side,
      y = Math.floor(i / 4 / side);
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
    points.push(i / 4);
    for (let k = 0; k < 3; k++) sums[k] += grid[i + k];
  }
  if (points.length < 18) return;
  const w = x1 - x0 + 1,
    h = y1 - y0 + 1,
    scale = side / Math.max(w, h);
  const cells = new Set(
    points.map((p) => {
      const x = Math.floor(
        ((p % side) - x0 + 0.5) * scale + (side - w * scale) / 2,
      );
      const y = Math.floor(
        (Math.floor(p / side) - y0 + 0.5) * scale + (side - h * scale) / 2,
      );
      return y * (side + 2) + x;
    }),
  );
  const expanded = new Set<number>();
  for (const p of cells)
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) expanded.add(p + dx + dy * (side + 2));
  return {
    cells,
    expanded,
    rgb: sums.map((v) => v / points.length),
    density: points.length / Math.max(w, h) ** 2,
  };
}
function sameInk(a: Grid, b: Grid) {
  const l = ink(a),
    r = ink(b);
  if (
    !l ||
    !r ||
    Math.abs(l.density - r.density) > 0.18 ||
    l.rgb.some((v, i) => Math.abs(v - r.rgb[i]) > 38)
  )
    return false;
  const fits = (p: typeof l, q: typeof r) =>
    [...p.cells].filter((cell) => !q.expanded.has(cell)).length / p.cells.size <
    0.12;
  return fits(l, r) && fits(r, l);
}
// Scale-invariant silhouette similarity (0..1) for matching unlabelled icons/symbols
// even when the live element has a real size or color defect.
export function visualSimilarity(a: Grid, b: Grid) {
  const l = ink(a),
    r = ink(b);
  if (!l || !r) return 0;
  const overlap = (p: typeof l, q: typeof r) =>
    [...p.cells].filter((cell) => q.expanded.has(cell)).length / p.cells.size;
  const silhouette = Math.min(overlap(l, r), overlap(r, l));
  const density = 1 - Math.min(1, Math.abs(l.density - r.density) / 0.35);
  const maxChannel = Math.max(
    ...l.rgb.map((v, i) => Math.abs(v - r.rgb[i])),
  );
  const color = 1 - Math.min(1, maxChannel / 220);
  return silhouette * 0.82 + density * 0.12 + color * 0.06;
}
export function appearance(l: Grid, r: Grid, icon = false) {
  if (icon && sameInk(l, r)) return;
  // Compare the foreground masks and their colours with independent local mattes.
  const distance = (a: Grid, i: number, b: Grid, j: number) =>
    Math.max(...[0, 1, 2].map((k) => Math.abs(a[i + k] - b[j + k])));
  let union = 0,
    xor = 0,
    changed = 0,
    common = 0,
    repainter = 0;
  for (let i = 0; i < stride; i += 4) {
    const a = distance(l, i, l, 0) > 40,
      b = distance(r, i, r, 0) > 40;
    if (a || b) union++;
    if (a !== b) xor++;
    const delta = distance(l, i, r, i);
    if (delta > 42) changed++;
    if (a && b) {
      common++;
      if (delta > 42) repainter++;
    }
  }
  const shape = union >= 20 && xor / union > 0.38;
  const color = common >= 18 && repainter / common > 0.48;
  if (shape || color || changed > side * side * 0.19)
    return shape
      ? color
        ? "轮廓和颜色不同"
        : "轮廓不同"
      : color
        ? "颜色不同"
        : "画面不同";
}

// With a downsampled preview the first pixel of a cell can cross the
// foreground threshold, changing the whole mask without changing the image.
// Require either one scanline's worth of strong changes or a broad shift.
export function thumbnailAppearance(l: Grid, r: Grid) {
  const diff = appearance(l, r);
  if (!diff) return;
  let strong = 0,
    total = 0;
  for (let i = 0; i < stride; i += 4) {
    const delta = Math.max(
      Math.abs(l[i] - r[i]),
      Math.abs(l[i + 1] - r[i + 1]),
      Math.abs(l[i + 2] - r[i + 2]),
    );
    if (delta > 42) strong++;
    total += delta;
  }
  if (strong >= side || total >= 6 * side * side) return diff;
}
