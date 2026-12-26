import { changedLabels, paragraphs, type Anchor } from "./figma-copy";
import { insets, arrows, tokenRows, preview } from "./figma-decoration";
import { sameShadow } from "./core/shadow";
import {
  equivalent,
  type Box,
  type Capture,
  type Issue,
  type Pair,
} from "./core/evidence";
import { type Finding, labels, format } from "./core/visual";

const typography = [
  "fontSize",
  "fontWeight",
  "lineHeight",
  "letterSpacing",
  "color",
] as const;
const size = ["width", "height"] as const;
const paint = [
  "radius",
  "background",
  "borderWidth",
  "borderColor",
  "shadow",
] as const;
const center = (c: Capture, b: Box) => ({
  x: (b.x + b.width / 2) / c.width,
  y: (b.y + b.height / 2) / c.height,
});
function visible(c: Capture, b: Box) {
  return (
    !b.ignored &&
    !b.carousel &&
    b.y < c.height &&
    b.x < c.width &&
    b.y + b.height > 0 &&
    b.x + b.width > 0
  );
}
function byText(c: Capture) {
  const groups = new Map<string, Box[]>();
  for (const b of c.boxes) {
    if (
      b.kind !== "text" ||
      !b.text ||
      b.textOmitted ||
      !visible(c, b) ||
      !/[\p{L}\p{N}]/u.test(b.text)
    )
      continue;
    const group = groups.get(b.text) ?? [];
    group.push(b);
    groups.set(b.text, group);
  }
  return groups;
}

// For repeated labels require a single candidate in BOTH directions, in
// the same section, and a matched surrounding control. Never pair by order.
function* anchors(d: Capture, a: Capture) {
  const targets = byText(a);
  for (const [text, left] of byText(d)) {
    const right = targets.get(text);
    if (!right || Math.max(left.length, right.length) > 20) continue;
    // A missing/animated copy in a distant section must not disqualify
    // a stable pair here. Still require reciprocal uniqueness below.
    const repeated = left.length > 1 || right.length > 1;
    const near = (l: Box, r: Box) => {
      const p = center(d, l),
        q = center(a, r);
      return (
        [p.x, p.y, q.x, q.y].every((n) => n >= 0 && n <= 1) &&
        Math.abs(p.x - q.x) <= (repeated ? 0.12 : 0.3) &&
        Math.abs(p.y - q.y) <= (repeated ? 0.035 : 0.12)
      );
    };
    for (const label of left) {
      const candidates = right.filter((r) => near(label, r));
      if (candidates.length !== 1 || !candidates[0].selector) continue;
      const dom = candidates[0];
      if (left.filter((l) => near(l, dom)).length === 1)
        yield { label, dom, repeated };
    }
  }
}

function surrounds(b: Box, label: Box, design = false) {
  const x = label.x + label.width / 2,
    y = label.y + label.height / 2;
  // A one-line label can have an extra empty line in its Figma frame.
  // Match its first line only when the control is tightly centered on it.
  const line = Number(label.lineHeight);
  if (
    design &&
    line > 0 &&
    Math.abs(label.height - 2 * line) <= 1 &&
    !label.text?.includes("\n") &&
    Math.abs(b.height - line) < line * 0.15 &&
    Math.abs(x - b.x - b.width / 2) <= 2 &&
    Math.abs(label.y + line / 2 - b.y - b.height / 2) <= 2 &&
    label.width <= b.width + 1
  )
    return true;
  return (
    x >= b.x &&
    x <= b.x + b.width &&
    y >= b.y &&
    y <= b.y + b.height &&
    label.width <= b.width + 4 &&
    label.height <= b.height * 1.4
  );
}

const pill = (b: Box) =>
  typeof b.radius === "number" &&
  b.radius >= Math.min(b.width, b.height) / 2 - 0.1;
