import { digest } from "./digest";
import type { Estimates } from "./closeup";
import type { Session } from "./session";

// Execution checkboxes and report scope are deliberately independent.
export function completed(pages: Session["pages"], estimates?: Estimates) {
  return pages
    .filter(
      (p) =>
        p.status === "done" &&
        p.matchStatus === "matched" &&
        p.design &&
        p.actual,
    )
    .map((p) => {
      const {
        findings,
        estimates: values,
        filtered,
        excluded,
        estimatedCount,
      } = digest(
        p.design!,
        p.actual!,
        p.issues.filter((f) => !f.state),
        estimates,
      );
      return {
        ...p,
        states: p.issues.filter((f) => f.state),
        design: p.design!,
        actual: p.actual!,
        issues: findings,
        values,
        filtered,
        excluded,
        estimatedCount,
      };
    });
}
export type Reviewed = ReturnType<typeof completed>;
export function scopeOf(done: Reviewed, id?: string) {
  const pages = id ? done.filter((p) => p.pageId === id) : done;
  const entries = pages
    .flatMap((page, n) =>
      page.issues.map((issue, i) => ({ page, issue, i, n })),
    )
    .sort(
      (a, b) =>
        a.issue.priority.localeCompare(b.issue.priority) ||
        Number(b.issue.numeric) - Number(a.issue.numeric),
    );
  const noise = pages.flatMap((p) =>
    [
      ...p.filtered.map((e) => e.title + " · " + e.reason + "　" + e.advice),
      ...p.excluded.map((e) => e.title + " · 已排除误报"),
    ].map((line) => p.name + " · " + line),
  );
  return { pages, entries, noise };
}
export const exportLabel = (n: number) =>
  n > 1 ? "导出报告 (" + n + " 页)" : "导出报告";
export type Focus = "preview" | "report" | "summary";
export const resultFocus = (session: Session): Focus =>
  session.pages.some(
    (p) =>
      p.status === "done" &&
      p.design &&
      p.actual &&
      p.matchStatus === "matched",
  )
    ? "summary"
    : "preview";
