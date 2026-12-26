import type { Box } from "./core/evidence";
import { bounds, midX, midY } from "./core/text-pairs";

export type Anchor = {
  label: Box;
  dom: Box;
  repeated: boolean;
  copy?: boolean;
};
const parent = (b: Box) => b.selector?.split(">").slice(0, -1).join(">");
const sameStyle = (a: Box, b: Box) =>
  a.fontSize != null &&
  ["fontSize", "fontWeight", "lineHeight", "letterSpacing", "color"].every(
    (key) => a[key as keyof Box] === b[key as keyof Box],
  );

function similarLabel(left: string, right: string) {
  const n = Math.max(2, Math.ceil(Math.max(left.length, right.length) / 2));
  return (
    left.slice(0, n) === right.slice(0, n) || left.slice(-n) === right.slice(-n)
  );
}

// Recover one changed label only if it lies between two independently
// identified siblings in the same row. Never zip whole rows by ordinal.
export function changedLabels(
  words: Box[],
  dom: Box[],
  anchors: Anchor[],
): Anchor[] {
  const known = new Map(
    anchors.filter((p) => !p.repeated).map((p) => [p.label, p.dom]),
  );
  const ordered = [...words].sort((a, b) => midY(a) - midY(b) || a.x - b.x);
  const result: Anchor[] = [];
  for (let i = 1; i + 1 < ordered.length; i++) {
    const [l, b, r] = ordered.slice(i - 1, i + 2);
    const left = known.get(l),
      right = known.get(r);
    if (
      !left ||
      !right ||
      !parent(left) ||
      parent(left) !== parent(right) ||
      !sameStyle(l, b) ||
      !sameStyle(b, r) ||
      Math.abs(midY(r) - midY(l)) > 2 ||
      l.x + l.width > b.x ||
      b.x + b.width > r.x ||
      Math.abs(midY(left) - midY(right)) > 2 ||
      !b.text ||
      !/\p{L}/u.test(b.text) ||
      b.text.length < 3 ||
      b.text.length > 24 ||
      known.has(b)
    )
      continue;
    const siblings = dom.filter(
      (t) =>
        t.selector &&
        parent(t) === parent(left) &&
        midX(t) > midX(left) &&
        midX(t) < midX(right) &&
        Math.abs(midY(t) - midY(left)) <= 2,
    );
    if (siblings.length !== 1) continue;
    const a = siblings[0];
    if (
      !a.text ||
      a.text.length < 3 ||
      Math.abs(a.text.length - b.text.length) > 2 ||
      a.text === b.text ||
      !sameStyle(left, a) ||
      !sameStyle(a, right) ||
      Math.abs(
        (midX(a) - midX(left)) / (midX(right) - midX(left)) -
          (midX(b) - midX(l)) / (midX(r) - midX(l)),
      ) > 0.1 ||
      !similarLabel(a.text, b.text) ||
      words.some((t) => t.text === a.text) ||
      dom.some((t) => t.text === b.text)
    )
      continue;
    result.push({ label: b, dom: a, repeated: false, copy: true });
  }
  return result;
}

// A design paragraph may have one layer per line. Require adjacent, aligned
// lines with identical typography and a nearly exact, unique DOM paragraph.
export function paragraphs(
  words: Box[],
  dom: Box[],
  anchors: Anchor[],
): Anchor[] {
  const result: Anchor[] = [];
  const used = new Set(anchors.map((p) => p.label));
  const blocks = dom.filter(
    (a) =>
      a.selector &&
      a.text &&
      a.text.length >= 40 &&
      !anchors.some((p) => p.dom === a),
  );
  const claims = new Map<Box, Anchor[]>();
  const ownership = new Map<Box, number>();
  const sources = new Map<Anchor, Box[]>();
  for (let i = 0; i < words.length; i++) {
    const first = words[i];
    if (!first.text || first.text.length < 12 || used.has(first)) continue;
    const lines = [first];
    for (let j = i + 1; j < Math.min(i + 16, words.length); j++) {
      const b = words[j],
        prev = lines.at(-1)!;
      if (
        !b.text ||
        used.has(b) ||
        !sameStyle(first, b) ||
        Math.abs(b.x - first.x) > 2 ||
        Math.abs(b.height - first.height) > 2 ||
        b.y - prev.y < prev.height * 0.8 ||
        b.y - prev.y > prev.height * 1.6
      )
        break;
      lines.push(b);
      const text = lines.map((t) => t.text).join("");
      if (text.length > 2048) break;
      if (text.length < 40) continue;
      const candidates = blocks.filter((a) => {
        const s = a.text!;
        if (
          !s.startsWith(text.slice(0, 8)) ||
          !s.endsWith(text.slice(-8)) ||
          Math.abs(s.length - text.length) > 4
        )
          return false;
        let lo = 0,
          hi = 0;
        while (lo < s.length && s[lo] === text[lo]) lo++;
        while (
          hi < Math.min(s.length, text.length) - lo &&
          s.at(-1 - hi) === text.at(-1 - hi)
        )
          hi++;
        return Math.max(s.length, text.length) - hi - lo <= 4;
      });
      if (candidates.length !== 1) continue;
      const a = candidates[0],
        label = { ...first, ...bounds(lines), members: lines.length, text };
      const list = claims.get(a) ?? [];
      const claim = { label, dom: a, repeated: false, copy: text !== a.text };
      list.push(claim);
      sources.set(claim, [...lines]);
      for (const line of lines)
        ownership.set(line, (ownership.get(line) ?? 0) + 1);
      claims.set(a, list);
    }
  }
  for (const list of claims.values())
    if (
      list.length === 1 &&
      sources.get(list[0])!.every((b) => ownership.get(b) === 1)
    )
      result.push(list[0]);
  return result;
}
