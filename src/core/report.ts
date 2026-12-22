import { verified as isVerified } from "./visual";
import { noticeLines, reviewHint } from "./coverage";
import { tilesIn } from "./tiles";
import { coverageLabel } from "./coverage";
import { completed, scopeOf } from "./scope";
import { source } from "./digest";
import { differences, type Estimates } from "./closeup";
import {
  filters,
  priorities,
  prioritySummary,
  type Priority,
} from "./priority";
import { orderedIssues } from "./pins";
import { levels, type Pair, type Capture } from "./evidence";

export const limit = 50 * 1024 * 1024;
const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const safe = (s: string) =>
  /^[a-zA-Z_-][a-zA-Z0-9_-]{0,38}$/.test(s) && !/\d{5}/.test(s) ? s : "已隐去";
const order = [3, 1, 2, 0];
const styles = `
.ruled{margin:14px 0}.ruled label{cursor:pointer}.ruled input:not(:checked)~div{display:none}.ruled input:focus-visible+label{outline:2px solid #4e99ff}li p{white-space:pre-line}
*{box-sizing:border-box}body{color:#edf1f9;background:#090c11;margin:0 auto;max-width:1600px;padding:3vw;font:14px/1.55 system-ui;color-scheme:dark}
.s0{--dot:#abb4c2}.s1{--dot:#ffbb53}.s2{--dot:#40cf99}.s3{--dot:#ff717c}
h1,header,nav,label,h2{display:flex;align-items:center;gap:12px;flex-wrap:wrap}h1{font-size:24px}h2{font-size:16px}header{justify-content:space-between}
small,p,figure{color:#a7b0bf}small{font-size:13px;font-weight:400}input{position:absolute;opacity:0;width:1px;height:1px}
label,li,figure,aside{border:1px solid #303640;background:#14161a;border-radius:14px;padding:16px;margin:0}
label{cursor:pointer;border-radius:32px;padding:7px 15px}label:hover,input:checked+label{background:#152749;border-color:#437fea;color:white}
input:focus-visible+label,:target,li:has(a:focus){outline:2px solid #2f7cf6;outline-offset:2px}
label[class]:before,b:before{content:"";background:var(--dot);width:8px;height:8px;border-radius:50%;display:inline-block}
b{color:var(--dot);display:inline-flex;gap:8px;align-items:center}section{border-top:1px solid #2a303a;padding-top:10px;margin-top:20px}
article,.images{display:grid;grid-template-columns:minmax(0,2fr) minmax(265px,1fr);align-items:start;gap:14px}
.images{grid-template-columns:repeat(2,minmax(0,1fr));position:sticky;top:16px}aside{grid-column:1/-1;text-align:center;padding:42px 8px}
.shot{position:relative;margin:14px auto 0}img{display:block;width:100%;border-radius:8px}a{color:#91bdff;text-decoration:none}
.shot a{display:grid;place-items:center;position:absolute;transform:translate(-50%,-50%);background:var(--dot);color:#091019;border-radius:50%;min-width:22px;font-size:12px;height:22px;font-weight:700;box-shadow:0 0 0 2px #fff}
ol{margin:0;padding:3px;list-style:none;max-height:80vh;overflow:auto}li{margin-bottom:10px;overflow-wrap:anywhere;scroll-margin:6px}li p{margin:6px 0}li a{float:right}
@media(max-width:850px){article{grid-template-columns:1fr}.images{position:static}ol{max-height:none}figure{padding:7px}}
${order.map((l) => `body:has(#f${l}:checked) [data-level]:not(.s${l}){display:none}`).join("")}`;

function section(
  { design, actual, issues: raw }: Pair,
  n: number,
  include: boolean,
  title?: string,
  crops?: { html: string; priority: Priority | "待确认" }[],
) {
  // Preserve stable HTML anchors while displaying differences first.
  const positionsByIssue = new Map(raw.map((issue, index) => [issue, index]));
  const issues = crops ? raw : orderedIssues(raw);
  const rows = issues
    .map((issue, i) => {
      const selector =
        issue.selector && /^#[a-zA-Z_-][\w-]{0,36}$/.test(issue.selector)
          ? safe(issue.selector.slice(1))
          : "";
      const id = `p${n}i${positionsByIssue.get(issue)}`;
      const back =
        include && [3, 1].includes(issue.status)
          ? `<a href="#a${id}">定位 ↗</a>`
          : "";
      if (crops)
        return `<li data-level data-priority="${crops[i].priority}" id="${id}" class="s${issue.status}">${back}<b>${crops[i].priority} · ${i + 1} · ${escape(issue.property)}</b> <small>${levels[issue.status]}</small>
            ${crops[i].html}<p>${escape(issue.advice)}</p></li>`;
      return `<li data-level id="${id}" class="s${issue.status}">${back}<b>${levels[issue.status]} · ${i + 1}</b>
        <p>${safe(issue.key)} · ${escape(issue.property)} ${selector ? "#" + selector : ""}</p>
        ${escape(issue.expected) || "—"} → ${escape(issue.actual) || "—"}<br><small>${escape(issue.advice)}</small></li>`;
    })
    .join("");
  const picture = (c: Capture, master: boolean) => {
    const boxes = new Map(c.boxes.map((b) => [b.key, b]));
    const positions = new Map<string, number>();
    const pins = issues
      .map((issue, i) => {
        if (issue.status !== 3 && issue.status !== 1) return "";
        const { x, y } = master
          ? (issue.origin ?? boxes.get(issue.key) ?? issue)
          : issue;
        const point = crops ? String(i) : x + "," + y,
          offset = positions.get(point) ?? 0;
        positions.set(point, offset + 1);
        const left = c.tiles
            ? (x / c.width) * 100
            : Math.min(96, Math.max(4, (x / c.width) * 100)),
          top = c.tiles
            ? (y / c.height) * 100
            : Math.min(96, Math.max(4, (y / c.height) * 100));
        const id = `p${n}i${positionsByIssue.get(issue)}`;
        return `<a data-level ${crops ? 'data-priority="' + crops[i].priority + '"' : ""} class="s${issue.status}" id="${master ? "d" : "a"}${id}" href="#${id}" style="left:${c.tiles ? left + "%" : `clamp(4%,calc(${left}% + ${(left > 50 ? -1 : 1) * offset * 24}px),96%)`};top:${top}%">${i + 1}</a>`;
      })
      .join("");
    const name = master ? "设计稿" : "实测画面";
    if (c.tiles) {
      const id = "img" + n + (master ? "d" : "a");
      const stack = tilesIn(c)
        .map(
          (t) =>
            `<image id="${id}-${t.index}" y="${t.yStart}" width="${c.width}" height="${t.yEnd - t.yStart}" href="${escape(t.image)}" preserveAspectRatio="none"/>`,
        )
        .join("");
      return `<figure>${name} · ${c.width} × ${c.height}<div class="shot"><svg style="display:block;width:100%" role="img" aria-label="${name}" viewBox="0 0 ${c.width} ${c.height}">${stack}</svg>${pins}</div></figure>`;
    }
    if (crops)
      return `<figure>${name} · ${c.width} × ${c.height}<div class="shot"><svg role="img" aria-label="${name}" viewBox="0 0 ${c.width} ${c.height}"><image id="img${n}${master ? "d" : "a"}" href="${escape(c.image)}" width="${c.width}" height="${c.height}" preserveAspectRatio="none"/></svg>${pins}</div></figure>`;
    return `<figure>${name} · ${c.width} × ${c.height}<div class="shot"><img alt="${name}" src="${escape(c.image)}">${pins}</div></figure>`;
  };
  const pictures = include
    ? picture(design, true) + picture(actual, false)
    : "<aside>截图已隐藏 · 仅展示脱敏核对记录</aside>";
  return `<section id="page${n}"><h2>${title ? escape(title) : "页面 " + (n + 1)}<small>${actual.width} × ${actual.height}</small></h2><article><div class="images">${pictures}</div><ol>${rows || "<li>未发现明显差异。未检测的属性不计为通过。</li>"}${rows && crops ? '<li class="empty">此筛选下没有问题。</li>' : ""}</ol></article></section>`;
}

export function reports(pairs: Pair[], include = false, max = limit) {
  max = Math.min(limit, max);
  const volumes: Blob[][] = [];
  let parts: Blob[] = [],
    counts = [0, 0, 0, 0];
  const summaries: number[][] = [];
  const head = (index: number, total: number, stats: number[]) => {
    const filters = [-1, ...order]
      .map(
        (l) =>
          `<input type="radio" name="filter" id="f${l}" ${l === -1 ? "checked" : ""}><label for="f${l}" ${l < 0 ? "" : `class="s${l}"`}>${l < 0 ? "全部" : levels[l] + " " + stats[l]}</label>`,
      )
      .join("");
    return `<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:;style-src 'unsafe-inline'"><title>Sketch 走查报告</title><style>${styles}</style><body><header><h1>共发现 ${stats[0] + stats[1]} 处差异</h1><small>含待确认疑点 · 分卷 ${index} / ${total} · 仅统计本卷</small></header><nav>${filters}</nav>`;
  };
  const end = "</body></html>";
  const flush = () => {
    volumes.push(parts);
    summaries.push(counts);
    parts = [];
    counts = [0, 0, 0, 0];
  };
  pairs.forEach((pair, n) => {
    const item = new Blob([section(pair, n, include)]);
    const add = order.map(
      (_, i) => pair.issues.filter((issue) => issue.status === i).length,
    );
    const size = (stats: number[]) =>
      new Blob([head(pairs.length, pairs.length, stats), end]).size + item.size;
    if (size(add) > max)
      throw new Error("单页超过报告上限，请隐藏截图或降低原始采集倍率。");
    const sum = counts.map((v, i) => v + add[i]);
    if (parts.reduce((s, b) => s + b.size, 0) + size(sum) > max) {
      flush();
      counts = add;
    } else counts = sum;
    parts.push(item);
  });
  if (parts.length) flush();
  return volumes.map(
    (v, i) =>
      new Blob([head(i + 1, volumes.length, summaries[i]), ...v, end], {
        type: "text/html;charset=utf-8",
      }),
  );
}

import { findingAdvice, type Finding } from "./visual";
import { asPair, type Session } from "./session";
// All closeups reference the two originals in this page, even for a long list.
function closeup(pair: Pair, n: number, f: Finding, estimates?: Estimates) {
  const { designView, actualView, rows, summary } = differences(
    pair.design,
    pair.actual,
    f,
    estimates,
  );
  function view(side: string, name: string, v: typeof designView) {
    const c = side === "d" ? pair.design : pair.actual;
    const images = tilesIn(c, v.viewBox)
      .map(
        (t) => `<use href="#img${n}${side}${c.tiles ? "-" + t.index : ""}"/>`,
      )
      .join("");
    const r = v.rect;
    const border = r
      ? `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" fill="#ff526310" stroke="#ff5263" stroke-width="2" vector-effect="non-scaling-stroke"/>`
      : "";
    return `<div>${name}${rows.length && v.rect ? `<small>${escape(v.caption)}</small>` : ""}<svg shape-rendering="crispEdges" aria-label="${name}局部" viewBox="${v.viewBox}">${images}${border}</svg></div>`;
  }
  const values = rows
    .map(
      (r) =>
        `<tr class="${r.changed ? "different" : ""}"><th>${escape(r.label)}</th><td>${escape(r.design)}</td><td>${escape(r.actual)}</td><td>${r.delta}</td></tr>`,
    )
    .join("");
  return (
    `<div class="crops">${view("d", "设计稿", designView)}${view("a", "实测画面", actualView)}</div>` +
    (values || f.pixels
      ? `<small>${pair.design.boxes.length ? "Sketch 图层" : "设计截图"} · ${escape(source(pair.actual, f, estimates))}</small>`
      : "") +
    (summary ? `<p class="delta">按倍率估算 · ${escape(summary)}</p>` : "") +
    (values
      ? `<table><thead><tr><th>属性</th><th>设计稿</th><th>${f.pixels ? "实测画面" : actualView.estimated ? "实测折算" : "网页 DOM 实测"}</th><th>差值</th></tr></thead><tbody>${values}</tbody></table>`
      : "")
  );
}

function measured(pair: Pair, findings: Finding[]) {
  const issues = findings.map((item, i) => ({
    id: item.id,
    key: "No-" + (i + 1),
    property: item.title,
    advice: findingAdvice(item),
    status: isVerified(item) ? (3 as const) : (1 as const),
    origin: {
      x: item.left.x * pair.design.width,
      y: item.left.y * pair.design.height,
    },
    x: item.right.x * pair.actual.width,
    y: item.right.y * pair.actual.height,
    expected: "",
    actual: "",
  }));
  return { ...pair, issues };
}

// A plain HTML file, no scripts, remote data or raw layer/DOM payloads.
// :target works for directory navigation as well as deep links to an issue or a pin.
export function interactive(
  { pages }: Session,
  estimates?: Estimates,
  include?: (item: Finding) => boolean,
) {
  const checked = completed(pages, estimates);
  if (include)
    for (const page of checked) {
      page.issues = page.issues.filter(include);
      page.states = page.states.filter(include);
    }
  if (!checked.length) throw Error("还没有完成走查的页面。");
  const stateCards = (p: (typeof checked)[number], n: number) =>
    p.states
      .map(
        (f) =>
          `<article><h3>${escape(p.name)} · ${escape(f.title)}（不计入缺陷）</h3>${closeup(asPair(p), n, f, p.values)}<p>${escape(f.advice)}</p></article>`,
      )
      .join("");
  const total = checked.reduce((s, p) => s + p.issues.length, 0);
  const measuredCount = checked.reduce(
    (s, p) => s + p.issues.filter((f) => isVerified(f)).length,
    0,
  );
  const estimated = checked.reduce((sum, p) => sum + p.estimatedCount, 0);
  const multi = checked.length > 1;
  const summary = multi
    ? "共走查 " + checked.length + " 页，发现 " + total + " 处差异与疑点"
    : "共发现 " + total + " 处差异与疑点";
  const directory = multi
    ? '<nav aria-label="页面目录"><a href="#summary">全部汇总</a>' +
      checked
        .map(
          (p, n) =>
            '<a href="#page' +
            n +
            '">' +
            escape(p.name || "未命名页面") +
            " · " +
            p.issues.length +
            "</a>",
        )
        .join("") +
      "</nav>"
    : "";
  const linked = checked
    .map((p, n) =>
      p.issues
        .map((_, i) => {
          const id = "p" + n + "i" + i;
          return (
            "section:has(:is(#" +
            id +
            ",#a" +
            id +
            ",#d" +
            id +
            "):target) :is(#" +
            id +
            ",#a" +
            id +
            ",#d" +
            id +
            "){visibility:visible;outline:3px solid #378bff;outline-offset:3px}"
          );
        })
        .join(""),
    )
    .join("");
  const totals =
    "已核实 · " +
    prioritySummary(checked.flatMap((p) => p.issues).filter(isVerified));
  const reportFilters = [...filters, { label: "待确认", levels: ["待确认"] }];
  const controls = reportFilters
    .map(
      ({ label }, i) =>
        `<input type="radio" name="severity" id="priority${i}" ${i === 0 ? "checked" : ""}><label for="priority${i}">${label}</label>`,
    )
    .join("");
  // Keep numbering and deep links identical to the workbench, without report scripts.
  const filtering = reportFilters
    .slice(1)
    .map(({ levels }, i) => {
      const active = `body:has(#priority${i + 1}:checked)`;
      const selector = levels
        .map((level) => `[data-priority="${level}"]`)
        .join(",");
      return `${active} [data-priority]:not(${selector}){display:none}
            ${active} ol:not(:has(${selector})) .empty{display:block}`;
    })
    .join("");
  const activePage = checked
    .map(
      (_, i) =>
        `main:has(#page${i}:target,#page${i} :target) nav a[href="#page${i}"]{background:#183059}`,
    )
    .join("");
  const css =
    styles +
    activePage +
    linked +
    filtering +
    priorities
      .map(
        (level, i) =>
          `li[data-priority="${level}"]{--dot:${["#ff828d", "#ffad67", "#f1d26a"][i]}}`,
      )
      .join("") +
    `
    .empty{display:none}.filters{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.filters strong{margin-right:12px}
    main:has(nav){display:grid;grid-template-columns:185px minmax(0,1fr);gap:24px}
    nav{flex-direction:column;align-items:stretch;margin-top:20px}nav a{padding:10px;background:#14191f;border-radius:10px;overflow-wrap:anywhere}
    nav a:hover,main:not(:has(:target)) nav a:first-child,main:has(#summary:target) nav a:first-child{background:#183059}#summary ol{max-height:none}#summary .crops svg{max-height:240px}section{min-width:0;scroll-margin-top:96px}
    section:not(:first-of-type){display:none}main:has(section:target,section :target) section:first-of-type{display:none}
    main section:is(:target,:has(:target)){display:block!important}
    .shot svg,.crops svg{isolation:isolate}
    .shot svg image+image,.crops svg use+use{mix-blend-mode:plus-lighter}
    .shot a{visibility:hidden;background:#ef4857;color:white}
    svg{display:block;width:100%;overflow:hidden;border-radius:6px}
    article{grid-template-columns:minmax(0,4fr) minmax(0,6fr)}
    .crops{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:12px 0}
    .crops small{display:block;margin-bottom:5px;font-variant-numeric:tabular-nums}
    .review{padding:12px 16px;background:#191f29;border:1px solid #384556;border-radius:10px;margin:10px 0}.review p{margin:4px 0}\n    .delta{color:#ffc77a;font-weight:600}
    table{width:100%;text-align:left;border-collapse:collapse;font-variant-numeric:tabular-nums}
    td,th{padding:5px;border-bottom:1px solid #373e49;font-weight:400}.different td:last-child{color:#ff979b}
    @media(max-width:1150px){article{grid-template-columns:1fr}.images{position:static}ol{max-height:none}}
    @media(max-width:640px){.crops{grid-template-columns:1fr}}
    @media(max-width:950px){main:has(nav){display:block}nav{flex-direction:row}}
    `;
  const parts: BlobPart[] = [
    `<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:;style-src 'unsafe-inline'"><title>Sketch 走查报告</title><style>${css}</style><body><header><h1>${summary}</h1><small>${escape(coverageLabel(checked))}</small><small>${measuredCount} 处已核实差异 · ${total - measuredCount} 处待确认${estimated ? "（含 " + estimated + " 处截图估算）" : ""}${multi ? " · " + (pages.length - checked.length) + " 页未走查" : ""}</small></header><div class="filters" role="group" aria-label="按严重度筛选"><strong>${totals}</strong>${controls}</div><main>${directory}`,
  ];
  if (multi) {
    const { entries, noise } = scopeOf(checked);
    const cards = entries.map(({ page, issue, n, i }) => {
      const verified = isVerified(issue);
      return `<li data-priority="${verified ? issue.priority : "待确认"}" class="s${verified ? 3 : 1}"><a href="#p${n}i${i}">${escape(page.name)} ↗</a><b>${verified ? issue.priority : "待确认"} · ${escape(issue.title)}</b>${closeup(asPair(page), n, issue, page.values)}<p>${escape(findingAdvice(issue))}</p></li>`;
    });
    const archive = noise.length
      ? `<div class="ruled"><input id="archive" type="checkbox"><label for="archive">已过滤的状态差异与误报 · ${noise.length}　⌄</label><div>${noise.map((line) => "<p>" + escape(line) + "</p>").join("")}</div></div>`
      : "";
    parts.push(
      `<section id="summary"><h2>全部汇总</h2>${checked
        .map((p) =>
          p.coverage?.notices?.length
            ? '<details class="review"><summary>' +
              escape(p.name) +
              " · 已跳过分区 / 未核对提示</summary>" +
              noticeLines(p.coverage)
                .map((line) => "<p>" + escape(line) + "</p>")
                .join("") +
              escape(reviewHint) +
              "</details>"
            : "",
        )
        .join(
          "",
        )}${checked.map(stateCards).join("")}<ol>${cards.join("") || "<li>未发现明显差异。</li>"}<li class="empty">此筛选下没有问题。</li></ol>${archive}</section>`,
    );
  }
  checked.forEach((p, n) => {
    const pair = asPair(p);
    function archive(id: string, title: string, lines: string[]) {
      if (!lines.length) return "";
      return `<div class="ruled"><input id="${id}${n}" type="checkbox"><label for="${id}${n}">${title} · ${lines.length}　⌄</label><div>${lines.map((line) => "<p>" + escape(line) + "</p>").join("")}</div></div>`;
    }
    parts.push(
      section(
        measured(pair, p.issues),
        n,
        true,
        p.name || "未命名页面",
        p.issues.map((f) => ({
          html: closeup(pair, n, f, p.values),
          priority: isVerified(f) ? f.priority : "待确认",
        })),
      )
        .replace(
          "</h2>",
          () =>
            "</h2>" +
            (multi ? "<small>" + escape(coverageLabel([p])) + "</small>" : "") +
            (p.coverage?.notices?.length
              ? '<div class="review"><strong>已跳过分区 / 未核对提示</strong>' +
                noticeLines(p.coverage)
                  .map((line) => "<p>" + escape(line) + "</p>")
                  .join("") +
                "<small>" +
                reviewHint +
                "</small></div>"
              : "") +
            stateCards(p, n),
        )
        .replace(
          "</section>",
          () =>
            archive(
              "filtered",
              "状态与业务内容差异（已过滤）",
              p.filtered.map(
                (e) => e.title + " · " + e.reason + "　" + e.advice,
              ),
            ) +
            archive(
              "excluded",
              "视口差异 / 已排除误报",
              p.excluded.map((e) => e.title),
            ) +
            "</section>",
        ),
    );
  });
  parts.push("</main></body></html>");
  const blob = new Blob(parts, { type: "text/html;charset=utf-8" });
  if (blob.size > limit)
    throw Error("报告超过 50 MB，请减小图片尺寸或分批走查。");
  return blob;
}
