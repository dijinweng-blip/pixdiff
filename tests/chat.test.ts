import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { prepareCapture } from "../src/capture.js";
import { capture, type Design } from "../src/source";
import { measureLocal } from "../src/core/precise";
import type { Box, Capture } from "../src/core/evidence";

const tab = {
  id: 27,
  windowId: 3,
  url: "https://example.org/#/chat",
} as chrome.tabs.Tab;
function label(key: string, text: string, x: number, y: number): Box {
  return { key, text, x, y, width: 60, height: 22, fontSize: 14, kind: "text" };
}
function screen(width: number): Capture {
  return {
    width,
    height: 680,
    scale: 1,
    version: "v",
    image: "data:image/png;base64,QQ==",
    boxes: [
      label("@nav", "会话列表", 28, 84),
      label("@title", "群聊信息", width / 2 + 22, 17),
      label("@side", "公告", width - 204, 84),
      {
        kind: "icon",
        key: "@icon",
        width: 24,
        height: 24,
        x: width - 48,
        y: 16,
      },
    ],
  };
}
const design: Design = {
  ...screen(1052),
  name: "聊天",
  board: {
    name: "聊天",
    board: "1",
    pageId: "2",
    pageName: "p",
    document: "3",
    documentName: "app",
    width: 1052,
    height: 680,
  },
};
function live(width: number) {
  const a = screen(width);
  a.boxes = a.boxes.map((b, i) => ({ ...b, key: "@dom-" + i }));
  a.boxes[2].fontSize = 15;
  return a;
}
function browser(
  t: import("node:test").TestContext,
  paneWidth: number,
  rootTotal = 680,
) {
  const frame = live(1280);
  const moves: number[] = [];
  const root = {
    clientWidth: 1280,
    clientHeight: 680,
    scrollHeight: rootTotal,
    scrollTop: 0,
    getBoundingClientRect: () => ({}),
    scrollTo: ({ top }: { top: number }) => moves.push(top),
  };
  const pane = {
    ...root,
    clientWidth: paneWidth,
    clientHeight: 540,
    scrollHeight: 5000,
    scrollTop: 230,
    clientLeft: 0,
    clientTop: 0,
    getBoundingClientRect: () => ({
      width: paneWidth,
      left: 0,
      right: paneWidth,
      top: 50,
      bottom: 590,
    }),
  };
  const win = { __qaPane: pane };
  const sandbox = {
    window: win,
    innerWidth: 1280,
    innerHeight: 680,
    scrollX: 0,
    scrollY: 0,
    document: { scrollingElement: root, querySelectorAll: () => [pane] },
    getComputedStyle: () => ({ overflowY: "auto", visibility: "visible" }),
    setTimeout: () => 1,
    clearTimeout: () => {},
  };
  const calls: string[] = [];
  const ctx = {
    tabs: {
      query: async () => [tab],
      captureVisibleTab: async () => {
        calls.push("snapshot");
        return frame.image;
      },
    },
    scripting: {
      executeScript: async ({
        func,
        args,
      }: {
        func: Function;
        args: unknown[];
      }) => {
        if (!args)
          return [{ documentId: "doc", result: { ...frame, stamp: [0] } }];
        calls.push(String(args[0]));
        const result = runInNewContext("(" + func.toString() + ")(...args)", {
          ...sandbox,
          args,
        });
        return [{ result }];
      },
    },
  };
  for (const [k, value] of Object.entries({
    chrome: ctx,
    createImageBitmap: async () => ({ ...frame, close() {} }),
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, k);
    Object.defineProperty(globalThis, k, { value, configurable: true });
    t.after(() =>
      previous
        ? Object.defineProperty(globalThis, k, previous)
        : Reflect.deleteProperty(globalThis, k),
    );
  }
  return { calls, win, moves };
}
test("100vh 聊天页只快拍一次，保留两侧栏、顶栏与当前滚动位置", async (t) => {
  const { calls, win, moves } = browser(t, 780);
  const actual = await capture(tab, design, () => {});
  assert.deepEqual(calls, ["start", "snapshot"]);
  assert.deepEqual(moves, []);
  assert.equal(win.__qaPane, undefined);
  assert.deepEqual([actual.width, actual.height], [1280, 680]);
  assert.equal(actual.boxes.length, 4);
  const result = measureLocal({ page: "聊天", design, actual, issues: [] });
  assert.equal(result.matched.size, 4);
});
test("单屏优先，即使根页面溢出且存在宽滚动区，也不滚屏", async (t) => {
  const { calls } = browser(t, 1100, 5000);
  assert.equal((await prepareCapture(tab, 1100)).bounds.viewport, true);
  assert.equal((await prepareCapture(tab, 1360, 2104)).bounds.viewport, true);
  assert.deepEqual(calls, ["start", "start"]);
});
test("长画板也不裁窄于 75% 的消息列表", async (t) => {
  browser(t, 959);
  assert.equal((await prepareCapture(tab, 6500)).bounds.viewport, true);
});
test("长画板保留恰好 75% 的主滚动区，滚动后可复原", async (t) => {
  const { moves } = browser(t, 960);
  const { bounds, move } = await prepareCapture(tab, 6500);
  assert.equal(bounds.width, 960);
  assert.equal(bounds.total, 5000);
  await move("restore");
  assert.deepEqual(moves, [230]);
});
test("长画板优先使用可滚动根页面", async (t) => {
  browser(t, 1024, 8000);
  const { bounds, move } = await prepareCapture(tab, 6500);
  assert.equal(bounds.width, 1280);
  assert.equal(bounds.total, 8000);
  await move("restore");
});
for (const width of [1100, 1280, 1500]) {
  test("跨视口保留固定栏与居中标题，真实字号差异可见 " + width, () => {
    const actual = live(width);
    actual.height = 820;
    const r = measureLocal({ page: "聊天", design, actual, issues: [] });
    assert.deepEqual(
      design.boxes.map((b) => r.matched.get(b.key)?.key),
      ["@dom-0", "@dom-1", "@dom-2", "@dom-3"],
    );
    assert.deepEqual(
      r.findings.flatMap((f) => f.details.map((d) => d.property)),
      ["fontSize"],
    );
    assert.equal(r.findings[0].bounds?.actual.x, width - 204);
  });
}
test("跨栏同文案、相同位置多个图标不强行认作同一控件", () => {
  const actual = live(1440);
  actual.boxes.push({ ...actual.boxes[3], key: "@duplicate" });
  actual.boxes[2].text = "会话列表";
  const { matched } = measureLocal({
    page: "聊天",
    design,
    actual,
    issues: [],
  });
  assert.equal(matched.get("@nav")?.key, "@dom-0");
  assert.equal(matched.has("@icon"), false);
});
test("Figma 长页缩略图按网页宽度判断滚动范围，单屏图片不放大滚动", async (t) => {
  browser(t, 1024, 6714);
  assert.equal((await prepareCapture(tab, 800, 600)).bounds.viewport, true);
  const { bounds, move } = await prepareCapture(tab, 1024, 217);
  assert.equal(bounds.total, 6714);
  await move("restore");
});
