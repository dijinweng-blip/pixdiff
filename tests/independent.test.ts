import test from "node:test";
import assert from "node:assert/strict";
import { unwrap, readBody, parseRPC, screenshotPath } from "../src/mcp";
import { properties } from "../src/scripts";
import type { Board } from "../src/core/session";
import { endpoint } from "../src/model";
import { tree } from "../src/tree";
import { splitPage } from "../src/core/segments";
import { outputScaleFor } from "../src/capture.js";
import { joinParts } from "../src/core/tiles";
import { interactive } from "../src/core/report";
import { examine } from "../src/review";
import { readFileSync } from "node:fs";
const base: Board = {
  name: "首页",
  board: "a",
  document: "b",
  pageId: "c",
  documentName: "官网",
  pageName: "定稿",
  width: 800,
  height: 900,
};
test("Sketch JSON、SSE 与异常响应", async () => {
  const sample = { ok: true, text: "字号 13.5 · 50%" };
  assert.deepEqual(
    unwrap("'" + encodeURIComponent(JSON.stringify(sample)) + "'"),
    sample,
  );
  const res = { result: { content: [sample] } };
  assert.deepEqual(parseRPC(JSON.stringify(res)), res.result);
  assert.deepEqual(
    await readBody(
      new Response("event: message\ndata: " + JSON.stringify(res) + "\n\n"),
    ),
    res.result,
  );
  assert.throws(() => parseRPC('{"error":{"message":"超时"}}'), /超时/);
  assert.throws(() => unwrap("%7B%"), /截断/);
  assert.throws(
    () =>
      parseRPC('{"result":{"isError":true,"content":[{"text":"画板已关闭"}]}}'),
    /画板已关闭/,
  );
});
test("只允许 Sketch 返回的临时目录 UUID 截图，不接受其他文件", () => {
  const uuid = "E909FD19-2650-4DF2-98E4-12C98AEE4D8F";
  const p = "/var/folders/ab/abcdefgh/T/" + uuid + "/" + uuid + ".png";
  const prefix = "The screenshot has been generated at ";
  assert.equal(screenshotPath(prefix + p), p);
  for (const path of [
    "/etc/passwd",
    p + "/../a.png",
    p + "?url=",
    p.replace(".png", ".json"),
  ])
    assert.equal(screenshotPath(prefix + path), undefined);
});
test("使用公开样式序列化值，忽略不可用字号，文本超限仍保留字号", () => {
  const script = properties(base);
  const layer = {
    id: "x",
    text: "示".repeat(2049),
    name: "标题",
    type: "Text",
    frame: { x: 0, y: 0, width: 40, height: 20 },
    style: {
      fontSize: NaN,
      toJSON: () => ({
        fontSize: 13.5,
        fontWeight: 6,
        lineHeight: 20,
        kerning: 1,
      }),
    },
  };
  const board = { type: "Artboard", layers: [layer], frame: base };
  let result: any;
  new Function("require", "console", script)(
    () => ({ getDocuments: () => [{ id: "b", getLayerWithID: () => board }] }),
    { log: (s: string) => (result = unwrap(s)) },
  );
  const [box] = result.boxes;
  assert.equal(box.fontSize, 13.5);
  assert.equal(box.fontWeight, 500);
  assert.equal(box.lineHeight, 20);
  assert.equal(box.textOmitted, true);
  assert.equal(box.text, undefined);
});
test("分级搜索区分重名文档", () => {
  const list = [base, { ...base, document: "d" }];
  assert.equal(tree(list, "官网 首页").size, 2);
  assert.equal(tree(list, "不存在").size, 0);
});
test("4000 不分片，碎尾合并并在连续坐标恢复第三段", () => {
  assert.equal(splitPage(4000).length, 1);
  assert.equal(splitPage(6500).at(-1)?.yStart, 3000);
  const parts = splitPage(7500).map((segment) => ({
    image: "data:image/png;base64,QQ==",
    segment,
    width: 1000,
    height: segment.yEnd - segment.yStart,
    totalWidth: 1000,
    totalHeight: 7500,
    captureGroupId: "xyz",
    scale: 1,
    version: String(segment.index),
    boxes: [{ x: 4, y: 80, width: 10, height: 10, key: "@dom-0" }],
  }));
  const full = joinParts(parts);
  assert.equal(full.height, 7500);
  assert.equal(full.boxes[2].y, 6080);
  assert.throws(() => joinParts(parts.slice(1)), /不完整/);
  assert.equal(outputScaleFor(1440, 3000, 2), 2);
  const scale = outputScaleFor(9600, 3500, 2);
  assert.ok(Math.round(scale * 9600) * Math.round(scale * 3500) <= 32e6);
});
test("默认不触发网络，导出为单文件且无外部脚本", async () => {
  const text = {
    x: 1,
    y: 8,
    width: 80,
    height: 22,
    fontSize: 13.5,
    key: "word",
    text: "导航",
    kind: "text" as const,
  };
  const a = {
    version: "x",
    width: 600,
    height: 600,
    image: "data:image/png;base64,QQ==",
    scale: 1,
    boxes: [text],
  };
  const r = await examine(
    { ...a, board: base, name: "官网首页" },
    { ...a, boxes: [{ ...text, fontSize: 14 }] },
    "https://example.org/",
    new AbortController().signal,
  );
  assert.equal(r.method, "local");
  assert.equal(r.coverage?.fonts, 1);
  const html = await interactive({ pages: [r] }).text();
  assert.match(html, /13.5/);
  assert.match(html, /P1/);
  assert.doesNotMatch(html, /<script[^>]+src=/);
});
test("模型地址与 MV3 授权边界", () => {
  assert.equal(
    endpoint("https://example.org/v1/").pathname,
    "/v1/chat/completions",
  );
  assert.throws(() => endpoint("http://example.org/"));
  const manifest = JSON.parse(readFileSync("public/manifest.json", "utf8"));
  assert.ok(manifest.permissions.includes("activeTab"));
  assert.ok(!manifest.permissions.includes("cookies"));
  assert.ok(!manifest.host_permissions.includes("<all_urls>"));
});
test("96 MB 上限在解析前生效，缺失可靠匹配时本地明确提示", async () => {
  const buf = new Uint8Array(97 * 1024 * 1024);
  let left = 1;
  const body = {
    getReader: () => ({
      read: async () => ({ done: left-- <= 0, value: buf }),
      cancel: async () => {},
    }),
  };
  await assert.rejects(
    readBody({ ok: true, body } as unknown as Response),
    /96 MB/,
  );
  const c = {
    version: "test",
    width: 640,
    height: 480,
    scale: 1,
    boxes: [],
    image: "data:image/png;base64,QQ==",
  };
  await assert.rejects(
    examine(
      { ...c, board: base, name: "空白" },
      c,
      "https://example.org/",
      new AbortController().signal,
    ),
    /可靠/,
  );
});
