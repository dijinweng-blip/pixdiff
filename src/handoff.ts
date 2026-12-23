import type { Finding } from "./core/visual";
import { verified } from "./core/visual";
import { differences } from "./core/closeup";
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
export function handoff(p: Reviewed[number], ignored: ReadonlySet<string>) {
  const groups = ["P0", "P1", "P2"].flatMap((level) => {
    const rows = p.issues
      .filter(
        (f) => verified(f) && f.priority === level && !ignored.has(itemKey(f)),
      )
      .map((f) => {
        const fields = differences(p.design, p.actual, f)
          .rows.filter((v) => v.changed)
          .map((v) => line(v.label + " " + v.design + " → " + v.actual));
        const count = f.affectedRows?.length;
        return (
          "- " +
          line(f.title) +
          (count && !f.title.includes(count + " 行")
            ? "（影响 " + count + " 行）"
            : "") +
          " — " +
          fields.join("，")
        );
      });
    return rows.length
      ? ["### " + level + " · " + rows.length + " 项", ...rows, ""]
      : [];
  });
  return groups.length
    ? ["## UI 走查 · " + line(p.name), "", ...groups].join("\n").trim()
    : "";
}

export function handoffBatch(
  entries: readonly {
    reviewed: Reviewed[number];
    ignored: ReadonlySet<string>;
  }[],
) {
  return entries
    .map(({ reviewed, ignored }) => handoff(reviewed, ignored))
    .filter(Boolean)
    .join("\n\n");
}
