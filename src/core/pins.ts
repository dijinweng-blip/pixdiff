import type { Capture, Issue } from "./evidence";

// Keep the first marker at the measured point and spread other properties inward.
export function marker(
  c: Pick<Capture, "width" | "height">,
  list: Pick<Issue, "x" | "y">[],
  index: number,
) {
  const { x, y } = list[index];
  const slot = list
    .slice(0, index)
    .filter((p) => p.x === x && p.y === y).length;
  function position(percent: number, step: number) {
    const direction = percent > 50 ? -1 : 1;
    return `clamp(10px, calc(${percent}% + ${direction * step * 22}px), 100% - 10px)`;
  }
  return {
    left: position((x / c.width) * 100, slot % 3),
    top: position((y / c.height) * 100, Math.floor(slot / 3)),
  };
}

export function orderedIssues(issues: readonly Issue[]) {
  const order = [3, 1, 0, 2];
  return [...issues].sort(
    (a, b) => order.indexOf(a.status) - order.indexOf(b.status),
  );
}
