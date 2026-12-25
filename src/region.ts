import { prepareCapture, snapshot, outputScaleFor } from "./capture.js";
import type { Rect } from "./core/closeup";
import { type Capture, parseCapture } from "./core/evidence";
import { splitPage } from "./core/segments";
import { tilesIn, type Tile } from "./core/tiles";

export function regionBoxes(c: Capture, r: Rect, selector?: string) {
  return c.boxes
    .filter((b) => {
      if (
        selector &&
        b.selector !== selector &&
        !b.selector?.startsWith(selector + ">")
      )
        return false;
      return (
        !b.ignored &&
        b.x >= r.x - 1 &&
        b.y >= r.y - 1 &&
        b.x + b.width <= r.x + r.width + 1 &&
        b.y + b.height <= r.y + r.height + 1
      );
    })
    .map((b) => ({ ...b, x: b.x - r.x, y: b.y - r.y }));
}
export async function cut<T extends Capture>(c: T, r: Rect, selector?: string) {
  const boxes = regionBoxes(c, r, selector);
  const { width, height } = r;
  if (
    width < 1 ||
    height < 1 ||
    r.x < 0 ||
    r.y < 0 ||
    r.x + width > c.width + 0.01 ||
    r.y + height > c.height + 0.01
  )
    throw Error("框选范围无效，请重新选择");
  const tiles: Tile[] = [];
  for (const { index, yStart, yEnd } of splitPage(height)) {
    const top = r.y + yStart,
      bottom = r.y + yEnd;
    const canvas = document.createElement("canvas");
    const g = canvas.getContext("2d");
    if (!g) throw Error("局部画布不可用");
    for (const t of tilesIn(c)) {
      const y = Math.max(top, t.yStart),
        end = Math.min(bottom, t.yEnd);
      if (end <= y) continue;
      const bm = await createImageBitmap(await (await fetch(t.image)).blob());
      try {
        const sx = bm.width / c.width,
          sy = bm.height / (t.yEnd - t.yStart);
        if (y === top) {
          const scale = outputScaleFor(width, yEnd - yStart, sx);
          canvas.width = Math.max(1, Math.round(width * scale));
          canvas.height = Math.max(1, Math.round((yEnd - yStart) * scale));
        }
        const dy = (n: number) =>
          Math.round(((n - top) * canvas.height) / (bottom - top));
        g.drawImage(
          bm,
          r.x * sx,
          (y - t.yStart) * sy,
          width * sx,
          (end - y) * sy,
          0,
          dy(y),
          canvas.width,
          dy(end) - dy(y),
        );
      } finally {
        bm.close();
      }
    }
    const image = canvas.toDataURL();
    if (!image.startsWith("data:image/")) throw Error("局部截图生成失败");
    tiles.push({ index, yStart, yEnd, image });
    canvas.width = canvas.height = 0;
  }
  return {
    ...c,
    width,
    height,
    boxes,
    image: tiles[0].image,
    tiles: tiles.length > 1 ? tiles : undefined,
    scale: c.scale,
  };
}

