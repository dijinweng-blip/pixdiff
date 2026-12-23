import type { Decision, Notice, ZonePlan } from "./layout";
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
  const decisions = new Map<string, Decision>(),
    notices: Notice[] = [];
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
  const checks: import("./landmarks").StructureCheck[] = [];
  const zones: ZonePlan[] = [];
  const { issues, design: prepared } = inspect(
    page,
    visible(design),
    visible(actual),
    [],
    matched,
    decisions,
    notices,
    checks,
    zones,
  );
  if (!allowRegions && !notices.length && !issues.some((i) => i.status >= 2))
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
  const structural = checks.map(
    ({ design: b, actual: v, title, advice, metric }): Finding => ({
      id: "structure:" + b.key,
      confidence: metric ? "verified" : "low_confidence",
      title,
      advice,
      bounds: { design: b, actual: v },
      left: center(design, b),
      right: center(actual, v),
      details: metric
        ? [
            {
              id: "spacing:" + b.key,
              key: b.key,
              property: metric.property,
              expected: String(metric.expected),
              actual: String(metric.actual),
              x: v.x,
              y: v.y,
              status: 3,
              advice,
            },
          ]
        : [],
    }),
  );
  const coverage: import("./coverage").Coverage = {
    total: design.boxes.filter(
      (b) => b.kind === "text" || (b.fontSize != null && !!b.text),
    ).length,
    fonts: 0,
    text: 0,
    visuals: 0,
    ...(notices.length ? { notices } : {}),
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
      if (decisions.get(box.key)?.textChecked) coverage.text++;
    }
    if (!details) continue;
    details.sort(
      (a, b) => Number(b.property === "text") - Number(a.property === "text"),
    );
    const name =
      box.fontSize != null ? "文字" : box.background ? "色块" : "控件";
    const decisionZone = decisions.get(box.key)?.zone;
    const uncertain =
      decisions.get(box.key)?.checkState &&
      details.some((i) =>
        ["background", "color", "borderColor"].includes(i.property),
      );
    result.push({
      id:
        decisionZone?.endsWith("底部栏") || decisionZone?.endsWith("页头")
          ? "shell:" + box.key
          : "local:" + box.key,
      confidence: uncertain ? "low_confidence" : "verified",
      title:
        (decisionZone?.endsWith("底部栏") || decisionZone?.endsWith("页头")
          ? decisionZone + (box.text ? "「" + box.text.slice(0, 16) + "」" : "")
          : name + " " + (index + 1)) +
        " · " +
        details.map((i) => labels[i.property]).join("、"),
      advice: uncertain
        ? "请先确认两侧的控件是否处于相同的可用状态。"
        : "建议将" +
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
  return {
    findings: aggregateSlots(result, decisions).concat(structural),
    matched,
    coverage,
    prepared,
    decisions,
    zones,
  };
}

// Group each style delta independently. Only combine properties if exactly
// the same rows are affected. Keep the first real pair for both screenshots.
function aggregateSlots(items: Finding[], decisions: Map<string, Decision>) {
  if (!items.some((item) => decisions.get(item.bounds!.design.key)?.slot))
    return items;
  const singles: Finding[] = [];
  const byDelta = new Map<
    string,
    {
      group: string;
      label: string;
      sample: Finding;
      detail: Issue;
      rows: number[];
      targets: Box[];
    }
  >();
  for (const item of items.sort((a, b) => a.left.y - b.left.y)) {
    const slot = decisions.get(item.bounds!.design.key)?.slot;
    if (!slot) {
      singles.push(item);
      continue;
    }
    for (const detail of item.details) {
      const key = JSON.stringify([
        slot.group,
        detail.property,
        detail.expected,
        detail.actual,
      ]);
      let entry = byDelta.get(key);
      if (!entry) {
        entry = {
          group: slot.group,
          label: slot.label,
          sample: item,
          detail,
          rows: [],
          targets: [],
        };
        byDelta.set(key, entry);
      }
      entry.rows.push(slot.row);
      entry.targets.push(item.bounds!.actual);
    }
  }
  const combined = new Map<string, Finding>();
  for (const {
    group,
    label,
    sample,
    detail,
    rows,
    targets,
  } of byDelta.values()) {
    const key = JSON.stringify([group, rows]);
    const f = combined.get(key) ?? {
      ...sample,
      id: "slot:" + key,
      title: label,
      affectedRows: rows,
      targets,
      details: [],
      advice: "",
    };
    f.details.push(detail);
    combined.set(key, f);
  }
  for (const f of combined.values()) {
    const rows = f.affectedRows!;
    f.title =
      "列表" +
      f.title +
      " · " +
      rows.length +
      " 行 · " +
      f.details.map((i) => labels[i.property]).join("、");
    f.advice = "示例定位到第 " + rows[0] + " 行。请检查同一槽位的公共样式。";
  }
  return singles.concat([...combined.values()]);
}
