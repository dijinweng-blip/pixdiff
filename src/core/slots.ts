import type { StructureCheck } from "./landmarks";
import type { Box } from "./evidence";
import { midX, midY } from "./text-pairs";

export type Frame = Pick<Box, "x" | "y" | "width" | "height">;
export type Slot = { group: string; label: string; row: number };
type Row = { frame: Frame; words: Box[] };
type Run = {
  rows: Row[];
  x: number;
  width: number;
  height: number;
  pitch: number;
};
const median = (xs: number[]) =>
  xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const usable = (b: Box) => b.kind === "text" && !b.ignored && !!b.fontSize;
const near = (a: number, b: number, d: number) => Math.abs(a - b) <= d;
// Extract the repeated frame grid. Designer groups can overlap, be duplicated
// or be absent on individual rows. Fit a pitch from independent neighbours.
function runs(all: Box[], zone: Frame) {
  const columns: Box[][] = [];
  for (const b of all.filter(
    (b) =>
      b.kind === "container" &&
      b.width >= Math.min(100, zone.width * 0.55) &&
      b.height >= 22 &&
      b.height <= zone.height * 0.36 &&
      !b.ignored,
  )) {
    const column = columns.find(
      ([c]) =>
        near(b.x, c.x, 4) &&
        near(b.width, c.width, 6) &&
        near(b.height, c.height, 4),
    );
    if (!column) columns.push([b]);
    else if (!column.some((c) => near(c.y, b.y, 2))) column.push(b);
  }
  const words = all.filter(usable);
  const found: Run[] = [];
  for (const column of columns) {
    if (column.length < 3) continue;
    column.sort((l, r) => l.y - r.y);
    const { x, width, height } = column[0];
    const gaps = column.flatMap((b, i) => {
      const next = column.slice(i + 1).find((c) => c.y - b.y >= height - 3);
      return next && next.y - b.y < height * 1.8 ? [next.y - b.y] : [];
    });
    if (gaps.length < 2) continue;
    const pitch = median(gaps);
    let best: Row[] = [];
    for (const first of column.slice(0, 3)) {
      const rows: Row[] = [];
      let hits = 0;
      for (let y = first.y; y <= column.at(-1)!.y + 3; y += pitch) {
        const frame = column.find((b) => near(b.y, y, 3)) ?? {
          x,
          y,
          width,
          height,
        };
        if ("key" in frame) hits++;
        const content = words.filter(
          (w) =>
            midX(w) >= frame.x &&
            midX(w) < frame.x + frame.width &&
            midY(w) >= frame.y &&
            midY(w) < frame.y + frame.height,
        );
        if (content.length) rows.push({ frame, words: content });
      }
      if (hits >= 3 && hits >= rows.length * 0.6 && rows.length > best.length)
        best = rows;
    }
    if (best.length >= 3) found.push({ rows: best, x, width, height, pitch });
  }
  // Prefer the outer repeated frame over a nested wrapper of the same rows.
  return found.sort((a, b) => b.width * b.height - a.width * a.height);
}

type Cell = {
  x: number;
  right: number;
  y: number;
  font: number;
  row: number;
  box: Box;
};
type Column = {
  cells: Cell[];
  x: number;
  right: number;
  y: number;
  font: number;
};
function slots(run: Run) {
  const tracks: Cell[][] = [];
  for (const { frame, words } of run.rows) {
    const row = Math.round((frame.y - run.rows[0].frame.y) / run.pitch);
    for (const box of words) {
      const cell: Cell = {
        x: box.x - frame.x,
        right: frame.x + frame.width - box.x - box.width,
        y: midY(box) - frame.y,
        font: Number(box.fontSize),
        row,
        box,
      };
      const track = tracks.find(
        ([c]) =>
          near(c.y, cell.y, 3) &&
          near(c.font, cell.font, 1) &&
          (near(c.x, cell.x, 4) || near(c.right, cell.right, 4)),
      );
      if (track) track.push(cell);
      else tracks.push([cell]);
    }
  }
  const result: Column[] = [];
  for (const track of tracks) {
    const cells = track.filter(
      (c) => track.filter((k) => k.row === c.row).length === 1,
    );
    if (cells.length < Math.max(2, run.rows.length * 0.45)) continue;
    const med = (key: "x" | "y" | "right" | "font") =>
      median(cells.map((c) => c[key]));
    result.push({
      cells,
      x: med("x"),
      right: med("right"),
      y: med("y"),
      font: med("font"),
    });
  }
  return result;
}

