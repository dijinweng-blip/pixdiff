<div align="center">

<a href="./docs/assets/demo.gif">
  <img src="./docs/assets/demo.gif" alt="PixDiff live demo: comparing an HTML prototype baseline, verifying style diffs, and copying AI fix instructions" width="100%" />
</a>

# PixDiff

### Local-first visual & DOM QA in your Chrome Side Panel — built for AI coding

**Zero backend, 100% offline-by-default Chrome extension.**<br/>
Compare live webpages against HTML prototypes, Figma selections, images or Sketch artboards, verify exact style diffs locally, and copy **AI-ready fix checklists** straight into **Cursor, Codex, or Claude Code**.

[**→ Get Started (v1.4.0)**](#getting-started) · [**Features**](#what-you-can-do-with-pixdiff) · [**Privacy Policy**](./PRIVACY.md) · [**License**](./LICENSE)

[中文](./README.md) · **English**

</div>

## Close the Visual QA Loop for AI-Built UI

Finished a page with Cursor, Codex, or Claude Code, and it looks *almost* right — yet hard to describe what's off? Manual onion-skinning is tedious and unquantified, while cloud visual regression suites are heavy and require uploading private pages. **PixDiff** lives right inside Chrome's Side Panel, verifies real DOM and pixel differences in seconds, and outputs exact CSS targets and DOM selectors so your coding agent fixes every detail in one pass.

## Why PixDiff

- 🎨 **Four design baselines — zero Sketch required.** Use any local HTML prototype or staging page as a live DOM baseline (full computed-style verification for font size, weight, color, border radius, dimensions, and spacing), capture a Figma Desktop selection, drop/paste PNG/JPEG/WebP exports from Figma/MasterGo, or connect to local Sketch MCP (`31126/mcp`) for multi-artboard queues.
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
        <li>One-click <strong>Copy AI fixes</strong> in structured Markdown</li>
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

## New in v1.4.0

- **Figma Desktop MCP**. Open a design file in [Figma Desktop](https://developers.figma.com/docs/figma-mcp-server/local-server-installation/), deselect everything, press `Shift + D` for Dev Mode and enable the desktop MCP server in the right sidebar. Select a frame, then use **Choose a baseline → Figma Desktop MCP** in PixDiff. Click **Run check** on the target page. Only the port of `http://127.0.0.1:3845/mcp` is configurable. If your seat or setup lacks MCP access, use a PNG or an HTML prototype.
- **Figma measurement scope**. PixDiff joins layers by node ID and matches controls using copy, location and DOM ancestry. It checks font size, weight, line height, tracking, text color, uniform corner radius, opaque fills, solid borders and single outer shadows. At matching viewport widths it also checks compact button and link dimensions. Two fully rounded pills count as the same shape.
- **Reading coverage**. Radius counts show checked versus extracted values. Matching radii count toward coverage, but only differences produce cards. Long captures briefly wait for entrance animations. Repeated labels require unique matches. Two neighboring labels can anchor an edited chip, and adjacent lines can form a paragraph. Unlabeled shapes need a matched parent, an adjacent label or a pair of directional buttons. Unequal corners, complex shadows and ambiguous matches are skipped. Across viewport widths, section and illustration sizes are for manual review only and stay out of the AI checklist. PixDiff never infers CSS from the preview. When style matching fails, overlapping pixels are flagged for manual review. Check responsive rules before applying fixes across viewport widths.
- **Language**. Settings offers Browser default, Simplified Chinese and English. Chinese locales default to Chinese and other locales to English. Results, copied instructions and offline reports use the local preference. Source text stays intact.
- **Find the source**. Expand a finding or copy fixes to see a unique test ID, ID, semantic class or ARIA label, with a structural fallback. React and Vue development builds can also expose component names and source locations. Without that metadata, PixDiff uses DOM selectors alone.
- **Project links**. Open the GitHub repository from the toolbar. Settings links to Issues and the privacy policy and includes the Commind announcement.

## Getting Started

### 🖥️ Install the offline package

- **Chrome Web Store**: Coming soon (review materials in [`docs/chrome-web-store.md`](./docs/chrome-web-store.md)).
- **Local build / GitHub Releases**:
  1. Extract `release/pixdiff-v1.4.0.zip` to a permanent folder. Build from source below during acceptance testing. Published versions are listed under [Releases](https://github.com/dijinweng-blip/pixdiff/releases).
  2. Open desktop Chrome (120+), navigate to `chrome://extensions/`, and enable **Developer mode** in the top right.
  3. Click **Load unpacked** and select the extracted folder containing `manifest.json`.
  4. Pin **PixDiff · UI 像素走查** to your browser toolbar.

### 🧑‍💻 Build from Source

Requires Node.js 22.12+ and npm:

```bash
npm ci
npm run release
```

This runs TypeScript type checking, all unit tests, Vite production build, and packages `release/pixdiff-v1.4.0.zip`.

## How it works

1. **Pick a design baseline.** Drop/paste a PNG or Figma export, set another browser tab containing your HTML prototype as the live DOM baseline, or use local Figma or Sketch MCP.
2. **Open your target webpage.** Switch to `localhost` or any live URL and open the side panel via toolbar icon or `⌥⇧Y` (`Alt + Shift + Y` on Windows/Linux).
3. **Run local QA.** Click **Run check** — PixDiff captures the viewport and computed DOM styles locally and produces verified, deduplicated diffs in seconds.
4. **Inspect & filter.** Click any card to highlight the element on the page, fine-tune with onion skin or scoped component QA, and hide any intentional differences.
5. **Hand off to AI or export.** Copy the structured AI fix checklist straight into Cursor / Codex / Claude Code, or export a single-file offline HTML report.

## Example AI-Ready Output

Clicking **Copy AI fixes** generates a clean Markdown prompt you can paste directly into your coding agent:

```markdown
# UI fix instructions (Cursor / Codex / Claude Code)
> Use the component locations, DOM selectors and target values below. Design → Actual (set to Design). Change only the listed styles or copy. Preserve unrelated layout and business logic.

## UI check · Event Detail Page
- Target URL: localhost:5173/detail
- Viewport: Design 390×844 · Actual 390×844 (2 hidden items excluded)

### P1 · 2 items
- Primary CTA radius & font size mismatch — border-radius 24px → 8px (change to 24px); font-size 16px → 14px (change to 16px)
  - Location: Component HeroCTA (src/components/HeroCTA.tsx:42) | DOM `button.cta-primary`
- List subtitle contrast too light (affects 4 rows) — color #4B5563 → #9CA3AF (change to #4B5563)
  - Location: DOM `.feed-item .subtitle`
```

## Tech Stack

| Layer | Stack |
| :--- | :--- |
| Extension Shell | Chrome Extension Manifest V3 · Side Panel API · ActiveTab & Scripting |
| UI | React 19 · TypeScript 5.9 · Lucide Icons · Vite 7 |
| Verification Engine | Local DOM computed-style diffing · Multi-column & repeated-row grouping · Canvas pixel diff & click-through onion skin |
| Testing & Build | Node Test Runner (unit tests) · `tsc --noEmit` · Playwright E2E verification |
| Storage & Handoff | IndexedDB · `chrome.storage.local` · Self-contained HTML report · Optional Figma Desktop MCP (`3845/mcp`) and Sketch MCP (`31126/mcp`) |

## Privacy & Local-First Guarantee

PixDiff runs **100% locally offline by default**. Screenshots, DOM properties, available component locations and history stay on your device. Review them before sharing. Project links open GitHub on click. Images are sent to an AI endpoint only if you manually configure your own OpenAI-compatible API endpoint in Settings and explicitly click **AI review**. See [`PRIVACY.md`](./PRIVACY.md) for the full bilingual privacy policy.

## Roadmap & Feedback

- Feature requests and bug reports are welcome in [GitHub Issues](https://github.com/dijinweng-blip/pixdiff/issues). Remove private information before posting.
- PixDiff is the standalone lightweight QA companion to **Commind** (an infinite canvas + multi-screen template workbench with MCP closed-loop delivery), coming soon — star the repo to follow updates.

## License & Commercial Terms

- **Free Use**: Copyright © 2026 DiJin Weng (`dijinweng-blip`). Individuals and organizations may freely use and modify this software — including internal company deployment, freelance/agency work, and paid client deliverables. Free redistribution must preserve the license and copyright notices, and modified versions must note changes and dates. See [`LICENSE`](./LICENSE) (UI Pixel QA License 2.0).
- **Commercial Licensing**: Reselling, paid distribution, embedding into commercial products/services, or offering the QA engine as a paid hosted service/API requires prior written permission via this repository's **Issues**.
- **Third-Party Notices**: See [`public/THIRD_PARTY_NOTICES.txt`](./public/THIRD_PARTY_NOTICES.txt) and [`public/BUNDLED_LICENSES.txt`](./public/BUNDLED_LICENSES.txt).
