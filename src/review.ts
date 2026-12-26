import type { Box, Capture, Pair } from "./core/evidence";
import { sample, appearance, thumbnailAppearance } from "./core/pixels";
import { auditLocal, NoMatchError } from "./core/local-audit";
import { visual, type Finding } from "./core/visual";
import { client, type Config } from "./model";
import { asPair, page, type PagePair } from "./core/session";
import { figmaReview } from "./figma-review";
import type { Design } from "./source";
export type RecordQA = PagePair & {
  design: Design;
  region?: import("./core/closeup").Rect;
  date: number;
  url: string;
  actual: Capture & { source: "extension" };
};
export async function examine(
  design: Design,
  actual: Capture,
  url: string,
  signal: AbortSignal,
  config?: Config,
) {
  const record: RecordQA = {
    ...page(design.name),
    date: Date.now(),
    url,
    design,
    actual: { ...actual, source: "extension" },
    status: "done",
    matchStatus: "matched",
    method: config ? "ai" : "local",
    model: config?.model,
  };
  const pair = asPair(record);
  const structured = Boolean(design.board || design.sourceKind === "web");
  const figma =
    design.sourceKind === "figma" && design.boxes.length
      ? figmaReview(pair)
      : undefined;
  const local = figma && (figma.coverage.text || figma.coverage.visuals)
    ? figma
    : structured
      ? await auditLocal(pair, signal).catch((error) => {
          if (!(error instanceof NoMatchError)) throw error;
          if (!config) throw error;
          return {
            findings: [],
            coverage: {
              total: design.boxes.filter((b) => b.kind === "text").length,
              fonts: 0,
              text: 0,
              visuals: 0,
              warning: "图层与 DOM 未可靠匹配，仅展示视觉复核结果",
            },
          };
        })
      : await imageReview(pair, signal, design.sourceKind === "figma");
  if (design.sourceKind === "figma" && local !== figma)
    local.coverage.warning =
      "未匹配到可核实的 Figma 样式，仅对比重叠区域的像素";
  record.issues = local.findings;
  record.coverage = local.coverage;
  if (config)
    record.issues.push(
      ...(await visual(pair, client(config), config.model, signal)).map(
        (f) => ({ ...f, confidence: "low_confidence" as const, details: [] }),
      ),
    );
  return record;
}
// Raw design images have no typography metadata. Compare matched regions at page width.
async function imageReview(
  { design: d, actual: a }: Pair,
  signal: AbortSignal,
  thumbnail: boolean,
) {
  const k = d.width / a.width,
    boxes: Box[] = [],
    refs: Box[] = [];
  const cols = 6,
    size = a.width / cols,
    h = Math.min(a.height, d.height / k);
  for (let y = 0; y < h; y += size)
    for (let i = 0; i < cols; i++) {
      const b = {
        key: "@cell" + boxes.length,
        x: i * size,
        y,
        width: size,
        height: Math.min(size, h - y),
      };
      boxes.push(b);
      refs.push({
        ...b,
        x: b.x * k,
        y: y * k,
        width: size * k,
        height: b.height * k,
      });
    }
  const [l, r] = await Promise.all([
    sample(d, refs, signal),
    sample(a, boxes, signal),
  ]);
  const findings: Finding[] = [];
  let last = -1;
  for (let i = 0; i < boxes.length; i++) {
    const diff = thumbnail
      ? thumbnailAppearance(l[i], r[i])
      : appearance(l[i], r[i]);
    if (!diff) continue;
    const b = boxes[i],
      ref = refs[i];
    const prev = findings.at(-1);
    if (i % cols && i === last + 1 && prev?.bounds) {
      prev.bounds.actual.width += size;
      prev.bounds.design.width += size * k;
      prev.left.x = prev.right.x =
        (prev.bounds.actual.x + prev.bounds.actual.width / 2) / a.width;
    } else {
      const x = (b.x + b.width / 2) / a.width,
        mid = b.y + b.height / 2;
      findings.push({
        id: b.key,
        title: "距顶部 " + Math.round(b.y) + " px · " + diff,
        advice: "图片按网页宽度等比对齐，请查看标记区域的画面差异。",
        bounds: { design: ref, actual: b },
        left: { x, y: (mid * k) / d.height },
        right: { x, y: mid / a.height },
        pixels: true,
        details: [],
      });
    }
    last = i;
  }
  return {
    findings,
    coverage: {
      fonts: 0,
      total: 0,
      text: 0,
      visuals: boxes.length,
      warning: "图片按宽度对齐，仅核对重叠区域的像素",
    },
  };
}
