import { remaining } from "./tiles";
import { auditLocal } from "./local-audit";
import { canMeasure } from "./precise";
import type { PluginContext } from "../model";
import type { Capture, Pair } from "./evidence";
import { compare, visual, type Finding } from "./visual";

export type Board = {
  segment?: import("./segments").Segment;
  document: string;
  board: string;
  name: string;
  documentName: string;
  pageId: string;
  pageName: string;
  width: number;
  height: number;
};
export type PagePair = {
  coverage?: import("./coverage").Coverage;
  retiredGroups?: string[];
  baseline?: { issues: Finding[]; version: string };
  pageId: string;
  name: string;
  enabled: boolean;
  matchStatus: "matched" | "unmatched" | "manual_state";
  pendingBoard?: Board;
  design?: Capture & { board?: Board };
  actual?: Capture & {
    source: "web" | "extension" | "mirror" | "image" | "canvas" | "patrol";

    url?: string;
    viewMode?: "design" | "wide";
    clickPath?: string[];
    omitted?: boolean;
    startupShell?: boolean;
    truncated?: boolean;
  };
  issues: Finding[];
  status: "pending" | "running" | "done" | "failed";
  method?: "local" | "ai";
  model?: string;
  changes?: string[];
  error?: string;
};
export type Session = {
  joinedHistory?: boolean;
  pages: PagePair[];
  activeId?: string;
};
export function page(name = "未命名页面"): PagePair {
  return {
    pageId: crypto.randomUUID(),
    name,
    enabled: true,
    matchStatus: "unmatched",
    issues: [],
    status: "pending",
  };
}
export function isStartup(actual: PagePair["actual"]) {
  if (!actual) return false;
  if (actual.startupShell || actual.truncated) return true;
  // A sparse footer is not a failed SPA bootstrap.
  if (actual.source === "extension" && (actual.segment || actual.tiles))
    return false;
  if (actual.source === "web") return actual.boxes.length <= 10;
  return (
    (actual.source === "patrol" || actual.source === "extension") &&
    actual.boxes.length <= 10
  );
}

export function withInputs(
  item: PagePair,
  patch: Partial<Pick<PagePair, "design" | "actual" | "name">>,
): PagePair {
  const next = { ...item, ...patch };
  if (patch.actual && patch.actual !== item.actual) {
    if (isStartup(patch.actual)) {
      next.enabled = false;
      if (!patch.actual.startupShell)
        next.actual = { ...patch.actual, startupShell: true };
    } else if (isStartup(item.actual)) next.enabled = true;
  }
  return {
    ...next,
    pendingBoard: patch.design ? undefined : item.pendingBoard,
    issues: [],
    status: "pending",
    method: undefined,
    coverage: undefined,
    model: undefined,
    changes: undefined,
    error: undefined,
    matchStatus: next.design && next.actual ? "matched" : "unmatched",
  };
}
export function asPair(r: PagePair): Pair {
  if (remaining(r.actual)) throw Error("长页尚未收齐");
  if (!r.design || !r.actual) throw Error("请先选择两侧画面");
  return { page: r.name, design: r.design, actual: r.actual, issues: [] };
}

// Explicit per-page execution. No queue, automatic retries or UI dependencies.
export async function runPage(
  item: PagePair,
  models: PluginContext["models"],
  model: string,
  signal: AbortSignal,
  previous?: PagePair,
  progress?: (page: PagePair) => void,
  method: "local" | "ai" = "ai",
): Promise<PagePair> {
  if (
    !item.enabled ||
    item.matchStatus !== "matched" ||
    item.status === "running"
  )
    return item;
  const running = {
    ...item,
    status: "running" as const,
    method,
    model: method === "local" ? undefined : model,
    issues: [],
    changes: undefined,
    error: undefined,
  };
  progress?.(running);
  try {
    signal.throwIfAborted();
    const pair = asPair(item);
    if (method === "local" && !canMeasure(item))
      throw Error("当前页面缺少图层或 DOM，请改用 AI 视觉深度复核");
    const local =
      method === "local" ? await auditLocal(pair, signal) : undefined;
    const found = local
      ? local.findings
      : await visual(pair, models, model, signal);
    const issues =
      item.method === "local" && item.status === "done" && method === "ai"
        ? [...item.issues, ...found]
        : found;
    const changes = item.baseline
      ? compare(
          {
            ...pair,
            actual: { ...pair.actual, version: item.baseline.version },
          },
          item.baseline.issues,
          pair,
          issues,
        )
      : previous?.status === "done" && previous.pageId === item.pageId
        ? compare(asPair(previous), previous.issues, pair, issues)
        : undefined;
    return {
      ...running,
      status: "done",
      issues,
      coverage: local?.coverage ?? item.coverage,
      changes,
      baseline: undefined,
    };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    if (item.status === "done") {
      const action =
        item.method === "local" && method === "ai" ? "AI 复核" : "重新走查";
      return { ...item, error: action + "失败，已保留原报告 · " + error };
    }
    return { ...running, status: "failed", error };
  }
}
