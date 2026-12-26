import {
  equivalent,
  type Box,
  type Capture,
  type Issue,
  type Pair,
} from "./core/evidence";
import { type Finding, labels, format } from "./core/visual";

// Figma text frames can include extra whitespace and responsive DOM boxes can
// reflow. Match only unique visible copy; don't compare frame geometry as CSS.
function uniqueText(c: Capture) {
  const byText = new Map<string, Box | null>();
  for (const b of c.boxes) {
    if (
      !b.text ||
      b.ignored ||
      b.textOmitted ||
      b.kind !== "text" ||
      b.y >= c.height ||
      b.x >= c.width ||
      b.y + b.height <= 0 ||
      b.x + b.width <= 0
    )
      continue;
    byText.set(b.text, byText.has(b.text) ? null : b);
  }
  return byText;
}
export function figmaReview({ design, actual }: Pair) {
  const dom = uniqueText(actual),
    findings: Finding[] = [];
  const coverage = {
    fonts: 0,
    total: design.boxes.length,
    text: 0,
    visuals: 0,
    warning: "Figma 仅核对唯一同文图层的明确文字样式，预览为缩略图",
  };
  const center = (c: Capture, b: Box) => ({
    x: (b.x + b.width / 2) / c.width,
    y: (b.y + b.height / 2) / c.height,
  });
  for (const [text, d] of uniqueText(design)) {
    const a = dom.get(text);
    if (!d || !a || a.carousel || !a.selector || !/[\p{L}\p{N}]/u.test(text))
      continue;
    const left = center(design, d),
      right = center(actual, a);
    // Skip off-canvas labels and large section jumps on unrelated pages.
    if (
      [left.x, left.y, right.x, right.y].some((n) => n < 0 || n > 1) ||
      Math.abs(left.y - right.y) > 0.12 ||
      Math.abs(left.x - right.x) > 0.3
    )
      continue;
    const details: Issue[] = [];
    let checked = false;
    for (const property of [
      "fontSize",
      "lineHeight",
      "letterSpacing",
      "color",
    ] as const) {
      const expected = d[property],
        value = a[property];
      if (expected == null || value == null) continue;
      checked = true;
      if (property === "fontSize") coverage.fonts++;
      if (equivalent(property, expected, value)) continue;
      details.push({
        id: d.key + ":" + property,
        key: d.key,
        status: 3,
        property,
        expected: String(expected),
        actual: String(value),
        x: a.x,
        y: a.y,
        selector: a.selector,
        advice:
          labels[property] + "调整为 " + format(String(expected), property),
      });
    }
    if (checked) coverage.text++;
    if (details.length)
      findings.push({
        id: "local:" + d.key,
        confidence: "verified",
        title: details.map((i) => labels[i.property]).join("、") + "不同",
        advice: "建议将" + details.map((i) => i.advice).join("，") + "。",
        left,
        right,
        bounds: { design: d, actual: a },
        details,
      });
  }
  return { coverage, findings };
}
