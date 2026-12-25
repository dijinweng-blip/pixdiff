<div align="center">

<a href="./docs/assets/demo.gif">
  <img src="./docs/assets/demo.gif" alt="PixDiff live demo: comparing an HTML prototype baseline, verifying style diffs, and copying AI fix instructions" width="100%" />
</a>

# PixDiff

### Local-first visual & DOM QA in your Chrome Side Panel — built for AI coding

**~175 KB, zero backend, 100% offline-by-default Chrome extension.**<br/>
Compare live webpages against HTML prototypes, PNG/Figma exports, or Sketch artboards, verify exact style diffs locally, and copy **AI-ready fix checklists** straight into **Cursor, Codex, or Claude Code**.

[**→ Get Started (v1.3.2)**](#getting-started) · [**Features**](#what-you-can-do-with-pixdiff) · [**Privacy Policy**](./PRIVACY.md) · [**License**](./LICENSE)

[中文](./README.md) · **English**

</div>

## Close the Visual QA Loop for AI-Built UI

Finished a page with Cursor, Codex, or Claude Code, and it looks *almost* right — yet hard to describe what's off? Manual onion-skinning is tedious and unquantified, while cloud visual regression suites are heavy and require uploading private pages. **PixDiff** lives right inside Chrome's Side Panel, verifies real DOM and pixel differences in seconds, and outputs exact CSS targets and DOM selectors so your coding agent fixes every detail in one pass.

## Why PixDiff

- 🎨 **Three design baselines — zero Sketch required.** Use any local HTML prototype or staging page as a live DOM baseline (full computed-style verification for font size, weight, color, border radius, dimensions, and spacing), drop/paste PNG/JPEG/WebP exports from Figma/MasterGo, or connect to local Sketch MCP (`31126/mcp`) for multi-artboard queues.
- 🤖 **Bring your own coding agent (BYOA).** No proprietary model lock-in. Copy structured Markdown with page URL, viewport dimensions, exact DOM selectors, and unambiguous `design → actual (change to target)` instructions ready for Cursor, Codex, or Claude Code.
- 🎯 **Engineering-grade noise reduction.** Multi-column region alignment, automatic grouping of repeated list-item issues (with affected row counts), long-page stitching, targeted single-component inspection, and one-click false-positive hiding synced across checklists and exported reports.
- 🖥️ **100% local-first.** Runs entirely in your browser by default — no local daemon, no Node runtime, no cloud uploads, and zero LLM token spend.
- 📤 **Self-contained offline reports.** Export single-file HTML QA reports with no external scripts, P0/P1/P2 priority filters, and side-by-side visual comparisons that open cleanly offline.
- 🛡️ **Free for personal and enterprise use.** Source code is open for inspection; free for personal projects, internal company deployment, and paid client work (see [License](#license--commercial-terms) for resale and commercial embedding).

## What you can do with PixDiff

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>📐 Full-Page DOM & Visual Verification</h3>
      <ul>
        <li>Categorizes verified diffs automatically by P0 / P1 / P2 priority</li>
        <li>Click any issue card to highlight the exact element on the live page</li>
        <li>Collapses duplicate list-row issues and reports affected row counts</li>
        <li>Hide false positives in one click — synced to checklists and HTML exports</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🔍 Component Scoping & Onion Skin</h3>
      <ul>
        <li>Pick any component on the page (<code>↑</code> / <code>↓</code> to step parent depth, <code>Esc</code> to cancel)</li>
        <li>Marquee-select the matching region on your baseline to isolate noise</li>
        <li>0–100% opacity, blend modes, and pixel-accurate X/Y overlay nudging</li>
        <li>Click-through overlay lets you inspect and tweak styles without blocking input</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🤖 AI-Ready Fix Handoff</h3>
      <ul>
        <li>One-click <strong>Copy AI Fix Checklist</strong> in structured Markdown</li>
        <li>Includes exact DOM selectors and target style values</li>
        <li>Optional user-configured OpenAI-compatible endpoint for AI deep review</li>
        <li>API keys stay strictly in local <code>chrome.storage.local</code> with zero auto-retries</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>📄 Offline Reports & Multi-Artboard Queues</h3>
      <ul>
        <li>Export self-contained offline HTML reports for engineering or client sign-off</li>
        <li>Batch-copy checklists and export combined multi-page reports</li>
        <li>Connect to local Sketch MCP to queue artboards across pages/documents</li>
        <li>Open instantly with <code>Alt + Shift + Y</code> (<code>⌥⇧Y</code> on macOS)</li>
      </ul>
    </td>
  </tr>
</table>

<p align="center">
  <img src="./docs/assets/screenshot-1-visual-diff.png" alt="Full-page verified DOM & visual diffs in PixDiff Side Panel" width="49%" />
  <img src="./docs/assets/screenshot-2-ai-handoff.png" alt="Copied AI-ready fix checklist with DOM selectors and target values" width="49%" />
</p>

## Getting Started

### 🖥️ Install the Prebuilt Package (Recommended, 30 seconds)

- **Chrome Web Store**: Coming soon (review materials in [`docs/chrome-web-store.md`](./docs/chrome-web-store.md)).
- **GitHub Releases (Available now)**:
  1. Download `pixdiff-v1.3.2.zip` from this repository's **Releases** page and extract it to a permanent folder.
  2. Open desktop Chrome (120+), navigate to `chrome://extensions/`, and enable **Developer mode** in the top right.
  3. Click **Load unpacked** and select the extracted folder containing `manifest.json`.
  4. Pin **UI 像素走查 (PixDiff)** to your browser toolbar.

### 🧑‍💻 Build from Source

Requires Node.js 22.12+ and npm:

```bash
npm ci
npm run release
```

This runs TypeScript type checking, 55 automated unit tests, Vite production build, and packages `release/pixdiff-v1.3.2.zip`.

## How it works

1. **Pick a design baseline.** Drop/paste a PNG or Figma export, set another browser tab containing your HTML prototype as the live DOM baseline, or connect local Sketch MCP.
2. **Open your target webpage.** Switch to `localhost` or any live URL and open the side panel via toolbar icon or `⌥⇧Y` (`Alt + Shift + Y` on Windows/Linux).
3. **Run local QA.** Click **Start QA** — PixDiff captures the viewport and computed DOM styles locally and produces verified, deduplicated diffs in seconds.
4. **Inspect & filter.** Click any card to highlight the element on the page, fine-tune with onion skin or scoped component QA, and hide any intentional differences.
5. **Hand off to AI or export.** Copy the structured AI fix checklist straight into Cursor / Codex / Claude Code, or export a single-file offline HTML report.

## Example AI-Ready Output

Clicking **Copy AI Fix Checklist** generates a clean Markdown prompt you can paste directly into your coding agent:

```markdown
# UI 走查修复指令（可直接粘贴给 Cursor / Codex / Claude Code）
> 请严格按每条问题的 DOM 选择器与目标值修改样式或文案（`设计值 → 实测值（改为 目标值）`），不要改动未列出的业务逻辑与布局结构。

## UI 走查 · Event Detail Page
- Target URL: localhost:5173/detail
- Viewport: Design 390×844 · Actual 390×844 (2 hidden items excluded)

### P1 · 2 items
- Primary CTA radius & font size mismatch — border-radius 24px → 8px (change to 24px); font-size 16px → 14px (change to 16px)
  - Selector: DOM `button.cta-primary`
- List subtitle contrast too light (affects 4 rows) — color #4B5563 → #9CA3AF (change to #4B5563)
  - Selector: DOM `.feed-item .subtitle`
```

## Tech Stack

| Layer | Stack |
| :--- | :--- |
| Extension Shell | Chrome Extension Manifest V3 · Side Panel API · ActiveTab & Scripting |
| UI | React 19 · TypeScript 5.9 · Lucide Icons · Vite 7 |
| Verification Engine | Local DOM computed-style diffing · Multi-column & repeated-row grouping · Canvas pixel diff & click-through onion skin |
| Testing & Build | Node Test Runner (55 unit tests) · `tsc --noEmit` · Playwright E2E verification |
| Storage & Handoff | IndexedDB · `chrome.storage.local` · Self-contained HTML report · Optional local Sketch MCP (`31126/mcp`) |

## Privacy & Local-First Guarantee

PixDiff runs **100% locally offline by default**. It does not collect, store, or transmit personal data, browsing history, or webpage contents to the developer or any third party. Network requests occur only if you manually configure your own OpenAI-compatible API endpoint in Settings and explicitly click **AI Deep Review**. See [`PRIVACY.md`](./PRIVACY.md) for the full bilingual privacy policy.

## Roadmap & Feedback

- Feature requests and bug reports are welcome in **Issues** (e.g., direct **Figma baseline connector**, **React / Vue source component path capture**).
- PixDiff is the standalone lightweight QA companion to **Commind** (an infinite canvas + multi-screen template workbench with MCP closed-loop delivery), coming soon — star the repo to follow updates.

## License & Commercial Terms

- **Free Use**: Copyright © 2026 DiJin Weng (`dijinweng-blip`). Individuals and organizations may freely use and modify this software — including internal company deployment, freelance/agency work, and paid client deliverables. Free redistribution must preserve the license and copyright notices, and modified versions must note changes and dates. See [`LICENSE`](./LICENSE) (UI Pixel QA License 2.0).
- **Commercial Licensing**: Reselling, paid distribution, embedding into commercial products/services, or offering the QA engine as a paid hosted service/API requires prior written permission via this repository's **Issues**.
- **Third-Party Notices**: See [`public/THIRD_PARTY_NOTICES.txt`](./public/THIRD_PARTY_NOTICES.txt) and [`public/BUNDLED_LICENSES.txt`](./public/BUNDLED_LICENSES.txt).
