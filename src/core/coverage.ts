import { message, translator, type Language } from "../i18n";
import type { Box, Capture } from "./evidence";

export type CoverageStatus = "pass" | "diff" | "unmatched" | "skipped";
export type CoverageItem = {
  status: CoverageStatus;
  zone: string;
  kind: "text" | "icon" | "image" | "container";
  label?: string;
  reason?: string;
  selector?: string;
  box: Pick<Box, "x" | "y" | "width" | "height">;
};
export type CoverageSummary = {
  pass: number;
  diff: number;
  unmatched: number;
  skipped: number;
};
export type Coverage = {
  fonts: number;
  total: number;
  text: number;
  visuals: number;
  visualTotal?: number;
  figma?: { radii: number; available: number };
  summary?: CoverageSummary;
  items?: CoverageItem[];
  warning?: string;
  notices?: import("./layout").Notice[];
};
export function coverageLabel(
  pages: {
    coverage?: Coverage;
    design?: Capture;
    actual?: Capture;
    method?: string;
  }[],
  lang: Language = "zh-CN",
) {
  const counts = pages.flatMap((p) => (p.coverage ? [p.coverage] : []));
  const hints: string[] = [];
  const old = (c?: Capture) =>
    !!c?.boxes.length && !c.boxes.some((b) => b.kind);
  if (pages.some((p) => p.method === "local" && old(p.design)))
    hints.push("旧画板缺少文字与图标信息，请点「换画板」重选原画板");
  if (pages.some((p) => p.method === "local" && old(p.actual)))
    hints.push("旧实测缺少文案与图标信息，请重新采集");
  const t = translator(lang);
  if (!counts.length) return hints.map(t).join(" · ");
  const sum = (k: "fonts" | "total" | "text" | "visuals") =>
    counts.reduce((n, c) => n + c[k], 0);
  const visualTotal = counts.reduce((n, c) => n + (c.visualTotal ?? 0), 0);
  const notes = [
    ...new Set(counts.flatMap((c) => (c.warning ? [c.warning] : []))),
  ];
  const checkedVisuals = sum("visuals");
  if (counts.every((c) => c.figma)) {
    const radii = counts.reduce((n, c) => n + c.figma!.radii, 0);
    const available = counts.reduce((n, c) => n + c.figma!.available, 0);
    const en = lang === "en";
    return [
      (en ? "Checked · Text " : "已核对 · 文字 ") +
        sum("text") +
        "/" +
        sum("total"),
      (en ? "Controls " : "控件 ") + checkedVisuals,
      ...(available
        ? [(en ? "Radius " : "圆角 ") + radii + "/" + available]
        : []),
      ...notes.map((n) => message(n, lang)),
    ].join(" · ");
  }
  if (lang === "en")
    return [
      "Checked",
      ...(sum("total") || sum("text")
        ? ["Fonts " + sum("fonts") + "/" + sum("total"), "Text " + sum("text")]
        : []),
      "Visuals " +
        (visualTotal > 0
          ? Math.min(checkedVisuals, visualTotal) + "/" + visualTotal
          : checkedVisuals),
      ...notes.map((n) => message(n, lang)),
      ...hints.map(t),
    ].join(" · ");
  return [
    "已核对",
    ...(sum("total") || sum("text")
      ? [
          "字号 " + sum("fonts") + "/" + sum("total"),
          "文案 " + sum("text") + " 项",
        ]
      : []),
    visualTotal > 0
      ? "图标/视觉 " + Math.min(checkedVisuals, visualTotal) + "/" + visualTotal
      : "图标/视觉 " + checkedVisuals + " 处",
    ...notes,
    ...hints,
  ].join(" · ");
}

export const reviewHint =
  "可用覆盖视图检查未核对盲区、洋葱皮叠图或 AI 深度复核。";
export function noticeLines(coverage?: Coverage, lang: Language = "zh-CN") {
  return (coverage?.notices ?? []).map((n) =>
    lang === "en"
      ? [
          n.confidence === "skipped_zone" ? "Skipped" : "Unchecked",
          message(n.zone, lang),
          message(n.reason, lang) +
            (n.confidence === "low_confidence" ? " (" + n.count + ")" : ""),
        ].join(" · ")
      : (n.confidence === "skipped_zone" ? "已跳过" : "未核对") +
        " · " +
        n.zone +
        " · " +
        n.reason +
        (n.confidence === "low_confidence" ? "（" + n.count + " 项）" : ""),
  );
}
