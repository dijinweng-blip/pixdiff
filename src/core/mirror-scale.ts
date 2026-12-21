import type { Capture } from "./evidence";

type Frame = Pick<ImageData, "width" | "height" | "data">;
export type ScaleChoice = "auto" | 1 | 2 | 3;
export type Calibration = { factor: number; basis: string };

// Screen sharing may resample the window. Use the captured pixels, never the viewer's DPR.
// Long dividers are independent of the control whose size is being checked.
export function dividers(frame: Frame, horizontal: boolean) {
  const { width, height, data } = frame;
  const length = horizontal ? height : width;
  const cross = horizontal ? width : height;
  const stride = horizontal ? width : 1;
  const result: number[] = [];
  let start = 0;
  for (let u = 2; u < length - 1; u++) {
    let votes = 0;
    for (let k = 1; k <= 48; k++) {
      const v = Math.floor((k * cross) / 49);
      const a = 4 * ((horizontal ? u * width + v : v * width + u) - 2 * stride),
        b = a + 12 * stride;
      if (
        Math.max(
          Math.abs(data[a] - data[b]),
          Math.abs(data[a + 1] - data[b + 1]),
          Math.abs(data[a + 2] - data[b + 2]),
        ) >= 4
      )
        votes++;
    }
    if (votes >= 35) {
      if (!start) start = u;
    } else if (start) {
      if (u - start <= 10) result.push(Math.round((start + u - 1) / 2));
      start = 0;
    }
  }
  return result;
}

// Samples must describe distinct controls, not multiple findings for the same button.
export function controlScale(samples: number[]): Calibration | undefined {
  const ratios = samples
    .filter((n) => Number.isFinite(n) && n >= 0.25 && n <= 8)
    .sort((a, b) => a - b);
  if (ratios.length < 2) return;
  const middle = Math.floor(ratios.length / 2);
  const median =
    (ratios[middle] + ratios[Math.floor((ratios.length - 1) / 2)]) / 2;
  const close = ratios.filter((x) => Math.abs(x / median - 1) <= 0.05);
  if (close.length < 2 || close.length / ratios.length < 0.66) return;
  const dpr = [1, 2, 3].find((x) => Math.abs(median / x - 1) <= 0.04);
  if (!dpr && close.length < 3) return;
  return {
    factor: dpr ?? median,
    basis:
      close.length +
      " 个独立控件高度倍率中位数 " +
      Number(median.toFixed(3)) +
      "×",
  };
}

export function mirrorScale(
  design: Capture,
  frame: Frame,
  heights: number[] = [],
  axes?: number[][],
): Calibration | undefined {
  const matches: Calibration[] = [];
  let conflict = false;
  for (const horizontal of [false, true]) {
    const length = horizontal ? design.height : design.width;
    const cross = horizontal ? design.width : design.height;
    const spans = design.boxes
      .filter(
        (b) =>
          !b.ignored &&
          b.background &&
          (horizontal ? b.width : b.height) >= cross * 0.8,
      )
      .map((b) => ({
        start: horizontal ? b.y : b.x,
        size: horizontal ? b.height : b.width,
      }))
      .filter((b) => b.size >= 24 && b.size <= length * 0.45);
    if (spans.length < 2) continue;
    const lines = axes?.[Number(horizontal)] ?? dividers(frame, horizontal);
    if (lines.length < 2) continue;
    // Nested copies of the same background are a single anchor.
    const starts = [
      ...new Set(
        spans.filter((b) => Math.abs(b.start) < 0.5).map((b) => b.size),
      ),
    ];
    if (starts.length > 1) continue;
    for (const size of starts) {
      for (const b of spans.filter((b) => Math.abs(b.start - size) < 0.5)) {
        const first = lines[0],
          second = lines[1] - first;
        const factor = lines[1] / (size + b.size);
        if (
          factor < 0.25 ||
          factor > 8 ||
          Math.abs(first / size - second / b.size) > factor * 0.015
        ) {
          conflict = true;
          continue;
        }
        matches.push({
          factor,
          basis:
            (horizontal ? "分区高度" : "分区宽度") +
            " " +
            size +
            " / " +
            b.size +
            " px 对应 " +
            first +
            " / " +
            second +
            " 像素",
        });
      }
    }
  }
  if (
    conflict ||
    matches.some((m) => Math.abs(m.factor / matches[0].factor - 1) > 0.015)
  )
    return;
  // Prefer independent layout evidence over the height of the control being checked.
  if (matches.length) return matches[0];

  // Only use screen fit for a full, proportionally scaled frame. Exclude dark
  // letterboxing from window sharing without changing the captured screenshot.
  const { width, height, data } = frame;
  function margin(horizontal: boolean, end: boolean) {
    const size = horizontal ? height : width;
    for (let i = 0; i < size * 0.2; i++) {
      const u = end ? size - 1 - i : i;
      for (let k = 1; k <= 24; k++) {
        const v = Math.floor(((horizontal ? width : height) * k) / 25);
        const j = 4 * (horizontal ? u * width + v : v * width + u);
        if (
          data[j + 3] > 16 &&
          Math.max(data[j], data[j + 1], data[j + 2]) > 10
        )
          return i;
      }
    }
    return NaN;
  }
  const w = width - margin(false, false) - margin(false, true),
    h = height - margin(true, false) - margin(true, true);
  const factor = w / design.width;
  if (
    factor >= 0.25 &&
    factor <= 8 &&
    Math.abs(h / design.height / factor - 1) <= 0.005
  )
    return {
      factor,
      basis: "有效画面 " + w + " × " + h + " 像素，按画板等比折算",
    };
  return controlScale(heights);
}
