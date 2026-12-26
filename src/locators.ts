// Chrome serializes this function into MAIN. Keep it self-contained, read-only,
// and return strings only. Never expose component props, state or source code.
export function inspectElements(paths: string[]) {
  const unique = new Map<string, Element | null>();
  const usable = (value: string | null): value is string =>
    !!value && value.length <= 100 && !/[\x00-\x1f`]/.test(value);
  function candidates(el: Element) {
    const tag = el.localName;
    const result: string[] = [];
    const test = el.getAttribute("data-testid");
    const aria = el.getAttribute("aria-label");
    const quote = (s: string) => JSON.stringify(s);
    if (usable(test)) result.push("[data-testid=" + quote(test) + "]");
    if (
      usable(el.id) &&
      !/^(?:[:]|radix-|headlessui-|[0-9a-f]{8}-|_?r_\w+_)|\d{6,}/i.test(el.id)
    )
      result.push("#" + CSS.escape(el.id));
    for (const name of el.classList) {
      if (
        usable(name) &&
        /^[a-z][\w-]{2,}$/i.test(name) &&
        !/^(?:css-|sc-|jsx-|active$|disabled$|selected$|hidden$|flex$|grid$|relative$|absolute$|[whpm]-)|[_-][a-z0-9]{6,}\d[a-z0-9]*$/i.test(
          name,
        )
      )
        result.push(tag + "." + name);
    }
    if (
      usable(aria) &&
      !el.closest?.("[data-private],input,textarea,[contenteditable]")
    )
      result.push(tag + "[aria-label=" + quote(aria) + "]");
    return result;
  }
  // One document pass also counts hidden duplicates.
  for (const el of document.querySelectorAll(
    "[data-testid],[id],[class],[aria-label]",
  )) {
    for (const key of candidates(el))
      unique.set(key, unique.has(key) ? null : el);
  }
  // Resolve a short, unique path from the closest named ancestor before
  // falling back to the full ordinal chain. Test sibling uniqueness locally.
  function scoped(el: Element) {
    const suffix: string[] = [];
    let node: Element | null = el;
    for (let depth = 0; node && depth < 9; depth++) {
      const anchor = candidates(node).find((key) => unique.get(key) === node);
      if (anchor) return [anchor, ...suffix].join(" > ");
      const parent: Element | null = node.parentElement;
      if (!parent || parent === document.body || parent.children.length > 200)
        break;
      const tag = node.localName;
      const siblings = Array.from(parent.children).filter(
        (s) => s.localName === tag,
      );
      const named = candidates(node).find(
        (key) => !siblings.some((s) => s !== node && s.matches(key)),
      );
      const part =
        named ||
        (siblings.length === 1
          ? tag
          : tag + ":nth-of-type(" + (siblings.indexOf(node) + 1) + ")");
      suffix.unshift(part);
      node = parent;
    }
  }
  function component(el: Element) {
    const own = (o: unknown, key: string) =>
      o == null ? undefined : Object.getOwnPropertyDescriptor(o, key)?.value;
    function source(name: unknown, file: unknown, line?: unknown) {
      if (typeof file !== "string" || /[\x00-\x1f`<>]/.test(file)) return;
      // Strip absolute parent paths (in particular the OS account name).
      const path = file.replace(/\\/g, "/").split(/[?#]/)[0];
      const relative =
        path.match(/(?:^|\/)((?:src|app|components|pages)\/.+)$/)?.[1] ??
        path.split("/").pop();
      if (
        !relative ||
        relative.length > 240 ||
        !/\.(?:[jt]sx?|vue|mjs)$/i.test(relative)
      )
        return;
      const label =
        typeof name === "string" && /^[\w$.-]{1,80}$/.test(name)
          ? name
          : relative.split("/").pop()!.split(".")[0];
      return (
        label +
        " (" +
        relative +
        (typeof line === "number" && Number.isSafeInteger(line) && line > 0
          ? ":" + line
          : "") +
        ")"
      );
    }
    for (
      let node: Element | null = el, i = 0;
      node && i < 12;
      node = node.parentElement, i++
    ) {
      const vue = own(node, "__vueParentComponent");
      const type = own(vue, "type");
      const v = source(
        own(type, "name") ?? own(type, "__name"),
        own(type, "__file"),
      );
      if (v) return v;
      const key = Object.getOwnPropertyNames(node).find((k) =>
        k.startsWith("__reactFiber$"),
      );
      if (!key) continue;
      let fiber = own(node, key);
      let debug;
      const stack = own(own(fiber, "_debugStack"), "stack");
      for (let j = 0; fiber && j < 40; j++, fiber = own(fiber, "return")) {
        const kind = own(fiber, "type");
        debug ??= own(fiber, "_debugSource");
        if (typeof kind === "string") continue;
        const fn = own(kind, "render") ?? own(kind, "type") ?? kind;
        const name =
          own(kind, "displayName") ?? own(fn, "displayName") ?? own(fn, "name");
        if (name && debug)
          return source(name, own(debug, "fileName"), own(debug, "lineNumber"));
        // Some React 19 development builds use a creation stack instead.
        if (typeof name === "string" && typeof stack === "string") {
          const frame = stack
            .split("\n", 24)
            .find((s) => s.trim().startsWith("at " + name + " ("));
          const pos = frame?.match(/\((.+):(\d+):\d+\)$/);
          if (pos) return source(name, pos[1], Number(pos[2]));
        }
      }
      if (debug)
        return source(
          undefined,
          own(debug, "fileName"),
          own(debug, "lineNumber"),
        );
      break;
    }
  }
  return paths.map((path) => {
    try {
      if (!path) return null;
      let el: Element = document.body;
      for (const match of path.matchAll(/:nth-child\((\d+)\)/g)) {
        el = el.children[Number(match[1]) - 1];
        if (!el) return null;
      }
      const semantic = scoped(el);
      try {
        return { semantic, component: component(el) };
      } catch {
        return { semantic };
      }
    } catch {
      return null;
    }
  });
}
