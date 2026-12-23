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

function resolveSelectors(p: Reviewed[number], f: Finding): string[] {
  const out: string[] = [];
  const add = (sel?: string) => {
    const clean = sel?.trim();
    if (clean && !out.includes(clean)) out.push(clean);
  };
  const b = f.bounds?.actual;
  if (b && "selector" in b) add(b.selector);
  if (!out.length) {
    const x = f.right.x * p.actual.width;
    const y = f.right.y * p.actual.height;
    const matched = hit(p.actual, x, y);
    if (matched?.selector) add(matched.selector);
  }
  if (f.targets?.length) {
    for (const t of f.targets) {
      add(t.selector);
      if (out.length >= 3) break;
    }
  }
  return out;
}

function formatSection(
  p: Reviewed[number],
  ignored: ReadonlySet<string>,
  url?: string,
) {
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
          .map((v) => {
            const d = line(v.design);
            const a = line(v.actual);
            return `${line(v.label)} ${d} → ${a}（改为 ${d}）`;
          });
        const count = f.affectedRows?.length;
        const selectors = resolveSelectors(p, f);
        const loc = selectors.length
          ? `DOM \`${selectors.join("`, `")}\``
          : `坐标 (${Math.round(f.right.x * p.actual.width)}, ${Math.round(f.right.y * p.actual.height)})`;
        const advice = f.advice ? line(f.advice) : "";
        const head =
          "- " +
          line(f.title) +
          (count && !f.title.includes(count + " 行")
            ? "（影响 " + count + " 行）"
            : "") +
          " — " +
          (fields.length ? fields.join("；") : advice);
        const detail =
          `  - 定位：${loc}` +
          (advice && fields.length ? ` ｜ 建议：${advice}` : "");
        return head + "\n" + detail;
      });
    return rows.length
      ? ["### " + level + " · " + rows.length + " 项", ...rows, ""]
      : [];
  });
  if (!groups.length) return "";
  const meta: string[] = [];
  const pageUrl = url || p.actual.url;
  if (pageUrl) meta.push("- 实测页面：" + line(pageUrl));
  meta.push(
    `- 视口尺寸：设计 ${Math.round(p.design.width)}×${Math.round(p.design.height)} · 实测 ${Math.round(p.actual.width)}×${Math.round(p.actual.height)}` +
      (hiddenCount > 0 ? `（已过滤 ${hiddenCount} 条隐藏项）` : ""),
  );
  return ["## UI 走查 · " + line(p.name), ...meta, "", ...groups]
    .join("\n")
    .trim();
}

const aiHeader = [
  "# UI 走查修复指令（可直接粘贴给 Cursor / Codex / Claude Code）",
  "> 请严格按每条问题的 DOM 选择器与目标值修改样式或文案（`设计值 → 实测值（改为 目标值）`），不要改动未列出的业务逻辑与布局结构。",
  "",
].join("\n");

export function handoff(
  p: Reviewed[number],
  ignored: ReadonlySet<string>,
  url?: string,
) {
  const section = formatSection(p, ignored, url);
  return section ? aiHeader + "\n" + section : "";
}

export function handoffBatch(
  entries: readonly {
    reviewed: Reviewed[number];
    ignored: ReadonlySet<string>;
    url?: string;
  }[],
) {
  const sections = entries
    .map(({ reviewed, ignored, url }) => formatSection(reviewed, ignored, url))
    .filter(Boolean);
  return sections.length ? aiHeader + "\n" + sections.join("\n\n") : "";
}
