import { Detail, SelectRegion, type Picked } from "./Detail";
import { pickRegion, cut } from "./region";
import { handoff, itemKey } from "./handoff";
import { Crop, Copy } from "lucide-react";
import { verified } from "./core/visual";
import { noticeLines, reviewHint } from "./core/coverage";
import { useState, useEffect, useRef, useMemo } from "react";
import { createRoot } from "react-dom/client";
import {
  Gem,
  Settings2,
  History,
  Download,
  Upload,
  ChevronRight,
  ChevronDown,
  Sparkles,
  ScanLine,
  X,
  Layers,
  Search,
  Trash2,
  RotateCw,
  Check,
  Eye,
  EyeOff,
  Grid2x2,
  SlidersHorizontal,
  Image as Picture,
  FileText,
  LoaderCircle,
} from "lucide-react";
import { completed } from "./core/scope";
import { exportHtml } from "./export";
import { differences } from "./core/closeup";
import { coverageLabel } from "./core/coverage";
import { tilesIn } from "./core/tiles";
import { hit } from "./core/evidence";
import { windowsFor } from "./core/windows";
import { type Board } from "./core/session";
import { type Config, endpoint } from "./model";
import {
  capture,
  designFor,
  connect,
  type Design,
  type Metadata,
} from "./source";
import { write, read, type Summary } from "./db";
import { examine, type RecordQA } from "./review";
import { paint, type CoverageMark, type Options } from "./overlay";
import { tree } from "./tree";
import "./style.css";
const initial: Options = {
  enabled: false,
  x: 0,
  y: 0,
  opacity: 50,
  blend: "normal",
};
const defaults: Config = {
  url: "https://api.openai.com/v1",
  model: "",
  key: "",
};
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
async function active() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url || !/^https?:/.test(tab.url))
    throw Error("请在待测网页点击扩展图标授权，或按 Alt + Shift + Y。");
  return tab as chrome.tabs.Tab & { id: number; url: string };
}
function App() {
  const [ignored, ignore] = useState<Set<string>>(new Set());
  const [copied, copy] = useState(false);
  const [croppedHistory, cropped] = useState(false);
  const [picked, pick] = useState<Picked>();
  const [design, D] = useState<Design>(),
    [record, R] = useState<RecordQA>();
  const [busy, B] = useState(""),
    [error, E] = useState(""),
    [modal, M] = useState(""),
    [q, Q] = useState("");
  const [boards, L] = useState<Board[]>([]),
    [history, H] = useState<Summary[]>([]);
  const [cfg, C] = useState(defaults),
    [filter, F] = useState("已核实"),
    [selected, S] = useState(-1);
  const [options, O] = useState(initial),
    [adjust, A] = useState(false),
    [visible, V] = useState(true),
    [coverageView, setCoverageView] = useState(false),
    [covFilter, setCovFilter] = useState<"all" | "pass" | "diff" | "blind">("all");
  const [pending, P] = useState<{ board: Board; meta: Metadata }>();
  const target = useRef<number>(undefined),
    file = useRef<HTMLInputElement>(null),
    run = useRef<AbortController>(undefined);
  const done = useMemo(() => record && completed([record])[0], [record]);
  const all = useMemo(
    () =>
      done
        ? [
            ...done.issues,
            ...done.states.map((f) => ({ ...f, priority: "轮播" })),
          ].map((f) => {
            const a = done.actual,
              x = f.right.x * a.width,
              y = f.right.y * a.height;
            const b = f.bounds?.actual ??
              hit(a, x, y) ?? { x: x - 20, y: y - 15, width: 40, height: 30 };
            const rows = differences(done.design, a, f).rows;
            const lines = rows.map(
              (r) =>
                r.label +
                " · 设计 " +
                r.design +
                " → 实测 " +
                r.actual +
                "  " +
                r.delta,
            );
            return {
              f: !verified(f) && !f.state ? { ...f, priority: "待确认" } : f,
              rows,
              mark: {
                title: f.title,
                pending: !verified(f),
                selector: "selector" in b ? b.selector : undefined,
                endSelector: "endSelector" in b ? b.endSelector : undefined,
                box: { x: b.x, y: b.y, width: b.width, height: b.height },
                detail: lines.join("\n") || f.advice,
              },
            };
          })
        : [],
    [done],
  );
  const counts = (k: string) =>
    all.filter(({ f }) =>
      ignored.has(itemKey(f))
        ? k === "已忽略"
        : k === "已核实"
          ? verified(f)
          : f.priority === k,
    );
  const shown = useMemo(() => counts(filter), [all, filter, ignored]);
  const docs = useMemo(() => tree(boards, q), [boards, q]);
  function fail(e: unknown) {
    E(msg(e));
  }
  async function task(label: string, fn: () => Promise<void>) {
    if (run.current) return;
    B(label);
    E("");
    run.current = new AbortController();
    try {
      await fn();
    } catch (e) {
      fail(e);
    } finally {
      run.current = undefined;
      B("");
    }
  }
  async function clear() {
    const id = target.current;
    target.current = undefined;
    if (id)
      await paint(id, { clear: true }).catch((e) =>
        console.warn("原标签已不可用", e),
      );
  }
  function choose(d: Design, r?: RecordQA) {
    seq.current++;
    setListing(false);
    E("");
    void clear();
    O(initial);
    A(false);
    S(-1);
    V(true);
    setCoverageView(false);
    setCovFilter("all");
    D(d);
    cropped(!!r?.region);
    R(r);
    F("已核实");
    ignore(new Set());
    copy(false);
    M("");
    P(undefined);
  }
  function load(file: File, manual = false) {
    void task("读取设计图", async () => {
      if (manual && pending) {
        if (!pending.meta.path?.endsWith("/" + file.name))
          throw Error("请选择上面指定的 Sketch 临时截图");
        choose(
          await designFor(
            file,
            pending.board.name,
            pending.board,
            pending.meta,
          ),
        );
      } else choose(await designFor(file, file.name.replace(/\.\w+$/, "")));
    });
  }
  useEffect(() => {
    function paste(e: ClipboardEvent) {
      if (e.target instanceof HTMLInputElement) return;
      const f = e.clipboardData?.files[0];
      if (f && f.type.startsWith("image/")) load(f);
    }
    function close() {
      void clear();
    }
    function change() {
      close();
      O(initial);
      V(false);
      S(-1);
    }
    window.addEventListener("paste", paste);
    window.addEventListener("pagehide", close);
    chrome.tabs.onActivated.addListener(change);
    return () => {
      window.removeEventListener("paste", paste);
      window.removeEventListener("pagehide", close);
      chrome.tabs.onActivated.removeListener(change);
    };
  }, []);
  async function draw(
    index: number,
    opts = options,
    show = visible,
    items = shown,
    rec = record,
    init = false,
    covOn = coverageView,
    covMode = covFilter,
  ) {
    if (!design) return;
    const tab = await active();
    if (rec && rec.url !== tab.url && (show || covOn))
      throw Error("当前网页与报告地址不同，请回到原页面再定位。");
    if (target.current !== tab.id) {
      await clear();
      target.current = tab.id;
      init = true;
    }
    const ox = rec?.region?.x ?? 0;
    const oy = rec?.region?.y ?? 0;
    const covMarks: CoverageMark[] = covOn
      ? (rec?.coverage?.items ?? [])
          .filter((c) =>
            covMode === "all"
              ? true
              : covMode === "blind"
                ? c.status === "unmatched" || c.status === "skipped"
                : c.status === covMode,
          )
          .map((c) => ({
            selector: c.selector,
            status: c.status,
            box: {
              x: c.box.x + ox,
              y: c.box.y + oy,
              width: c.box.width,
              height: c.box.height,
            },
            title:
              (c.status === "pass"
                ? "已核对一致"
                : c.status === "diff"
                  ? "已检出差异"
                  : c.status === "skipped"
                    ? "已跳过分区"
                    : "未核对盲区") +
              " · " +
              c.zone +
              (c.label ? " · " + c.label : ""),
            detail: c.reason ?? "",
          }))
      : [];
    await paint(tab.id, {
      url: tab.url,
      version: rec?.actual.version,
      coverage: covMarks,
      marks:
        show && filter !== "已忽略"
          ? items.flatMap(({ f, mark }, i) =>
              i === index && f.targets?.length
                ? f.targets.map(({ x, y, width, height, selector }) => ({
                    ...mark,
                    group: i,
                    selector,
                    box: {
                      x: x + ox,
                      y: y + oy,
                      width,
                      height,
                    },
                  }))
                : [
                    {
                      ...mark,
                      box: {
                        ...mark.box,
                        x: mark.box.x + ox,
                        y: mark.box.y + oy,
                      },
                    },
                  ],
            )
          : [],
      select: index,
      options: opts,
    });
    if (opts.enabled && init) {
      const sheet = rec?.design ?? design;
      const tiles = tilesIn(sheet);
      for (const tile of tiles)
        await paint(tab.id, {
          url: tab.url,
          design: {
            width: sheet.width,
            tile,
            fit: !sheet.board,
            region: rec?.region,
          },
        });
    }
  }
  function option(p: Partial<Options>) {
    E("");
    const next = { ...options, ...p };
    O(next);
    if (p.enabled !== undefined)
      void draw(selected, next, visible, shown, record, next.enabled).catch(
        (e) => {
          O(initial);
          fail(e);
        },
      );
    else if (target.current)
      paint(target.current, { options: next }).catch(fail);
  }
  const [listing, setListing] = useState(false);
  const seq = useRef(0);
  function openBoards() {
    M("选设计稿");
    Q("");
    P(undefined);
    E("");
    setListing(true);
    L([]);
    const id = ++seq.current;
    connect<Board[]>()
      .then((boards) => {
        if (id === seq.current) L(boards);
      })
      .catch((error) => {
        if (id === seq.current) fail(error);
      })
      .finally(() => {
        if (id === seq.current) setListing(false);
      });
  }
  function board(b: Board) {
    void task("读取画板与图层", async () => {
      const meta = await connect<Metadata>(b);
      let blob: Blob;
      if (meta.path) {
        try {
          if (!(await chrome.extension.isAllowedFileSchemeAccess()))
            throw Error(
              "请在扩展详情打开「允许访问文件网址」，或手动选择下方图片",
            );
          const res = await fetch("file://" + meta.path, {
            redirect: "error",
            credentials: "omit",
          });
          if (!res.ok) throw Error("读取临时图片失败");
          blob = await res.blob();
        } catch (e) {
          P({ board: b, meta });
          throw Error("已读取图层。" + msg(e));
        }
      } else blob = await (await fetch(meta.image!)).blob();
      choose(await designFor(blob, b.name, b, meta));
    });
  }
  async function settings(edit = true) {
    const { config } = (await chrome.storage.local.get("config")) as {
      config?: Config;
    };
    C(config ?? defaults);
    E("");
    M(edit || !config?.model ? "模型设置" : "确认复核");
  }
  function saveConfig() {
    void task("保存中", async () => {
      const url = endpoint(cfg.url);
      if (!cfg.model.trim()) throw Error("请输入模型名");
      if (
        url.protocol === "https:" &&
        !(await chrome.permissions.request({
          origins: [url.protocol + "//" + url.hostname + "/*"],
        }))
      )
        throw Error("未授权模型地址");
      await chrome.storage.local.set({
        config: { ...cfg, model: cfg.model.trim() },
      });
      M("");
    });
  }
  function selectComponent() {
    if (!design) return;
    void task("点选网页组件 · Esc 取消", async () => {
      const tab = await active();
      await clear();
      V(false);
      O(initial);
      S(-1);
      const picked = await pickRegion(tab);
      if (picked) {
        pick(picked);
        M("局部区域走查");
      }
    });
  }
  async function save(result: RecordQA) {
    R(result);
    const report = completed([result])[0];
    F(
      report?.issues.length && !report.issues.some(verified)
        ? "待确认"
        : report?.states.length && !report.issues.length
          ? "轮播"
          : "已核实",
    );
    ignore(new Set());
    copy(false);
    S(-1);
    V(true);
    try {
      await write(result);
    } catch (e) {
      throw Error("报告已生成，历史保存失败 · " + msg(e));
    }
  }
  function start(ai = false) {
    if (!design) return;
    M("");
    void task("准备走查", async () => {
      const tab = await active();
      await clear();
      O(initial);
      S(-1);
      V(false);
      if (ai && record && record.url !== tab.url)
        throw Error("当前网页已改变，请先在该页重新走查，再确认发送图片。");
      const actual =
        ai && record ? record.actual : await capture(tab, design, B);
      B(ai ? "正在复核 · 不自动重试" : "本地精确比对");
      const result = await examine(
        ai && record ? record.design : design,
        actual,
        tab.url,
        run.current!.signal,
        ai ? cfg : undefined,
      );
      if (ai) result.region = record?.region;
      await save(result);
    });
  }
  useEffect(() => {
    if (!record || (!visible && !coverageView)) return;
    void draw(selected, options, visible, shown, record, false, coverageView, covFilter).catch(fail);
  }, [record, filter, visible, ignored, coverageView, covFilter]);
  function exportReport() {
    void task("导出中", async () => {
      if (!record) return;
      const blob = await exportHtml(record, ignored);
      const url = URL.createObjectURL(blob),
        a = document.createElement("a");
      a.download =
        record.name.replace(/[^\w\u4e00-\u9fff-]/g, "_") + "-走查报告.html";
      a.href = url;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    });
  }
  const notice = error && (
    <div role="alert" className="note">
      {error}
      <button aria-label="关闭提示" onClick={() => E("")}>
        <X />
      </button>
    </div>
  );
  return (
    <main
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer.files[0];
        if (f) load(f);
      }}
    >
      <input
        ref={file}
        hidden
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) load(f, !!pending);
          e.target.value = "";
        }}
      />
      <header>
        <Gem className="logo" />
        <strong>Sketch 走查</strong>
        <span />
        <button
          title="历史记录"
          disabled={!!busy}
          onClick={() =>
            task("读取历史", async () => {
              H((await read(undefined)).sort((a, b) => b.date - a.date));
              M("历史记录");
            })
          }
        >
          <History />
        </button>
        <button
          title="模型设置"
          disabled={!!busy}
          onClick={() => settings().catch(fail)}
        >
          <Settings2 />
        </button>
      </header>
      <section className="source">
        <button className="pick" disabled={!!busy} onClick={openBoards}>
          <i>{design && !design.board ? <Picture /> : <Gem />}</i>
          <span>
            <b>{design?.name || "选择 Sketch 画板"}</b>
            <small>
              {design
                ? design.width +
                  " × " +
                  design.height +
                  (design.board ? " · Sketch" : " · 图片")
                : "或拖入、粘贴 PNG / JPG / WebP"}
            </small>
          </span>
          <ChevronDown />
        </button>
        <button
          className="primary"
          disabled={!!busy || !design}
          onClick={() => (croppedHistory ? openBoards() : start())}
        >
          {busy ? <LoaderCircle className="spin" /> : <ScanLine />}
          {busy || (croppedHistory ? "重选整页设计稿" : "开始走查")}
        </button>
        <div className="splitActions">
          <button
            className="ai"
            disabled={!!busy || !design}
            onClick={selectComponent}
          >
            <Crop />
            局部区域走查
          </button>
          <button
            className="ai"
            disabled={!!busy || !design}
            onClick={() => settings(false).catch(fail)}
          >
            <Sparkles />
            AI 深度复核
          </button>
        </div>
        {!modal && notice}
      </section>
      <section className="results">
        <div className="row">
          <strong>
            {done ? (record?.region ? "局部走查" : "走查结果") : "走查结果"}
          </strong>

          <span />
          {done && (
            <button
              className="copy"
              disabled={!!busy || !counts("已核实").length}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(handoff(done, ignored));
                  copy(true);
                  setTimeout(() => copy(false), 2200);
                } catch (e) {
                  fail(e);
                }
              }}
            >
              <Copy size={14} />
              {copied ? "已复制" : "复制研发清单"}
            </button>
          )}
          {done && !!done.coverage?.items?.length && (
            <button
              title={coverageView ? "关闭覆盖视图" : "开启覆盖视图（查看已核对/盲区）"}
              aria-pressed={coverageView}
              disabled={!!busy}
              onClick={() => {
                const next = !coverageView;
                setCoverageView(next);
                if (!next && !visible)
                  draw(-1, options, false, shown, record, false, false, covFilter).catch(fail);
              }}
            >
              <Grid2x2 />
            </button>
          )}
          {done && (
            <button
              title={visible ? "隐藏标注" : "显示标注"}
              disabled={!!busy}
              onClick={() => {
                if (visible)
                  draw(-1, options, false, shown, record, false, coverageView, covFilter).catch(fail);
                V(!visible);
                S(-1);
              }}
            >
              {visible ? <Eye /> : <EyeOff />}
            </button>
          )}
        </div>
        {done ? (
          <>
            <small className="coverage">
              {coverageLabel([done])}
              {Math.abs(done.design.width - done.actual.width) >= 1 && (
                <small className="widthNote">
                  设计 {Math.round(done.design.width)} px · 实测{" "}
                  {Math.round(done.actual.width)} px，跨宽度比对
                </small>
              )}
            </small>
            {coverageView && done.coverage?.summary && (
              <div className="covLegend" role="group" aria-label="覆盖视图筛选">
                {(
                  [
                    ["all", "全部", done.coverage.items?.length ?? 0, ""],
                    ["pass", "一致", done.coverage.summary.pass, "pass"],
                    ["diff", "差异", done.coverage.summary.diff, "diff"],
                    [
                      "blind",
                      "盲区",
                      done.coverage.summary.unmatched +
                        done.coverage.summary.skipped,
                      "blind",
                    ],
                  ] as const
                ).map(([key, label, count, tone]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={covFilter === key}
                    onClick={() => setCovFilter(key)}
                  >
                    {tone && <i data-tone={tone} />}
                    {label} {count}
                  </button>
                ))}
              </div>
            )}
            <nav>
              {[
                "已核实",
                "P0",
                "P1",
                "P2",
                "待确认",
                ...(done.states.length ? ["轮播"] : []),
                ...(ignored.size ? ["已忽略"] : []),
              ].map((k) => (
                <button
                  key={k}
                  disabled={!!busy}
                  aria-pressed={filter === k}
                  onClick={() => {
                    S(-1);
                    F(k);
                  }}
                >
                  {k}
                  <small>{counts(k).length}</small>
                </button>
              ))}
            </nav>
            <div className="issues" key={filter}>
              {!shown.length && (
                <div className="blank">
                  <Check />
                  {done.coverage?.notices?.length
                    ? "仅显示可靠配对，请查看未核对提示"
                    : "当前范围暂无差异"}
                </div>
              )}
              {shown.map(({ f, mark, rows }, i) => (
                <div
                  className={selected === i ? "detail" : ""}
                  key={itemKey(f)}
                >
                  <button
                    className="issue"
                    aria-pressed={selected === i}
                    key={i}
                    disabled={!!busy}
                    onClick={(e) => {
                      E("");
                      const next = selected === i ? -1 : i;
                      S(next);
                      if (record && target.current && filter !== "已忽略") {
                        V(true);
                        draw(next, options, true).catch(fail);
                      } else if (record && filter !== "已忽略")
                        active()
                          .then((tab) => {
                            if (tab.url === record.url) {
                              V(true);
                              return draw(next, options, true);
                            }
                          })
                          .catch((e) => console.warn("仅显示本地对照", e));
                      const row = e.currentTarget.parentElement!;
                      requestAnimationFrame(() =>
                        row.scrollIntoView({ block: "nearest" }),
                      );
                    }}
                  >
                    <em data-level={f.priority}>{f.priority}</em>
                    <span>
                      <b>{f.title}</b>
                      {rows.length ? (
                        rows
                          .slice(0, selected === i ? undefined : 1)
                          .map((r, j) => (
                            <small key={j}>
                              {r.label} · 设计 {r.design}　实测 {r.actual}{" "}
                              <u>{r.delta}</u>
                            </small>
                          ))
                      ) : (
                        <small>{mark.detail}</small>
                      )}
                      {selected === i && rows.length > 0 && (
                        <small>{f.advice}</small>
                      )}
                    </span>
                    <ChevronRight />
                  </button>
                  {selected === i && (
                    <>
                      <Detail d={done.design} a={done.actual} f={f} />
                      <button
                        className="reviewAction"
                        onClick={() => {
                          const key = itemKey(f),
                            next = new Set(ignored);
                          if (next.has(key)) next.delete(key);
                          else next.add(key);
                          ignore(next);
                          copy(false);
                          S(-1);
                          if (filter === "已忽略" && !next.size) F("已核实");
                        }}
                      >
                        {ignored.has(itemKey(f)) ? "恢复此项" : "忽略此项"}
                      </button>
                    </>
                  )}
                </div>
              ))}
              {!!done.coverage?.notices?.length && (
                <details className="confidence">
                  <summary>
                    已跳过{" "}
                    {
                      done.coverage.notices.filter(
                        (n) => n.confidence === "skipped_zone",
                      ).length
                    }{" "}
                    个分区 · 未核对提示
                  </summary>
                  {noticeLines(done.coverage).map((line, i) => (
                    <small key={i}>{line}</small>
                  ))}
                  <small>{reviewHint}</small>
                </details>
              )}
            </div>
          </>
        ) : (
          <div className="blank">
            <ScanLine size={32} />
            <b>{design ? "设计稿已就绪" : "从设计稿开始"}</b>
            <small>
              {design
                ? "采集时请保持网页在前台，截图将保留全部可见内容"
                : "选择画板或拖入图片，与当前网页进行本地对比"}
            </small>
          </div>
        )}
      </section>
      <footer>
        <div className="row">
          <Layers />
          <b>洋葱皮叠图</b>
          <span />
          <button
            className="switch"
            role="switch"
            aria-checked={options.enabled}
            disabled={!design || !!busy}
            onClick={() => option({ enabled: !options.enabled })}
          >
            <i />
          </button>
        </div>
        <div className="row slider">
          <small>透明度</small>
          <input
            type="range"
            aria-label="叠图透明度"
            value={options.opacity}
            disabled={!options.enabled}
            onChange={(e) => option({ opacity: +e.target.value })}
          />
          <output>{options.opacity}%</output>
          <button
            title="混合模式与位移"
            disabled={!options.enabled}
            onClick={() => A(!adjust)}
          >
            <SlidersHorizontal />
          </button>
        </div>
        {adjust && options.enabled && (
          <div className="row tune">
            <select
              aria-label="混合模式"
              value={options.blend}
              onChange={(e) => option({ blend: e.target.value })}
            >
              <option value="normal">正常</option>
              <option value="difference">差值</option>
              <option value="multiply">正片叠底</option>
            </select>
            {(["x", "y"] as const).map((k) => (
              <label key={k}>
                {k.toUpperCase()}{" "}
                <input
                  type="number"
                  value={options[k]}
                  onChange={(e) => option({ [k]: +e.target.value })}
                />
              </label>
            ))}
            <button
              title="重置"
              onClick={() => option({ ...initial, enabled: true })}
            >
              <RotateCw />
            </button>
          </div>
        )}
        <button
          className="export"
          disabled={!record || !!busy}
          onClick={exportReport}
        >
          <Download />
          导出 HTML 报告
        </button>
      </footer>
      {modal && (
        <div
          className="shade"
          onKeyDown={(e) => {
            if (e.key === "Escape" && !busy) {
              seq.current++;
              M("");
              E("");
              P(undefined);
            }
          }}
        >
          <article role="dialog">
            <div className="row">
              <strong>{modal}</strong>
              <span />
              <button
                disabled={!!busy}
                title="关闭"
                onClick={() => {
                  seq.current++;
                  M("");
                  E("");
                  P(undefined);
                }}
              >
                <X />
              </button>
            </div>
            {busy && (
              <small className="row">
                <LoaderCircle className="spin" />
                {busy}
              </small>
            )}
            {notice}
            {modal === "局部区域走查" && picked && design && (
              <SelectRegion
                p={picked}
                d={design}
                busy={!!busy}
                onRun={(r) =>
                  task("正在核对局部", async () => {
                    const tab = await active();
                    if (tab.url !== picked.url)
                      throw Error("网页已切换，请重新点选");
                    const local = await cut(design, r);
                    if (design.board && !local.boxes.length)
                      throw Error("框内没有完整图层，请扩大范围");
                    local.name = design.name + " · 局部";
                    const result = await examine(
                      local,
                      picked.actual,
                      picked.url,
                      run.current!.signal,
                    );
                    result.region = picked.rect;
                    M("");
                    pick(undefined);
                    await save(result);
                  })
                }
              />
            )}
            {modal === "选设计稿" && (
              <>
                {pending ? (
                  <>
                    <small className="path">{pending.meta.path}</small>
                    <button
                      className="export"
                      onClick={() => file.current?.click()}
                    >
                      <Upload />
                      选择上方临时图片
                    </button>
                    <button onClick={() => P(undefined)}>返回列表</button>
                  </>
                ) : (
                  <>
                    <button
                      className="export"
                      onClick={() => file.current?.click()}
                      disabled={!!busy}
                    >
                      <Upload />
                      从电脑选择图片
                    </button>
                    <div className="row">
                      <Search />
                      <input
                        placeholder="搜索文件、页面或画板"
                        value={q}
                        onChange={(e) => Q(e.target.value)}
                      />
                      <button
                        title="刷新画板"
                        disabled={!!busy}
                        onClick={openBoards}
                      >
                        <RotateCw />
                      </button>
                    </div>
                    <div className="tree">
                      {listing && (
                        <small className="row">
                          <LoaderCircle className="spin" />
                          连接本机 Sketch
                        </small>
                      )}
                      {!busy && !listing && !error && !docs.size && (
                        <small>
                          {boards.length
                            ? "未找到画板"
                            : "请打开 Sketch 文稿并启用 MCP 服务"}
                        </small>
                      )}
                      {Array.from(docs, ([id, doc]) => (
                        <details key={id} open={!!q || docs.size === 1}>
                          <summary>{doc.name}</summary>
                          {Array.from(doc.pages, ([pid, page]) => (
                            <details
                              key={pid}
                              open={!!q || doc.pages.size === 1}
                            >
                              <summary>
                                {page.name} · {page.items.length}
                              </summary>
                              {page.items.map((b) => (
                                <button
                                  key={b.board}
                                  disabled={!!busy}
                                  onClick={() => board(b)}
                                >
                                  <span>{b.name}</span>
                                  <small>
                                    {Math.round(b.width)} ×{" "}
                                    {Math.round(b.height)}
                                  </small>
                                </button>
                              ))}
                            </details>
                          ))}
                        </details>
                      ))}
                    </div>
                  </>
                )}
              </>
            )}
            {modal === "历史记录" && (
              <div className="tree">
                {!history.length && <small>本机暂无历史走查</small>}
                {history.map((r) => (
                  <div key={r.pageId} className="row">
                    <button
                      onClick={() =>
                        task("打开记录", async () => {
                          const v = await read(r.pageId);
                          choose(v.design, v);
                          V(false);
                        })
                      }
                    >
                      <FileText />
                      <span>
                        <b>{r.name}</b>
                        <small>
                          {new URL(r.url).hostname} ·{" "}
                          {new Date(r.date).toLocaleString()}
                        </small>
                      </span>
                    </button>
                    <button
                      title="删除此记录"
                      onClick={() =>
                        task("删除记录", async () => {
                          await write(r.pageId);
                          H(history.filter((v) => v !== r));
                          if (record?.pageId === r.pageId) {
                            await clear();
                            R(undefined);
                            D(undefined);
                            O(initial);
                          }
                        })
                      }
                    >
                      <Trash2 />
                    </button>
                  </div>
                ))}
              </div>
            )}
            {modal === "模型设置" && (
              <>
                <small>仅保存在本机扩展存储。普通走查无需配置模型。</small>
                {(["url", "model", "key"] as const).map((k, i) => (
                  <label key={k}>
                    {["Base URL", "Model", "API Key"][i]}
                    <input
                      type={i === 2 ? "password" : "text"}
                      value={cfg[k]}
                      autoComplete="off"
                      onChange={(e) => C({ ...cfg, [k]: e.target.value })}
                    />
                  </label>
                ))}
                <button className="primary" onClick={saveConfig}>
                  保存设置
                </button>
                <button
                  onClick={() =>
                    task("清除设置", async () => {
                      await chrome.storage.local.remove("config");
                      C(defaults);
                      M("");
                    })
                  }
                >
                  清除模型配置
                </button>
              </>
            )}
            {modal === "确认复核" && (
              <>
                <small>
                  将向 {new URL(cfg.url).host} 的 {cfg.model}{" "}
                  发送设计稿和实测页的压缩图片，包含未遮盖的页面内容。
                  {record
                    ? "本次使用已采集的实测页，最多 " +
                      windowsFor(record.design, record.actual).length +
                      " 次请求。"
                    : "将重新采集当前网页，长页按分片分别请求。"}
                  可能产生费用，不自动重试。
                </small>
                <button className="primary" onClick={() => start(true)}>
                  确认发送并复核
                </button>
              </>
            )}
          </article>
        </div>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
