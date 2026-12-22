import type { Box, Capture } from "./evidence";
import { midY } from "./text-pairs";
const painted = (b: Box) => !!b.background || !!b.borderWidth;
const aligned = (a: Box, b: Box) =>
  Math.abs(a.y - b.y) <= 2 &&
  Math.abs(a.height - b.height) <= 3 &&
  (Math.abs(a.x - b.x) <= 2 || Math.abs(a.x + a.width - b.x - b.width) <= 2);
export function paintIndex(c: Capture) {
  const byKey = new Map(c.boxes.map((b) => [b.key, b]));
  const children = new Map<string, Box[]>();
  for (const b of c.boxes)
    if (b.parent) {
      const list = children.get(b.parent) ?? [];
      list.push(b);
      children.set(b.parent, list);
    }
  function resolve(b: Box): Box {
    if (painted(b) || b.kind === "icon" || b.kind === "image") return b;
    const options: Box[] = [];
    let child = b;
    for (let level = 0; level < 5; level++) {
      const next = (children.get(child.key) ?? []).filter(
        (v) => !v.ignored && aligned(b, v) && Math.abs(v.width - b.width) <= 5,
      );
      if (next.length !== 1) break;
      child = next[0];
      if (painted(child)) {
        options.push(child);
        break;
      }
    }
    let parent = b.parent && byKey.get(b.parent);
    for (let level = 0; parent && level < 6; level++) {
      if (!parent.ignored && painted(parent) && aligned(b, parent)) {
        options.push(parent);
        break;
      }
      parent = parent.parent && byKey.get(parent.parent);
    }
    if (options.length !== 1) return b;
    const owner = options[0];
    // Do not assign a parent's full width or hit area to a transparent end cap.
    return {
      ...b,
      background: owner.background,
      radius: owner.radius,
      borderWidth: owner.borderWidth,
      borderColor: owner.borderColor,
    };
  }
  return resolve;
}
export function labelIn(b: Box, all: Box[]) {
  if (
    b.kind !== "container" ||
    b.height > 96 ||
    b.width > 420 ||
    (!painted(b) && !b.role && !b.radius)
  )
    return;
  const words = all.filter(
    (w) =>
      w.kind === "text" &&
      w.text &&
      !w.ignored &&
      w.x >= b.x - 1 &&
      w.x + w.width <= b.x + b.width + 1 &&
      Math.abs(midY(w) - midY(b)) < Math.max(4, b.height * 0.25),
  );
  return words.length === 1 ? words[0] : undefined;
}
export function withInsets(b: Box, word: Box) {
  const left = word.x - b.x,
    right = b.width - word.width - left;
  return {
    ...b,
    insetLeft: left,
    insetRight: right,
    align:
      Math.abs(left - right) < 3 ? "居中" : left < right ? "左对齐" : "右对齐",
  };
}
export const isControl = (b: Box) =>
  b.role === "按钮" || b.role === "选项卡" || b.role === "标签";
export const differentScript = (l: string, r: string) =>
  /\p{Script=Han}/u.test(l) !== /\p{Script=Han}/u.test(r);
