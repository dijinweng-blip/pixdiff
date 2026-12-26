import { inspectElements } from "./locators";
import { splitPage } from "./core/segments";
function measure() {
  if (
    window.visualViewport?.scale !== 1 ||
    document.visibilityState !== "visible"
  )
    throw Error("请恢复缩放并保持前台");
  const boxes = [],
    keys = new Map();
  // IDs exist only in Chrome's isolated world. Ordinals alone shift when a carousel inserts a slide.
  const ids = (window.__sketchMeasureIds ??= { nodes: new WeakMap(), next: 0 });
  const identities = [];
  // Only viewport captures need live tracking. Cache paths per parent to
  // avoid rescanning large lists, keeping all references in the isolated world.
  const paths = new Map([[document.body, "body"]]);
  function path(el) {
    if (paths.has(el)) return paths.get(el);
    const parent = el.parentElement;
    if (!parent) return "";
    const base = path(parent);
    if (!base) return "";
    let i = 0;
    for (const child of parent.children)
      paths.set(child, base + ">:nth-child(" + ++i + ")");
    return paths.get(el);
  }
  const live =
    window.__qaViewport &&
    (window.__qaLive ??= {
      id: crypto.getRandomValues(new Uint32Array(4)).join("-"),
      nodes: new Map(),
    });
  // Items scrolled under a chat header can still intersect the window.
  // Exclude fully clipped rows without shrinking partial rows' measured sizes.
  const clips = new Map();
  const clipped = (el, rect) => {
    for (
      let parent = el.parentElement;
      parent && parent !== document.body;
      parent = parent.parentElement
    ) {
      if (!clips.has(parent)) {
        const css = getComputedStyle(parent);
        const clipX = css.overflowX !== "visible";
        const clipY = css.overflowY !== "visible";
        clips.set(
          parent,
          clipX || clipY
            ? { clipX, clipY, rect: parent.getBoundingClientRect() }
            : null,
        );
      }
      const clip = clips.get(parent);
      if (!clip) continue;
      const r = clip.rect;
      if (
        (clip.clipX && (rect.right <= r.left || rect.left >= r.right)) ||
        (clip.clipY && (rect.bottom <= r.top || rect.top >= r.bottom))
      )
        return true;
    }
    return false;
  };
  const color = (c) => {
    const m = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(c);
    if (m)
      return (
        "#" +
        m
          .slice(1)
          .map((n) => Number(n).toString(16).padStart(2, "0"))
          .join("")
      );
  };
  for (const el of document.querySelectorAll("body *")) {
    const rect = el.getBoundingClientRect();
    const { x, y, width, height } = rect;
    if (
      !width ||
      !height ||
      x >= innerWidth ||
      y >= innerHeight ||
      x + width <= 0 ||
      y + height <= 0
    )
      continue;
    const css = getComputedStyle(el);
    if (
      css.visibility !== "visible" ||
      (window.__qaViewport &&
        css.position !== "fixed" &&
        css.position !== "absolute" &&
        clipped(el, rect)) ||
      css.opacity === "0" ||
      (el.checkVisibility && !el.checkVisibility({ opacityProperty: true }))
    )
      continue;
    const key = "@dom-" + boxes.length;
    const item = {
      key,
      x,
      y,
      width,
      height,
      ignored:
        !!el.closest("[data-dynamic]") ||
        (css.transform !== "none" &&
          css.transform !== "matrix(1, 0, 0, 1, 0, 0)"),
    };
    const role = {
      BUTTON: "按钮",
      INPUT: "输入框",
      TEXTAREA: "输入框",
      HEADER: "页头",
      FOOTER: "页脚",
      NAV: "导航",
      IMG: "插图",
      A: "链接",
      H1: "标题",
      H2: "标题",
      H3: "标题",
      H4: "标题",
      UL: "列表",
      OL: "列表",
    }[el.tagName];
    if (role) item.role = role;
    keys.set(el, key);
    if (keys.has(el.parentElement)) item.parent = keys.get(el.parentElement);
    if (css.boxShadow) item.shadow = css.boxShadow;
    if (css.borderRadius === "50%" && Math.abs(width - height) < 0.5)
      item.radius = Math.min(width, height) / 2;
    if (css.borderRadius.endsWith("px") && !css.borderRadius.includes(" "))
      item.radius = parseFloat(css.borderRadius);
    if (
      css.borderWidth.endsWith("px") &&
      !css.borderWidth.includes(" ") &&
      css.borderStyle === "solid"
    ) {
      item.borderWidth = parseFloat(css.borderWidth);
      item.borderColor = color(css.borderColor);
    } else if (css.borderStyle === "none") item.borderWidth = 0;
    if (el.matches("button,[role=button]")) {
      item.role = "按钮";
      item.insetLeft = parseFloat(css.paddingLeft);
      item.insetRight = parseFloat(css.paddingRight);
      item.align = { center: "居中", left: "左对齐", right: "右对齐" }[
        css.textAlign
      ];
    }
    if (css.backgroundImage === "none")
      item.background = color(css.backgroundColor);
    if (
      el.matches?.("button,input,textarea") ||
      [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())
    ) {
      item.fontSize = parseFloat(css.fontSize);
      item.fontWeight = parseFloat(css.fontWeight);
      item.color = color(css.color);
    }
    const tag = el.tagName;
    const icon =
      tag?.toLowerCase() === "svg" ||
      /iconfont|material (icons|symbols)|font ?awesome/i.test(css.fontFamily);
    const picture =
      tag === "IMG" ||
      tag === "CANVAS" ||
      tag === "VIDEO" ||
      css.backgroundImage?.includes("url(");
    const nodes = [...el.childNodes].filter(
      (n) => n.nodeType === 3 && n.nodeValue.trim(),
    );
    const text = nodes
      .map((n) => n.nodeValue)
      .join("")
      .replace(/\s+/gu, " ")
      .trim();
    item.kind =
      icon || (picture && Math.max(width, height) <= 96)
        ? "icon"
        : picture
          ? "image"
          : text
            ? "text"
            : "container";
    if (
      text &&
      !icon &&
      !el.closest(
        "input,textarea,select,option,[contenteditable],[data-private],script,style,noscript",
      )
    ) {
      if (text.length > 2048 && Array.from(text).length > 2048)
        item.textOmitted = true;
      else item.text = text;
      if (
        !el.matches?.("button,a,[role=button]") &&
        !item.background &&
        !parseFloat(css.borderWidth) &&
        nodes.length === 1 &&
        document.createRange
      ) {
        const range = document.createRange();
        range.selectNodeContents(nodes[0]);
        const lines = range.getClientRects();
        if (lines.length === 1 && lines[0].width && lines[0].width < width) {
          item.x = lines[0].x;
          item.width = lines[0].width;
        }
      }
    }
    if (item.fontSize) {
      if (css.lineHeight?.endsWith("px"))
        item.lineHeight = parseFloat(css.lineHeight);
      if (css.letterSpacing === "normal") item.letterSpacing = 0;
      else if (css.letterSpacing?.endsWith("px"))
        item.letterSpacing = parseFloat(css.letterSpacing);
    }
    if (
      el.closest(
        "[aria-roledescription=carousel],.swiper-slide,[data-carousel],.slick-slide,[class*=carousel]",
      )
    )
      item.carousel = true;
    if (
      el.matches?.("input:placeholder-shown,textarea:placeholder-shown") &&
      !el.closest("[data-private]") &&
      el.placeholder?.trim()
    ) {
      const pseudo = getComputedStyle(el, "::placeholder");
      item.kind = "text";
      if (Array.from(el.placeholder).length <= 2048)
        item.text = el.placeholder.trim().replace(/\s+/gu, " ");
      else item.textOmitted = true;
      item.color = color(pseudo.color);
      item.fontSize = parseFloat(pseudo.fontSize);
      item.fontWeight = parseFloat(pseudo.fontWeight);
      item.lineHeight = pseudo.lineHeight.endsWith("px")
        ? parseFloat(pseudo.lineHeight)
        : undefined;
    }
    if (!ids.nodes.has(el)) ids.nodes.set(el, ++ids.next);
    {
      const selector = path(el);
      if (selector && selector.length <= 1024) {
        item.selector = selector;
        if (live && !live.nodes.has(selector))
          live.nodes.set(selector, { ref: new WeakRef(el), text: item.text });
      }
    }
    identities.push(ids.nodes.get(el));
    boxes.push(item);
    if (boxes.length > 10000) throw Error("页面过大，请按模块采集");
  }
  return {
    boxes,
    width: innerWidth,
    height: innerHeight,
    identities,
    liveId: live?.id,
    stamp: [
      performance.timeOrigin,
      scrollX,
      scrollY,
      devicePixelRatio,
      window.__sketchFollowScroll?.node?.scrollTop,
      window.__sketchFollowScroll?.node?.scrollLeft,
    ],
  };
}

