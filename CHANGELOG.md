# Changelog & Release Baselines

All notable changes and release baselines for **OpenMD** are documented in this file.

## [v1.4.0] - 2026-12-12 (Baseline)

### Added & Redesigned
- **Editor-Scoped Tab Bar & True Window-Centered Title**: Moved the document tab bar inside the editor pane so the sidebar rises cleanly directly beneath the topbar; auto-hides the tab bar on single-tab sessions while centering the document title cleanly against the full window, plus a quick `+` new-tab button on the topbar right.
- **macOS / Linear-Grade Preferences Modal**: Complete overhaul with left navigation Lucide icons, grouped setting cards with descriptions, custom sliding Toggle Switches (zero native checkboxes), Range Sliders with monospace value pills, a 6-Theme Visual Swatch Card Grid, custom styled dropdowns, wider font inputs, Pandoc file browse button, conditional custom image folder input, and live auto-save (removing the redundant footer Close button).
- **Theme-Harmonized Mermaid Diagrams & Non-Overlapping Edit Bar**: Switched Mermaid to `theme: 'base'` dynamically synced to each of the 6 themes' CSS variables and placed the hover Edit button in a dedicated top strip with zero node overlap.
- **Collapsible YAML Front Matter with Key/Value Highlighting**: Replaced washed-out `0.72` opacity textarea with crisp syntax-colored YAML keys/values and a collapse/expand toggle.
- **Custom Vector Task Checkboxes & Editorial Tables**: Replaced native OS task checkboxes with crisp Lucide vector checkboxes aligned to line height; removed inherited `<p>` cell margins inside tables for crisp proportions and clean rounded horizontal-rule framing.
- **Dual-Tab Markdown & Shortcuts Guide + Localized About Dialog**: Rebuilt Help Guide into a 2-tab modal (`Markdown Syntax` + categorized `Keyboard Shortcuts` with individual `<kbd>` keycaps); localized About modal with `v1.4.0` badge and repository/license pills.
- **Expandable Find & Replace & Command-Palette Quick Open**: Added a Replace expand/collapse chevron in `Ctrl+F` with grid-aligned inputs and Escape dismissal from any focused control; upgraded `Ctrl+P` Quick Open with a search icon, footer keyboard hints, and actionable no-folder empty state.
- **Decoupled UI Typography & Sidebar Enhancements**: Separated `--font-ui` (crisp sans) from theme `--font-body` (Newsprint/Pixyll/Whitey serif), widened default sidebar to `280px`, and added instant in-document search in the Search tab when no folder is open.
- **Bilingual Documentation**: Rewrote [README.md](README.md) and added [README.zh-CN.md](README.zh-CN.md).

### Fixed
- **Source Code Mode `Ctrl+/` Round-Trip Corruption**: Intercepted `Ctrl+/` in capture phase before CodeMirror's `toggleComment`, preventing YAML Front Matter from being wrapped in `<!-- --- -->`.
- **Code Fence Line-Number Drift & Missing Last Line**: Inherited exact `font-size` and `line-height` on `.code-line-numbers` so line numbers align 1:1 with every line of code.
- **Table Floating Toolbar Overlap & Lifecycle Leak**: Anchored the toolbar cleanly above the `<table>` header with active alignment highlighting and automatically hid/repositioned it on scroll, zoom, tab switch, and modal open.
- **Topbar Menus, `Export ▸` Submenu & `Esc` Dismissal**: Collapsed 11 export formats into a flyout submenu, removed empty checkmark gutters on non-check menus, fixed hover-then-click single-click switching, and added `Escape` dismissal across topbar dropdowns and Callout switchers.
- **Blank Tab Scroll Leak, Hidden Sidebar 1px Strip & Zoom Shortcuts**: Added per-tab scroll memory (resetting `scrollTop = 0` on new tabs), set `border-right-width: 0` on hidden sidebar, wired `Ctrl+Shift+=/-`/`0` and numpad zoom shortcuts, and fixed Footnote double divider (`<hr>` + dashed top border).

### Verification Baseline
- `npm run build` (`tsc && vite build`): Pass (0 errors)
- `cargo test --workspace`: Pass (10 / 10 integration tests)
- Browser dual-pass visual QA: Chrome/Sidebar, Source Mode round-trip, Code Fence 1–7 alignment, Mermaid theme sync, Table toolbar, Preferences 6-theme swatch grid & switches, Find/Replace, Quick Open, and About/Guide verified
- Standalone release binary (`cargo build --release -p openmd --features custom-protocol`): `target/release/openmd.exe` verified

---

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
