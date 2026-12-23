import test from "node:test";
import assert from "node:assert/strict";
import { parseCapture } from "../src/core/evidence";
import { completed } from "../src/core/scope";
import { handoff, handoffBatch, itemKey } from "../src/handoff";
import type { Finding } from "../src/core/visual";
import type { RecordQA } from "../src/review";

const blankImg =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const pageUrl = ["http:", "", "localhost:5173/dashboard"].join("/");

function makeRecord(name: string, selector: string): RecordQA {
  const design = parseCapture({
    width: 1440,
    height: 900,
    version: "d-" + name,
    scale: 1,
    image: blankImg,
    boxes: [
      {
        x: 40,
        y: 30,
        width: 200,
        height: 36,
        text: "主标题",
        fontSize: 24,
        color: "#111827",
      },
    ],
  });
  const actual = parseCapture({
    width: 1440,
    height: 900,
    version: "a-" + name,
    scale: 1,
    image: blankImg,
    boxes: [
      {
        x: 40,
        y: 30,
        width: 200,
        height: 36,
        text: "主标题",
        fontSize: 18,
        color: "#111827",
        selector,
      },
    ],
  });
  const f1: Finding = {
    id: "f1-" + name,
    title: "主标题字号偏小",
    left: { x: 40 / 1440, y: 30 / 900 },
    right: { x: 40 / 1440, y: 30 / 900 },
    bounds: { design: design.boxes[0], actual: actual.boxes[0] },
    details: [
      {
        id: "d1",
        status: 3,
        key: "k1",
        property: "fontSize",
        expected: "24",
        actual: "18",
        x: 40,
        y: 30,
        advice: "将字号调大到 24px",
      },
    ],
    advice: "将字号调大到 24px",
    confidence: "verified",
  };
  const f2: Finding = {
    ...f1,
    id: "f2-" + name,
    title: "次要标签颜色偏差",
    left: { x: 0.2, y: 0.2 },
    right: { x: 0.2, y: 0.2 },
  };
  return {
    pageId: "p-" + name,
    name,
    url: pageUrl,
    date: Date.now(),
    enabled: true,
    matchStatus: "matched",
    design: { ...design, name },
    actual: { ...actual, source: "extension", url: pageUrl },
    issues: [f1, f2],
    status: "done",
    method: "local",
  };
}

test("v1.3.1 AI-Ready 修复指令包含页面地址、DOM 选择器、明确目标值且支持隐藏项过滤与多页单头部合并", () => {
  const r1 = makeRecord("仪表盘", "main > header > h1.title");
  const r2 = makeRecord("设置页", "section.settings > h2.heading");
  const rev1 = completed([r1])[0];
  const rev2 = completed([r2])[0];

  const hiddenKey = itemKey(rev1.issues[1]);
  const single = handoff(rev1, new Set([hiddenKey]), r1.url);

  assert.match(single, /Cursor \/ Codex \/ Claude Code/);
  assert.ok(single.includes(pageUrl));
  assert.ok(single.includes("DOM `main > header > h1.title`"));
  assert.match(single, /24px → 18px（改为 24px）/);
  assert.ok(single.includes("已过滤 1 条隐藏项"));
  assert.ok(!single.includes("次要标签颜色偏差"));

  const batch = handoffBatch([
    { reviewed: rev1, ignored: new Set([hiddenKey]), url: r1.url },
    { reviewed: rev2, ignored: new Set(), url: r2.url },
  ]);
  const headerMatches = batch.match(/# UI 走查修复指令/g) ?? [];
  assert.equal(headerMatches.length, 1);
  assert.ok(batch.includes("DOM `main > header > h1.title`"));
  assert.ok(batch.includes("DOM `section.settings > h2.heading`"));
});
