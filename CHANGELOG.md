# Changelog & Release Baselines

All notable changes and release baselines for **OpenMD** are documented in this file.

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
