import {
  inspect,
  overlapHeight,
  type Box,
  type Capture,
  type Issue,
  type Pair,
} from "./evidence";
import { labels, format, type Finding } from "./visual";
import type { PagePair } from "./session";

export const canMeasure = (p: PagePair) =>
  !!(
    p.design?.boxes.length &&
    p.actual?.boxes.length &&
    !["mirror", "image"].includes(p.actual.source)
  );
export const defaultMethod = (pages: PagePair[]) =>
  pages.length && pages.every(canMeasure) ? "local" : "ai";

export function precise(pair: Pair): Finding[] {
  return measureLocal(pair).findings;
}
export function measureLocal(
  { page, design, actual }: Pair,
  allowRegions = false,
) {
  const matched = new Map<string, Box>();
  const bottom = overlapHeight(design, actual);
  const visible = (c: Capture) => ({
    ...c,
    boxes: c.boxes.filter(
      (b) =>
        b.x < c.width &&
        b.x + b.width > 0 &&
        b.y < Math.min(c.height, bottom) &&
        b.y + b.height > 0,
    ),
  });
  const { issues, design: prepared } = inspect(
    page,
    visible(design),
    visible(actual),
    [],
    matched,
  );
  if (!allowRegions && !issues.some((i) => i.status >= 2))
    throw Error("未找到可靠的图层与 DOM 配对，请使用 AI 视觉深度复核");
  const groups = new Map<string, Issue[]>();
  for (const i of issues) {
    if (i.status !== 3) continue;
    const list = groups.get(i.key) ?? [];
    list.push(i);
    groups.set(i.key, list);
  }
  const center = (c: Capture, b: Box) => ({
    x: (Math.max(0, b.x) + Math.min(b.x + b.width, c.width)) / (2 * c.width),
    y:
      (Math.max(0, b.y) + Math.min(b.y + b.height, c.height, bottom)) /
      (2 * c.height),
  });
  const result: Finding[] = [];
  const coverage: import("./coverage").Coverage = {
    total: design.boxes.filter(
      (b) => b.kind === "text" || (b.fontSize != null && !!b.text),
    ).length,
    fonts: 0,
    text: 0,
    visuals: 0,
  };
  const skipped = [...design.boxes, ...actual.boxes].filter(
    (b) => b.textOmitted,
  ).length;
  if (skipped)
    coverage.warning =
      skipped + " 处文案超过 2048 字符，已跳过文字内容，仍核对样式";
  for (const [index, box] of prepared.boxes.entries()) {
    const details = groups.get(box.key);
    const dom = matched.get(box.key);
    if (!dom) continue;
    if (box.kind === "text" || box.text) {
      if (box.fontSize != null && dom.fontSize != null)
        coverage.fonts += box.members ?? 1;
      if (box.text && dom.text) coverage.text++;
    }
    if (!details) continue;
    details.sort(
      (a, b) => Number(b.property === "text") - Number(a.property === "text"),
    );
    const name =
      box.fontSize != null ? "文字" : box.background ? "色块" : "控件";
    result.push({
      id: "local:" + box.key,
      title:
        name +
        " " +
        (index + 1) +
        " · " +
        details.map((i) => labels[i.property]).join("、"),
      advice:
        "建议将" +
        details
          .map(
            (i) =>
              labels[i.property] + "调整为 " + format(i.expected, i.property),
          )
          .join("，") +
        "。",
      left: center(design, box),
      right: center(actual, dom),
      bounds: { design: box, actual: dom },
      details,
    });
  }
  return { findings: result, matched, coverage, prepared };
}