async function active() {
  return (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
}
// Guard the frame, not every animation. A moving node cannot be trusted for pixel evidence.
function snapshotBoxes(before, after) {
  if (before.id !== after.id) throw Error("页面已重新加载，请重新采集");
  if (
    before.width !== after.width ||
    before.height !== after.height ||
    JSON.stringify(before.stamp) !== JSON.stringify(after.stamp)
  )
    throw Error("采集时视口或滚动位置改变，请保持页面静止后重试");
  const same = new Map(
    after.boxes.map((box, i) => [after.identities?.[i] ?? box.key, box]),
  );
  const fields = [
    "x",
    "y",
    "width",
    "height",
    "fontSize",
    "fontWeight",
    "lineHeight",
    "letterSpacing",
    "text",
    "textOmitted",
    "kind",
    "radius",
    "shadow",
    "insetLeft",
    "insetRight",
    "align",
    "borderWidth",
    "borderColor",
    "color",
    "background",
  ];
  return before.boxes.map((box, i) => {
    const end = same.get(before.identities?.[i] ?? box.key);
    if (
      !end ||
      end.ignored ||
      fields.some(
        (k) =>
          box[k] !== end[k] &&
          !((k === "x" || k === "y") && Math.abs(box[k] - end[k]) <= 0.5),
      )
    )
      return { ...box, ignored: true };
    // A sibling can be inserted during capture. Use the path from the last
    // measurement of this same node, never a path from a previous DOM order.
    return box.selector === end.selector
      ? box
      : { ...box, selector: end.selector };
  });
}
// Runs in the isolated world. A scroll can start a delayed reveal on an
// ancestor of the measured nodes. Do not pause or seek page animations.
export async function waitForEntrance() {
  const pending = [];
  for (const animation of document.getAnimations?.() ?? []) {
    const effect = animation.effect;
    const target = effect?.target;
    if (
      !target?.getBoundingClientRect ||
      animation.playState !== "running" ||
      !Number.isFinite(effect.getComputedTiming?.().endTime)
    )
      continue;
    const r = target.getBoundingClientRect();
    if (
      r.bottom <= 0 ||
      r.right <= 0 ||
      r.top >= innerHeight ||
      r.left >= innerWidth
    )
      continue;
    pending.push(animation.finished);
  }
  if (!pending.length) return;
  let timer;
  await Promise.race([
    Promise.allSettled(pending),
    new Promise((resolve) => {
      timer = setTimeout(resolve, 1200);
    }),
  ]);
  clearTimeout(timer);
}

export async function snapshot(tab, stitching = false) {
  if (!/^https?:\/\//.test(tab.url))
    throw Error("仅支持获授权的 HTTP 或 HTTPS 测试页面");
  const read = async () => {
    const live = await active();
    if (live.id !== tab.id || live.url !== tab.url) throw Error("标签发生变化");
    const [frame] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: measure,
    });
    if (!frame.result) throw Error("页面不可读，请恢复缩放并保持前台");
    return { id: frame.documentId, ...frame.result };
  };
  if (stitching)
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: waitForEntrance,
    });
  const before = await read();
  const uri = await chrome.tabs.captureVisibleTab(tab.windowId, {
    format: "png",
  });
  const after = await read();
  const boxes = snapshotBoxes(before, after);
  // Preserve structural paths for overlay tracking and region ancestry.
  // In the isolated world the framework's development metadata is invisible.
  if (boxes.some((box) => box.selector && !box.ignored)) {
    try {
      const [lookup] = await chrome.scripting.executeScript({
        target: { tabId: tab.id, documentIds: [before.id] },
        world: "MAIN",
        func: inspectElements,
        args: [boxes.map((b) => (b.ignored ? "" : b.selector || ""))],
      });
      if (Array.isArray(lookup?.result))
        boxes.forEach((box, i) => {
          const info = lookup.result[i];
          for (const key of ["semantic", "component"]) {
            const value = info?.[key];
            if (
              typeof value === "string" &&
              value.length <= 360 &&
              !/[\x00-\x1f`]/.test(value)
            )
              box[key] = value;
          }
        });
    } catch {
      // A restricted or navigating document still has its isolated-world path.
    }
  }
  const bitmap = await createImageBitmap(await (await fetch(uri)).blob());
  const { width, height } = before;
  const scale = bitmap.width / width;
  const delta = Math.abs(scale * height - bitmap.height);
  bitmap.close();
  if (delta > 2) throw Error("视口变化，请重试");
  const shot = {
    version: before.liveId ?? crypto.randomUUID(),
    image: uri,
    scale,
    width,
    height,
    boxes,
  };
  // Keep the settled pane location internal to stitching, outside the capture payload.
  if (stitching) shot.paneTop = before.stamp[4];
  return shot;
}

// Runs in the extension's isolated world. Restore even if its worker disappears.
function pane(action, offset = 0, designHeight = 0, imageWidth = 0) {
  const key = "__sketchFollowScroll";
  if (action === "start") {
    window[key]?.restore();
    // Scale Retina exports down. Only upscale very tall thumbnails (e.g.
    // Figma's 1024px preview) so ordinary single-screen images stay put.
    if (
      imageWidth > innerWidth ||
      (imageWidth > 0 && designHeight >= imageWidth * 3)
    )
      designHeight *= innerWidth / imageWidth;
    const rootNode = document.scrollingElement;
    if (!rootNode) throw Error("页面尚未加载完成");
    delete window.__qaPane;
    delete window.__qaViewport;
    delete window.__qaLive;
    const viewport = () => {
      window.__qaViewport = { left: scrollX, top: scrollY };
      return { viewport: true };
    };
    if (designHeight <= Math.max(innerHeight * 1.25, 1100)) return viewport();

    // A scrollable conversation or table is not the page. Prefer the root,
    // then consider only an actually visible, wide primary scroll surface.
    const overflow = (el) => el.scrollHeight > el.clientHeight + 2;
    let node = rootNode;
    if (
      !overflow(rootNode) ||
      /hidden|clip/.test(getComputedStyle(rootNode).overflowY)
    ) {
      let best = 0;
      for (const el of document.querySelectorAll("body *")) {
        if (el.clientWidth < innerWidth * 0.75 || !overflow(el)) continue;
        const css = getComputedStyle(el);
        if (
          !/scroll|auto/.test(css.overflowY) ||
          css.visibility !== "visible" ||
          (el.checkVisibility && !el.checkVisibility({ opacityProperty: true }))
        )
          continue;
        const r = el.getBoundingClientRect();
        if (
          r.width < innerWidth * 0.75 ||
          r.top < 0 ||
          r.bottom > innerHeight + 1 ||
          r.left < 0 ||
          r.right > innerWidth + 1
        )
          continue;
        const size = el.clientWidth * el.clientHeight;
        if (size > best) {
          node = el;
          best = size;
        }
      }
      if (!best) return viewport();
    }
    window.__qaPane = node;
    const r = node.getBoundingClientRect(),
      root = node === document.scrollingElement;
    const bounds = {
      viewport: false,
      x: root ? 0 : r.left + node.clientLeft,
      y: root ? 0 : r.top + node.clientTop,
      width: node.clientWidth,
      height: node.clientHeight,
      total: node.scrollHeight,
    };
    const saved = new Map(),
      start = node.scrollTop;
    // Browser scroll anchoring can move the capture by a pixel while lazy content settles.
    const anchor = node.style?.getPropertyValue?.("overflow-anchor");
    const priority = node.style?.getPropertyPriority?.("overflow-anchor");
    if (anchor !== undefined)
      node.style.setProperty("overflow-anchor", "none", "important");
    const restore = () => {
      if (anchor) node.style.setProperty("overflow-anchor", anchor, priority);
      else if (anchor !== undefined)
        node.style.removeProperty("overflow-anchor");
      clearTimeout(window[key]?.timer);
      for (const [el, value] of saved) {
        // Flush Chrome's pending CSSOM serialization before removing the attribute.
        if (value === null) {
          el.getAttribute("style");
          el.removeAttribute("style");
        } else el.setAttribute("style", value);
      }
      node.scrollTo({ top: start, behavior: "instant" });
      delete window[key];
    };
    window[key] = {
      node,
      saved,
      bounds,
      restore,
      timer: setTimeout(restore, 60000),
    };
    return bounds;
  }
  const state = window[key];
  if (!state) return null;
  if (action === "restore") {
    state.restore();
    return;
  }
  clearTimeout(state.timer);
  state.timer = setTimeout(state.restore, 60000);
  if (offset > 0)
    for (const el of document.querySelectorAll("body *")) {
      if (el === state.node || el.contains(state.node) || state.saved.has(el))
        continue;
      if (["fixed", "sticky"].includes(getComputedStyle(el).position)) {
        state.saved.set(el, el.getAttribute("style"));
        el.style.setProperty("visibility", "hidden", "important");
      }
    }
  state.node.scrollTo({ top: offset, behavior: "instant" });
  return state.node.scrollTop;
}
function sliceAt(bounds, filled, top) {
  const skip = filled - top;
  if (skip < 0 || skip >= bounds.height)
    throw Error("滚动区域发生变化，已取消拼接");
  return { skip, take: Math.min(bounds.height - skip, bounds.total - filled) };
}
export function outputScaleFor(width, height, scale) {
  const fits = (s) => {
    const w = Math.round(width * s),
      h = Math.round(height * s);
    return w <= 16384 && h <= 16384 && w * h <= 32e6;
  };
  if (fits(scale) && width * height * scale * scale <= 32e6) return scale;
  if (scale >= 1 && fits(1)) return 1;
  let hi = Math.min(
    scale,
    1,
    16384 / width,
    16384 / height,
    Math.sqrt(32e6 / (width * height)),
  );
  // Checking rounded dimensions matters at the 32 MP boundary.
  let lo = 0;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}
// Freeze the initial extent: lazy/infinite lists must not move the finish line.
export async function prepareCapture(tab, designHeight, imageWidth = 0) {
  const move = async (action, offset = 0) =>
    (
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: pane,
        args: [action, offset, designHeight, imageWidth],
      })
    )[0].result;
  const bounds = await move("start");
  if (!bounds) throw Error("无法读取页面尺寸，请确认页面已加载并允许扩展访问");
  return { bounds, move };
}
export async function longPage({ bounds: b, move }, tab, deliver, progress) {
  let sent = 0;
  try {
    if (!b?.width || !b.height) throw Error("滚动区域不可用");
    const parts = splitPage(b.total);
    const captureGroupId = crypto.randomUUID();
    let last;
    for (const part of parts) {
      await progress?.(part);
      const shot = await stitch(tab, b, move, part);
      if (part.total > 1)
        Object.assign(shot, {
          segment: part,
          captureGroupId,
          totalWidth: b.width,
          totalHeight: part.index === part.total ? part.yEnd : b.total,
        });
      last = await deliver(shot);
      if (last?.error)
        return { ...last, error: "已采集 " + sent + " 段 · " + last.error };
      sent++;
    }
    return last;
  } catch (e) {
    if (sent) throw Error("已采集 " + sent + " 段 · " + e.message);
    throw e;
  } finally {
    await move("restore");
  }
}
async function stitch(tab, b, move, part) {
  const { yStart } = part;
  let yEnd = part.yEnd;
  let height = yEnd - yStart;
  let filled = yStart,
    canvas,
    outputScale,
    limited = false;
  const boxes = [];
  while (filled < yEnd) {
    const moved = await move("move", filled);
    if (typeof moved !== "number") throw Error("采集已中断");
    await new Promise((r) => setTimeout(r, filled === 0 ? 620 : 660));
    const shot = await snapshot(tab, true);
    const top = shot.paneTop ?? moved;
    // The last scroll can clamp a CSS pixel short after lazy layout/Retina rounding.
    // Never invent pixels or make a second scroll to a position we cannot reach.
    const end = Math.floor(top + b.height);
    if (
      part.index === part.total &&
      top < filled &&
      end > filled &&
      end < yEnd &&
      yEnd - end <= 2 &&
      splitPage(end).length === part.total
    ) {
      yEnd = part.yEnd = end;
      height = yEnd - yStart;
      if (canvas) {
        const trimmed = new OffscreenCanvas(
          canvas.width,
          Math.round(height * outputScale),
        );
        trimmed.getContext("2d").drawImage(canvas, 0, 0);
        canvas = trimmed;
      }
    }
    if (!canvas) {
      outputScale = outputScaleFor(b.width, height, shot.scale);
      canvas = new OffscreenCanvas(
        Math.round(b.width * outputScale),
        Math.round(height * outputScale),
      );
    }
    const { skip, take } = sliceAt({ ...b, total: yEnd }, filled, top);
    const bitmap = await createImageBitmap(
      await (await fetch(shot.image)).blob(),
    );
    const y = Math.round((filled - yStart) * outputScale);
    try {
      canvas
        .getContext("2d")
        .drawImage(
          bitmap,
          b.x * shot.scale,
          (b.y + skip) * shot.scale,
          b.width * shot.scale,
          take * shot.scale,
          0,
          y,
          canvas.width,
          Math.round((filled + take - yStart) * outputScale) - y,
        );
    } finally {
      bitmap.close();
    }
    for (const box of shot.boxes) {
      const x = box.x - b.x,
        y = box.y - b.y + top;
      if (x < 0 || x >= b.width || y < filled || y >= filled + take) continue;
      if (boxes.length >= 10000) {
        limited = true;
        break;
      }
      boxes.push({
        ...box,
        x,
        y: y - yStart,
        key: "@dom-" + boxes.length,
        parent: undefined,
      });
    }
    filled += take;
  }
  const image = await encode(canvas);
  return {
    width: b.width,
    height,
    image,
    scale: outputScale,
    truncated: limited,
    boxes,
    version: crypto.randomUUID(),
  };
}

async function encode(canvas) {
  const blob = await canvas.convertToBlob({ type: "image/png" });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
