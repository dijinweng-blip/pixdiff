import test from "node:test";
import assert from "node:assert/strict";
import { parseCapture } from "../src/core/evidence";
import { auditLocal } from "../src/core/local-audit";
import { completed } from "../src/core/scope";
import { handoff, handoffBatch, itemKey } from "../src/handoff";
import { exportHtml } from "../src/export";
import {
  boardKey,
  enqueueBoards,
  enqueueDesign,
  pageSelectionState,
  recordQueueResult,
  removeQueueItem,
  restoreAllHidden,
  toggleHiddenItem,
  webDesignFromCapture,
} from "../src/queue";
import type { Board } from "../src/core/session";
import { examine, type RecordQA } from "../src/review";

const blankImg =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const localOrigin = ["http:", "", "localhost:4173"].join("/");
const devOrigin = ["http:", "", "localhost:8080"].join("/");

function makeBoard(id: string, pageId: string, name: string): Board {
  return {
    document: "doc-1",
    documentName: "产品设计稿",
    pageId,
    pageName: pageId === "p1" ? "登录页" : "消息页",
    board: id,
    name,
    width: 1440,
    height: 900,
  };
}

function makeCapture(
  titleSize: number,
  subSize: number,
  color: string,
  radius: number,
) {
  return parseCapture({
    width: 1440,
    height: 900,
    version: "v-" + titleSize + "-" + subSize + "-" + radius,
    scale: 1,
    image: blankImg,
    boxes: [
      {
        x: 40,
        y: 30,
        width: 240,
        height: 36,
        text: "工作台总览",
        fontSize: titleSize,
        fontWeight: 600,
        color,
      },
      {
        x: 40,
        y: 260,
        width: 220,
        height: 30,
        text: "待处理任务清单",
        fontSize: subSize,
        fontWeight: 500,
        color,
      },
      {
        x: 40,
        y: 420,
        width: 140,
        height: 44,
        text: "立即发布",
        fontSize: 14,
        fontWeight: 500,
        color: "#ffffff",
        background: "#1677ff",
        radius,
      },
    ],
  });
}

test("Sketch 多页面选择状态（全选/半选/未选）与多画板入队去重", () => {
  const b1 = makeBoard("b1", "p1", "登录-默认");
  const b2 = makeBoard("b2", "p1", "登录-报错");
  const b3 = makeBoard("b3", "p2", "消息列表");
  const sel = new Set<string>();
  assert.equal(pageSelectionState([b1, b2], sel).state, "none");

  sel.add(boardKey(b1));
  const partial = pageSelectionState([b1, b2], sel);
  assert.equal(partial.state, "partial");
  assert.equal(partial.selected, 1);

  sel.add(boardKey(b2));
  assert.equal(pageSelectionState([b1, b2], sel).state, "all");

  const r1 = enqueueBoards([], [b1, b2, b3]);
  assert.equal(r1.queue.length, 3);
  assert.equal(r1.activeId, r1.queue[0].id);

  const r2 = enqueueBoards(r1.queue, [b2, b3]);
  assert.equal(r2.queue.length, 3);

  const removed = removeQueueItem(r2.queue, r2.queue[0].id, r2.activeId);
  assert.equal(removed.queue.length, 2);
  assert.equal(removed.activeId, removed.queue[0].id);
});

test("网页作为设计基准：前端原型 DOM vs 开发网页直接检出字号、颜色与圆角差异", async () => {
  const protoCap = makeCapture(24, 18, "#111827", 8);
  const actualCap = makeCapture(18, 14, "#64748b", 2);
  const webDesign = webDesignFromCapture(
    protoCap,
    "交付原型 · 工作台",
    localOrigin + "/dashboard.html",
  );
  assert.equal(webDesign.sourceKind, "web");
  assert.equal(webDesign.name, "交付原型 · 工作台");

  const audit = await auditLocal(
    {
      page: webDesign.name,
      design: webDesign,
      actual: actualCap,
      issues: [],
    },
    new AbortController().signal,
  );
  assert.ok(
    audit.findings.length >= 2,
    "Expected at least 2 diffs, got " + audit.findings.length,
  );
  const joined = audit.findings.map((i) => i.title + " " + i.advice).join("\n");
  assert.match(joined, /字号|颜色|圆角/);
});

