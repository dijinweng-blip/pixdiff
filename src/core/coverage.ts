import type { Capture } from "./evidence";
export type Coverage = {
  fonts: number;
  total: number;
  text: number;
  visuals: number;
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
) {
  const counts = pages.flatMap((p) => (p.coverage ? [p.coverage] : []));
  const hints: string[] = [];
  const old = (c?: Capture) =>
    !!c?.boxes.length && !c.boxes.some((b) => b.kind);
  if (pages.some((p) => p.method === "local" && old(p.design)))
    hints.push("旧画板缺少文字与图标信息，请点「换画板」重选原画板");
  if (pages.some((p) => p.method === "local" && old(p.actual)))
    hints.push("旧实测缺少文案与图标信息，请重新采集");
  if (!counts.length) return hints.join(" · ");
  const sum = (k: "fonts" | "total" | "text" | "visuals") =>
    counts.reduce((n, c) => n + c[k], 0);
  const notes = [
    ...new Set(counts.flatMap((c) => (c.warning ? [c.warning] : []))),
  ];
  return [
    "已核对",
    ...(sum("total") || sum("text")
      ? [
          "字号 " + sum("fonts") + "/" + sum("total"),
          "文案 " + sum("text") + " 项",
        ]
      : []),
    "图标/视觉 " + sum("visuals") + " 处",
    ...notes,
    ...hints,
  ].join(" · ");
}

export const reviewHint = "可用洋葱皮叠图目视检查，或使用 AI 深度复核。";
export function noticeLines(coverage?: Coverage) {
  return (coverage?.notices ?? []).map(
    (n) =>
      (n.confidence === "skipped_zone" ? "已跳过" : "未核对") +
      " · " +
      n.zone +
      " · " +
      n.reason +
      (n.confidence === "low_confidence" ? "（" + n.count + " 项）" : ""),
  );
}
