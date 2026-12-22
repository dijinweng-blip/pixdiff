import { test } from "node:test";
import assert from "node:assert/strict";
import { measureLocal } from "../src/core/precise";
import { auditLocal } from "../src/core/local-audit";
import {
  parseCapture,
  type Box,
  type Capture,
  type Pair,
  type Issue,
} from "../src/core/evidence";
import { interactive } from "../src/core/report";
import { page } from "../src/core/session";
import { verified } from "../src/core/visual";

const frame = (
  key: string,
  x: number,
  y: number,
  width: number,
  height: number,
  extra: Partial<Box> = {},
): Box => ({ key, x, y, width, height, kind: "container", ...extra });
const word = (key: string, x: number, y: number, label: string, font = 14) =>
  frame(key, x, y, 60, 18, {
    kind: "text",
    text: label,
    fontSize: font,
    lineHeight: 18,
    color: "#222222",
  });
const shot = (boxes: Box[], width = 1000): Capture => ({
  width,
  height: 720,
  image: "data:image/png;base64,QQ==",
  boxes,
  scale: 1,
  version: "test",
});
const pair = (design: Capture, actual: Capture): Pair => ({
  page: "多栏",
  design,
  actual,
  issues: [],
});
function grid(live: boolean, offset = 31) {
  const width = live ? 1460 : 1000;
  const boxes = [
    frame("rail", 0, 0, 90, 720),
    frame("list", 90, 0, 260, 720),
    frame("work", 350, 0, width - 350, 720),
  ];
  for (let i = 0; i < 8; i++) {
    const y = 58 + (live ? offset : 0) + i * (live ? 64 : 62);
    if (live || i !== 3) boxes.push(frame("@row" + i, 98, y, 244, 60));
    boxes.push({
      ...word(
        "@t" + i,
        live ? 149 : 147,
        y + (live ? 13 : 9),
        (live ? "A" : "B") + i,
      ),
      height: live ? 16 : 22,
      lineHeight: live ? 16 : 22,
      color: live ? "#14171a" : "#050b27",
      width: live ? 34 : 90,
    });
    if (i !== 4 || !live)
      boxes.push(word("@s" + i, 148, y + 32, "段落" + i, 12));
    boxes.push(word("@r" + i, 278, y + 10, "数量" + i, 12));
  }
  for (let i = 0; i < 9; i++)
    boxes.push(
      word("@m" + i, live ? 865 : 398, 110 + 45 * i, live ? "X" + i : "Y" + i),
    );
  boxes.push(frame("@header", 350, 0, width - 350, 60, { role: "页头" }));
  return shot(boxes, width);
}
test("不同栏宽与顶部偏移：按重复槽位分组，缺少摘要不串行，状态差异区不核实", async () => {
  const p = pair(grid(false), grid(true));
  const r = measureLocal(p);
  assert.equal(r.decisions.get("@t3")?.confidence, "verified");
  assert.equal(r.decisions.get("@s4")?.confidence, "low_confidence");
  assert.equal(r.decisions.get("@m0")?.confidence, "skipped_zone");
  assert.equal(r.decisions.get("@header")?.confidence, "skipped_zone");
  for (let i = 0; i < 8; i++)
    assert.equal(r.matched.get("@t" + i)?.key, "@t" + i);
  const a = await auditLocal(p, new AbortController().signal);
  assert.equal(a.findings.length, 1);
  const f = a.findings[0];
  assert(verified(f));
  assert.deepEqual(f.affectedRows, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(
    f.details.map((d) => [d.property, d.expected, d.actual]),
    [
      ["lineHeight", "22", "16"],
      ["color", "#050b27", "#14171a"],
    ],
  );
  assert.equal(f.bounds?.actual.y, 102);
  const html = await interactive({
    pages: [
      {
        ...page(),
        design: p.design,
        actual: { ...p.actual, source: "extension" },
        status: "done",
        matchStatus: "matched",
        issues: a.findings,
        coverage: a.coverage,
      },
    ],
  }).text();
  for (const s of [
    "主内容区",
    "已跳过分区",
    "未核对提示",
    "洋葱皮",
    "已核实差异",
    "主标题 · 8 行",
    "示例定位到第 1 行",
  ])
    assert(html.includes(s), s);
});
test("不同字号层级与摘要行落在原主标题位置时，不按全局位置串配", () => {
  const p = pair(grid(false), grid(true, 40));
  const r = measureLocal(p);
  assert.equal(r.matched.get("@t6")?.key, "@t6");
  assert.equal(
    r.findings.filter((f) => f.details.some((d) => d.property === "text"))
      .length,
    0,
  );
});
test("多栏页头优先完整外框而非伸缩标题区，按区域右缘配对", () => {
  const d = grid(false),
    a = grid(true);
  for (const c of [d, a]) {
    c.boxes = c.boxes.filter((b) => !b.key.startsWith("@m"));
    c.boxes.push(word("@save", c.width - 100, 22, "确认操作"));
  }
  a.boxes.push(frame("@sub", 401, 6, 840, 48));
  a.boxes.find((b) => b.key === "@header")!.height = 64;
  const r = measureLocal(pair(d, a));
  assert.equal(r.matched.get("@header")?.width, 1110);
  assert.equal(r.matched.get("@save")?.x, 1360);
  assert.deepEqual(
    r.findings
      .find((f) => f.bounds?.design.key === "@header")
      ?.details.map((x) => x.property),
    ["height"],
  );
});
test("同形轮廓与无关文字只能提示人工复核，不能升级为已核实", async () => {
  const p = pair(
    shot([word("@1", 24, 12, "示例")]),
    shot([word("@2", 24, 12, "Value", 12)]),
  );
  const r = measureLocal(p);
  assert.equal(r.findings.length, 0);
  assert.equal(r.decisions.get("@1")?.confidence, "low_confidence");
  assert.equal(r.coverage.notices?.[0].confidence, "low_confidence");
  assert(
    !verified({
      id: "a",
      title: "test",
      confidence: "low_confidence",
      advice: "",
      left: { x: 0, y: 0 },
      right: { x: 0, y: 0 },
      details: [{ status: 3 } as Issue],
    }),
  );
});
test("透明端帽从贴边绘制父框取圆角，保留独立实色按钮的真实圆角差异", () => {
  const b = frame("@cap", 310, 12, 38, 26, { radius: 13 });
  const parent = frame("@dom-1", 126, 12, 222, 26, {
    radius: 13,
    background: "#eeeeee",
  });
  const child = { ...b, key: "@dom-2", parent: parent.key, radius: 0 };
  const compare = () => measureLocal(pair(shot([b]), shot([parent, child])));
  assert.equal(compare().findings.length, 0);
  Object.assign(child, { background: "#ff0000" });
  assert.equal(compare().findings[0].details[0].property, "radius");
});
test("透明包裹层通过绘制子级读取背景、边框和圆角", () => {
  const b = frame("@box", 80, 30, 100, 40, {
    background: "#eeeeee",
    borderWidth: 1,
    borderColor: "#111111",
    radius: 12,
  });
  const a = frame("@dom-1", 80, 30, 100, 40, { radius: 0 });
  const inner = { ...b, key: "@dom-2", parent: a.key, borderWidth: 2 };
  const result = measureLocal(pair(shot([b]), parseCapture(shot([a, inner]))));
  assert.deepEqual(
    result.findings.flatMap((f) => f.details.map((d) => d.property)),
    ["borderWidth"],
  );
});
test("本地化控件只核对共享属性和内边距，不报总宽差", () => {
  const d = grid(false),
    a = grid(true);
  for (const c of [d, a]) {
    const wide = c === d;
    c.boxes.push(
      frame("@filter", 110, 14, wide ? 44 : 30, 22, {
        background: "#ffffff",
        radius: 11,
      }),
      {
        ...word("@label", wide ? 120 : 118, 16, wide ? "分类" : "All", 12),
        width: wide ? 24 : 14,
      },
    );
  }
  const r = measureLocal(pair(d, a));
  const f = r.findings.find((x) => x.bounds?.design.key === "@filter");
  assert.deepEqual(
    f?.details.map((x) => x.property),
    ["insetLeft", "insetRight"],
  );
  assert(
    !r.findings.some((x) =>
      x.details.some((d) => d.property === "text" || d.property === "width"),
    ),
  );
});

test("表格空行保持原行号，不把后续行的差异前移", () => {
  const table = (live: boolean) =>
    shot(
      Array.from({ length: 7 }, (_, i) => {
        const y = 20 + i * 50;
        const row = frame("row" + i, 0, y, 880, 48);
        if (live && i === 2) return [row];
        const title = word("name" + i, 24, y + 10, live ? "Item" : "项目");
        return [
          row,
          { ...title, fontSize: live ? 15 : 14 },
          word("tail" + i, 782, y + 10, "T" + i, 12),
        ];
      }).flat(),
    );
  const r = measureLocal(pair(table(false), table(true)));
  assert(!r.matched.has("name2"));
  assert.equal(r.matched.get("name3")?.key, "name3");
  assert.deepEqual(
    r.findings.map((f) => f.affectedRows),
    [[1, 2, 4, 5, 6, 7]],
  );
});
test("相同槽位有不同受影响行集合时，保留独立的示例与行数", () => {
  const d = grid(false),
    a = grid(true);
  for (const b of a.boxes)
    if (["@t0", "@t1", "@t2"].includes(b.key)) b.color = "#050b27";
  const r = measureLocal(pair(d, a));
  assert.deepEqual(
    r.findings.map((f) => f.affectedRows),
    [
      [1, 2, 3, 4, 5, 6, 7, 8],
      [4, 5, 6, 7, 8],
    ],
  );
  assert.equal(r.findings[1].bounds?.actual.key, "@t3");
});
