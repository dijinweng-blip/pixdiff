import { message, resolveLanguage, translator, type Preference } from "./i18n";
import { displayFinding, displayRow } from "./presentation";
import { defaultFigmaPort, validPort, figmaSelection } from "./mcp";
import { Github, Figma } from "lucide-react";
import { Detail, SelectRegion, type Picked } from "./Detail";
import { pickRegion, cut } from "./region";
import { handoff, handoffBatch, itemKey, location } from "./handoff";
import { Crop, Copy, Globe, RotateCcw, Plus } from "lucide-react";
import { verified } from "./core/visual";
import { noticeLines, reviewHint } from "./core/coverage";
import { useState, useEffect, useRef, useMemo } from "react";
import { createRoot } from "react-dom/client";
import {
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
  captureWebAsDesign,
  designFor,
  connect,
  type Design,
  type Metadata,
} from "./source";
import {
  boardKey,
  enqueueBoards,
  enqueueDesign,
  pageSelectionState,
  recordQueueResult,
  removeQueueItem,
  restoreAllHidden,
  toggleHiddenItem,
  type QueueItem,
} from "./queue";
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
  if (!tab?.id || !tab.url || !/^(https?|file):/.test(tab.url))
    throw Error("请在待测网页点击扩展图标授权，或按 Alt + Shift + Y。");
  return tab as chrome.tabs.Tab & { id: number; url: string };
}
const repoURL = "https://github.com/dijinweng-blip/pixdiff";
function App() {
  const [language, setLanguage] = useState<Preference>("auto");
  const [figmaPort, setFigmaPort] = useState(defaultFigmaPort);
  const [savedModel, setSavedModel] = useState(defaults);
  const [draftPort, setDraftPort] = useState(String(defaultFigmaPort));
  const [sketchError, setSketchError] = useState("");
  const lang = resolveLanguage(language);
  const en = lang === "en";
  const t = translator(lang);
  useEffect(() => {
    chrome.storage.local
      .get(["language", "figmaPort"])
      .then((prefs) => {
        if (prefs.language === "zh-CN" || prefs.language === "en")
          setLanguage(prefs.language);
        if (validPort(String(prefs.figmaPort)))
          setFigmaPort(Number(prefs.figmaPort));
      })
      .catch(fail);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = en ? "PixDiff · UI pixel check" : "PixDiff · UI 像素走查";
  }, [lang]);
  function changeLanguage(next: Preference) {
    setLanguage(next);
    chrome.storage.local.set({ language: next }).catch(fail);
  }
  function captureFigma() {
    seq.current++;
    setListing(false);
    void task("抓取 Figma 选区", async () => {
      const { image: blob, name, meta } = await figmaSelection(figmaPort);
      const frame = await designFor(blob, name, undefined, meta).catch(
        (error) => {
          if (error?.name === "InvalidStateError")
            throw Error("Figma 截图无效，请重选画板或拖入 PNG。");
          throw error;
        },
      );
      choose({ ...frame, sourceKind: "figma" });
    });
  }

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [activeId, setActiveId] = useState<string | undefined>();
  const [pickedBoards, setPickedBoards] = useState<Set<string>>(new Set());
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
    [covFilter, setCovFilter] = useState<"all" | "pass" | "diff" | "blind">(
      "all",
    );
  const [pending, P] = useState<{ board: Board; meta: Metadata }>();
  const target = useRef<number>(undefined),
    file = useRef<HTMLInputElement>(null),
    run = useRef<AbortController>(undefined);
  const activeItem = useMemo(
    () => queue.find((item) => item.id === activeId),
    [queue, activeId],
  );
  const ignored = useMemo(
    () => new Set(activeItem?.ignored ?? []),
    [activeItem],
  );
  const auditedEntries = useMemo(
    () =>
      queue
        .filter(
          (item): item is QueueItem & { record: RecordQA } => !!item.record,
        )
        .map((item) => ({
          item,
          record: item.record,
          reviewed: completed([item.record])[0],
          ignored: new Set(item.ignored),
          url: item.record.url,
        }))
        .filter((e) => !!e.reviewed),
    [queue],
  );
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
            const rows = differences(done.design, a, f).rows.map((row) =>
              displayRow(row, lang),
            );
            const description = displayFinding(f, lang);
            const lines = rows.map(
              (r) =>
                r.label +
                (en ? " · Design " : " · 设计 ") +
                r.design +
                (en ? " → Actual " : " → 实测 ") +
                r.actual +
                "  " +
                r.delta,
            );
            return {
              f: !verified(f) && !f.state ? { ...f, priority: "待确认" } : f,
              rows,
              mark: {
                title: description.title,
                pending: !verified(f),
                selector: "selector" in b ? b.selector : undefined,
                endSelector: "endSelector" in b ? b.endSelector : undefined,
                box: { x: b.x, y: b.y, width: b.width, height: b.height },
                detail: lines.join("\n") || description.advice,
              },
            };
          })
        : [],
    [done, lang],
  );
  const counts = (k: string) =>
    all.filter(({ f }) =>
      ignored.has(itemKey(f))
        ? k === "已隐藏"
        : k === "已核实"
          ? verified(f)
          : f.priority === k,
    );
  const shown = useMemo(() => counts(filter), [all, filter, ignored]);
  function toggleIgnore(key: string) {
    if (!activeId) return;
    setQueue((prev) => {
      const next = toggleHiddenItem(prev, activeId, key);
      const current = next.find((x) => x.id === activeId);
      if (filter === "已隐藏" && (!current || !current.ignored.length))
        F("已核实");
      return next;
    });
    copy(false);
    S(-1);
  }
  function restoreAll() {
    if (!activeId) return;
    setQueue((prev) => restoreAllHidden(prev, activeId));
    copy(false);
    S(-1);
    if (filter === "已隐藏") F("已核实");
  }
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
  function choose(d: Design, r?: RecordQA, itemId?: string) {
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
    const res = enqueueDesign(queue, d, r, itemId);
    setQueue(res.queue);
    setActiveId(res.activeId);
    D(d);
    cropped(!!r?.region);
    R(r);
    F("已核实");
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
              t(
                c.status === "pass"
                  ? "已核对一致"
                  : c.status === "diff"
                    ? "已检出差异"
                    : c.status === "skipped"
                      ? "已跳过分区"
                      : "未核对盲区",
              ) +
              " · " +
              message(c.zone, lang) +
              (c.label ? " · " + t(c.label) : ""),
            detail: message(c.reason ?? "", lang),
          }))
      : [];
    await paint(tab.id, {
      url: tab.url,
      version: rec?.actual.version,
      coverage: covMarks,
      marks:
        show && filter !== "已隐藏"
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
            fit: !sheet.board && sheet.sourceKind !== "web",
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
    setPickedBoards(new Set());
    setSketchError("");
    setListing(true);
    L([]);
    const id = ++seq.current;
    connect<Board[]>()
      .then((boards) => {
        if (id === seq.current) L(boards);
      })
      .catch((error) => {
        if (id === seq.current) setSketchError(msg(error));
      })
      .finally(() => {
        if (id === seq.current) setListing(false);
      });
  }
  async function fetchBoardDesign(b: Board): Promise<Design> {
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
    return designFor(blob, b.name, b, meta);
  }
  function board(b: Board) {
    void task("读取画板与图层", async () => {
      choose(await fetchBoardDesign(b));
    });
  }
  function captureWebDesign() {
    void task("抓取当前网页为设计基准", async () => {
      const tab = await active();
      await clear();
      O(initial);
      V(false);
      S(-1);
      const d = await captureWebAsDesign(tab, B);
      choose(d);
    });
  }
  function commitSelectedBoards() {
    const chosen = boards.filter((b) => pickedBoards.has(boardKey(b)));
    if (!chosen.length) return;
    const res = enqueueBoards(queue, chosen);
    setQueue(res.queue);
    setPickedBoards(new Set());
    M("");
    const targetItem = res.queue.find((x) => x.id === res.activeId);
    if (targetItem) activateQueueItem(targetItem, res.queue);
  }
  function activateQueueItem(item: QueueItem, list = queue) {
    if (item.design) {
      seq.current++;
      E("");
      void clear();
      O(initial);
      A(false);
      S(-1);
      V(true);
      setCoverageView(false);
      setCovFilter("all");
      setActiveId(item.id);
      D(item.design);
      cropped(!!item.record?.region);
      R(item.record);
      F("已核实");
      copy(false);
      M("");
      P(undefined);
      return;
    }
    if (item.board) {
      void task("读取画板与图层", async () => {
        const d = await fetchBoardDesign(item.board!);
        const next = list.map((x) =>
          x.id === item.id ? { ...x, design: d } : x,
        );
        setQueue(next);
        setActiveId(item.id);
        D(d);
        cropped(false);
        R(item.record);
        F("已核实");
        copy(false);
        S(-1);
        V(true);
        M("");
      });
    }
  }
  function deleteQueueItem(itemId: string) {
    const res = removeQueueItem(queue, itemId, activeId);
    setQueue(res.queue);
    if (!res.activeId) {
      setActiveId(undefined);
      D(undefined);
      R(undefined);
      void clear();
      O(initial);
      return;
    }
    if (res.activeId !== activeId) {
      const next = res.queue.find((x) => x.id === res.activeId);
      if (next) activateQueueItem(next, res.queue);
    }
  }
  async function settings(edit = true) {
    const { config } = (await chrome.storage.local.get("config")) as {
      config?: Config;
    };
    setDraftPort(String(figmaPort));
    setSavedModel(config ?? defaults);
    C(config ?? defaults);
    E("");
    M(edit || !config?.model ? "设置" : "确认复核");
  }
  function saveConfig() {
    void task("保存中", async () => {
      if (!validPort(draftPort))
        throw Error("请输入 1 到 65535 之间的本机端口");
      const port = Number(draftPort);
      if (
        cfg.url === savedModel.url &&
        cfg.model === savedModel.model &&
        cfg.key === savedModel.key
      ) {
        await chrome.storage.local.set({ figmaPort: port });
        setFigmaPort(port);
        M("");
        return;
      }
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
        figmaPort: port,
      });
      setFigmaPort(port);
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
      const picked = await pickRegion(tab, en);
      if (picked) {
        pick(picked);
        M("局部区域走查");
      }
    });
  }
  async function save(result: RecordQA) {
    R(result);
    if (activeId) {
      setQueue((prev) => recordQueueResult(prev, activeId, result));
    }
    const report = completed([result])[0];
    F(
      report?.issues.length && !report.issues.some(verified)
        ? "待确认"
        : report?.states.length && !report.issues.length
          ? "轮播"
          : "已核实",
    );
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
        ai ? { ...cfg, language: lang } : undefined,
      );
      if (ai) result.region = record?.region;
      await save(result);
    });
  }
  useEffect(() => {
    if (!record || (!visible && !coverageView)) return;
    void draw(
      selected,
      options,
      visible,
      shown,
      record,
      false,
      coverageView,
      covFilter,
    ).catch(fail);
  }, [record, filter, visible, ignored, coverageView, covFilter, lang]);
  function exportReport() {
    void task("导出中", async () => {
      const multi = auditedEntries.length > 1;
      if (!multi && !record) return;
      const blob = multi
        ? await exportHtml(
            auditedEntries.map(({ record: r, ignored: ign }) => ({
              record: r,
              ignored: ign,
            })),
            undefined,
            lang,
          )
        : await exportHtml(record!, ignored, lang);
      const url = URL.createObjectURL(blob),
        a = document.createElement("a");
      a.download = en
        ? "PixDiff-report.html"
        : multi
          ? "多页走查报告-" + auditedEntries.length + "页.html"
          : record!.name.replace(/[^\w\u4e00-\u9fff-]/g, "_") +
            "-走查报告.html";
      a.href = url;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    });
  }
  const notice = error && (
    <div role="alert" className="note">
      {message(error, lang)}
      <button aria-label={t("关闭提示")} onClick={() => E("")}>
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
        <img className="logo" src="/icon48.png" alt="" />
        <strong>
          PixDiff<span>{en ? " · UI check" : " · UI 像素走查"}</span>
        </strong>
        <span />
        <button
          title={t("GitHub 仓库")}
          aria-label={t("GitHub 仓库")}
          onClick={() => chrome.tabs.create({ url: repoURL }).catch(fail)}
        >
          <Github />
        </button>
        <button
          aria-label={t("历史记录")}
          title={t("历史记录")}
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
          aria-label={t("设置")}
          title={t("设置")}
          disabled={!!busy}
          onClick={() => settings().catch(fail)}
        >
          <Settings2 />
        </button>
      </header>
      <section className="source">
        <button className="pick" disabled={!!busy} onClick={openBoards}>
          <i>
            {design?.sourceKind === "figma" ? (
              <Figma />
            ) : design?.sourceKind === "web" ? (
              <Globe />
            ) : design && !design.board ? (
              <Picture />
            ) : (
              <Layers />
            )}
          </i>
          <span>
            <b>
              {design?.sourceKind === "figma" && design.name === "Figma"
                ? t("Figma 选区")
                : design?.name || t("选择设计基准")}
            </b>
            <small>
              {design
                ? design.width +
                  " × " +
                  design.height +
                  (design.sourceKind === "web"
                    ? " · " + t("网页基准")
                    : design.sourceKind === "figma"
                      ? " · Figma MCP" +
                        (design.boxes.length ? "" : " · " + t("仅图片"))
                      : design.board
                        ? " · Sketch"
                        : " · " + t("图片"))
                : t("支持多画板队列、抓取网页基准或拖入图片")}
            </small>
          </span>
          <ChevronDown />
        </button>
        {queue.length > 1 && (
          <div className="queueBar">
            <div className="queueHead">
              <span>
                {en ? "Queue · Checked" : "多页走查队列 · 已走查"}{" "}
                {auditedEntries.length}/{queue.length}
              </span>
              <button type="button" disabled={!!busy} onClick={openBoards}>
                <Plus size={12} />
                {t("添加页")}
              </button>
            </div>
            <div className="queueList">
              {queue.map((item) => (
                <div
                  key={item.id}
                  className="queueChip"
                  data-active={item.id === activeId}
                >
                  <button
                    type="button"
                    className="queuePick"
                    disabled={!!busy}
                    title={item.name}
                    onClick={() => activateQueueItem(item)}
                  >
                    <i className="dot" data-done={!!item.record} />
                    <span>{item.name}</span>
                  </button>
                  <button
                    type="button"
                    className="queueDel"
                    title={t("移出队列")}
                    disabled={!!busy}
                    onClick={() => deleteQueueItem(item.id)}
                  >
                    <X />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
        <button
          className="primary"
          disabled={!!busy || !design}
          onClick={() => (croppedHistory ? openBoards() : start())}
        >
          {busy ? <LoaderCircle className="spin" /> : <ScanLine />}
          {message(busy, lang) ||
            t(croppedHistory ? "重选整页设计稿" : "开始走查")}
        </button>
        <div className="splitActions">
          <button
            className="ai"
            disabled={!!busy || !design}
            onClick={selectComponent}
          >
            <Crop />
            {t("局部区域走查")}
          </button>
          <button
            className="ai"
            disabled={!!busy || !design}
            onClick={() => settings(false).catch(fail)}
          >
            <Sparkles />
            {t("AI 深度复核")}
          </button>
        </div>
        {!modal && notice}
      </section>
      <section className="results">
        <div className="row">
          <strong>{t(record?.region && done ? "局部走查" : "走查结果")}</strong>

          <span />
          {(done || auditedEntries.length > 0) && (
            <button
              className="copy"
              title={t(
                "复制可直接粘贴给 Cursor / Codex / Claude Code 的结构化修复指令",
              )}
              disabled={
                !!busy ||
                (auditedEntries.length > 1
                  ? !handoffBatch(auditedEntries, lang)
                  : !done || !counts("已核实").length)
              }
              onClick={async () => {
                try {
                  const text =
                    auditedEntries.length > 1
                      ? handoffBatch(auditedEntries, lang)
                      : done
                        ? handoff(done, ignored, record?.url, lang)
                        : "";
                  if (!text) return;
                  await navigator.clipboard.writeText(text);
                  copy(true);
                  setTimeout(() => copy(false), 2200);
                } catch (e) {
                  fail(e);
                }
              }}
            >
              <Copy size={14} />
              {copied
                ? t("已复制")
                : auditedEntries.length > 1
                  ? en
                    ? "Copy all (" + auditedEntries.length + ")"
                    : "复制全部修复指令 (" + auditedEntries.length + "页)"
                  : t("复制 AI 修复指令")}
            </button>
          )}
          {done && !!done.coverage?.items?.length && (
            <button
              title={t(
                coverageView
                  ? "关闭覆盖视图"
                  : "开启覆盖视图（查看已核对/盲区）",
              )}
              aria-pressed={coverageView}
              disabled={!!busy}
              onClick={() => {
                const next = !coverageView;
                setCoverageView(next);
                if (!next && !visible)
                  draw(
                    -1,
                    options,
                    false,
                    shown,
                    record,
                    false,
                    false,
                    covFilter,
                  ).catch(fail);
              }}
            >
              <Grid2x2 />
            </button>
          )}
          {done && (
            <button
              title={t(visible ? "隐藏标注" : "显示标注")}
              disabled={!!busy}
              onClick={() => {
                if (visible)
                  draw(
                    -1,
                    options,
                    false,
                    shown,
                    record,
                    false,
                    coverageView,
                    covFilter,
                  ).catch(fail);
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
              {coverageLabel([done], lang)}
              {Math.abs(done.design.width - done.actual.width) >= 1 && (
                <small className="widthNote">
                  {en ? "Design" : "设计"} {Math.round(done.design.width)} px ·{" "}
                  {en ? "Actual" : "实测"} {Math.round(done.actual.width)} px
                  {en ? " · Cross-width comparison" : "，跨宽度比对"}
                </small>
              )}
            </small>
            {coverageView && done.coverage?.summary && (
              <div
                className="covLegend"
                role="group"
                aria-label={t("覆盖视图筛选")}
              >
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
                    {t(label)} {count}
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
                ...(ignored.size ? ["已隐藏"] : []),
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
                  {t(k)}
                  <small>{counts(k).length}</small>
                </button>
              ))}
            </nav>
            <div className="issues" key={filter}>
              {filter === "已隐藏" && ignored.size > 0 && (
                <div className="hiddenBar">
                  <span>
                    {en
                      ? ignored.size + " hidden · excluded from export and copy"
                      : "已隐藏 " + ignored.size + " 项（不计入清单与导出）"}
                  </span>
                  <button type="button" onClick={restoreAll}>
                    {t("全部恢复")}
                  </button>
                </div>
              )}
              {!shown.length && (
                <div className="blank">
                  <Check />
                  {done.coverage?.notices?.length
                    ? t("仅显示可靠配对，请查看未核对提示")
                    : t("当前范围暂无差异")}
                </div>
              )}
              {shown.map(({ f, mark, rows }, i) => {
                const key = itemKey(f);
                const isHidden = ignored.has(key);
                return (
                  <div className={selected === i ? "detail" : ""} key={key}>
                    <div className="issueRow">
                      <button
                        className="issue"
                        aria-pressed={selected === i}
                        disabled={!!busy}
                        onClick={(e) => {
                          E("");
                          const next = selected === i ? -1 : i;
                          S(next);
                          if (record && target.current && filter !== "已隐藏") {
                            V(true);
                            draw(next, options, true).catch(fail);
                          } else if (record && filter !== "已隐藏")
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
                        <em data-level={f.priority}>{t(f.priority)}</em>
                        <span>
                          <b>{mark.title}</b>
                          {rows.length ? (
                            rows
                              .slice(0, selected === i ? undefined : 1)
                              .map((r, j) => (
                                <small key={j}>
                                  {en
                                    ? r.label +
                                      " · " +
                                      r.design +
                                      " → " +
                                      r.actual
                                    : r.label +
                                      " · 设计 " +
                                      r.design +
                                      "　实测 " +
                                      r.actual}{" "}
                                  <u>{r.delta}</u>
                                </small>
                              ))
                          ) : (
                            <small>{mark.detail}</small>
                          )}
                          {selected === i && rows.length > 0 && (
                            <small>{displayFinding(f, lang).advice}</small>
                          )}
                          {selected === i && (
                            <small className="locator">
                              {location(done.actual, f, lang)}
                            </small>
                          )}
                        </span>
                        <ChevronRight />
                      </button>
                      <button
                        type="button"
                        className="issueHide"
                        disabled={!!busy}
                        title={t(isHidden ? "恢复此项" : "隐藏此项")}
                        aria-label={t(isHidden ? "恢复此项" : "隐藏此项")}
                        onClick={() => toggleIgnore(key)}
                      >
                        {isHidden ? <RotateCcw /> : <EyeOff />}
                      </button>
                    </div>
                    {selected === i && (
                      <>
                        <Detail
                          lang={lang}
                          d={done.design}
                          a={done.actual}
                          f={f}
                        />
                        <button
                          className="reviewAction"
                          onClick={() => toggleIgnore(key)}
                        >
                          {t(isHidden ? "恢复此项" : "隐藏此项")}
                        </button>
                      </>
                    )}
                  </div>
                );
              })}
              {!!done.coverage?.notices?.length && (
                <details className="confidence">
                  <summary>
                    {t("已跳过")}{" "}
                    {
                      done.coverage.notices.filter(
                        (n) => n.confidence === "skipped_zone",
                      ).length
                    }{" "}
                    {t("个分区 · 未核对提示")}
                  </summary>
                  {noticeLines(done.coverage, lang).map((line, i) => (
                    <small key={i}>{line}</small>
                  ))}
                  <small>{t(reviewHint)}</small>
                </details>
              )}
            </div>
          </>
        ) : (
          <div className="blank">
            <ScanLine size={32} />
            <b>{design ? t("设计稿已就绪") : t("从设计稿开始")}</b>
            <small>
              {design
                ? t("采集时请保持网页在前台，截图将保留全部可见内容")
                : t("选择画板或拖入图片，与当前网页进行本地对比")}
            </small>
          </div>
        )}
      </section>
      <footer>
        <div className="row">
          <Layers />
          <b>{t("洋葱皮叠图")}</b>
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
          <small>{t("透明度")}</small>
          <input
            type="range"
            aria-label={t("叠图透明度")}
            value={options.opacity}
            disabled={!options.enabled}
            onChange={(e) => option({ opacity: +e.target.value })}
          />
          <output>{options.opacity}%</output>
          <button
            title={t("混合模式与位移")}
            disabled={!options.enabled}
            onClick={() => A(!adjust)}
          >
            <SlidersHorizontal />
          </button>
        </div>
        {adjust && options.enabled && (
          <div className="row tune">
            <select
              aria-label={t("混合模式")}
              value={options.blend}
              onChange={(e) => option({ blend: e.target.value })}
            >
              <option value="normal">{t("正常")}</option>
              <option value="difference">{t("差值")}</option>
              <option value="multiply">{t("正片叠底")}</option>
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
              title={t("重置")}
              onClick={() => option({ ...initial, enabled: true })}
            >
              <RotateCw />
            </button>
          </div>
        )}
        <button
          className="export"
          disabled={(!record && !auditedEntries.length) || !!busy}
          onClick={exportReport}
        >
          <Download />
          {auditedEntries.length > 1
            ? en
              ? "Export HTML (" + auditedEntries.length + " pages)"
              : "导出多页 HTML 报告 (" + auditedEntries.length + "页)"
            : t("导出 HTML 报告")}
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
              <strong>{t(modal)}</strong>
              <span />
              <button
                disabled={!!busy}
                title={t("关闭")}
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
                {message(busy, lang)}
              </small>
            )}
            {notice}
            {modal === "局部区域走查" && picked && design && (
              <SelectRegion
                lang={lang}
                p={picked}
                d={design}
                busy={!!busy}
                onRun={(r) =>
                  task("正在核对局部", async () => {
                    const tab = await active();
                    if (tab.url !== picked.url)
                      throw Error("网页已切换，请重新点选");
                    const local = await cut(design, r);
                    if (
                      (design.board || design.sourceKind === "web") &&
                      !local.boxes.length
                    )
                      throw Error("框内没有完整图层，请扩大范围");
                    local.name = design.name + (en ? " · Region" : " · 局部");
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
                      {t("选择上方临时图片")}
                    </button>
                    <button onClick={() => P(undefined)}>
                      {t("返回列表")}
                    </button>
                  </>
                ) : (
                  <>
                    <div className="sourceBtns">
                      <button
                        className="export"
                        onClick={captureWebDesign}
                        disabled={!!busy}
                      >
                        <Globe />
                        {t("抓取网页为基准")}
                      </button>
                      <button
                        className="export"
                        onClick={() => file.current?.click()}
                        disabled={!!busy}
                      >
                        <Upload />
                        {t("从电脑选图片")}
                      </button>
                      <button
                        className="export figma"
                        disabled={!!busy}
                        onClick={captureFigma}
                      >
                        <Figma />
                        {t("Figma 本机 MCP")}
                      </button>
                    </div>
                    <div className="row">
                      <Search />
                      <input
                        placeholder={t("搜索文件、页面或画板")}
                        value={q}
                        onChange={(e) => Q(e.target.value)}
                      />
                      <button
                        title={t("刷新画板")}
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
                          {t("连接本机 Sketch")}
                        </small>
                      )}
                      {!busy && !listing && !error && !docs.size && (
                        <small>
                          {sketchError
                            ? message(sketchError, lang)
                            : boards.length
                              ? t("未找到画板")
                              : t(
                                  "请打开 Sketch 文稿并启用 MCP 服务，或直接抓取当前网页作基准",
                                )}
                        </small>
                      )}
                      {Array.from(docs, ([id, doc]) => (
                        <details key={id} open={!!q || docs.size === 1}>
                          <summary>{doc.name}</summary>
                          {Array.from(doc.pages, ([pid, page]) => {
                            const st = pageSelectionState(
                              page.items,
                              pickedBoards,
                            );
                            return (
                              <details
                                key={pid}
                                open={!!q || doc.pages.size === 1}
                              >
                                <summary className="treePageSummary">
                                  <input
                                    type="checkbox"
                                    checked={st.state === "all"}
                                    ref={(el) => {
                                      if (el)
                                        el.indeterminate =
                                          st.state === "partial";
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                    onChange={() => {
                                      setPickedBoards((prev) => {
                                        const next = new Set(prev);
                                        const selectAll = st.state !== "all";
                                        for (const item of page.items) {
                                          const k = boardKey(item);
                                          if (selectAll) next.add(k);
                                          else next.delete(k);
                                        }
                                        return next;
                                      });
                                    }}
                                  />
                                  <span>
                                    {page.name} ·{" "}
                                    {st.selected > 0
                                      ? st.selected + "/" + st.total
                                      : st.total}
                                  </span>
                                </summary>
                                {page.items.map((b) => {
                                  const k = boardKey(b);
                                  const checked = pickedBoards.has(k);
                                  return (
                                    <div
                                      key={b.board}
                                      className="treeBoardRow"
                                      data-selected={checked}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        disabled={!!busy}
                                        onChange={() => {
                                          setPickedBoards((prev) => {
                                            const next = new Set(prev);
                                            if (next.has(k)) next.delete(k);
                                            else next.add(k);
                                            return next;
                                          });
                                        }}
                                      />
                                      <button
                                        disabled={!!busy}
                                        onClick={() => board(b)}
                                      >
                                        <span>{b.name}</span>
                                        <small>
                                          {Math.round(b.width)} ×{" "}
                                          {Math.round(b.height)}
                                        </small>
                                      </button>
                                    </div>
                                  );
                                })}
                              </details>
                            );
                          })}
                        </details>
                      ))}
                    </div>
                    {pickedBoards.size > 0 && (
                      <div className="queueCommitBar">
                        <button
                          type="button"
                          className="primary"
                          disabled={!!busy}
                          onClick={commitSelectedBoards}
                        >
                          {en ? "Add to queue" : "加入走查队列"} (
                          {pickedBoards.size})
                        </button>
                        <button
                          type="button"
                          disabled={!!busy}
                          onClick={() => setPickedBoards(new Set())}
                        >
                          {t("清空")}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </>
            )}
            {modal === "历史记录" && (
              <div className="tree">
                {!history.length && <small>{t("本机暂无历史走查")}</small>}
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
                          {new Date(r.date).toLocaleString(lang)}
                        </small>
                      </span>
                    </button>
                    <button
                      title={t("删除此记录")}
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
            {modal === "设置" && (
              <>
                <label className="pref">
                  {t("语言")}
                  <select
                    value={language}
                    onChange={(e) =>
                      changeLanguage(e.target.value as Preference)
                    }
                  >
                    <option value="auto">{t("跟随浏览器")}</option>
                    <option value="zh-CN">简体中文</option>
                    <option value="en">English</option>
                  </select>
                </label>
                <label className="pref">
                  {t("Figma 本机端口")}
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={draftPort}
                    onChange={(e) => setDraftPort(e.target.value)}
                  />
                </label>
                <b>{t("可选模型")}</b>
                <small>
                  {t("仅保存在本机扩展存储。普通走查无需配置模型。")}
                </small>
                {(["url", "model", "key"] as const).map((k, i) => (
                  <label key={k}>
                    {
                      (en
                        ? ["Base URL", "Model", "API Key"]
                        : ["接口地址", "模型名称", "API 密钥"])[i]
                    }
                    <input
                      type={i === 2 ? "password" : "text"}
                      value={cfg[k]}
                      autoComplete="off"
                      onChange={(e) => C({ ...cfg, [k]: e.target.value })}
                    />
                  </label>
                ))}
                <button className="primary" onClick={saveConfig}>
                  {t("保存设置")}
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
                  {t("清除模型配置")}
                </button>
                <div className="resources">
                  <a
                    href={repoURL + "/issues"}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("GitHub Issues 反馈")}
                  </a>{" "}
                  ·{" "}
                  <a
                    href={repoURL + "/blob/main/PRIVACY.md"}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("隐私政策")}
                  </a>{" "}
                  <span>· {t("Commind（即将开源）")}</span>
                </div>
              </>
            )}
            {modal === "确认复核" && (
              <>
                <small>
                  {en ? (
                    <>
                      Send compressed images of the design and page, including
                      all visible content, to {cfg.model} at{" "}
                      {new URL(cfg.url).host}.{" "}
                      {record
                        ? "Use the existing capture for up to " +
                          windowsFor(record.design, record.actual).length +
                          " requests."
                        : "Capture again and send one request per segment."}{" "}
                      Charges may apply. No automatic retries.
                    </>
                  ) : (
                    <>
                      将向 {new URL(cfg.url).host} 的 {cfg.model}{" "}
                      发送设计稿和实测页的压缩图片，包含未遮盖的页面内容。
                      {record
                        ? "本次使用已采集的实测页，最多 " +
                          windowsFor(record.design, record.actual).length +
                          " 次请求。"
                        : "将重新采集当前网页，长页按分片分别请求。"}
                      可能产生费用，不自动重试。
                    </>
                  )}
                </small>
                <button className="primary" onClick={() => start(true)}>
                  {t("确认发送并复核")}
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
