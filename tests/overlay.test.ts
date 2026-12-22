import { test } from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { paint } from "../src/overlay";

test("唯一可见节点移动时标注跟随；重名、卸载和无效选择器回退，销毁时取消监听", async (t) => {
  const root: any = {
    clientWidth: 1126,
    clientHeight: 780,
    scrollLeft: 0,
    scrollTop: 0,
    getBoundingClientRect: () => ({}),
  };
  const hooks = new Map<string, Function>();
  let observed: Function = () => {},
    disconnected = false;
  let frame: any;
  function node(): any {
    return {
      style: {},
      children: [],
      append(el: any) {
        this.children.push(el);
        if (el.style.cssText?.includes("outline:")) frame = el;
      },
      replaceChildren() {
        this.children = [];
      },
      attachShadow({ mode }: { mode: string }) {
        assert.equal(mode, "closed");
        return node();
      },
      remove() {},
    };
  }
  let top = 100,
    matches = 1;
  const el = {
    parentElement: {
      clientHeight: 230,
      clientTop: 0,
      getBoundingClientRect: () => ({ top: 60 }),
    },
    isConnected: true,
    getBoundingClientRect: () => ({ top, left: 44, width: 80, height: 22 }),
    checkVisibility: () => true,
  };
  const win: any = { __qaViewport: { left: 0, top: 0 } };
  const context = {
    __name: (f: Function) => f,
    window: win,
    location: { href: "https://example.org/" },
    innerWidth: 1126,
    innerHeight: 780,
    document: {
      scrollingElement: root,
      documentElement: node(),
      body: node(),
      createElement: node,
      querySelectorAll: (s: string) => {
        if (s === "[") throw Error("invalid");
        return Array(matches).fill(el);
      },
    },
    getComputedStyle: () => ({
      overflowY: "auto",
      overflowX: "visible",
      visibility: "visible",
      opacity: "1",
      display: "block",
    }),
    addEventListener: (k: string, f: Function) => hooks.set(k, f),
    removeEventListener: (k: string) => hooks.delete(k),
    requestAnimationFrame: (fn: Function) => {
      fn();
      return 0;
    },
    cancelAnimationFrame() {},
    setInterval() {},
    clearInterval() {},
    MutationObserver: class {
      constructor(fn: Function) {
        observed = fn;
      }
      observe() {}
      disconnect() {
        disconnected = true;
      }
    },
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
  };
  const old = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  Object.defineProperty(globalThis, "chrome", {
    configurable: true,
    value: {
      scripting: {
        executeScript: ({ func, args }: any) => [
          {
            result: runInNewContext("(" + func.toString() + ")(...args)", {
              ...context,
              args,
            }),
          },
        ],
      },
    },
  });
  t.after(() => {
    if (old) Object.defineProperty(globalThis, "chrome", old);
    else Reflect.deleteProperty(globalThis, "chrome");
  });
  const show = (selector: string) =>
    paint(1, {
      marks: [
        {
          title: "",
          detail: "",
          selector,
          box: { x: 30, y: 75, width: 90, height: 24 },
        },
      ],
    });
  await show(".row");
  assert.equal(frame.style.top, "100px");
  top += 31;
  observed();
  assert.equal(frame.style.top, "131px");
  top -= 64;
  hooks.get("scroll")!();
  assert.equal(frame.style.top, "67px");
  top = 16;
  hooks.get("scroll")!();
  assert.equal(frame.style.display, "none");
  top = 55;
  hooks.get("scroll")!();
  assert.equal(frame.style.top, "60px");
  assert.equal(frame.style.height, "17px");
  matches = 2;
  hooks.get("resize")!();
  assert.equal(frame.style.top, "75px");
  matches = 0;
  observed();
  assert.equal(frame.style.width, "90px");
  await show("[");
  assert.equal(frame.style.top, "75px");
  await paint(1, { clear: true });
  assert(disconnected);
  assert.equal(hooks.size, 0);
});