test("单条问题隐藏/恢复与多页研发清单、多页 HTML 报告联动过滤", async () => {
  const proto1 = webDesignFromCapture(
    makeCapture(24, 18, "#111827", 8),
    "原型页 A",
    localOrigin + "/a.html",
  );
  const actual1 = makeCapture(18, 14, "#111827", 2);
  const audit1 = await auditLocal(
    {
      page: proto1.name,
      design: proto1,
      actual: actual1,
      issues: [],
    },
    new AbortController().signal,
  );
  assert.ok(
    audit1.findings.length >= 2,
    "Expected at least 2 findings on page A, got " + audit1.findings.length,
  );

  const proto2 = webDesignFromCapture(
    makeCapture(24, 18, "#111827", 8),
    "原型页 B",
    localOrigin + "/b.html",
  );
  const actual2 = makeCapture(16, 18, "#111827", 8);
  const audit2 = await auditLocal(
    {
      page: proto2.name,
      design: proto2,
      actual: actual2,
      issues: [],
    },
    new AbortController().signal,
  );
  assert.ok(audit2.findings.length >= 1);

  const rec1: RecordQA = {
    pageId: "rec-1",
    name: proto1.name,
    url: devOrigin + "/a",
    date: Date.now(),
    enabled: true,
    matchStatus: "matched",
    design: proto1,
    actual: { ...actual1, source: "extension", url: devOrigin + "/a" },
    issues: audit1.findings,
    coverage: audit1.coverage,
    status: "done",
    method: "local",
  };
  const rec2: RecordQA = {
    pageId: "rec-2",
    name: proto2.name,
    url: devOrigin + "/b",
    date: Date.now(),
    enabled: true,
    matchStatus: "matched",
    design: proto2,
    actual: { ...actual2, source: "extension", url: devOrigin + "/b" },
    issues: audit2.findings,
    coverage: audit2.coverage,
    status: "done",
    method: "local",
  };

  let q = enqueueDesign([], proto1).queue;
  const id1 = q[0].id;
  q = enqueueDesign(q, proto2).queue;
  const id2 = q[1].id;
  q = recordQueueResult(q, id1, rec1);
  q = recordQueueResult(q, id2, rec2);

  const hiddenFinding = audit1.findings[0];
  const hiddenKey = itemKey(hiddenFinding);
  q = toggleHiddenItem(q, id1, hiddenKey);
  assert.equal(q[0].ignored.length, 1);
  assert.equal(q[1].ignored.length, 0);

  const batchText = handoffBatch([
    { reviewed: completed([rec1])[0], ignored: new Set(q[0].ignored) },
    { reviewed: completed([rec2])[0], ignored: new Set(q[1].ignored) },
  ]);
  assert.ok(batchText.includes("原型页 A"));
  assert.ok(batchText.includes("原型页 B"));
  assert.ok(!batchText.includes(hiddenFinding.title));

  const html = await (
    await exportHtml([
      { record: rec1, ignored: new Set(q[0].ignored) },
      { record: rec2, ignored: new Set(q[1].ignored) },
    ])
  ).text();
  assert.ok(html.includes("原型页 A"));
  assert.ok(html.includes("原型页 B"));
  assert.ok(!html.includes(hiddenFinding.title));

  q = restoreAllHidden(q, id1);
  assert.equal(q[0].ignored.length, 0);
});

test("网页基准经实际走查入口生成带 DOM 选择器和目标值的已核实指令", async () => {
  const design = webDesignFromCapture(
    makeCapture(24, 18, "#111827", 8),
    "工作台原型",
    localOrigin + "/prototype",
  );
  const actual = makeCapture(18, 18, "#111827", 8);
  actual.boxes[0].selector = "body>:nth-child(1)";
  const result = await examine(
    design,
    actual,
    devOrigin + "/dashboard",
    new AbortController().signal,
  );
  const [review] = completed([result]);
  const text = handoff(review, new Set(), result.url);
  assert.match(text, /P1 · 1 项/);
  assert.match(text, /DOM `body>:nth-child\(1\)`/);
  assert.match(text, /字号 24\s*px → 18\s*px（改为 24\s*px）/);
});
