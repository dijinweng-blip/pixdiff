import type { Language } from "./i18n";
import { displayRow, displayFinding } from "./presentation";
import type { Box, Capture } from "./core/evidence";
import type { Finding } from "./core/visual";
import { verified } from "./core/visual";
import { differences } from "./core/closeup";
import { hit } from "./core/evidence";
import type { Reviewed } from "./core/scope";

export function itemKey(f: Finding) {
  return JSON.stringify([
    f.id,
    f.title,
    f.left.x,
    f.left.y,
    f.right.x,
    f.right.y,
  ]);
}
const line = (s: string) => s.replace(/\s+/g, " ").trim();

export function location(
  actual: Capture,
  f: Finding,
  lang: Language,
  markdown = false,
) {
  const locations: string[] = [];
  const seen = new Set<string>();
  const add = (box?: Box) => {
    const selector = (box?.semantic || box?.selector)?.trim();
    if (!selector || seen.has(selector)) return;
    seen.add(selector);
    const source = box?.component
      ? (lang === "en" ? "Component " : "组件 ") +
        box.component +
        (lang === "en" ? " | " : " ｜ ")
      : "";
    const code = markdown
      ? "`" + selector.replace(/[\r\n]/g, " ").replaceAll("`", "\\60 ") + "`"
      : selector;
    locations.push(source + "DOM " + code);
  };
  add(f.bounds?.actual);
  const x = f.right.x * actual.width,
    y = f.right.y * actual.height;
  // Pixel cells do not identify a DOM node, even if one happens to be at the center.
  if (!locations.length && !f.id.startsWith("@cell")) add(hit(actual, x, y));
  for (const box of f.targets ?? []) {
    if (locations.length >= 3) break;
    add(box);
  }
  return (
    locations.join(", ") ||
    (lang === "en" ? "Coordinates" : "坐标") +
      " (" +
      Math.round(x) +
      ", " +
      Math.round(y) +
      ")"
  );
}

function formatSection(
  p: Reviewed[number],
  ignored: ReadonlySet<string>,
  url: string | undefined,
  lang: Language,
) {
  const en = lang === "en";
  let hiddenCount = 0;
  const groups = ["P0", "P1", "P2"].flatMap((level) => {
    const rows = p.issues
      .filter((f) => {
        if (!verified(f) || f.priority !== level) return false;
        if (ignored.has(itemKey(f))) {
          hiddenCount++;
          return false;
        }
        return true;
      })
      .map((f) => {
        const fields = differences(p.design, p.actual, f)
          .rows.filter((v) => v.changed)
          .map((row) => {
            const v = displayRow(row, lang);
            // Brackets shown by textDiff are review highlights, not replacement copy.
            const copy =
              row.label === "文案"
                ? f.details.find((i) => i.property === "text" && i.status === 3)
                : undefined;
            const d = line(copy?.expected ?? v.design);
            const a = line(copy?.actual ?? v.actual);
            return en
              ? `${line(v.label)} ${d} → ${a} (set to ${d})`
              : `${line(v.label)} ${d} → ${a}（改为 ${d}）`;
          });
        const count = f.affectedRows?.length;
        const loc = location(p.actual, f, lang, true);
        const description = displayFinding(f, lang);
        const advice = line(description.advice);
        const head =
          "- " +
          line(description.title) +
          (count && (en || !f.title.includes(count + " 行"))
            ? en
              ? " (" + count + " rows)"
              : "（影响 " + count + " 行）"
            : "") +
          " — " +
          (fields.length ? fields.join(en ? "; " : "；") : advice);
        const detail =
          (en ? `  - Location: ${loc}` : `  - 定位：${loc}`) +
          (advice && fields.length
            ? en
              ? ` | Suggestion: ${advice}`
              : ` ｜ 建议：${advice}`
            : "");
        return head + "\n" + detail;
      });
    return rows.length
      ? [
          "### " +
            level +
            " · " +
            rows.length +
            (en ? (rows.length === 1 ? " issue" : " issues") : " 项"),
          ...rows,
          "",
        ]
      : [];
  });
  if (!groups.length) return "";
  const meta: string[] = [];
  if (
    "sourceKind" in p.design &&
    p.design.sourceKind === "figma" &&
    Math.abs(p.design.width - p.actual.width) >= 1
  )
    meta.push(
      en
        ? "- Different viewport widths. Check responsive rules before changing styles."
        : "- 设计与实测宽度不同，请先确认响应式规则，再修改样式。",
    );
  const pageUrl = url || p.actual.url;
  if (pageUrl) meta.push((en ? "- Page: " : "- 实测页面：") + line(pageUrl));
  if (en)
    meta.push(
      `- Viewport: Design ${Math.round(p.design.width)}×${Math.round(p.design.height)} · Actual ${Math.round(p.actual.width)}×${Math.round(p.actual.height)}` +
        (hiddenCount ? ` (${hiddenCount} hidden)` : ""),
    );
  else
    meta.push(
      `- 视口尺寸：设计 ${Math.round(p.design.width)}×${Math.round(p.design.height)} · 实测 ${Math.round(p.actual.width)}×${Math.round(p.actual.height)}` +
        (hiddenCount > 0 ? `（已过滤 ${hiddenCount} 条隐藏项）` : ""),
    );
  return [
    (en ? "## UI check · " : "## UI 走查 · ") + line(p.name),
    ...meta,
    "",
    ...groups,
  ]
    .join("\n")
    .trim();
}

const aiHeader = (lang: Language) =>
  lang === "en"
    ? [
        "# UI fix instructions (Cursor / Codex / Claude Code)",
        "> Use the component locations, DOM selectors and target values below. Design → Actual (set to Design). Change only the listed styles or copy. Preserve unrelated layout and business logic.",
        "",
      ].join("\n")
    : [
        "# UI 走查修复指令（可直接粘贴给 Cursor / Codex / Claude Code）",
        "> 请严格按每条问题的 DOM 选择器与目标值修改样式或文案（`设计值 → 实测值（改为 目标值）`），不要改动未列出的业务逻辑与布局结构。",
        "",
      ].join("\n");

export function handoff(
  p: Reviewed[number],
  ignored: ReadonlySet<string>,
  url?: string,
  lang: Language = "zh-CN",
) {
  const section = formatSection(p, ignored, url, lang);
  return section ? aiHeader(lang) + "\n" + section : "";
}

export function handoffBatch(
  entries: readonly {
    reviewed: Reviewed[number];
    ignored: ReadonlySet<string>;
    url?: string;
  }[],
  lang: Language = "zh-CN",
) {
  const sections = entries
    .map(({ reviewed, ignored, url }) =>
      formatSection(reviewed, ignored, url, lang),
    )
    .filter(Boolean);
  return sections.length ? aiHeader(lang) + "\n" + sections.join("\n\n") : "";
}
