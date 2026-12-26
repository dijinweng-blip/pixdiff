import { appearance, thumbnailAppearance } from "../src/core/pixels";
import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { figmaSelection } from "../src/mcp";
import { selectedFrame, textLayers } from "../src/figma";
import { figmaReview } from "../src/figma-review";
import { inspectElements } from "../src/locators";
import { location, handoff } from "../src/handoff";
import { completed } from "../src/core/scope";
import { examine } from "../src/review";
import { type Box, type Capture } from "../src/core/evidence";
import { verified } from "../src/core/visual";

const metadata = [
  { text: "Currently selected nodes:\n- 1:1: Home\n" },
  {
    text: '<frame id="1:1" name="Home &amp; news" x="45" y="300" width="1440" height="6797.984375">\n<text id="1:2" name="Not the actual copy" x="55" y="340" width="96" height="30" />\n</frame>',
  },
];
const context = [
  {
    text: '<p className="text-[16px] leading-[24px] text-[#454B55] tracking-[-0.5px]" data-node-id="1:2">\n  Welcome\n</p>',
  },
];
const screenshot = [{ type: "image", mimeType: "image/png", data: "YWJj" }];
function mockDesktop(t: TestContext, meta = metadata, styles = context) {
  const requests: { name: string; arguments: object }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "http://127.0.0.1:3845/mcp");
    assert.equal(init.redirect, "error");
    const { id, params, method } = JSON.parse(String(init.body));
    if (!id) return new Response(null, { status: 202 });
    let result: object = { protocolVersion: "2025-03-26" };
    if (method === "tools/call") {
      requests.push(params);
      if (params.name === "get_design_context" && !styles.length)
        throw Error("unsupported");
      result = {
        content:
          params.name === "get_metadata"
            ? meta
            : params.name === "get_screenshot"
              ? screenshot
              : styles,
      };
    }
    return new Response("data: " + JSON.stringify({ id, result }) + "\n\n", {
      headers: { "Content-Type": "text/event-stream" },
    });
  });
  return requests;
}
test("Desktop selection pins both reads to one node and restores logical size and relative coordinates", async (t) => {
  const calls = mockDesktop(t);
  const result = await figmaSelection();
  assert.deepEqual(calls, [
    { name: "get_metadata", arguments: {} },
    { name: "get_screenshot", arguments: { nodeId: "1:1" } },
    { name: "get_design_context", arguments: { nodeId: "1:1" } },
  ]);
  assert.equal(result.name, "Home & news");
  assert.equal(result.image.size, 3);
  assert.deepEqual(result.meta, {
    width: 1440,
    height: 6798,
    boxes: [
      {
        key: "1:2",
        kind: "text",
        text: "Welcome",
        x: 10,
        y: 40,
        width: 96,
        height: 30,
        fontSize: 16,
        lineHeight: 24,
        letterSpacing: -0.5,
        color: "#454b55",
      },
    ],
  });
});
test("An empty Desktop selection can return a page listing, never screenshot the whole file", async (t) => {
  const calls = mockDesktop(t, [
    {
      text: "No nodeId was provided. Listing the top-level pages of the document.\n- 0:1: Page",
    },
  ]);
  await assert.rejects(figmaSelection(), /只选中/);
  assert.equal(calls.length, 1);
  assert.throws(
    () =>
      selectedFrame([
        { text: "Currently selected nodes:\n- 1:1: A\n- 2:2: B" },
        metadata[1],
      ]),
    /只选中/,
  );
});
test("Missing Figma styles preserve the frame without inventing text from layer names", async (t) => {
  mockDesktop(t, metadata, []);
  assert.deepEqual((await figmaSelection()).meta?.boxes, []);
  const layers = selectedFrame(metadata)!.layers;
  for (const parts of [
    [...context, ...context],
    [{ text: '<p data-node-id="1:2" className="text-[32px]">{variable}</p>' }],
    [{ text: '<p className="text-[16px]" data-node-id="1:3">Welcome</p>' }],
  ]) {
    assert.deepEqual(textLayers(layers, parts), []);
  }
});
const capture = (boxes: Box[]): Capture => ({
  version: "sample",
  scale: 1,
  width: 1440,
  height: 6798,
  image: "data:image/png;base64,YWJj",
  boxes,
});
const design = capture(textLayers(selectedFrame(metadata)!.layers, context));
const item: Box = {
  key: "@dom-1",
  text: "Welcome",
  kind: "text",
  x: 18,
  y: 32,
  width: 77,
  height: 25,
  selector: "body>:nth-child(1)",
  semantic: "span.brand",
  fontSize: 14,
  color: "#454b56",
};
test("Figma to DOM verifies only measured differences and exports them through the real handoff", async () => {
  const record = await examine(
    { ...design, sourceKind: "figma", name: "Home" },
    { ...capture([item]), width: 1126 },
    "https://example.test",
    new AbortController().signal,
  );
  assert.equal(record.issues.length, 1);
  assert.ok(verified(record.issues[0]));
  assert.deepEqual(
    record.issues[0].details.map((d) => d.property),
    ["fontSize"],
  );
  const md = handoff(completed([record])[0], new Set(), record.url, "en");
  assert.match(md, /16px → 14px/);
  assert.match(md, /span\.brand/);
  assert.doesNotMatch(md, /nth-child|line height|letter spacing/i);
});
test("Duplicate, moving, unmatched and out-of-section copy cannot generate verified fixes", () => {
  for (const boxes of [
    [item, item],
    [{ ...item, ignored: true }],
    [{ ...item, carousel: true }],
    [{ ...item, text: "Other" }],
    [{ ...item, y: 6200 }],
    [{ ...item, fontSize: 16 }],
  ]) {
    const r = figmaReview({
      page: "Home",
      design,
      actual: capture(boxes),
      issues: [],
    });
    assert.equal(r.findings.length, 0);
  }
});
test("Pixel-only cells use coordinates, not a random DOM node behind the grid", () => {
  const p = { x: 30 / 1440, y: 40 / 6798 };
  assert.equal(
    location(
      capture([item]),
      {
        id: "@cell0",
        left: p,
        right: p,
        title: "",
        advice: "",
        details: [],
        pixels: true,
      },
      "en",
    ),
    "Coordinates (30, 40)",
  );
});
test("A named ancestor can shorten an otherwise ordinal DOM selector", (t) => {
  const make = (localName: string, id = "") => ({
    localName,
    id,
    classList: [],
    getAttribute: () => null,
  });
  const child = make("span");
  const parent = { ...make("section", "banner"), children: [child] };
  Object.assign(child, { parentElement: parent });
  const prior = Object.getOwnPropertyDescriptor(globalThis, "document");
  const css = Object.getOwnPropertyDescriptor(globalThis, "CSS");
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { body: { children: [parent] }, querySelectorAll: () => [parent] },
  });
  Object.defineProperty(globalThis, "CSS", {
    configurable: true,
    value: { escape: (s: string) => s },
  });
  t.after(() => {
    for (const [key, desc] of [
      ["document", prior],
      ["CSS", css],
    ] as const) {
      if (desc) Object.defineProperty(globalThis, key, desc);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  assert.equal(
    inspectElements(["body>:nth-child(1)>:nth-child(1)"])[0]?.semantic,
    "#banner > span",
  );
});
test("Figma thumbnail suppression rejects mask jitter but preserves changed regions", () => {
  const a = new Uint8ClampedArray(32 * 32 * 4).fill(255);
  const b = a.slice();
  for (let i = 0; i < 100; i++) {
    a[4 * i + 4] = 214;
    b[4 * i + 4] = 216;
  }
  assert.ok(appearance(a, b));
  assert.equal(thumbnailAppearance(a, b), undefined);
  for (let i = 0; i < 100; i++) b[4 * i + 4] = 40;
  assert.ok(thumbnailAppearance(a, b));
});
