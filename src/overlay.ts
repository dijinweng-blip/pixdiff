import type { Box } from "./core/evidence";
import type { Tile } from "./core/tiles";
export type Mark = {
  selector?: string;
  endSelector?: string;
  pending?: boolean;
  group?: number;
  box: Pick<Box, "x" | "y" | "width" | "height">;
  title: string;
  detail: string;
};
export type CoverageMark = {
  selector?: string;
  status: "pass" | "diff" | "unmatched" | "skipped";
  box: Pick<Box, "x" | "y" | "width" | "height">;
  title: string;
  detail: string;
};
export type Options = {
  enabled: boolean;
  opacity: number;
  x: number;
  y: number;
  blend: string;
};
type Action = {
  clear?: boolean;
  version?: string;
  marks?: Mark[];
  coverage?: CoverageMark[];
  select?: number;
  options?: Options;
  design?: {
    width: number;
    tile: Tile;
    fit: boolean;
    region?: import("./core/closeup").Rect;
  };
  url?: string;
};
export async function paint(tabId: number, action: Action) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: overlay,
    args: [action],
  });
  if (!result?.result) throw Error("页面已切换，请返回原网页或重新走查");
}
// Serialized by Chrome. Never parse page text or model responses as markup.
function overlay(a: Action) {
  type State = { destroy: () => void; render: (value: Action) => void };
  const w = window as Window & {
    __webQA?: State;
    __qaPane?: HTMLElement;
    __qaLive?: {
      id: string;
      nodes: Map<string, { ref: WeakRef<Element>; text?: string }>;
    };
    __qaViewport?: { left: number; top: number };
  };
  if (a.clear) {
    w.__webQA?.destroy();
    return true;
  }
  if (a.url && a.url !== location.href) return false;
  if (w.__webQA) {
    w.__webQA.render(a);
    return true;
  }
  const host = document.createElement("div");
  host.style.cssText =
    "all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important;overflow:hidden!important;";
  const shadow = host.attachShadow({ mode: "closed" });
  document.documentElement.append(host);
  const node = (parent: ShadowRoot | HTMLElement, css: string) => {
    const el = document.createElement("div");
    el.style.cssText = css;
    parent.append(el);
    return el;
  };
  const clip = node(
    shadow,
    "position:absolute;overflow:hidden;pointer-events:none",
  );
  const stage = node(clip, "position:absolute;left:0;top:0");
  const onion = node(stage, "position:absolute;top:0;left:0");
  const covLayer = node(stage, "position:absolute;inset:0");
  const layer = node(stage, "position:absolute;inset:0");
  const tip = node(
    shadow,
    "display:none;position:absolute;max-width:min(305px,90vw);font:500 13px/1.55 system-ui;white-space:pre-line;overflow-wrap:anywhere;color:white;background:#111827f5;padding:9px 13px;border:1px solid #ffffff26;border-radius:9px;box-shadow:0 6px 22px #0003",
  );
  let original: Mark[] = [],
    origCov: CoverageMark[] = [],
    version: string | undefined;
  let marks: Mark[] = [],
    covMarks: CoverageMark[] = [],
    chosen = -1,
    hover = -1,
    covHover = -1,
    raf = 0,
    previous = location.href;
  const pane = () =>
    w.__qaPane?.isConnected
      ? w.__qaPane
      : (document.scrollingElement as HTMLElement);
  function pos() {
    const el = pane(),
      r = el.getBoundingClientRect(),
      root = el === document.scrollingElement;
    return {
      x: root ? 0 : r.left + el.clientLeft,
      y: root ? 0 : r.top + el.clientTop,
      width: el.clientWidth,
      height: el.clientHeight,
      left: el.scrollLeft - (w.__qaViewport?.left ?? 0),
      top: el.scrollTop - (w.__qaViewport?.top ?? 0),
    };
  }
  // Isolated-world references survive inserted siblings. A positional path
  // alone must not silently attach a historic mark to a replacement row.
  function locate(selector?: string) {
    if (!selector) return;
    const visible = (el: Element) => {
      if (
        !el.isConnected ||
        (el.checkVisibility &&
          !el.checkVisibility({
            opacityProperty: true,
            visibilityProperty: true,
          }))
      )
        return false;
      const style = getComputedStyle(el);
      if (
        style.visibility !== "visible" ||
        style.opacity === "0" ||
        style.display === "none"
      )
        return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    if (version && selector.startsWith("body>")) {
      const source =
        w.__qaLive?.id === version ? w.__qaLive.nodes.get(selector) : undefined;
      const el = source?.ref.deref();
      if (!el || !visible(el)) return;
      if (
        source?.text &&
        source.text !==
          Array.from(el.childNodes)
            .filter((n) => n.nodeType === 3 && n.nodeValue?.trim())
            .map((n) => n.nodeValue)
            .join("")
            .replace(/\s+/gu, " ")
            .trim()
      )
        return;
      return el;
    }
    let nodes;
    try {
      nodes = document.querySelectorAll(selector);
    } catch {
      return;
    }
    const valid = Array.from(nodes).filter(visible);
    return valid.length === 1 ? valid[0] : undefined;
  }
  function follow<T extends { selector?: string; endSelector?: string; box: Pick<Box, "x" | "y" | "width" | "height"> }>(
    m: T,
    v: ReturnType<typeof pos>,
  ): T {
    const el = locate(m.selector);
    if (!el) return m;
    const r = el.getBoundingClientRect();
    const end = m.endSelector
      ? locate(m.endSelector)?.getBoundingClientRect()
      : r;
    if (!end) return m;
    let left = Math.min(r.left, end.left),
      top = Math.min(r.top, end.top);
    let right = Math.max(r.left + r.width, end.left + end.width),
      bottom = Math.max(r.top + r.height, end.top + end.height);
    // A scrolled-out row still has a rect. Don't draw it over a fixed header.
    for (
      let p = el.parentElement;
      p && p !== document.body;
      p = p.parentElement
    ) {
      const css = getComputedStyle(p);
      if (css.overflowX === "visible" && css.overflowY === "visible") continue;
      const rect = p.getBoundingClientRect();
      if (css.overflowX !== "visible" && p.clientWidth) {
        left = Math.max(left, rect.left + p.clientLeft);
        right = Math.min(right, rect.left + p.clientLeft + p.clientWidth);
      }
      if (css.overflowY !== "visible" && p.clientHeight) {
        top = Math.max(top, rect.top + p.clientTop);
        bottom = Math.min(bottom, rect.top + p.clientTop + p.clientHeight);
      }
    }
    return {
      ...m,
      box: {
        x: left - v.x + v.left,
        y: top - v.y + v.top,
        width: Math.max(0, right - left),
        height: Math.max(0, bottom - top),
      },
    };
  }
  function refresh() {
    raf = 0;
    if (previous !== location.href) {
      destroy();
      return;
    }
    const v = pos();
    Object.assign(clip.style, {
      left: v.x + "px",
      top: v.y + "px",
      width: v.width + "px",
      height: v.height + "px",
    });
    stage.style.transform = "translate(" + -v.left + "px," + -v.top + "px)";
    marks = original.map((m) => follow(m, v));
    covMarks = origCov.map((m) => follow(m, v));
    const idx = chosen >= 0 ? chosen : hover,
      m = marks[idx];
    for (let i = 0; i < covMarks.length; i++) {
      const b = covMarks[i].box;
      const focused =
        idx < 0 && (covHover < 0 || covHover === i);
      Object.assign((covLayer.children[i] as HTMLElement).style, {
        display: b.width && b.height ? "block" : "none",
        left: b.x + "px",
        top: b.y + "px",
        width: b.width + "px",
        height: b.height + "px",
        opacity: idx >= 0 ? ".12" : focused ? "1" : ".35",
      });
    }
    for (let i = 0; i < marks.length; i++) {
      const b = marks[i].box;
      const focused =
        idx < 0 ||
        i === idx ||
        (m?.group !== undefined && m.group === marks[i].group);
      Object.assign((layer.children[i] as HTMLElement).style, {
        display: b.width && b.height ? "block" : "none",
        left: b.x + "px",
        top: b.y + "px",
        width: b.width + "px",
        height: b.height + "px",
        opacity: focused ? "1" : ".06",
      });
    }
    tip.style.display = "none";
    const activeTip = m ?? (covHover >= 0 ? covMarks[covHover] : undefined);
    if (!activeTip || !activeTip.box.width || !activeTip.box.height) return;
    const { x, y, width, height } = activeTip.box,
      top = y - v.top + v.y,
      left = x - v.left + v.x;
    if (
      top + height < v.y ||
      top > v.y + v.height ||
      left + width < 0 ||
      left > innerWidth
    )
      return;
    tip.textContent =
      activeTip.title.slice(0, 70) + "\n" + activeTip.detail.slice(0, 148);
    tip.style.display = "block";
    tip.style.left =
      Math.max(
        6,
        Math.min(
          innerWidth - tip.offsetWidth - 6,
          left + width / 2 - tip.offsetWidth / 2,
        ),
      ) + "px";
    tip.style.top =
      Math.max(
        6,
        Math.min(
          innerHeight - tip.offsetHeight - 6,
          top + height + tip.offsetHeight + 14 < innerHeight
            ? top + height + 9
            : top - tip.offsetHeight - 8,
        ),
      ) + "px";
  }
  function schedule() {
    if (!raf) raf = requestAnimationFrame(refresh);
  }
  function move(e: MouseEvent) {
    if (!marks.length && !covMarks.length) return;
    const v = pos(),
      x = e.clientX - v.x + v.left,
      y = e.clientY - v.y + v.top;
    let next = -1,
      area = Infinity;
    marks.forEach(({ box: b }, i) => {
      if (
        b.width > 0 &&
        b.height > 0 &&
        x >= b.x &&
        x <= b.x + b.width &&
        y >= b.y &&
        y <= b.y + b.height &&
        b.width * b.height < area
      ) {
        next = i;
        area = b.width * b.height;
      }
    });
    let nextCov = -1;
    if (next < 0 && covMarks.length) {
      let covArea = Infinity;
      covMarks.forEach(({ box: b }, i) => {
        if (
          b.width > 0 &&
          b.height > 0 &&
          x >= b.x &&
          x <= b.x + b.width &&
          y >= b.y &&
          y <= b.y + b.height &&
          b.width * b.height < covArea
        ) {
          nextCov = i;
          covArea = b.width * b.height;
        }
      });
    }
    if (next !== hover || nextCov !== covHover) {
      hover = next;
      covHover = nextCov;
      schedule();
    }
  }
  function destroy() {
    observer.disconnect();
    sizeObserver.disconnect();
    cancelAnimationFrame(raf);
    removeEventListener("scroll", schedule, true);
    removeEventListener("resize", schedule);
    removeEventListener("mousemove", move);
    removeEventListener("pagehide", destroy);
    clearInterval(timer);
    host.remove();
    delete w.__webQA;
  }
  const observer = new MutationObserver(schedule);
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["style", "class", "hidden", "open"],
  });
  const sizeObserver = new ResizeObserver(schedule);
  sizeObserver.observe(document.body);
  const timer = setInterval(() => {
    if (location.href !== previous || !chrome.runtime?.id) destroy();
  }, 800);
  addEventListener("scroll", schedule, true);
  addEventListener("resize", schedule);
  addEventListener("mousemove", move);
  addEventListener("pagehide", destroy);
  function render(value: Action) {
    if (value.design) {
      const { tile: t, width, fit } = value.design;
      if (t.index === 1) onion.replaceChildren();
      const { region } = value.design;
      const factor = fit ? (region?.width ?? pos().width) / width : 1;
      onion.style.top = (region?.y ?? 0) + "px";
      onion.style.left = region
        ? region.x + "px"
        : fit
          ? "0"
          : (pos().width - width) / 2 + "px";
      {
        const im = new Image();
        im.src = t.image;
        im.style.cssText =
          "display:block;width:" +
          width * factor +
          "px;height:" +
          (t.yEnd - t.yStart) * factor +
          "px";
        onion.append(im);
      }
    }
    if (value.options) {
      const o = value.options;
      Object.assign(onion.style, {
        display: o.enabled ? "block" : "none",
        opacity: String(o.opacity / 100),
        transform: "translate(" + o.x + "px," + o.y + "px)",
      });
      host.style.setProperty(
        "mix-blend-mode",
        o.enabled ? o.blend : "normal",
        "important",
      );
    }
    if (value.coverage !== undefined) {
      covLayer.replaceChildren();
      origCov = value.coverage;
      covHover = -1;
      for (const item of origCov) {
        const style =
          item.status === "pass"
            ? "outline:1.5px solid #10b98199;background:#10b98118"
            : item.status === "diff"
              ? "outline:2px solid #ff4054cc;background:#ff405418"
              : item.status === "skipped"
                ? "outline:1.5px dashed #94a3b8b8;background:#94a3b816"
                : "outline:1.5px dashed #64748bcc;background:#64748b1a";
        node(
          covLayer,
          "position:absolute;border-radius:3px;transition:opacity .15s;" + style,
        );
      }
    }
    if (value.marks) {
      layer.replaceChildren();
      original = value.marks;
      version = value.version;
      hover = -1;
      chosen = -1;
      sizeObserver.disconnect();
      sizeObserver.observe(document.body);
      for (const mark of original) {
        const el = locate(mark.selector);
        if (el) sizeObserver.observe(el);
        node(
          layer,
          "position:absolute;border-radius:3px;transition:opacity .15s;" +
            (mark.pending
              ? "outline:2px dashed #ee9b21;background:#ee9b210a"
              : "outline:2px solid #ff4054;background:#ff40540a"),
        );
      }
    }
    if (value.select !== undefined) {
      hover = -1;
      chosen = value.select;
      const el = locate(original[chosen]?.selector);
      const b = original[chosen]?.box,
        v = pos();
      if (el)
        el.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
          inline: "nearest",
        });
      else if (b && w.__qaViewport)
        pane().scrollTo({ ...w.__qaViewport, behavior: "smooth" });
      else if (b)
        pane().scrollTo({
          top: Math.max(0, b.y + b.height / 2 - v.height * 0.45),
          left: Math.max(0, b.x + b.width / 2 - v.width / 2),
          behavior: "smooth",
        });
    }
    refresh();
  }
  w.__webQA = { render, destroy };
  render(a);
  return true;
}
