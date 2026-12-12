# OpenMD

A full-featured, high-performance **Typora**-style Markdown editor built in **Rust** (Cargo workspace: `openmd-core` + Tauri v2 native desktop shell + seamless ProseMirror WYSIWYG & CodeMirror 6 Source Code frontend).

## Architecture

- **`crates/openmd-core`** (Pure Rust library, zero UI dependencies, unit-tested):
  - **Markdown AST & Extensions**: GFM tables, task lists, footnotes, YAML front matter, `[TOC]`, GitHub/Typora callouts (`> [!NOTE|TIP|IMPORTANT|WARNING|CAUTION]`), KaTeX math (`$...$`, `$$...$$`), `==highlight==`, `~subscript~`, `^superscript^`, `:emoji:` shortcodes, heading outline extraction with unique GitHub slugs, and CJK-aware GFM table auto-formatting (`LF`/`CRLF`).
  - **CJK-Aware Document Statistics**: Mixed CJK + Latin word count, characters (with/without spaces), lines, paragraphs, reading time, and structural element counts.
  - **Workspace Engine**: Recursive file tree scanner, flat Articles list with snippets, fuzzy Quick Open (`Ctrl+P`), and regex/whole-word/case-sensitive full-text workspace search (`Ctrl+Shift+F`).
  - **Smart Image Asset Manager**: Clipboard/drag-drop/local image handling supporting `./${filename}.assets`, `./assets`, custom folders, and relative paths.
  - **Pure-Rust Multi-Format Export Engine**:
    - Standalone **HTML** (styled with embedded theme CSS, KaTeX, Mermaid) & **HTML (Without Styles)**
    - Native **Word (`.docx`)** OOXML generator (zero external dependencies)
    - Native **EPUB 3 (`.epub`)** generator with auto-generated TOC navigation
    - **LaTeX (`.tex`)**, **RTF (`.rtf` with CJK Unicode escapes)**, **reStructuredText (`.rst`)**, **MediaWiki (`.wiki`)**, **Plain Text (`.txt`)**, **AST JSON (`.json`)**
    - Optional **Pandoc** bridge (`.odt`, `.opml`) + **Print / PDF** (`@media print`)
  - **Themes, Preferences & Crash Recovery**: Built-in themes + custom user `.css` theme discovery, JSON preferences persistence, recent files/folders, and draft crash recovery.
- **`src-tauri`** (Rust Native Desktop App — Tauri v2):
  - Native OS file/folder dialogs, real-time `notify` filesystem watcher for workspace tree & external edits, secure local image resolver, and 30+ typed IPC commands.
- **`src/`** (Typora-Faithful Frontend):
  - **Seamless Live Preview (WYSIWYG)** via ProseMirror with live Markdown input rules (`# `, `**bold**`, `*italic*`, `` `code` ``, `==mark==`, `$math$`, `$$ `, ```` ```lang ````, `- [ ] `, `[TOC]`, `:emoji:`).
  - **Source Code Mode (`Ctrl+/`)** via CodeMirror 6 with Markdown syntax highlighting and line numbers.
  - **Focus Mode (`F8`)** & **Typewriter Mode (`F9`)**.
  - **Interactive NodeViews**: Code Fences (190+ languages via Highlight.js, line numbers, language picker, Copy button), KaTeX Inline & Block Math (click-to-edit), Mermaid SVG Diagrams, Interactive Tables (floating row/column/alignment toolbar), Task Checkboxes, Callouts, YAML Front Matter card, Live `[TOC]`, Images (zoom & caption edit).
  - **6 Classic Typora Themes**: GitHub, Night, Newsprint, Pixyll, Whitey, Gothic + Custom CSS theme folder.
  - **Bilingual UI**: 简体中文 & English (`Ctrl+,` Preferences).

## Building & Running

```bash
# Run pure Rust core tests
cargo test -p openmd-core

# Build frontend
npm install
npm run build

# Run desktop app in development mode
npm run tauri dev

# Build release native Windows executable (embeds frontend assets)
npm run tauri build
# Or build standalone binary directly via Cargo:
npm run build && cargo build --release -p openmd --features custom-protocol
```
