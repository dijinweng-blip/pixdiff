import { alignment } from "./alignment";
import type { Capture } from "./evidence";
import { tilesIn } from "./tiles";
import type { Point, Finding } from "./visual";

type Span = { start: number; end: number };
export type WindowPair = { left: Span; right: Span };
export function windowsFor(d: Capture, a: Capture): WindowPair[] {
  const ref = (d.tiles?.length ?? 0) >= (a.tiles?.length ?? 0) ? d : a,
    other = ref === d ? a : d;
  const bands = alignment(ref, other);
  const boundary = (y: number) =>
    y === 0
      ? 0
      : y === ref.height
        ? other.height
        : bands
          ? y + bands.shift(y, true)
          : (y * other.height) / ref.height;
  const parts = tilesIn(ref);
  let cuts = [0, ...parts.map((t) => boundary(t.yEnd))];
  if (cuts.some((v, i) => i && v <= cuts[i - 1]))
    cuts = [0, ...parts.map((t) => (t.yEnd * other.height) / ref.height)];
  const span = (c: Capture, y: number, end: number) => ({
    start: Math.max(0, y - 200),
    end: Math.min(c.height, end + 200),
  });
  return parts.map((t, i) => {
    const l = span(ref, t.yStart, t.yEnd),
      r = span(other, cuts[i], cuts[i + 1]);
    return ref === d ? { left: l, right: r } : { left: r, right: l };
  });
}
export function project(p: Point, span: Span, c: Capture) {
  return { x: p.x, y: (span.start + p.y * (span.end - span.start)) / c.height };
}

export async function windowImage(c: Capture, s: Span, signal: AbortSignal) {
  const canvas = document.createElement("canvas");
  const h = s.end - s.start;
  const scale = Math.min(1, 1280 / c.width, 3840 / h);
  canvas.width = Math.max(1, Math.round(c.width * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const g = canvas.getContext("2d");
  if (!g) throw Error("无法准备长页复核视野");
  try {
    g.fillStyle = "#fff";
    g.fillRect(0, 0, canvas.width, canvas.height);
    const y = (v: number) => Math.round(((v - s.start) * canvas.height) / h);
    for (const t of tilesIn(c)) {
      if (t.yStart >= s.end || t.yEnd <= s.start) continue;
      signal.throwIfAborted();
      const bitmap = await createImageBitmap(
        await (await fetch(t.image, { signal })).blob(),
      );
      try {
        g.drawImage(
          bitmap,
          0,
          y(t.yStart),
          canvas.width,
          y(t.yEnd) - y(t.yStart),
        );
      } finally {
        bitmap.close();
      }
    }
    const jpeg = canvas.toDataURL("image/jpeg", 0.88);
    if (!jpeg.startsWith("data:image/jpeg;"))
      throw Error("长页复核图片压缩失败");
    return jpeg;
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export function mergeWindows(parts: Finding[][], d: Capture, a: Capture) {
  const out: Finding[] = [];
  const close = (p: Point, q: Point, c: Capture) =>
    Math.abs(p.x - q.x) * c.width < 30 && Math.abs(p.y - q.y) * c.height < 40;
  for (const rows of parts) {
    const previous = out.length;
    for (const f of rows) {
      if (
        out
          .slice(0, previous)
          .some(
            (x) =>
              x.title.replace(/\s/g, "") === f.title.replace(/\s/g, "") &&
              x.missing === f.missing &&
              close(x.left, f.left, d) &&
              close(x.right, f.right, a),
          )
      )
        continue;
      out.push(f);
    }
  }
  return out;
}
