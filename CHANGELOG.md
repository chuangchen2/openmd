# Changelog & Release Baselines

All notable changes and release baselines for **OpenMD** are documented in this file.

## [v1.3.0] - 2026-12-12 (Baseline)

### Added & Redesigned
- **Warm Origami Bookmark Brand Identity**: New 4× supersampled Apple-squircle cross-platform desktop icon set (`icon.png`, `icon.ico`, `icon.icns`, `32x32`–`256x256` PNGs, Store logos) + unified in-app vector brand emblem (`topbar-brand`, About modal, `favicon.svg`).
- **Unified Lucide Linear Iconography**: Replaced all system Emoji chrome icons with crisp `1.65px` Lucide SVG icons across topbar, sidebar, status bar, find/replace, quick open, callouts, code blocks, and floating toolbars.
- **Frameless Single-Row Top Titlebar**: Enabled custom frameless window (`decorations: false`) with integrated drag region, brand mark, menus, native window controls (`− □ ×`), and de-duplicated status controls.
- **Zero Native Browser Dialogs & Inline File Tree Rename**: Replaced all `window.prompt` / `window.confirm` calls with themed in-app dialogs and added VS Code-style `F2` / right-click inline rename and `Delete` confirmation.
- **macOS Segmented Sliding-Pill Sidebar & Smooth Animation**: Redesigned sidebar with a 4-tab sliding pill segmented control, editorial left-rail Outline with ScrollSpy & collapsible headings, vertical File Tree indent guides, floating Article cards, tactile empty states, smooth `240ms` slide/fade open/close transitions, and zoom-synchronized body-matched typography (`--editor-font-size`).
- **High-Taste Writing Micro-Interactions**: Added Selection Floating Bubble Menu, Inline Link Popover, `/` Slash Command Palette, and serene blank new-tab canvas with muted empty placeholder.
- **Editorial Blocks & Theme Harmonization**: Redesigned Code Fence (borderless top, hover Copy, bottom-right language pill, horizontal scroll sync), Callout custom popover switcher, quiet YAML Front Matter, book-index `[TOC]`, differentiated all 6 themes, added Atom-One-Dark `hljs` tokens for Night, and live Mermaid SVG theme re-rendering on theme switch.

### Verification Baseline
- `npm run build` (`tsc && vite build`): Pass (0 errors)
- `cargo test --workspace`: Pass (10 / 10 integration tests)
- Standalone release binary (`cargo build --release -p openmd --features custom-protocol`): `target/release/openmd.exe` verified

---

## [v1.2.0] - 2026-12-12 (Baseline)

### Added
- **Auto Pair for Brackets & Quotes**: Automatically pairs `()`, `[]`, `{}`, `""`, `''` as well as CJK full-width pairs `（）`, `【】`, `《》`, `“”`, `‘’` across Live Preview (WYSIWYG), Source Code Mode (CodeMirror 6), and fenced code blocks — with wrap-selection, closing-character skip-over, apostrophe/word-char guard (`don't`), and smart Backspace pair deletion.
- **Auto Pair for Markdown Symbols (Preferences Toggle)**: Added independent `Auto Pair Markdown Symbols (* _ \` ~ == $)` option in Preferences → Editor, supporting double-symbol expansion (`*|*` → `**|**`, `_|_` → `__|__`, `~|~` → `~~|~~`, `$|$` → `$$|$$`, `==|==`) and snake_case guard.
- **Typora-Style Live Inline Rendering & Auto-Conversion**: Typing inside auto-paired Markdown markers (`**bold**`, `*italic*`, `~~strike~~`, `==highlight==`, `` `code` ``, `$math$`) renders the styled text live with muted syntax markers (fully compatible with CJK IME), and automatically converts to clean rendered nodes when pressing `ArrowRight`, closing delimiter, `Enter`, or moving the cursor outside.

