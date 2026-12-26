import { translator, type Language } from "./i18n";
import { labels, type Finding, findingAdvice } from "./core/visual";
import type { differences } from "./core/closeup";
type Row = ReturnType<typeof differences>["rows"][number];

export function displayRow(row: Row, lang: Language) {
  if (lang !== "en") return row;
  const t = translator(lang);
  function value(text: string) {
    if (row.label === "文案") return text;
    return t(text)
      .replace(/^(\d+) 个$/, "$1")
      .replace(/^实测(.+)$/, (_, diff) => t(diff));
  }
  return {
    ...row,
    label: t(row.label),
    design: value(row.design),
    actual: value(row.actual),
    delta: t(row.delta),
  };
}

// Build English descriptions from the original measurements. Keep the
// audit's canonical title intact for grouping, ranking and hidden-item keys.
export function displayFinding(f: Finding, lang: Language) {
  if (lang !== "en") return { title: f.title, advice: findingAdvice(f) };
  const t = translator(lang);
  if (f.id?.startsWith("responsive:"))
    return {
      title:
        f.bounds?.design.kind === "image"
          ? "Illustration size · Check responsive layout"
          : "Section height · Check responsive layout",
      advice:
        "Viewport widths differ. Check responsive rules before setting fixed dimensions.",
    };
  const box = f.bounds?.actual;
  const text = box?.text || f.bounds?.design.text;
  const target = text
    ? "“" + text.slice(0, 30) + (text.length > 30 ? "…" : "") + "”"
    : t(box?.role || f.bounds?.design.role || "");
  const changed = f.details.filter((x) => x.status === 3);
  const fields = changed.map((d) => t(labels[d.property] ?? d.property));
  const visual = ["轮廓和颜色不同", "轮廓不同", "颜色不同", "画面不同"].find(
    (k) => f.title.includes(k),
  );
  const icons = f.title.match(/(顶部|底部)工具栏 · (\d+) 个图标 → (\d+) 个/);
  const label = icons
    ? (icons[1] === "顶部" ? "Top" : "Bottom") +
      " toolbar · Icons " +
      icons[2] +
      " → " +
      icons[3]
    : f.state
      ? "Carousel state"
      : fields.length
        ? fields.join(", ")
        : visual
          ? t(visual)
          : "Visual difference";
  const position = box ? "y=" + Math.round(box.y) + "px" : "";
  const title = !/[\p{Script=Han}]/u.test(f.title)
    ? f.title
    : [position, target, label].filter(Boolean).join(" · ");
  const advice = icons
    ? "Check page state and permissions before changing the toolbar."
    : f.missing
      ? "No matching element on the " +
        (f.missing === "actual" ? "actual" : "design") +
        " side. Verify manually."
      : !/\p{Script=Han}/u.test(f.advice)
        ? f.advice
        : f.state
          ? "Compare the same carousel slide or tab."
          : f.affectedRows?.length
            ? "Check the shared styles for rows " +
              f.affectedRows.join(", ") +
              "."
            : f.confidence === "low_confidence"
              ? "Check the control state and compare both views manually."
              : changed.length
                ? "Match the design values for " + fields.join(", ") + "."
                : "Compare the highlighted areas in both images.";
  return { title, advice };
}
