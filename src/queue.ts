import type { Capture } from "./core/evidence";
import type { Board } from "./core/session";
import type { RecordQA } from "./review";
import type { Design } from "./source";

export type QueueItem = {
  id: string;
  name: string;
  kind: "sketch" | "image" | "web";
  board?: Board;
  design?: Design;
  record?: RecordQA;
  ignored: string[];
};

export function boardKey(b: Pick<Board, "document" | "board">) {
  return b.document + "::" + b.board;
}

export function pageSelectionState(
  pageBoards: readonly Board[],
  selectedKeys: ReadonlySet<string>,
): { state: "all" | "partial" | "none"; selected: number; total: number } {
  const total = pageBoards.length;
  let selected = 0;
  for (const b of pageBoards) {
    if (selectedKeys.has(boardKey(b))) selected++;
  }
  const state =
    total === 0 || selected === 0
      ? "none"
      : selected === total
        ? "all"
        : "partial";
  return { state, selected, total };
}

export function enqueueBoards(
  queue: readonly QueueItem[],
  boards: readonly Board[],
): { queue: QueueItem[]; activeId?: string } {
  const next = [...queue];
  let firstAdded: string | undefined;
  const existingByKey = new Map<string, string>();
  for (const item of next) {
    if (item.board) existingByKey.set(boardKey(item.board), item.id);
  }
  for (const b of boards) {
    const k = boardKey(b);
    const existing = existingByKey.get(k);
    if (existing) {
      firstAdded ??= existing;
      continue;
    }
    const id = "sketch:" + k;
    next.push({
      id,
      name: b.name,
      kind: "sketch",
      board: b,
      ignored: [],
    });
    existingByKey.set(k, id);
    firstAdded ??= id;
  }
  return { queue: next, activeId: firstAdded ?? next[0]?.id };
}

export function enqueueDesign(
  queue: readonly QueueItem[],
  design: Design,
  record?: RecordQA,
  id?: string,
): { queue: QueueItem[]; activeId: string } {
  const kind: QueueItem["kind"] =
    design.sourceKind === "web"
      ? "web"
      : design.board
        ? "sketch"
        : "image";
  const itemId =
    id ??
    (design.board
      ? "sketch:" + boardKey(design.board)
      : kind + ":" + crypto.randomUUID());
  const idx = queue.findIndex((x) => x.id === itemId);
  if (idx >= 0) {
    const next = [...queue];
    next[idx] = {
      ...next[idx],
      name: design.name,
      kind,
      board: design.board ?? next[idx].board,
      design,
      record: record ?? next[idx].record,
    };
    return { queue: next, activeId: itemId };
  }
  const item: QueueItem = {
    id: itemId,
    name: design.name,
    kind,
    board: design.board,
    design,
    record,
    ignored: [],
  };
  return { queue: [...queue, item], activeId: itemId };
}

export function toggleHiddenItem(
  queue: readonly QueueItem[],
  itemId: string,
  key: string,
): QueueItem[] {
  return queue.map((item) => {
    if (item.id !== itemId) return item;
    const set = new Set(item.ignored);
    if (set.has(key)) set.delete(key);
    else set.add(key);
    return { ...item, ignored: [...set] };
  });
}

export function restoreAllHidden(
  queue: readonly QueueItem[],
  itemId: string,
): QueueItem[] {
  return queue.map((item) =>
    item.id === itemId ? { ...item, ignored: [] } : item,
  );
}

export function recordQueueResult(
  queue: readonly QueueItem[],
  itemId: string,
  result: RecordQA,
): QueueItem[] {
  return queue.map((item) =>
    item.id === itemId
      ? {
          ...item,
          design: item.design ?? result.design,
          record: result,
        }
      : item,
  );
}

export function removeQueueItem(
  queue: readonly QueueItem[],
  itemId: string,
  activeId?: string,
): { queue: QueueItem[]; activeId?: string } {
  const idx = queue.findIndex((x) => x.id === itemId);
  if (idx < 0) return { queue: [...queue], activeId };
  const next = queue.filter((x) => x.id !== itemId);
  if (activeId !== itemId) return { queue: next, activeId };
  const fallback = next[Math.min(idx, next.length - 1)]?.id;
  return { queue: next, activeId: fallback };
}

export function webDesignFromCapture(
  cap: Capture,
  title: string,
  url: string,
): Design {
  const cleanTitle =
    title.trim() ||
    (() => {
      try {
        const u = new URL(url);
        return u.hostname || u.pathname.split("/").pop() || "网页基准";
      } catch {
        return "网页基准";
      }
    })();
  return {
    ...cap,
    name: cleanTitle,
    sourceKind: "web",
    sourceUrl: url,
  };
}