export function repetition(
  left: Box[],
  right: Box[],
  d: Frame,
  a: Frame,
  zone: string,
) {
  const used = new Set<Box>(),
    locked = new Set<Box>();
  const pairs = new Map<Box, { target: Box; slot: Slot }>();
  const spacing: StructureCheck[] = [];
  const candidates = runs(right, a);
  for (const [i, l] of runs(left, d).entries()) {
    if (l.rows.some((row) => row.words.some((b) => locked.has(b)))) continue;
    const r = candidates.find(
      (r) =>
        !r.rows.some((row) => row.words.some((b) => used.has(b))) &&
        near(l.x - d.x, r.x - a.x, Math.max(12, d.width * 0.03)) &&
        (near(l.width, r.width, 16) ||
          near(l.width / d.width, r.width / a.width, 0.1)) &&
        near(l.height, r.height, Math.max(8, l.height * 0.22)) &&
        near(l.pitch, r.pitch, l.pitch * 0.25) &&
        near(
          l.rows[0].frame.y - d.y,
          r.rows[0].frame.y - a.y,
          Math.max(100, l.pitch * 2),
        ),
    );
    // Never send list text back through nearest-neighbour matching.
    l.rows.forEach((row) => row.words.forEach((b) => locked.add(b)));
    if (!r) continue;
    r.rows.forEach((row) => row.words.forEach((b) => used.add(b)));
    const L = slots(l),
      R = slots(r);
    const prior = pairs.size;
    const ranked = L.map((col) =>
      R.map((other) => {
        const dx = Math.min(
          Math.abs(col.x - other.x),
          Math.abs(col.right - other.right),
        );
        const dy = Math.abs(col.y / l.height - other.y / r.height) * l.height;
        const df = Math.abs(col.font - other.font);
        return {
          other,
          cost: dx + dy * 1.5 + df * 2,
          ok:
            dx <= 12 &&
            dy <= Math.min(9, l.height * 0.22) &&
            df <= Math.max(4, col.font * 0.25),
        };
      })
        .filter((m) => m.ok)
        .sort((a, b) => a.cost - b.cost),
    );
    for (const [j, col] of L.entries()) {
      const [first, next] = ranked[j];
      if (
        !first ||
        (next && next.cost - first.cost < 3) ||
        ranked.some(
          (list, k) =>
            k !== j &&
            list[0]?.other === first.other &&
            list[0].cost <= first.cost + 3,
        )
      )
        continue;
      const aux = col.right < l.width * 0.16 && col.x > l.width * 0.55;
      const lower = L.some((c) => c.y < col.y - 7 && near(c.x, col.x, 8));
      const label = aux
        ? "右侧辅助文字"
        : lower
          ? "次行文字"
          : col.font >= Math.max(...L.map((c) => c.font))
            ? "主标题"
            : "辅助文字";
      const group = zone + "-" + i + "-" + j;
      for (const cell of col.cells) {
        const match = first.other.cells.find((c) => c.row === cell.row);
        if (
          match &&
          Math.max(
            cell.box.height / match.box.height,
            match.box.height / cell.box.height,
          ) < 1.75
        )
          pairs.set(cell.box, {
            target: match.box,
            slot: { group, label, row: cell.row + 1 },
          });
      }
    }
    // Check actual neighbouring row frames only. Do not infer a gap from
    // synthetic frames used to bridge missing wrappers or changing baselines.
    const gap = (run: Run) => {
      const [one, two, three] = run.rows.map((row) => row.frame);
      if (
        ![one, two, three].every((f) => "key" in f) ||
        Math.abs(one.height - two.height) > 0.5 ||
        Math.abs(two.y - one.y - run.pitch) > 0.5 ||
        Math.abs(three.y - two.y - run.pitch) > 0.5
      )
        return;
      const value = two.y - one.y - one.height;
      if (value < 0 || value > run.height * 0.4) return;
      return {
        value,
        frame: {
          ...one,
          key: (one as Box).key,
          endSelector: (two as Box).selector,
          height: two.y + two.height - one.y,
        },
      };
    };
    const ld = gap(l),
      ra = gap(r);
    if (
      pairs.size - prior >= 6 &&
      ld &&
      ra &&
      Math.abs(ld.value - ra.value) >= 1.5 &&
      Math.abs(l.height - r.height) < 1
    ) {
      spacing.push({
        design: ld.frame,
        actual: ra.frame,
        title: "列表 · 相邻行间距",
        advice: "已核对连续三行外框，检查相邻行之间的留白。",
        metric: { property: "行间距", expected: ld.value, actual: ra.value },
      });
    }
  }
  return { pairs, locked, used, spacing };
}