// Runs in the isolated world. The selection is never written onto a page node.
function pick(en: boolean) {
  return new Promise<{ selector: string } | null>((resolve, reject) => {
    const host = document.createElement("div");
    host.style.cssText =
      "all:initial!important;position:fixed!important;inset:0!important;pointer-events:none!important;z-index:2147483647!important";
    const shadow = host.attachShadow({ mode: "closed" });
    const box = document.createElement("div"),
      hint = document.createElement("div");
    box.style.cssText =
      "position:absolute;outline:2px solid #367cf5;background:#367cf51a;pointer-events:none";
    hint.style.cssText =
      "position:absolute;left:50%;top:10px;transform:translateX(-50%);background:#151e30;color:white;border-radius:8px;padding:7px 12px;font:13px system-ui";
    hint.textContent = en
      ? "Click to select · Shift for parent · Esc to cancel"
      : "点击选择 · 按住 Shift 选父级 · Esc 取消";
    shadow.append(box, hint);
    document.documentElement.append(host);
    const events = new AbortController();
    let level = 0,
      hovered: Element | null = null;
    const finish = () => {
      clearTimeout(timer);
      events.abort();
      host.remove();
    };
    const timer = setTimeout(() => {
      finish();
      reject(Error("选取超时，请重新点选"));
    }, 90000);
    function target(e: MouseEvent) {
      let el = document.elementFromPoint(e.clientX, e.clientY);
      if (el !== hovered) {
        hovered = el;
        level = 0;
      }
      for (
        let i = 0;
        i < level + Number(e.shiftKey) &&
        el?.parentElement &&
        el.parentElement !== document.body;
        i++
      )
        el = el.parentElement;
      return el;
    }
    function show(el: Element | null) {
      if (!el) return;
      const { left, top, width, height } = el.getBoundingClientRect();
      Object.assign(box.style, {
        left: left + "px",
        top: top + "px",
        width: width + "px",
        height: height + "px",
      });
      hint.textContent =
        el.localName +
        " · " +
        Math.round(width) +
        " × " +
        Math.round(height) +
        (en
          ? " · ↑↓ level · Click to select · Esc to cancel"
          : "　↑↓ 调层级 · 点击选定 · Esc 取消");
    }
    const opts = { capture: true, signal: events.signal };
    const block = (e: Event) => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    for (const event of [
      "pointerdown",
      "mousedown",
      "mouseup",
      "pointerup",
      "auxclick",
    ])
      window.addEventListener(event, block, opts);
    window.addEventListener("mousemove", (e) => show(target(e)), opts);
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape") {
          block(e);
          finish();
          resolve(null);
        }
        if (["ArrowUp", "ArrowDown"].includes(e.key) && hovered) {
          block(e);
          level = Math.max(0, level + (e.key === "ArrowUp" ? 1 : -1));
          let el: Element = hovered;
          for (let i = 0; i < level; i++) {
            if (!el.parentElement || el.parentElement === document.body) {
              level = i;
              break;
            }
            el = el.parentElement;
          }
          show(el);
        }
      },
      opts,
    );
    window.addEventListener(
      "click",
      (e) => {
        block(e);
        let el = target(e);
        finish();
        if (!el || el === document.body || !document.body.contains(el)) {
          reject(Error("请选择页面内的具体组件"));
          return;
        }
        const parts: string[] = [];
        const root = el;
        while (el && el !== document.body) {
          const p: Element | null = el.parentElement;
          if (!p) break;
          parts.unshift(
            ">:nth-child(" +
              (Array.prototype.indexOf.call(p.children, el) + 1) +
              ")",
          );
          el = p;
        }
        (window as Window & { __qaPicked?: WeakRef<Element> }).__qaPicked =
          new WeakRef(root);
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            resolve({ selector: "body" + parts.join("") }),
          ),
        );
      },
      opts,
    );
  });
}
export async function pickRegion(
  tab: chrome.tabs.Tab & { id: number },
  en = false,
) {
  const [picked] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: pick,
    args: [en],
  });
  if (picked.result === null) return;
  if (!picked.result) throw Error("未选中组件，请确认页面仍在前台");
  const { selector } = picked.result;
  await prepareCapture(tab, 0);
  const full = parseCapture(await snapshot(tab));
  const [check] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: (s: string) => {
      const w = window as Window & { __qaPicked?: WeakRef<Element> };
      const root = w.__qaPicked?.deref();
      delete w.__qaPicked;
      return !!root && document.querySelector(s) === root;
    },
    args: [selector],
  });
  const b = full.boxes.find((x) => x.selector === selector && !x.ignored);
  if (!check.result || !b) throw Error("选定元素已变化或不可见，请重新点选");
  const x = Math.max(0, Math.floor(b.x)),
    y = Math.max(0, Math.floor(b.y));
  const rect = {
    x,
    y,
    width: Math.min(full.width, Math.ceil(b.x + b.width)) - x,
    height: Math.min(full.height, Math.ceil(b.y + b.height)) - y,
  };
  const actual = await cut(full, rect, selector);
  if (!actual.boxes.length) throw Error("请将目标完整显示在视口内再选择");
  return {
    rect,
    actual,
    url: tab.url!,
    size: { width: full.width, height: full.height },
  };
}