### Fixed
- **Task List Checkbox Alignment**: Removed inherited top paragraph margin inside `.task-item-content` and vertically centered checkboxes dynamically relative to font size, line height, and zoom level (`50%`–`250%`).

### Verification Baseline
- `npm run build` (`tsc && vite build`): Pass (0 errors)
- `cargo test --workspace`: Pass (10 / 10 integration tests)
- Browser DOM verification: Auto Pair `****` live bold preview, `ArrowRight` / `Enter` conversion to `<strong>`, and non-bold continuation verified

---

## [v1.1.0] - 2026-12-12 (Baseline)

### Added
- **Multi-Encoding Support**: Added pure-Rust `encoding_rs` engine supporting `UTF-8` (default), `UTF-8 with BOM`, `GB18030`, `GBK`, `Big5`, `UTF-16 LE`, `UTF-16 BE`, `Shift_JIS`, `EUC-KR`, `Windows-1252`, and `ISO-8859-1` with automatic BOM/encoding detection, reopen-with-encoding picker in the bottom-right status bar, and encoding-preserving save.
- **`Ctrl + Wheel` Font Zoom**: Smoothly scales font size (`50%`–`250%`, `10%` steps) across both Live Preview (WYSIWYG) and Source Code Mode (CodeMirror 6), synced with the bottom-right zoom indicator.
- **VS Code-Style Inline File Tree Creation**: Creating a new file or folder inserts an inline input directly inside the target directory tree; pressing `Enter` on an empty input auto-creates `Untitled-{N}.md` / `Untitled-{N}` with monotonic auto-incrementing sequence numbers.
- **Source Code Mode Markdown Syntax Highlighting**: Added custom light & dark `HighlightStyle` themes for CodeMirror 6 highlighting Markdown headings, markers, bold, italic, strikethrough, links, inline code, blockquotes, lists, and nested fenced code blocks.
- **Source Code Mode Find & Replace**: Unified `Ctrl+F` / `Ctrl+H` search and replace across both WYSIWYG and Source Code Mode.

### Improved & Fixed
- **Complete Bilingual UI (简体中文 / English)**: Localized all 6 Preferences tabs, sidebar file tree context menus, table context menus, dialogs, status bar statistics popover, and live language switching inside the Preferences modal.
- **Find Bar Layout**: Fixed `.find-input` flex overflow so the `✕` close button sits cleanly inside the floating `Ctrl+F` search bar.
- **Empty Subfolders in File Tree**: Newly created empty subfolders now remain immediately visible in the workspace tree.

### Verification Baseline
- `npm run build` (`tsc && vite build`): Pass (0 errors)
- `cargo test --workspace`: Pass (10 / 10 integration tests)
- Standalone release binary (`cargo build --release -p openmd --features custom-protocol`): `target/release/openmd.exe` verified

---

## [v1.0.0] - 2026-12-12

### Added
- Initial Rust reimplementation of Typora as **OpenMD** (`openmd-core` + Tauri v2 + ProseMirror WYSIWYG + CodeMirror 6).
- Full GFM & Typora Markdown syntax (YAML Front Matter, `[TOC]`, KaTeX math, Mermaid diagrams, Highlight.js code fences, interactive tables, task lists, callouts, footnotes, emoji autocomplete).
- Focus Mode (`F8`), Typewriter Mode (`F9`), Source Code Mode (`Ctrl+/`), Quick Open (`Ctrl+P`), and Global Workspace Search (`Ctrl+Shift+F`).
- 6 classic Typora themes (GitHub, Night, Newsprint, Pixyll, Whitey, Gothic) + custom CSS theme folder.
- Pure-Rust multi-format export suite: HTML (styled/unstyled), Word (`.docx`), EPUB 3 (`.epub`), LaTeX (`.tex`), RTF (`.rtf`), RST (`.rst`), MediaWiki (`.wiki`), Plain Text (`.txt`), AST JSON (`.json`), PDF Print, and optional Pandoc bridge.
