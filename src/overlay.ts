import type { Box } from "./core/evidence";
import type { Tile } from "./core/tiles";
export type Mark = {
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
  marks?: Mark[];
  select?: number;
  options?: Options;
  design?: { width: number; tile: Tile; fit: boolean };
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
  const layer = node(stage, "position:absolute;inset:0");
  const tip = node(
    shadow,
    "display:none;position:absolute;max-width:min(305px,90vw);font:500 13px/1.55 system-ui;white-space:pre-line;overflow-wrap:anywhere;color:white;background:#111827f5;padding:9px 13px;border:1px solid #ffffff26;border-radius:9px;box-shadow:0 6px 22px #0003",
  );
  let marks: Mark[] = [],
    chosen = -1,
    hover = -1,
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
    const idx = hover >= 0 ? hover : chosen,
      m = marks[idx];
    for (let i = 0; i < layer.children.length; i++)
      (layer.children[i] as HTMLElement).style.opacity =
        idx < 0 || i === idx ? "1" : ".06";
    tip.style.display = "none";
    if (!m) return;
    const { x, y, width, height } = m.box,
      top = y - v.top + v.y,
      left = x - v.left + v.x;
    if (
      top + height < v.y ||
      top > v.y + v.height ||
      left + width < 0 ||
      left > innerWidth
    )
      return;
    tip.textContent = m.title.slice(0, 70) + "\n" + m.detail.slice(0, 148);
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
    if (!marks.length) return;
    const v = pos(),
      x = e.clientX - v.x + v.left,
      y = e.clientY - v.y + v.top;
    let next = -1,
      area = Infinity;
    marks.forEach(({ box: b }, i) => {
      if (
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
    if (next !== hover) {
      hover = next;
      schedule();
    }
  }
  function destroy() {
    cancelAnimationFrame(raf);
    removeEventListener("scroll", schedule, true);
    removeEventListener("resize", schedule);
    removeEventListener("mousemove", move);
    removeEventListener("pagehide", destroy);
    clearInterval(timer);
    host.remove();
    delete w.__webQA;
  }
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
      const factor = fit ? pos().width / width : 1;
      onion.style.left = fit ? "0" : (pos().width - width) / 2 + "px";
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
    if (value.marks) {
      layer.replaceChildren();
      marks = value.marks;
      hover = -1;
      chosen = -1;
      for (const { box: b } of marks) {
        node(
          layer,
          "position:absolute;outline:2px solid #ff4054;background:#ff40540a;border-radius:3px;left:" +
            b.x +
            "px;top:" +
            b.y +
            "px;width:" +
            b.width +
            "px;height:" +
            b.height +
            "px",
        );
      }
    }
    if (value.select !== undefined) {
      hover = -1;
      chosen = value.select;
      const b = marks[chosen]?.box,
        v = pos();
      if (b && w.__qaViewport)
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
