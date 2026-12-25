import { translator, type Language } from "./i18n";
import { useRef, useState, type PointerEvent } from "react";
import { tilesIn } from "./core/tiles";
import { type Rect, differences } from "./core/closeup";
import type { Capture } from "./core/evidence";
import type { Finding } from "./core/visual";
import type { pickRegion } from "./region";

function View({
  c,
  view,
  caption,
  lang,
}: {
  lang: Language;
  c: Capture;
  view: ReturnType<typeof differences>["actualView"];
  caption: string;
}) {
  const r = view.rect;
  return (
    <figure>
      <figcaption>{caption}</figcaption>
      <svg
        viewBox={view.viewBox}
        role="img"
        aria-label={caption + (lang === "en" ? " detail" : "局部")}
      >
        {tilesIn(c, view.viewBox).map((t) => (
          <image
            key={t.index}
            href={t.image}
            x={0}
            width={c.width}
            y={t.yStart}
            height={t.yEnd - t.yStart}
            preserveAspectRatio="none"
          />
        ))}
        {r && (
          <rect
            x={r.x}
            y={r.y}
            width={r.width}
            height={r.height}
            fill="none"
            stroke="#ff5263"
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
    </figure>
  );
}
export function Detail({
  d,
  a,
  f,
  lang,
}: {
  lang: Language;
  d: Capture;
  a: Capture;
  f: Finding;
}) {
  const { designView, actualView } = differences(d, a, f);
  return (
    <div className="twins">
      <View
        lang={lang}
        c={d}
        view={designView}
        caption={translator(lang)("设计稿")}
      />
      <View
        lang={lang}
        c={a}
        view={actualView}
        caption={translator(lang)("实测页")}
      />
    </div>
  );
}
export type Picked = NonNullable<Awaited<ReturnType<typeof pickRegion>>>;
export function SelectRegion({
  lang,
  d,
  p,
  onRun,
  busy,
}: {
  lang: Language;
  d: Capture;
  p: Picked;
  onRun: (r: Rect) => void;
  busy: boolean;
}) {
  const t = translator(lang);
  const [zoom, zoomTo] = useState(1);
  const [r, set] = useState<Rect>(() => {
    const k = d.width / p.size.width,
      h = Math.min(d.height, Math.round(p.rect.height * k)),
      width = Math.min(d.width, Math.round(p.rect.width * k));
    return {
      x: Math.min(d.width - width, Math.round(p.rect.x * k)),
      y: Math.min(d.height - h, Math.round(p.rect.y * k)),
      width,
      height: h,
    };
  });
  const anchor = useRef<{ x: number; y: number } | undefined>(undefined);
  const point = (e: PointerEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.min(
        d.width,
        Math.max(0, Math.round(((e.clientX - b.left) * d.width) / b.width)),
      ),
      y: Math.min(
        d.height,
        Math.max(0, Math.round(((e.clientY - b.top) * d.height) / b.height)),
      ),
    };
  };
  return (
    <>
      <div className="regionSummary">
        <img src={p.actual.image} alt={t("所选实测组件")} />
        <div>
          {t("实测区域")} · {p.rect.width} × {p.rect.height}
          <small>{t("在设计稿上拖动框选对应区域")}</small>
        </div>
      </div>
      <div className="row">
        <small>{t("设计稿缩放")}</small>
        <span />
        {[1, 2, 4].map((k) => (
          <button key={k} aria-pressed={zoom === k} onClick={() => zoomTo(k)}>
            {k}×
          </button>
        ))}
      </div>
      <div className="regionScroll">
        <div
          className="regionMap"
          style={{
            width: zoom * 100 + "%",
            aspectRatio: d.width + "/" + d.height,
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            anchor.current = point(e);
          }}
          onPointerMove={(e) => {
            const a = anchor.current;
            if (!a) return;
            const b = point(e);
            set({
              x: Math.min(a.x, b.x),
              y: Math.min(a.y, b.y),
              width: Math.abs(a.x - b.x),
              height: Math.abs(a.y - b.y),
            });
          }}
          onLostPointerCapture={() => (anchor.current = undefined)}
        >
          {tilesIn(d).map((t) => (
            <img
              key={t.index}
              draggable={false}
              src={t.image}
              style={{ height: (100 * (t.yEnd - t.yStart)) / d.height + "%" }}
            />
          ))}
          <div
            style={{
              left: (r.x / d.width) * 100 + "%",
              top: (r.y / d.height) * 100 + "%",
              width: (r.width / d.width) * 100 + "%",
              height: (r.height / d.height) * 100 + "%",
            }}
          />
        </div>
      </div>
      <div className="coords">
        {(["x", "y", "width", "height"] as const).map((k, i) => (
          <label key={k}>
            {["X", "Y", t("宽"), t("高")][i]}
            <input
              type="number"
              min={0}
              value={r[k]}
              onChange={(e) => set({ ...r, [k]: Number(e.target.value) })}
            />
          </label>
        ))}
      </div>
      <button
        className="primary regionRun"
        disabled={busy || r.width <= 0 || r.height <= 0}
        onClick={() => onRun(r)}
      >
        {t("走查所选区域")}
      </button>
    </>
  );
}