function compare(
  d: Box,
  a: Box,
  keys: readonly (
    | (typeof paint)[number]
    | (typeof typography)[number]
    | (typeof size)[number]
    | "text"
  )[],
) {
  const details: Issue[] = [];
  let checked = false;
  for (const property of keys) {
    const expected = d[property],
      value = a[property];
    if (
      expected == null ||
      value == null ||
      (property === "borderColor" && (!d.borderWidth || !a.borderWidth))
    )
      continue;
    checked = true;
    if (property === "radius" && pill(d) && pill(a)) continue;
    if (property === "shadow" && sameShadow(String(expected), String(value)))
      continue;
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
        property === "text"
          ? "文案按设计稿核对"
          : labels[property] + "调整为 " + format(String(expected), property),
    });
  }
  return { details, checked };
}

export function figmaReview({ design, actual }: Pair) {
  const findings: Finding[] = [];
  const coverage = {
    fonts: 0,
    total: design.boxes.filter((b) => b.kind === "text").length,
    text: 0,
    visuals: 0,
    figma: {
      radii: 0,
      available: design.boxes.filter(
        (b) => b.kind === "container" && b.radius != null,
      ).length,
    },
    warning: "Figma 仅核对可靠匹配的文字和控件样式，预览为缩略图",
  };
  function add(d: Box, a: Box, details: Issue[]) {
    if (!details.length) return;
    findings.push({
      id: "local:" + d.key,
      confidence: "verified",
      title: details.map((i) => labels[i.property]).join("、") + "不同",
      advice: "建议将" + details.map((i) => i.advice).join("，") + "。",
      left: center(design, d),
      right: center(actual, a),
      bounds: { design: d, actual: a },
      details,
    });
  }
  const surfaces = design.boxes.filter(
    (b) =>
      b.kind === "container" &&
      visible(design, b) &&
      (b.width < design.width * 0.95 || design.width <= 400) &&
      (b.height < design.height * 0.9 || design.height <= 160),
  );
  const nodes = new Map(
    actual.boxes
      .filter((b) => b.selector && visible(actual, b))
      .map((b) => [b.selector!, b]),
  );
  const matches = new Map<Box, Set<Box>>(),
    inverse = new Map<Box, Set<Box>>();
  const labelsByShape = new Map<Box, Box>();
  const pairs: Anchor[] = Array.from(anchors(design, actual));
  const words = design.boxes.filter(
    (b) => visible(design, b) && b.kind === "text" && b.text,
  );
  const domText = actual.boxes.filter(
    (b) => visible(actual, b) && b.kind === "text" && b.text,
  );
  const near = ({ label, dom }: Anchor) =>
    Math.abs(center(design, label).y - center(actual, dom).y) < 0.1 &&
    Math.abs(center(design, label).x - center(actual, dom).x) < 0.25;
  pairs.push(
    ...changedLabels(words, domText, pairs).filter(near),
    ...paragraphs(words, domText, pairs).filter(near),
  );
  for (const { label, dom } of pairs) {
    const parents: Box[] = [];
    for (let path = dom.selector!; path;) {
      const parent = nodes.get(path);
      if (
        parent &&
        (parent.background ||
          parent.radius ||
          parent.borderWidth ||
          parent.role === "按钮" ||
          parent.role === "链接" ||
          (parent.shadow && parent.shadow !== "none"))
      )
        parents.push(parent);
      const i = path.lastIndexOf(">");
      if (i < 0) break;
      path = path.slice(0, i);
    }
    for (const shape of surfaces) {
      if (!surrounds(shape, label, true)) continue;
      for (const parent of parents) {
        if (
          !surrounds(parent, dom) ||
          Math.max(parent.width / shape.width, shape.width / parent.width) >
            1.5 ||
          Math.max(parent.height / shape.height, shape.height / parent.height) >
            1.35
        )
          continue;
        if (!matches.has(shape)) matches.set(shape, new Set());
        if (!inverse.has(parent)) inverse.set(parent, new Set());
        matches.get(shape)!.add(parent);
        inverse.get(parent)!.add(shape);
        if (!labelsByShape.has(shape)) labelsByShape.set(shape, label);
      }
    }
  }
  // A card can contain many labels. Measure each surface once; skip overlapping
  // candidate layers or wrappers when their ownership is ambiguous.
  const mapped = new Map<Box, Box>();
  for (const [shape, targets] of matches) {
    const [target] = targets;
    if (targets.size !== 1 || inverse.get(target)?.size !== 1) continue;
    mapped.set(target, shape);
  }
  const free = surfaces.filter((b) => !matches.has(b));
  const available = Array.from(nodes.values()).filter((b) => !inverse.has(b));

  const controls = actual.boxes.filter(
    (b) =>
      b.role === "按钮" &&
      !inverse.has(b) &&
      visible(actual, { ...b, carousel: false }),
  );
  const decorations = [
    insets(mapped, free, available, words),
    arrows(free, words, controls),
    tokenRows(mapped, free, available),
  ].flatMap((group) => [...group]);
  for (const [target, shape] of decorations) {
    const p = center(design, shape),
      q = center(actual, target);
    if (
      decorations.some(([other, b]) => (target === other) !== (shape === b)) ||
      Math.abs(p.y - q.y) > 0.06 ||
      Math.abs(p.x - q.x) > 0.2
    )
      continue;
    mapped.set(target, shape);
  }
  function responsive(
    d: Box,
    a: Box,
    title: string,
    keys: readonly ("width" | "height")[],
  ) {
    const details = compare(d, a, keys).details.filter(
      (i) => Math.abs(Number(i.expected) - Number(i.actual)) >= 8,
    );
    if (!details.length) return;
    const advice = "两侧视口宽度不同，请核对响应式布局，无需直接套用固定尺寸。";
    findings.push({
      id: "responsive:" + d.key,
      confidence: "low_confidence",
      title,
      advice,
      left: center(design, d),
      right: center(actual, a),
      bounds: { design: d, actual: a },
      details: details.map((i) => ({ ...i, advice })),
    });
  }
  const ownText = new Map<Box, Issue[]>();
  for (const { label, dom, repeated, copy } of pairs) {
    if (repeated && !mapped.has(dom)) continue;
    if (copy && !label.members && !mapped.has(dom)) continue;
    const result = compare(
      label,
      dom,
      copy ? ["text", ...typography] : typography,
    );
    if (result.checked) coverage.text += label.members ?? 1;
    if (label.fontSize != null && dom.fontSize != null)
      coverage.fonts += label.members ?? 1;
    if (mapped.has(dom)) ownText.set(dom, result.details);
    else add(label, dom, result.details);
  }
  for (const [target, shape] of mapped) {
    const label = labelsByShape.get(shape);
    // Only compare dimensions of compact controls at the same viewport
    // width. A responsive card, a text frame or a column is not a fixed box.
    const sameWidth = Math.abs(design.width - actual.width) < 1;
    if (
      !sameWidth &&
      shape.width >= design.width * 0.65 &&
      shape.height >= 200
    ) {
      const image = preview(
        shape,
        target,
        design.boxes,
        Array.from(nodes.values()),
      );
      if (image) {
        responsive(shape, target, "展示区高度 · 跨宽度复核", ["height"]);
        responsive(image.d, image.a, "插图尺寸 · 跨宽度复核", size);
      }
    }
    const button = target.role === "按钮" || target.role === "链接";
    const measureSize =
      sameWidth &&
      button &&
      shape.height <= 96 &&
      shape.width <= design.width * 0.6;
    const result = compare(
      shape,
      target,
      measureSize ? [...paint, ...size] : paint,
    );
    if (result.checked) coverage.visuals++;
    if (shape.radius != null && target.radius != null) coverage.figma.radii++;
    // Only combine a label and its fill if they point to the same DOM
    // element. A child span may have a different selector or text style.
    add({ ...shape, text: label?.text }, target, [
      ...result.details,
      ...(ownText.get(target) ?? []),
    ]);
  }
  return { coverage, findings, mapped };
}
