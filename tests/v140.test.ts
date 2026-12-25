import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { figmaScreenshot, readBody } from "../src/mcp";
import { inspectElements } from "../src/locators";
import { message, resolveLanguage, translator } from "../src/i18n";
import { handoff, handoffBatch, itemKey } from "../src/handoff";
import { completed } from "../src/core/scope";
import { interactive } from "../src/core/report";
import { parseCapture } from "../src/core/evidence";
import type { RecordQA } from "../src/review";
const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const data = "data:image/png;base64," + png;
function server(result: object, sse = false, port = 3845) {
  const calls: string[] = [];
  const request: typeof fetch = async (url, init) => {
    assert.equal(url, "http://127.0.0.1:" + port + "/mcp");
    assert.equal(init?.redirect, "error");
    assert.equal(init?.credentials, "omit");
    const { id, method, params } = JSON.parse(String(init?.body));
    calls.push(method);
    if (method !== "initialize") {
      assert.equal(
        new Headers(init?.headers).get("mcp-session-id"),
        "session-a",
      );
      assert.equal(
        new Headers(init?.headers).get("mcp-protocol-version"),
        "2025-03-26",
      );
    }
    if (method === "notifications/initialized") {
      assert.equal(id, undefined);
      return new Response(null, { status: 202 });
    }
    if (method === "tools/call")
      assert.deepEqual(params, { name: "get_screenshot", arguments: {} });
    const body = JSON.stringify({
      id,
      jsonrpc: "2.0",
      result:
        method === "initialize" ? { protocolVersion: "2025-03-26" } : result,
    });
    return new Response(
      sse
        ? ": keepalive\r\n\r\nevent: message\r\ndata: " + body + "\r\n\r\n"
        : body,
      {
        headers: {
          "Mcp-Session-Id": "session-a",
          "Content-Type": sse ? "text/event-stream" : "application/json",
        },
      },
    );
  };
  return { calls, request };
}
for (const mode of ["JSON", "SSE"])
  test(
    "Figma Desktop " +
      mode +
      " uses the selected frame and negotiated local session",
    async (t) => {
      const port = mode === "JSON" ? 3845 : 4850;
      const mock = server(
        { content: [{ type: "image", data: png, mimeType: "image/png" }] },
        mode === "SSE",
        port,
      );
      t.mock.method(globalThis, "fetch", mock.request);
      const image = await figmaScreenshot(port);
      assert.equal(image.type, "image/png");
      assert.equal(
        Buffer.from(await image.arrayBuffer()).toString("base64"),
        png,
      );
      assert.deepEqual(mock.calls, [
        "initialize",
        "notifications/initialized",
        "tools/call",
      ]);
    },
  );
