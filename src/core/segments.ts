// Logical CSS pixels. All three standalone bundles are checked for parity in segments.test.ts.
export type Segment = {
  index: number;
  total: number;
  yStart: number;
  yEnd: number;
};
export const SPLIT_THRESHOLD = 4000,
  SEGMENT_HEIGHT = 3000,
  MIN_TAIL = 600;
export function splitPage(height: number): Segment[] {
  if (!Number.isFinite(height) || height <= 0) throw Error("页面高度无效");
  const tail = height % SEGMENT_HEIGHT;
  const total =
    height <= SPLIT_THRESHOLD
      ? 1
      : Math.ceil(height / SEGMENT_HEIGHT) -
        (tail > 0 && tail < MIN_TAIL ? 1 : 0);
  return Array.from({ length: total }, (_, i) => ({
    index: i + 1,
    total,
    yStart: i * SEGMENT_HEIGHT,
    yEnd: i + 1 === total ? height : (i + 1) * SEGMENT_HEIGHT,
  }));
}
export function segmentName(name: string, part?: Segment) {
  return part && part.total > 1
    ? name + "（第 " + part.index + "/" + part.total + " 段）"
    : name;
}
