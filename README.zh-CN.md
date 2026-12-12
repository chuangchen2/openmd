<div align="center">

<img src="public/favicon.svg" alt="OpenMD Logo" width="88" height="88" />

# OpenMD

**使用 Rust 打造的 Typora 风格现代 Markdown 桌面写作工具**

[![Release](https://img.shields.io/github/v/release/chuangchen2/openmd?style=flat-square&color=1E3A5F)](https://github.com/chuangchen2/openmd/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/chuangchen2/openmd/ci.yml?style=flat-square&label=CI)](https://github.com/chuangchen2/openmd/actions)
[![Built with Rust](https://img.shields.io/badge/Rust-openmd--core-D9653B?style=flat-square&logo=rust&logoColor=white)](crates/openmd-core)
[![Tauri v2](https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square&logo=tauri&logoColor=white)](src-tauri)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE)

[English](README.md) · **简体中文**

</div>

---

## ✨ 简介

**OpenMD** 是一款以 **Rust** 核心引擎（`openmd-core`）+ **Tauri v2** 原生桌面壳 + **ProseMirror** 无缝实时预览 + **CodeMirror 6** 源码编辑构建的 Typora 风格 Markdown 编辑器。它兼顾极速启动、轻盈内存占用、出版级排版质感与纯 Rust 零依赖多格式导出能力，专注打造安静、顺手的桌面写作体验。

---

## 🚀 核心特性

### 无缝写作与实时预览
- **所见即所得实时预览（WYSIWYG）**：直接输入标准 Markdown 语法（`# `、`**加粗**`、`*斜体*`、`` `代码` ``、`==高亮==`、`$公式$`、```` ```lang ````、`- [ ] `、`> [!TIP]`、`[TOC]`）即刻平滑渲染，告别双栏割裂感。
- **瞬切源代码模式（`Ctrl+/`）**：随时切换至 **CodeMirror 6** 源码编辑，支持 Markdown 语法着色、当前行行号高亮以及与预览模式完全统一的查找替换（`Ctrl+F` / `Ctrl+H`）。
- **智能自动补全（Auto Pair）与实时行内渲染**：支持括号与引号（`() [] {} "" ''` 及中文全角 `（）【】《》“”‘’`）自动配对，并在偏好设置中提供 Markdown 符号自动配对开关（`* _ \` ~ == $`），输入过程中即实时预览加粗/斜体/高亮效果，按右方向键或回车自动收口。
- **高质感写作微交互**：
  - **`/` 斜杠命令面板**：行首输入 `/` 即可键盘快速插入标题、表格、代码块、公式块、Mermaid 图表、提示块、任务列表、目录与分割线（附语法提示）。
  - **划词浮动胶囊条**：选中文字自动弹出快捷格式条（加粗、斜体、下划线、删除线、代码、高亮、链接、行内公式）。
  - **行内链接浮层**：点击链接即时查看地址并支持打开、编辑或取消链接。
  - **专注模式（`F8`）& 打字机模式（`F9`）**：淡化非当前段落、保持输入行始终居中。
  - **全局等比缩放（`Ctrl + 滚轮` / `Ctrl + Shift + =/-`）**：支持 `50%`–`250%` 缩放，正文、源码模式与侧边栏字号同步自适应。

### 出版级内容块
- **代码块（190+ 语言高亮）**：基于 Highlight.js，行号与代码严格对齐，支持悬停一键复制、同步横向滚动与右下角可补全语言选择胶囊。
- **数学公式（KaTeX）**：支持行内公式（`$E=mc^2$`）与块级公式（`$$...$$`），点击即可展开无框 LaTeX 编辑抽屉实时预览。
- **全主题联动图表（Mermaid）**：实时渲染 SVG 流程图/时序图，并自动随 6 套内置主题切换配色，编辑源码按钮位于独立顶栏不遮挡节点。
- **可视化交互表格**：点击任意单元格在表格上方居中弹出矢量悬浮工具栏（增删行列、左/中/右对齐、`Tab` 切换单元格），并内置中英文对齐感知的表格格式化器。
- **完整扩展语法**：可折叠且带键值语法着色的 **YAML Front Matter**、书籍目录索引风 **`[TOC]`**、语义彩色 **Callout 提示块**（Note / Tip / Important / Warning / Caution）、自定义矢量圆角 **任务列表**、**脚注** 与 `:rocket:` Emoji 短码补全。

### 工作区、多编码与主题体系
- **macOS 风格分段胶囊侧边栏**：平滑滑入淡出动效（`Ctrl+Shift+L`），单标签时直通顶栏零多余横条，内置四大视图：
  - **大纲**：左侧阅读进度轨（ScrollSpy）实时追踪当前章节，支持层级折叠。
  - **文件树**：带 `1px` 竖向缩进参考线、VS Code 风格行内新建（回车默认自增 `Untitled-N.md`）、`F2` 行内重命名与 `Delete` 确认删除。
  - **文章列表**：圆角卡片视图预览标题、摘要与字数统计。
  - **全文检索**：支持正则/区分大小写/全词匹配的工作区搜索（`Ctrl+Shift+F`）；未打开文件夹时也支持直接检索当前文档。
- **快速打开（`Ctrl+P`）**：支持模糊检索工作区文件与最近打开记录的命令面板。
- **多编码格式读写**：纯 Rust `encoding_rs` 引擎，默认 `UTF-8`，完整支持 `UTF-8 BOM`、`GB18030`、`GBK`、`Big5`、`UTF-16 LE/BE`、`Shift_JIS`、`EUC-KR`、`Windows-1252` 与 `ISO-8859-1`，点击底栏右下角编码即可切换重新打开或保存。
- **6 套经典主题 + 可视化色卡**：内置 **GitHub / Night / Newsprint / Pixyll / Whitey / Gothic**，在偏好设置（`Ctrl+,`）中提供缩略图色卡一键切换，支持自定义 CSS 主题目录，并将软件 UI 字体与正文衬线/无衬线字体优雅解耦。
- **智能图片资源管理**：粘贴或拖拽图片自动保存至 `./${filename}.assets`、`./assets` 或自定义目录。
- **中英文双语界面**：偏好设置内一键实时切换简体中文 / English。

### 纯 Rust 原生多格式导出（无需安装 Pandoc）
点击顶部 **文件 → 导出** 即可一键导出：
- **HTML（带样式独立单文件）**（内嵌主题 CSS、KaTeX 与 Mermaid）与 **HTML（无样式）**
- **PDF（打印导出）**（专属 `@media print` 排版）
- **Word（`.docx`）** — 纯 Rust 原生 OOXML 生成
- **EPUB 3（`.epub`）** — 纯 Rust 原生电子书生成（自动构建目录）
- **LaTeX（`.tex`）**、**RTF（`.rtf`，完整中文 Unicode 转义）**、**reStructuredText（`.rst`）**、**MediaWiki（`.wiki`）**、**纯文本（`.txt`）**、**Markdown AST（`.json`）**
- 可选配置 **Pandoc** 扩展导出 `.odt` / `.opml`

---

## 📦 下载安装

前往 [GitHub Releases](https://github.com/chuangchen2/openmd/releases) 下载对应平台的预编译安装包：

| 平台 | 安装包格式 |
| :--- | :--- |
| **Windows** | `.msi`、`.exe`（NSIS 安装包） |
| **macOS** | `.dmg`（Apple Silicon & Intel） |
| **Linux** | `.AppImage`、`.deb` |

---

## ⌨️ 常用快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `Ctrl + /` | 切换源代码模式 / 实时预览模式 |
| `Ctrl + Shift + L` | 显示 / 隐藏侧边栏 |
| `Ctrl + P` | 快速打开文件 |
| `Ctrl + Shift + F` | 工作区 / 当前文档搜索 |
| `Ctrl + F` / `Ctrl + H` | 查找 / 替换 |
| `F8` / `F9` | 专注模式 / 打字机模式 |
| `Ctrl + 1..6` / `Ctrl + 0` | 一级至六级标题 / 正文段落 |
| `Ctrl + B / I / U / K` | 加粗 / 斜体 / 下划线 / 超链接 |
| `Ctrl + T` | 插入表格 |
| `Ctrl + Shift + K` / `M` | 插入代码块 / 数学公式块 |
| `/` | 唤起斜杠快捷插入菜单 |
| `Ctrl + 滚轮` / `Ctrl + Shift + +/-` | 放大 / 缩小字体 |
| `Ctrl + ,` | 打开偏好设置 |
| `F2` | 文件树行内重命名 |

---

## 🏗️ 项目架构

```text
openmd/
├── crates/
│   └── openmd-core/       # 纯 Rust 核心引擎（AST、中英文字数统计、多编码、工作区检索、图片管理、10+ 导出器）
├── src-tauri/             # Tauri v2 原生桌面壳（IPC 命令、系统文件对话框、notify 文件监听、跨平台图标）
├── src/
│   ├── editor/            # ProseMirror 所见即所得、NodeViews、Auto Pair、InputRules、Codec、CodeMirror 6
│   ├── ui/                # 无边框顶栏、分段胶囊侧边栏、偏好设置、查找替换、快速打开、自定义弹窗
│   ├── styles/            # 6 套经典主题与出版级界面样式
│   ├── bridge.ts          # 类型安全 Tauri IPC 桥接（含浏览器预览降级）
│   └── i18n.ts            # 简体中文 / English 双语词典
└── .github/workflows/     # GitHub Actions 跨平台 CI 与自动发版工作流
```

---

## 🛠️ 从源码构建

### 环境要求
- **Rust**（stable 工具链，Edition 2021；Windows 下推荐使用 MSVC 工具链）
- **Node.js**（v20+）与 `npm`
- [Tauri v2](https://v2.tauri.app/start/prerequisites/) 对应系统依赖

### 构建命令

```bash
# 1. 安装前端依赖
npm install

# 2. 运行纯 Rust 核心测试
cargo test --workspace

# 3. 启动本地开发模式（热重载）
npm run tauri dev

# 4. 编译独立发布版可执行文件（内嵌前端打包产物）
npm run build
cargo build --release -p openmd --features custom-protocol

# 5. 构建完整桌面安装包（.msi / .exe / .dmg / .AppImage / .deb）
npm run tauri build
```

---

## 📄 更新日志与开源协议

- 完整版本变更记录与验收基线见 [CHANGELOG.md](CHANGELOG.md)。
- 本项目基于 **MIT License** 开源。
