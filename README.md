<div align="center">

<img src="public/favicon.svg" alt="OpenMD Logo" width="88" height="88" />

# OpenMD

**A fast, refined, Typora-compatible Markdown desktop studio crafted in Rust.**

[![Release](https://img.shields.io/github/v/release/chuangchen2/openmd?style=flat-square&color=1E3A5F)](https://github.com/chuangchen2/openmd/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/chuangchen2/openmd/ci.yml?style=flat-square&label=CI)](https://github.com/chuangchen2/openmd/actions)
[![Built with Rust](https://img.shields.io/badge/Rust-openmd--core-D9653B?style=flat-square&logo=rust&logoColor=white)](crates/openmd-core)
[![Tauri v2](https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square&logo=tauri&logoColor=white)](src-tauri)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE)

**English** · [简体中文](README.zh-CN.md)

</div>

---

## ✨ Why OpenMD?

**OpenMD** reimagines the beloved seamless, single-pane **Typora** writing experience with a pure-Rust core engine (`openmd-core`), a lightweight **Tauri v2** native desktop shell, **ProseMirror** live preview, and **CodeMirror 6** source editing — delivering instant startup, low memory footprint, publication-grade typography, and zero-dependency multi-format export.

---

## 🚀 Key Features

### Seamless Writing & Live Preview
- **True WYSIWYG Live Preview** — Type standard Markdown (`# `, `**bold**`, `*italic*`, `` `code` ``, `==highlight==`, `$math$`, ```` ```lang ````, `- [ ] `, `> [!TIP]`, `[TOC]`) and watch it render cleanly in place.
- **Instant Source Code Mode (`Ctrl+/`)** — Switch seamlessly between Live Preview and a full **CodeMirror 6** Markdown source editor with syntax highlighting, active-line gutter, and unified Find & Replace (`Ctrl+F` / `Ctrl+H`).
- **Auto Pair & Live Inline Rendering** — Code-editor-grade auto-pairing for brackets & quotes (`() [] {} "" ''` + CJK `（）【】《》“”‘’`) and optional Markdown symbol pairing (`* _ \` ~ == $`) with live Typora-style inline styling as you type.
- **Modern Writing Micro-Interactions**:
  - **`/` Slash Command Palette** — Insert headings, tables, code fences, math blocks, Mermaid diagrams, callouts, task lists, `[TOC]`, and dividers with syntax hints.
  - **Selection Bubble Menu** — Highlight text to quickly toggle formatting, inline code, highlight, link, or inline math.
  - **Inline Link Popover** — Click any link to preview URL, open, edit, or unlink.
  - **Focus Mode (`F8`)** & **Typewriter Mode (`F9`)** — Distraction-free writing with smooth centering.
  - **Synchronized Zoom (`Ctrl + Wheel` / `Ctrl + Shift + =/-`)** — Scales body typography, code mode, and sidebar proportionally (`50%`–`250%`).

### Rich Editorial Blocks
- **Code Fences (190+ Languages)** — Highlight.js syntax highlighting, pixel-aligned line numbers, hover Copy button, horizontal scroll sync, and editable language selector chip.
- **Math (`KaTeX`)** — Crisp inline (`$E=mc^2$`) and display (`$$...$$`) equations with click-to-edit frameless LaTeX drawer.
- **Theme-Harmonized Diagrams (`Mermaid`)** — Live SVG rendering that automatically adapts its color palette to all 6 built-in themes.
- **Interactive Tables** — Click any cell to reveal a centered floating toolbar (insert/delete rows & columns, left/center/right alignment, `Tab` cell navigation) and CJK-aware Markdown table formatting.
- **YAML Front Matter & `[TOC]`** — Collapsible YAML metadata card with key/value syntax highlighting, live book-index `[TOC]`, semantic GitHub/Typora Callouts (`Note`, `Tip`, `Important`, `Warning`, `Caution`), custom vector Task List checkboxes, Footnotes, and `:emoji:` autocomplete.

### Workspace, Multi-Encoding & Themes
- **macOS-Inspired Sliding-Pill Sidebar** — Smooth slide/fade toggle (`Ctrl+Shift+L`) with 4 views:
  - **Outline**: Left-rail ScrollSpy tracking and collapsible heading levels.
  - **Files**: Vertical indent guides, VS Code-style inline file/folder creation (auto-incrementing `Untitled-N.md`), `F2` inline rename, and `Delete` confirmation.
  - **Articles**: Preview cards with snippets, relative paths, and word counts.
  - **Search**: Regex / case-sensitive / whole-word workspace search (`Ctrl+Shift+F`), with instant in-document search even when no folder is open.
- **Quick Open (`Ctrl+P`)** — Fuzzy command palette across workspace files and recent documents.
- **Multi-Encoding Engine** — Pure-Rust `encoding_rs` support for `UTF-8` (default), `UTF-8 BOM`, `GB18030`, `GBK`, `Big5`, `UTF-16 LE/BE`, `Shift_JIS`, `EUC-KR`, `Windows-1252`, and `ISO-8859-1` with one-click reopen/save encoding picker in the status bar.
- **6 Classic Themes + Custom CSS** — **GitHub**, **Night**, **Newsprint**, **Pixyll**, **Whitey**, and **Gothic** with visual swatch preview cards in Preferences (`Ctrl+,`), decoupled UI sans typography, and a custom CSS theme folder.
- **Smart Image Asset Management** — Clipboard paste and drag-and-drop images auto-saved to `./${filename}.assets`, `./assets`, or a custom folder.
- **Bilingual Interface** — Live switching between **简体中文** and **English**.

### Pure-Rust Multi-Format Export (Zero External Dependencies)
Export directly from **File → Export** without installing Pandoc:
- **HTML** (Styled standalone with embedded theme CSS, KaTeX & Mermaid) & **HTML (Without Styles)**
- **PDF** (Print-optimized `@media print`)
- **Word (`.docx`)** — Native OOXML generator
- **EPUB 3 (`.epub`)** — Native e-book generator with auto-generated navigation TOC
- **LaTeX (`.tex`)**, **RTF (`.rtf` with CJK Unicode escapes)**, **reStructuredText (`.rst`)**, **MediaWiki (`.wiki`)**, **Plain Text (`.txt`)**, **AST JSON (`.json`)**
- Optional **Pandoc** CLI integration for `.odt` / `.opml`

---

## 📦 Download

Pre-built cross-platform installers are published on the [GitHub Releases](https://github.com/chuangchen2/openmd/releases) page:

| Platform | Formats |
| :--- | :--- |
| **Windows** | `.msi`, `.exe` (NSIS) |
| **macOS** | `.dmg` (Apple Silicon & Intel) |
| **Linux** | `.AppImage`, `.deb` |

---

## ⌨️ Essential Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl + /` | Toggle Source Code Mode / Live Preview |
| `Ctrl + Shift + L` | Toggle Sidebar |
| `Ctrl + P` | Quick Open |
| `Ctrl + Shift + F` | Global / Document Search |
| `Ctrl + F` / `Ctrl + H` | Find / Replace |
| `F8` / `F9` | Focus Mode / Typewriter Mode |
| `Ctrl + 1..6` / `Ctrl + 0` | Heading 1–6 / Paragraph |
| `Ctrl + B / I / U / K` | Bold / Italic / Underline / Link |
| `Ctrl + T` | Insert Table |
| `Ctrl + Shift + K` / `M` | Insert Code Fence / Math Block |
| `/` | Open Slash Command Palette |
| `Ctrl + Wheel` / `Ctrl + Shift + +/-` | Zoom In / Out |
| `Ctrl + ,` | Open Preferences |
| `F2` | Inline Rename in File Tree |

---

## 🏗️ Architecture

```text
openmd/
├── crates/
│   └── openmd-core/       # Pure-Rust core library (AST, CJK stats, multi-encoding, workspace, assets, 10+ exporters)
├── src-tauri/             # Tauri v2 native desktop shell (IPC commands, file dialogs, notify watcher, icons)
├── src/
│   ├── editor/            # ProseMirror WYSIWYG, NodeViews, Auto Pair, InputRules, Markdown codec, CodeMirror 6
│   ├── ui/                # Frameless topbar, segmented sidebar, Preferences, Find/Replace, Quick Open, dialogs
│   ├── styles/            # 6 classic themes + editorial typography & micro-UI styles
│   ├── bridge.ts          # Typed Tauri IPC bridge with browser preview fallback
│   └── i18n.ts            # Bilingual localization (zh-CN / en)
└── .github/workflows/     # Cross-platform CI & automated Release builds
```

---

## 🛠️ Building from Source

### Prerequisites
- **Rust** (stable toolchain, edition 2021) — MSVC toolchain recommended on Windows
- **Node.js** (v20+) & `npm`
- Platform WebView dependencies for [Tauri v2](https://v2.tauri.app/start/prerequisites/)

### Commands

```bash
# 1. Install frontend dependencies
npm install

# 2. Run pure-Rust core test suite
cargo test --workspace

# 3. Run in development mode (hot reload)
npm run tauri dev

# 4. Build standalone release executable (embeds frontend bundle)
npm run build
cargo build --release -p openmd --features custom-protocol

# 5. Build full OS installer bundle (.msi / .exe / .dmg / .AppImage / .deb)
npm run tauri build
```

---

## 📄 Changelog & License

- See [CHANGELOG.md](CHANGELOG.md) for version history and verification baselines.
- Released under the **MIT License**.