test("MCP SSE ignores notifications and other IDs and stops without EOF", async () => {
  const stream = new ReadableStream({
    start(controller) {
      for (const text of [
        'data: {"method":"progress"}\n\ndata: {"id":8,"result":{}}\n\n',
        'data: {"id":9,\n',
        'data: "result":{"text":"ready"}}\n\n',
      ])
        controller.enqueue(new TextEncoder().encode(text));
    },
  });
  assert.deepEqual(
    await readBody(
      new Response(stream, {
        headers: { "content-type": "text/event-stream" },
      }),
      9,
    ),
    { text: "ready" },
  );
});
test("Figma selection errors stay distinct from offline guidance", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    server({ isError: true, content: [{ text: "No selection" }] }).request,
  );
  await assert.rejects(figmaScreenshot(), /选中一个画板/);
  t.mock.restoreAll();
  t.mock.method(globalThis, "fetch", server({ content: [] }).request);
  await assert.rejects(figmaScreenshot(), /选中一个画板/);
});
test("Figma offline guidance includes Dev Mode and both fallback paths", async (t) => {
  t.mock.method(globalThis, "fetch", async () => {
    throw new TypeError("Failed to fetch");
  });
  await assert.rejects(figmaScreenshot(), (e: Error) => {
    for (const lang of ["en", "zh-CN"] as const)
      assert.match(message(e.message, lang), /Shift \+ D.*MCP.*PNG.*HTML/);
    return true;
  });
});
test("Figma does not accept a host, redirect or invalid port", async (t) => {
  const request = t.mock.method(globalThis, "fetch");
  for (const value of [0, 65536, -1, 4.1, NaN, "3845@other.test", "/mcp"])
    await assert.rejects(figmaScreenshot(value as number), /端口/);
  assert.equal(request.mock.callCount(), 0);
  const manifest = JSON.parse(readFileSync("public/manifest.json", "utf8"));
  assert.deepEqual(manifest.host_permissions, [
    "http://localhost/*",
    "http://127.0.0.1/*",
    "file:///var/folders/*",
    "file:///private/var/folders/*",
  ]);
});
test("language detection honors Chinese browser locales and explicit overrides", () => {
  assert.equal(resolveLanguage("auto", "zh-Hant"), "zh-CN");
  assert.equal(resolveLanguage("auto", "en-US"), "en");
  assert.equal(resolveLanguage("auto", "de"), "en");
  assert.equal(resolveLanguage("en", "zh-CN"), "en");
  assert.equal(resolveLanguage("zh-CN", "en"), "zh-CN");
  assert.equal(translator("en")("GitHub 仓库"), "GitHub Repository");
});
function button(id = "", classes: string[] = [], testId = "", aria = "") {
  return {
    localName: "button",
    id,
    classList: classes,
    getAttribute: (k: string) => (k === "data-testid" ? testId : aria),
  };
}
function inspect(t: import("node:test").TestContext, children: object[]) {
  for (const [key, value] of Object.entries({
    document: { body: { children }, querySelectorAll: () => children },
    CSS: { escape: (s: string) => s },
  })) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (old) Object.defineProperty(globalThis, key, old);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  return inspectElements(
    children.map((_, i) => "body>:nth-child(" + (i + 1) + ")"),
  );
}
test("stable selector priority, duplicates, escaped quotes and structural fallback", (t) => {
  const result = inspect(t, [
    button("signup", ["primary"], "cta", "Enroll"),
    button("login", ["blue"]),
    button("", ["cta-primary"], "", "Go"),
    button("", ["css-893h", "dup"], "", 'Open "file"'),
    button("", ["dup"]),
  ]);
  assert.deepEqual(
    result.map((v) => v?.semantic),
    [
      '[data-testid="cta"]',
      "#login",
      "button.cta-primary",
      'button[aria-label="Open \\"file\\""]',
      undefined,
    ],
  );
});
test("React host source and Vue parent file resolve without revealing user paths", (t) => {
  const react = {
    ...button(),
    __reactFiber$dev: {
      type: "button",
      _debugSource: {
        fileName: "/Users/person/site/src/HeroCTA.tsx",
        lineNumber: 42,
      },
      return: { type: function HeroCTA() {} },
    },
  };
  const vue = {
    ...button(),
    __vueParentComponent: {
      type: { __name: "PayNow", __file: "C:\\project\\src\\PayNow.vue" },
    },
  };
  const result = inspect(t, [
    react,
    vue,
    { ...button(), __reactFiber$prod: { type: function a() {} } },
    button(),
  ]);
  assert.deepEqual(
    result.map((v) => v?.component),
    [
      "HeroCTA (src/HeroCTA.tsx:42)",
      "PayNow (src/PayNow.vue)",
      undefined,
      undefined,
    ],
  );
});
test("component probing does not invoke getters or mutate page elements", (t) => {
  let read = false;
  const el = Object.freeze({
    ...button("plain"),
    get __vueParentComponent() {
      read = true;
      throw Error();
    },
  });
  assert.equal(inspect(t, [el])[0]?.semantic, "#plain");
  assert.equal(read, false);
});
function sample(): RecordQA {
  const design = parseCapture({
    image: data,
    width: 800,
    height: 600,
    version: "a",
    scale: 1,
    boxes: [
      {
        key: "cta",
        text: "Join",
        fontSize: 24,
        x: 60,
        y: 60,
        width: 120,
        height: 60,
      },
    ],
  });
  const actual = parseCapture({
    ...design,
    version: "b",
    boxes: [
      {
        ...design.boxes[0],
        fontSize: 18,
        selector: "body>:nth-child(1)",
        semantic: "button.cta-primary",
        component: "HeroCTA (src/HeroCTA.tsx:42)",
      },
    ],
  });
  return {
    pageId: "screen",
    name: "Hero",
    date: 0,
    enabled: true,
    url: "http://localhost/home",
    status: "done",
    matchStatus: "matched",
    method: "local",
    design: { ...design, name: "Hero", sourceKind: "web" },
    actual: { ...actual, source: "extension" },
    issues: [
      {
        id: "i",
        title: "按钮字号偏小",
        advice: "改为 24px",
        left: { x: 0.1, y: 0.15 },
        right: { x: 0.1, y: 0.15 },
        bounds: { design: design.boxes[0], actual: actual.boxes[0] },
        details: [
          {
            id: "d",
            status: 3,
            key: "cta",
            property: "fontSize",
            expected: "24",
            actual: "18",
            x: 60,
            y: 60,
            advice: "",
          },
        ],
      },
    ],
  };
}
test("English handoff has component, semantic selector, targets and stable hide keys", () => {
  const p = completed([sample()])[0];
  const text = handoff(p, new Set(), sample().url, "en");
  assert.match(
    text,
    /Component HeroCTA \(src\/HeroCTA.tsx:42\) \| DOM `button.cta-primary`/,
  );
  assert.match(text, /Font size 24px → 18px \(set to 24px\)/);
  assert.doesNotMatch(text, /[\p{Script=Han}]|nth-child/u);
  assert.match(handoff(p, new Set()), /组件 HeroCTA/);
  assert.equal(
    handoffBatch(
      [{ reviewed: p, ignored: new Set([itemKey(p.issues[0])]) }],
      "en",
    ),
    "",
  );
});
test("English offline HTML labels, safe text and filters survive export", async () => {
  const record = sample();
  record.name = "Hero <script>";
  const html = await interactive(
    { pages: [record] },
    undefined,
    undefined,
    "en",
  ).text();
  assert.match(html, /lang="en"/);
  assert.match(html, /Font size/);
  assert.match(html, /Verified/);
  assert.doesNotMatch(html, /[\p{Script=Han}]|<script>|HeroCTA.tsx/u);
});
test("React 19 development stack returns only the matching component frame", (t) => {
  const el = {
    ...button(),
    __reactFiber$dev: {
      type: "button",
      _debugStack: {
        stack:
          "Error\n    at HeroCTA (http://localhost:5173/src/HeroCTA.tsx?t=1:42:8)",
      },
      return: { type: function HeroCTA() {} },
    },
  };
  assert.equal(inspect(t, [el])[0]?.component, "HeroCTA (src/HeroCTA.tsx:42)");
});

test("paired transparent DOM wrappers must not inherit the nested CTA radius", async () => {
  const { inspect } = await import("../src/core/evidence");
  const capture = (radius: number) =>
    parseCapture({
      image: data,
      width: 800,
      height: 600,
      version: String(radius),
      scale: 1,
      boxes: [
        {
          key: "@dom-1",
          kind: "container",
          x: 60,
          y: 60,
          width: 128,
          height: 48,
          radius: 0,
          selector: "body>:nth-child(1)",
          semantic: "#react-app",
        },
        {
          key: "@dom-2",
          kind: "text",
          role: "按钮",
          text: "Register",
          x: 60,
          y: 60,
          width: 128,
          height: 48,
          radius,
          background: "#3366ff",
          parent: "@dom-1",
          selector: "body>:nth-child(1)>:nth-child(1)",
          semantic: "button.cta-primary",
        },
      ],
    });
  const result = inspect("CTA", capture(24), capture(6));
  assert.deepEqual(
    result.issues
      .filter((i) => i.property === "radius" && i.status === 3)
      .map((i) => [i.key, i.expected, i.actual]),
    [["@dom-2", "24", "6"]],
  );
});
