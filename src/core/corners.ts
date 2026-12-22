import type { Box } from "./evidence";
import { midX, midY, compact } from "./text-pairs";
import { labelIn, differentScript, isControl } from "./paint";
import type { Frame } from "./slots";

// Four corners in band-local CSS pixels. Never substitute a centred wrapper for
// a painted action. A translated action can establish shape, but not state.
function corner(b: Box, f: Frame) {
  const right = midX(b) > midX(f),
    bottom = midY(b) > midY(f);
  return {
    right,
    bottom,
    x: right ? f.x + f.width - b.x - b.width : b.x - f.x,
    y: bottom ? f.y + f.height - b.y - b.height : b.y - f.y,
  };
}
export function cornerPairs(D: Box[], A: Box[], d: Frame, a: Frame) {
  const actions = (list: Box[], frame: Frame) =>
    list.filter(
      (b) =>
        b !== frame &&
        !b.ignored &&
        b.width <= frame.width * 0.48 &&
        b.height <= frame.height &&
        (isControl(b) ||
          b.role === "输入框" ||
          !!(
            b.background &&
            (b.radius || b.borderWidth) &&
            b.height >= 20 &&
            b.width >= 30
          ) ||
          b.kind === "icon" ||
          b.kind === "image"),
    );
  const left = actions(D, d),
    right = actions(A, a);
  const pairs = new Map<Box, { target: Box; checkState: boolean }>();
  const visual = (b: Box) => b.kind === "icon" || b.kind === "image";
  const word = (b: Box, list: Box[]) =>
    compact(b.text ?? labelIn(b, list)?.text ?? "");
  const options = left.map((b) => {
    const c = corner(b, d),
      s = word(b, D);
    return {
      b,
      s,
      choices: right.filter((v) => {
        const r = corner(v, a);
        if (
          c.right !== r.right ||
          c.bottom !== r.bottom ||
          Math.abs(c.x - r.x) > 12 ||
          Math.abs(c.y - r.y) > 7 ||
          Math.abs(b.height - v.height) > 5
        )
          return false;
        if (b.role && v.role && b.role !== v.role) return false;
        if (visual(b) || visual(v))
          return (
            visual(b) &&
            visual(v) &&
            Math.abs(b.width - v.width) <= 3 &&
            Math.abs(b.height - v.height) <= 3 &&
            Math.abs(c.x - r.x) <= 6
          );
        const t = word(v, A);
        if (s && t)
          return (
            s === t ||
            (differentScript(s, t) &&
              Math.abs(b.width - v.width) <= 5 &&
              Math.abs(b.height - v.height) <= 2)
          );
        return (
          !!b.role && b.role === v.role && Math.abs(b.width - v.width) <= 8
        );
      }),
    };
  });
  for (const { b, s, choices } of options) {
    if (
      choices.length !== 1 ||
      options.some(
        (other) => other.b !== b && other.choices.includes(choices[0]),
      )
    )
      continue;
    const target = choices[0];
    pairs.set(b, {
      target,
      checkState: !visual(b) && !!s && s !== word(target, A),
    });
  }
  return pairs;
}
