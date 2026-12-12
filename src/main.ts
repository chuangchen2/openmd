import 'katex/dist/katex.min.css';
import 'highlight.js/styles/github.css';
import './styles/themes.css';
import './styles/base.css';

import { setLang, t } from './i18n';
import {
  bridge,
  computeStatsLocal,
  isTauri,
  SUPPORTED_ENCODINGS,
  type AppSettings,
  type DocumentStats,
  type EncodingInfo,
  type ExportFormat,
  type ThemeInfo,
} from './bridge';
import { WysiwygEditor } from './editor/wysiwyg';
import { SourceCodeEditor } from './editor/sourceEditor';
import { TopMenuBar } from './ui/menubar';
import { SidebarPanel, type SidebarTab } from './ui/sidebar';
import { StatusBar } from './ui/statusBar';
import { FindReplaceBar } from './ui/findReplace';
import { buildEditorContextMenuItems, showContextMenu } from './ui/contextMenu';
import { showQuickOpenModal } from './ui/quickOpen';
import { showPreferencesModal } from './ui/preferences';
import {
  EXPORT_SPECS,
  showAboutDialog,
  showConfirmDialog,
  showInsertImageDialog,
  showInsertLinkDialog,
  showInsertTableDialog,
  showShortcutsDialog,
  showToast,
} from './ui/dialogs';
import { svgIcon } from './ui/icons';

interface DocumentTab {
  id: string;
  path: string | null;
  name: string;
  content: string;
  dirty: boolean;
  lineEnding: 'lf' | 'crlf';
  encoding: string;
  scrollTop?: number;
}

const WELCOME_DOC = `---
title: OpenMD 完整功能演示
author: OpenMD
tags: [rust, openmd, markdown]
---

[TOC]

# 欢迎使用 OpenMD

**OpenMD** 是使用 **Rust** 重新实现的完整版 Typora 风格 Markdown 编辑器，提供 *无缝实时预览（WYSIWYG）*、<u>下划线</u>、~~删除线~~、==高亮标记==、\`行内代码\`、上标 E = mc^2^ 与下标 H~2~O[^1]。

> [!TIP]
> 按 **Ctrl+/** 可瞬间切换 **源代码模式**；按 **F8** 开启 **专注模式**；按 **F9** 开启 **打字机模式**；按 **Ctrl+Shift+L** 切换左侧大纲与文件树；输入 \`:rocket\` 可触发 Emoji 自动补全！

## 1. 数学公式（KaTeX 实时渲染）

行内公式示例：欧拉恒等式 $e^{i\\pi} + 1 = 0$ 与勾股定理 $a^2 + b^2 = c^2$（点击任意公式即可原地编辑）。

$$
\\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}
$$

## 2. 代码块（190+ 语言高亮与行号）

\`\`\`rust
use openmd_core::{stats::compute_stats, export::ExportFormat};

fn main() {
    let md = "# Hello OpenMD!";
    let stats = compute_stats(md);
    println!("Words: {}, Format: {:?}", stats.words, ExportFormat::Docx);
}
\`\`\`

## 3. Mermaid 图表（实时 SVG 渲染）

\`\`\`mermaid
graph LR
    A[Markdown 输入] --> B[ProseMirror 实时渲染]
    B --> C[Rust Core 核心引擎]
    C --> D[DOCX / EPUB / LaTeX / HTML / PDF]
\`\`\`

## 4. 可视化交互表格

点击任意单元格即可弹出悬浮工具栏（增删行列、左/中/右对齐、Tab 切换单元格）：

| 功能模块 | 实现技术 | 状态 |
| :--- | :---: | ---: |
| 无缝实时预览 (WYSIWYG) | ProseMirror + InputRules | ✅ 已完成 |
| 源代码模式 (\`Ctrl+/\`) | CodeMirror 6 | ✅ 已完成 |
| 纯 Rust 多格式导出 | DOCX / EPUB / LaTeX / RTF / HTML | ✅ 已完成 |
| 工作区文件树与全文检索 | Rust \`walkdir\` + \`regex\` + \`notify\` | ✅ 已完成 |

## 5. 任务列表与引用块

- [x] 完整保留 Typora 无缝单栏编辑体验
- [x] 内置 6 套经典主题（GitHub / Night / Newsprint / Pixyll / Whitey / Gothic）+ 自定义 CSS 主题文件夹
- [x] 剪贴板粘贴/拖拽图片自动保存至 \`./\${filename}.assets\`
- [ ] 点击上方菜单「文件 -> 打开文件夹」开始写作！

> [!NOTE]
> 所有文档统计（中英文混合字数、阅读时间）、工作区正则搜索、表格格式化与 DOCX/EPUB/LaTeX 导出均由纯 Rust \`openmd-core\` 驱动。

---

[^1]: 这是一个脚注示例，支持自动编号与多格式导出。
`;

class OpenMdApp {
  private settings!: AppSettings;
  private themes: ThemeInfo[] = [];
  private encodings: EncodingInfo[] = SUPPORTED_ENCODINGS;
  private tabs: DocumentTab[] = [];
  private activeTabId = '';
  private workspaceRoot: string | null = null;
  private stats: DocumentStats = computeStatsLocal(WELCOME_DOC);

  private menubar!: TopMenuBar;
  private tabbarEl!: HTMLElement;
  private sidebar!: SidebarPanel;
  private statusBar!: StatusBar;
  private findBar!: FindReplaceBar;
  private editorScrollEl!: HTMLElement;
  private writeEl!: HTMLElement;
  private sourceHostEl!: HTMLElement;
  private wysiwyg!: WysiwygEditor;
  private sourceEditor!: SourceCodeEditor;
  private customThemeStyleEl!: HTMLStyleElement;
  private statsTimer: number | undefined;
  private autoSaveTimer: number | undefined;

  async init() {
    this.settings = await bridge.getSettings();
    setLang(this.settings.language);
    this.themes = await bridge.listThemes();
    this.encodings = await bridge.listEncodings();

    this.customThemeStyleEl = document.createElement('style');
    this.customThemeStyleEl.id = 'custom-theme-style';
    document.head.appendChild(this.customThemeStyleEl);

    const initialTab: DocumentTab = {
      id: `tab-${Date.now()}`,
      path: null,
      name: 'Welcome.md',
      content: WELCOME_DOC,
      dirty: false,
      lineEnding: this.settings.default_line_ending,
      encoding: 'utf-8',
    };
    this.tabs = [initialTab];
    this.activeTabId = initialTab.id;

    this.buildDOM();
    this.statusBar.setEncodings(this.encodings);
    await this.applyTheme(this.settings.theme);
    this.applyAppearanceSettings();
    this.updateStats(initialTab.content);
    this.bindGlobalShortcuts();
    this.bindWheelZoom();
    this.setupAutoSave();
    this.setupFileWatchers();

    if (this.settings.last_opened_folder && isTauri()) {
      this.openWorkspaceFolder(this.settings.last_opened_folder);
    }
  }

  private get activeTab(): DocumentTab {
    return this.tabs.find((tb) => tb.id === this.activeTabId) || this.tabs[0];
  }

  private buildDOM() {
    const app = document.getElementById('app')!;
    app.innerHTML = '';

    // 1. Top Menu Bar
    this.menubar = new TopMenuBar({
      getSettings: () => this.settings,
      getThemes: () => this.themes,
      actions: this.createActionMap(),
      onSelectTheme: (id) => this.selectTheme(id),
      onOpenRecent: (p) => this.openFileByPath(p),
    });

    // 2. Editor-scoped Tab Bar (lives inside editorPane so sidebar rises cleanly under topbar)
    this.tabbarEl = document.createElement('div');
    this.tabbarEl.className = 'tabbar';

    // 3. Workspace Body (Sidebar + Resizer + Editor Pane)
    const body = document.createElement('div');
    body.className = 'workspace-body';

    this.sidebar = new SidebarPanel(
      {
        onSelectHeading: (idx) => this.wysiwyg.scrollToHeading(idx),
        onOpenFile: (path, jumpLine) => this.openFileByPath(path, jumpLine),
        onOpenFolder: () => this.promptOpenFolder(),
        onWidthChange: (w) => {
          this.settings.sidebar_width = w;
          this.persistSettings();
        },
        onTabChange: (tab) => {
          this.settings.sidebar_tab = tab;
          this.persistSettings();
        },
        getCurrentFilePath: () => this.activeTab.path,
        getCurrentDocumentText: () => this.getCurrentMarkdown(),
        onJumpToCurrentDocQuery: (query, line) => {
          if (this.settings.source_mode) {
            this.sourceEditor.scrollToLine(line);
          } else {
            this.wysiwyg.setFindQuery(query, false, false, false);
          }
        },
      },
      (this.settings.sidebar_tab as SidebarTab) || 'outline',
      this.settings.sidebar_width && this.settings.sidebar_width !== 260
        ? this.settings.sidebar_width
        : 280
    );
    this.sidebar.setVisible(this.settings.sidebar_visible);

    const editorPane = document.createElement('main');
    editorPane.className = 'editor-pane';

    // Find & Replace Bar (works in both WYSIWYG and Source Code Mode)
    this.findBar = new FindReplaceBar({
      onQuery: (q, cs, ww, rx) =>
        this.settings.source_mode
          ? this.sourceEditor.setFindQuery(q, cs, ww, rx)
          : this.wysiwyg.setFindQuery(q, cs, ww, rx),
      onNext: (delta) =>
        this.settings.source_mode
          ? this.sourceEditor.findNext(delta)
          : this.wysiwyg.findNext(delta),
      onReplace: (rep) =>
        this.settings.source_mode
          ? this.sourceEditor.replaceCurrent(rep)
          : this.wysiwyg.replaceCurrent(rep),
      onReplaceAll: (rep) => {
        const count = this.settings.source_mode
          ? this.sourceEditor.replaceAll(rep)
          : this.wysiwyg.replaceAll(rep);
        showToast(`Replaced ${count} occurrence(s)`);
        return count;
      },
      onClose: () => {
        this.wysiwyg.clearFind();
        this.sourceEditor.clearFind();
        this.focusActiveEditor();
      },
    });

    // WYSIWYG Scroll Container + #write Canvas
    this.editorScrollEl = document.createElement('div');
    this.editorScrollEl.className = 'editor-scroll';
    this.writeEl = document.createElement('article');
    this.writeEl.id = 'write';
    this.editorScrollEl.appendChild(this.writeEl);

    // Source Code Mode Container (CodeMirror 6)
    this.sourceHostEl = document.createElement('div');
    this.sourceHostEl.className = 'source-editor-host';

    editorPane.append(this.tabbarEl, this.findBar.el, this.editorScrollEl, this.sourceHostEl);
    body.append(this.sidebar.el, this.sidebar.resizer, editorPane);

    // 4. Bottom Status Bar
    this.statusBar = new StatusBar({
      onToggleSidebar: () => this.toggleSidebar(),
      onToggleSourceMode: () => this.toggleSourceMode(),
      onToggleFocus: () => this.toggleFocusMode(),
      onToggleTypewriter: () => this.toggleTypewriterMode(),
      onToggleLineEnding: () => this.toggleLineEnding(),
      onSelectEncoding: (encId) => this.handleSelectEncoding(encId),
      onZoomReset: () => this.setZoom(1.0),
    });

    app.append(this.menubar.el, body, this.statusBar.el);

    // Initialize Editors
    const actions = this.createActionMap();
    this.wysiwyg = new WysiwygEditor({
      mount: this.writeEl,
      scrollContainer: this.editorScrollEl,
      initialMarkdown: this.activeTab.content,
      smartPunctuation: this.settings.smart_punctuation,
      getDocPath: () => this.activeTab.path,
      getShowLineNumbers: () => this.settings.show_line_numbers_in_code,
      getAutoPairBrackets: () => this.settings.auto_pair_brackets,
      getAutoPairMarkdown: () => this.settings.auto_pair_markdown,
      isDarkTheme: () => this.isCurrentThemeDark(),
      isTypewriterMode: () => this.settings.typewriter_mode,
      onChange: (md) => this.handleContentChange(md),
      onOutlineChange: (headings) => this.sidebar.setOutline(headings),
      onContextMenu: (e, inTable) => {
        showContextMenu(e.clientX, e.clientY, buildEditorContextMenuItems(inTable, actions));
      },
      onLinkClick: (href) => {
        if (href.startsWith('#')) {
          const targetSlug = href.slice(1).toLowerCase();
          const hEls = this.writeEl.querySelectorAll('h1, h2, h3, h4, h5, h6');
          for (const el of Array.from(hEls)) {
            const slug = (el.textContent || '')
              .toLowerCase()
              .replace(/[^\p{L}\p{N}\s-]/gu, '')
              .trim()
              .replace(/\s+/g, '-');
            if (slug === targetSlug) {
              el.scrollIntoView({ behavior: 'smooth', block: 'start' });
              return;
            }
          }
        } else {
          bridge.openExternalUrl(href);
        }
      },
    });

    this.sourceEditor = new SourceCodeEditor(
      this.sourceHostEl,
      this.activeTab.content,
      this.isCurrentThemeDark(),
      (md) => this.handleContentChange(md),
      this.settings.auto_pair_brackets,
      this.settings.auto_pair_markdown
    );

    this.renderTabBar();
    this.syncModeVisibility();
    this.setupOutlineScrollSpy();
  }

  private setupOutlineScrollSpy() {
    const updateActive = () => {
      if (this.settings.source_mode) return;
      const headings = Array.from(this.writeEl.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6'));
      if (headings.length === 0) return;
      const containerTop = this.editorScrollEl.getBoundingClientRect().top;
      let activeIdx = 0;
      for (let i = 0; i < headings.length; i++) {
        const top = headings[i].getBoundingClientRect().top - containerTop;
        if (top <= 110) activeIdx = i;
        else break;
      }
      this.sidebar.setActiveHeadingIndex(activeIdx);
    };
    this.editorScrollEl.addEventListener('scroll', updateActive, { passive: true });
    requestAnimationFrame(updateActive);
  }

  private handleContentChange(md: string) {
    const tab = this.activeTab;
    tab.content = md;
    if (!tab.dirty) {
      tab.dirty = true;
      this.renderTabBar();
    }
    window.clearTimeout(this.statsTimer);
    this.statsTimer = window.setTimeout(() => this.updateStats(md), 140);
  }

  private async updateStats(md: string) {
    this.stats = await bridge.computeDocStats(md);
    this.refreshStatusBar();
  }

  private refreshStatusBar() {
    const tab = this.activeTab;
    this.statusBar.update(
      this.settings,
      this.stats,
      tab.lineEnding,
      tab.encoding,
      Boolean(tab.path),
      tab.dirty
    );
  }

  private renderTabBar() {
    const showTabs = this.tabs.length > 1;
    this.tabbarEl.classList.toggle('hidden', !showTabs);
    this.tabbarEl.innerHTML = '';

    if (showTabs) {
      for (const tab of this.tabs) {
        const el = document.createElement('div');
        el.className = `doc-tab${tab.id === this.activeTabId ? ' active' : ''}`;
        el.title = tab.path || tab.name;

        const title = document.createElement('span');
        title.className = 'doc-tab-title';
        title.textContent = tab.name;

        el.appendChild(title);
        if (tab.dirty) {
          const dot = document.createElement('span');
          dot.className = 'doc-tab-dirty';
          el.appendChild(dot);
        }

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'doc-tab-close';
        closeBtn.innerHTML = svgIcon('x', 11);
        closeBtn.onclick = (e) => {
          e.stopPropagation();
          this.closeTab(tab.id);
        };
        el.appendChild(closeBtn);

        el.onclick = () => this.switchTab(tab.id);
        this.tabbarEl.appendChild(el);
      }

      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'tab-add-btn';
      addBtn.innerHTML = svgIcon('plus', 14);
      addBtn.title = `${t('file.new')} (Ctrl+N)`;
      addBtn.onclick = () => this.newTab();
      this.tabbarEl.appendChild(addBtn);
    }

    const docTitle = `${this.activeTab.dirty ? '● ' : ''}${this.activeTab.name}`;
    document.title = `${docTitle} — OpenMD`;
    // Only show centered topbar document title when tabbar is hidden (single-tab zen mode)
    this.menubar.setDocumentTitle(docTitle, !showTabs);
  }

  private switchTab(tabId: string) {
    if (tabId === this.activeTabId) return;
    // Persist current editor content & scroll position back to tab
    this.activeTab.content = this.getCurrentMarkdown();
    this.activeTab.scrollTop = this.editorScrollEl.scrollTop;
    this.wysiwyg.hideAllPopovers();
    this.activeTabId = tabId;
    const next = this.activeTab;
    this.wysiwyg.setMarkdown(next.content, this.settings.smart_punctuation);
    this.sourceEditor.setMarkdown(next.content);
    this.editorScrollEl.scrollTop = next.scrollTop || 0;
    this.renderTabBar();
    this.updateStats(next.content);
    if (next.path) bridge.watchFile(next.path);
    this.focusActiveEditor();
  }

  private newTab(content = '', name = t('common.untitled')) {
    this.activeTab.content = this.getCurrentMarkdown();
    this.activeTab.scrollTop = this.editorScrollEl.scrollTop;
    this.wysiwyg.hideAllPopovers();
    const tab: DocumentTab = {
      id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      path: null,
      name,
      content,
      dirty: false,
      lineEnding: this.settings.default_line_ending,
      encoding: 'utf-8',
      scrollTop: 0,
    };
    this.tabs.push(tab);
    this.activeTabId = tab.id;
    this.wysiwyg.setMarkdown(tab.content, this.settings.smart_punctuation);
    this.sourceEditor.setMarkdown(tab.content);
    this.editorScrollEl.scrollTop = 0;
    this.renderTabBar();
    this.updateStats(tab.content);
    this.focusActiveEditor();
  }

  private async closeTab(tabId: string) {
    const idx = this.tabs.findIndex((tb) => tb.id === tabId);
    if (idx === -1) return;
    const target = this.tabs[idx];
    if (target.dirty) {
      const ok = await showConfirmDialog({
        title: t('sidebar.closeUnsavedTitle'),
        message: t('sidebar.closeUnsavedConfirm', { name: target.name }),
        confirmText: t('file.closeTab'),
        danger: true,
      });
      if (!ok) return;
    }
    bridge.clearRecovery(target.id);
    this.tabs.splice(idx, 1);
    if (this.tabs.length === 0) {
      const fresh: DocumentTab = {
        id: `tab-${Date.now()}`,
        path: null,
        name: t('common.untitled'),
        content: '',
        dirty: false,
        lineEnding: this.settings.default_line_ending,
        encoding: 'utf-8',
      };
      this.tabs.push(fresh);
      this.activeTabId = fresh.id;
    } else if (this.activeTabId === tabId) {
      const next = this.tabs[Math.max(0, idx - 1)];
      this.activeTabId = next.id;
    }
    const cur = this.activeTab;
    this.wysiwyg.setMarkdown(cur.content, this.settings.smart_punctuation);
    this.sourceEditor.setMarkdown(cur.content);
    this.renderTabBar();
    this.updateStats(cur.content);
  }

  private getCurrentMarkdown(): string {
    return this.settings.source_mode
      ? this.sourceEditor.getMarkdown()
      : this.wysiwyg.getMarkdown();
  }

  private focusActiveEditor() {
    if (this.settings.source_mode) this.sourceEditor.focus();
    else this.wysiwyg.focus();
  }

  // ---------- File Operations ----------
  private async promptOpenFile() {
    if (isTauri()) {
      const path = await bridge.openFileDialog();
      if (path) await this.openFileByPath(path);
    } else {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = '.md,.markdown,.txt';
      inp.onchange = async () => {
        const file = inp.files?.[0];
        if (!file) return;
        const text = await file.text();
        this.newTab(text, file.name);
      };
      inp.click();
    }
  }

  private async openFileByPath(path: string, jumpLine?: number) {
    const existing = this.tabs.find((tb) => tb.path === path);
    if (existing) {
      this.switchTab(existing.id);
      if (jumpLine && this.settings.source_mode) {
        this.sourceEditor.scrollToLine(jumpLine);
      }
      return;
    }
    try {
      const res = await bridge.readFileText(path);
      this.activeTab.content = this.getCurrentMarkdown();
      const tab: DocumentTab = {
        id: `tab-${Date.now()}`,
        path: res.path,
        name: res.name,
        content: res.content,
        dirty: false,
        lineEnding: res.line_ending,
        encoding: res.encoding || 'utf-8',
      };
      this.tabs.push(tab);
      this.activeTabId = tab.id;
      this.wysiwyg.setMarkdown(tab.content, this.settings.smart_punctuation);
      this.sourceEditor.setMarkdown(tab.content);
      this.renderTabBar();
      this.updateStats(tab.content);
      this.settings = await bridge.getSettings();
      this.menubar.render();
      await bridge.watchFile(res.path);
      if (jumpLine && this.settings.source_mode) {
        this.sourceEditor.scrollToLine(jumpLine);
      }
    } catch (err) {
      showToast(String(err));
    }
  }

  private async promptOpenFolder() {
    if (!isTauri()) {
      showToast('Folder workspace requires the native Rust desktop app.');
      return;
    }
    const dir = await bridge.openFolderDialog();
    if (dir) {
      await this.openWorkspaceFolder(dir);
      this.settings.sidebar_visible = true;
      this.sidebar.setVisible(true);
      this.sidebar.setTab('files');
      this.persistSettings();
    }
  }

  private async openWorkspaceFolder(dir: string) {
    this.workspaceRoot = dir;
    await this.sidebar.setWorkspace(dir);
    await bridge.watchWorkspace(dir);
  }

  private async saveCurrentFile(saveAs = false) {
    const tab = this.activeTab;
    const md = this.getCurrentMarkdown();
    tab.content = md;

    if (!isTauri()) {
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = tab.name.endsWith('.md') ? tab.name : `${tab.name}.md`;
      a.click();
      URL.revokeObjectURL(url);
      tab.dirty = false;
      this.renderTabBar();
      this.refreshStatusBar();
      showToast(`Downloaded ${a.download}`);
      return;
    }

    let targetPath = saveAs ? null : tab.path;
    if (!targetPath) {
      targetPath = await bridge.saveFileDialog(tab.name, 'Markdown', ['md']);
      if (!targetPath) return;
    }

    try {
      await bridge.writeFileText(targetPath, md, tab.lineEnding, tab.encoding);
      tab.path = targetPath;
      tab.name = targetPath.split(/[\\/]/).pop() || tab.name;
      tab.dirty = false;
      await bridge.clearRecovery(tab.id);
      this.renderTabBar();
      this.refreshStatusBar();
      showToast(`Saved ${tab.name}`);
      if (this.workspaceRoot) this.sidebar.refreshWorkspace();
    } catch (err) {
      showToast(String(err));
    }
  }

  private async formatCurrentDocument() {
    const md = this.getCurrentMarkdown();
    const formatted = await bridge.formatDocMarkdown(md, this.activeTab.lineEnding === 'crlf');
    this.activeTab.content = formatted;
    this.wysiwyg.setMarkdown(formatted, this.settings.smart_punctuation);
    this.sourceEditor.setMarkdown(formatted);
    this.activeTab.dirty = true;
    this.renderTabBar();
    showToast('Document & tables formatted');
  }

  private async runExport(format: ExportFormat) {
    const spec = EXPORT_SPECS.find((s) => s.format === format);
    if (!spec) return;
    const md = this.getCurrentMarkdown();
    const stem = this.activeTab.name.replace(/\.[^.]+$/, '') || 'document';
    const defaultOut = `${stem}.${spec.ext}`;

    if (!isTauri()) {
      // Browser preview fallback for HTML / Plain Text
      const content = format === 'html' || format === 'html_unstyled'
        ? `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${stem}</title></head><body>${this.writeEl.innerHTML}</body></html>`
        : md;
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = defaultOut;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Exported ${defaultOut}`);
      return;
    }

    const outPath = await bridge.saveFileDialog(defaultOut, spec.filterName, [spec.ext]);
    if (!outPath) return;

    try {
      await bridge.exportDocument(
        md,
        format,
        stem,
        this.settings.theme,
        outPath,
        this.settings.pandoc_path
      );
      showToast(`Exported ${spec.label} → ${outPath.split(/[\\/]/).pop()}`);
    } catch (err) {
      showToast(`Export failed: ${String(err)}`, 4000);
    }
  }

  // ---------- View & Mode Toggles ----------
  private toggleSourceMode() {
    this.wysiwyg.hideAllPopovers();
    const enteringSource = !this.settings.source_mode;
    if (enteringSource) {
      const md = this.wysiwyg.getMarkdown();
      this.activeTab.content = md;
      this.sourceEditor.setMarkdown(md);
    } else {
      const md = this.sourceEditor.getMarkdown();
      this.activeTab.content = md;
      this.wysiwyg.setMarkdown(md, this.settings.smart_punctuation);
    }
    this.settings.source_mode = enteringSource;
    this.syncModeVisibility();
    this.persistSettings();
    this.menubar.render();
    this.refreshStatusBar();
    this.focusActiveEditor();
  }

  private syncModeVisibility() {
    const isSrc = this.settings.source_mode;
    this.editorScrollEl.style.display = isSrc ? 'none' : 'block';
    this.sourceHostEl.classList.toggle('visible', isSrc);
  }

  private toggleFocusMode() {
    this.settings.focus_mode = !this.settings.focus_mode;
    this.applyAppearanceSettings();
    this.persistSettings();
    this.menubar.render();
    this.refreshStatusBar();
  }

  private toggleTypewriterMode() {
    this.settings.typewriter_mode = !this.settings.typewriter_mode;
    this.applyAppearanceSettings();
    this.persistSettings();
    this.menubar.render();
    this.refreshStatusBar();
  }

  private toggleSidebar() {
    this.settings.sidebar_visible = !this.settings.sidebar_visible;
    this.sidebar.setVisible(this.settings.sidebar_visible);
    this.persistSettings();
    this.menubar.render();
    this.refreshStatusBar();
  }

  private toggleLineEnding() {
    this.activeTab.lineEnding = this.activeTab.lineEnding === 'lf' ? 'crlf' : 'lf';
    this.activeTab.dirty = true;
    this.renderTabBar();
    this.refreshStatusBar();
  }

  private async handleSelectEncoding(encodingId: string) {
    const tab = this.activeTab;
    const label = this.encodings.find((e) => e.id === encodingId)?.label || encodingId.toUpperCase();

    if (tab.path && isTauri()) {
      if (tab.dirty) {
        const ok = await showConfirmDialog({
          title: t('status.reopenEncodingTitle'),
          message: t('status.reopenEncodingConfirm', { encoding: label }),
          confirmText: t('common.confirm'),
          danger: true,
        });
        if (!ok) return;
      }
      try {
        const res = await bridge.readFileText(tab.path, encodingId);
        tab.content = res.content;
        tab.lineEnding = res.line_ending;
        tab.encoding = res.encoding || encodingId;
        tab.dirty = false;
        this.wysiwyg.setMarkdown(tab.content, this.settings.smart_punctuation);
        this.sourceEditor.setMarkdown(tab.content);
        this.renderTabBar();
        this.updateStats(tab.content);
        showToast(t('status.reopenedWithEncoding', { encoding: label }));
      } catch (err) {
        showToast(String(err));
      }
    } else {
      tab.encoding = encodingId;
      this.refreshStatusBar();
      showToast(t('status.encodingSet', { encoding: label }));
    }
  }

  private setZoom(level: number) {
    this.wysiwyg.hideAllPopovers();
    this.settings.zoom_level = Math.round(Math.min(2.5, Math.max(0.5, level)) * 10) / 10;
    this.applyAppearanceSettings();
    this.persistSettings();
    this.refreshStatusBar();
  }

  private bindWheelZoom() {
    window.addEventListener(
      'wheel',
      (e) => {
        if (!(e.ctrlKey || e.metaKey)) return;
        e.preventDefault();
        if (e.deltaY < 0) {
          this.setZoom(this.settings.zoom_level + 0.1);
        } else if (e.deltaY > 0) {
          this.setZoom(this.settings.zoom_level - 0.1);
        }
      },
      { passive: false, capture: true }
    );
  }

  // ---------- Themes & Preferences ----------
  private isCurrentThemeDark(): boolean {
    const th = this.themes.find((x) => x.id === this.settings.theme);
    return th ? th.is_dark : this.settings.theme === 'night';
  }

  private async selectTheme(themeId: string) {
    this.settings.theme = themeId;
    await this.applyTheme(themeId);
    this.persistSettings();
    this.menubar.render();
  }

  private async applyTheme(themeId: string) {
    const body = document.body;
    Array.from(body.classList)
      .filter((c) => c.startsWith('theme-'))
      .forEach((c) => body.classList.remove(c));

    if (themeId.startsWith('custom:')) {
      const dark = this.isCurrentThemeDark();
      body.classList.add(dark ? 'theme-night' : 'theme-github');
      const css = await bridge.getCustomThemeCss(themeId);
      this.customThemeStyleEl.textContent = css || '';
    } else {
      body.classList.add(`theme-${themeId}`);
      this.customThemeStyleEl.textContent = '';
    }

    if (this.sourceEditor) {
      this.sourceEditor.setDarkTheme(this.isCurrentThemeDark());
    }
    if (this.wysiwyg) {
      this.wysiwyg.refreshTheme();
    }
  }

  private applyAppearanceSettings() {
    const s = this.settings;
    const root = document.documentElement;
    root.style.setProperty('--editor-zoom', String(s.zoom_level));
    root.style.setProperty('--editor-font-size', `${Math.round(s.font_size * s.zoom_level)}px`);
    root.style.setProperty('--editor-line-height', String(s.line_height));
    root.style.setProperty('--editor-max-width', `${s.max_width}px`);
    if (s.code_font_family) {
      root.style.setProperty('--editor-code-font', s.code_font_family);
    }
    this.writeEl.style.fontFamily = s.font_family || '';

    this.writeEl.classList.toggle('focus-mode', s.focus_mode);
    this.writeEl.classList.toggle('heading-auto-number', s.heading_auto_number);
    this.editorScrollEl.classList.toggle('typewriter-mode', s.typewriter_mode);
    this.sidebar.setVisible(s.sidebar_visible);
    if (this.sourceEditor) {
      this.sourceEditor.setAutoPairOptions(s.auto_pair_brackets, s.auto_pair_markdown);
    }
    this.refreshStatusBar();
  }

  private persistSettings() {
    bridge.updateSettings(this.settings).catch(() => {});
  }

  private setupAutoSave() {
    window.clearInterval(this.autoSaveTimer);
    this.autoSaveTimer = window.setInterval(async () => {
      const tab = this.activeTab;
      if (!tab.dirty) return;
      const md = this.getCurrentMarkdown();
      tab.content = md;
      if (this.settings.auto_save && tab.path && isTauri()) {
        try {
          await bridge.writeFileText(tab.path, md, tab.lineEnding, tab.encoding);
          tab.dirty = false;
          this.renderTabBar();
          this.refreshStatusBar();
        } catch {
          // Ignore transient auto-save error
        }
      } else {
        await bridge.saveRecovery(tab.id, tab.path, tab.name, md);
      }
    }, Math.max(5, this.settings.auto_save_interval_secs) * 1000);
  }

  private async setupFileWatchers() {
    await bridge.onWorkspaceChanged(() => {
      if (this.workspaceRoot) this.sidebar.refreshWorkspace();
    });
    await bridge.onFileChanged((paths) => {
      const cur = this.activeTab;
      if (cur.path && !cur.dirty && paths.includes(cur.path)) {
        bridge.readFileText(cur.path, cur.encoding).then((res) => {
          if (res.content !== this.getCurrentMarkdown()) {
            cur.content = res.content;
            this.wysiwyg.setMarkdown(res.content, this.settings.smart_punctuation);
            this.sourceEditor.setMarkdown(res.content);
            showToast(`Reloaded external changes: ${cur.name}`);
          }
        });
      }
    });
  }

  // ---------- Unified Action Map (Menus, Context Menu, Shortcuts) ----------
  private createActionMap(): Record<string, () => void> {
    return {
      newFile: () => this.newTab(),
      openFile: () => this.promptOpenFile(),
      openFolder: () => this.promptOpenFolder(),
      quickOpen: () => {
        this.wysiwyg.hideAllPopovers();
        showQuickOpenModal(
          this.workspaceRoot,
          this.settings.recent_files,
          (p) => this.openFileByPath(p),
          () => this.promptOpenFolder()
        );
      },
      saveFile: () => this.saveCurrentFile(false),
      saveFileAs: () => this.saveCurrentFile(true),
      formatDocument: () => this.formatCurrentDocument(),
      closeTab: () => this.closeTab(this.activeTabId),
      openPreferences: () => {
        this.wysiwyg.hideAllPopovers();
        showPreferencesModal(this.settings, this.themes, async (next) => {
          const langChanged = next.language !== this.settings.language;
          const themeChanged = next.theme !== this.settings.theme;
          this.settings = next;
          if (langChanged) {
            setLang(next.language);
            this.menubar.render();
            this.sidebar.refreshLabels();
            this.findBar.refreshLabels();
            this.wysiwyg.refreshLabels();
          }
          if (themeChanged) {
            await this.applyTheme(next.theme);
          }
          this.applyAppearanceSettings();
          this.persistSettings();
          this.setupAutoSave();
        });
      },

      // Exports
      exportPdf: () => window.print(),
      exportHtml: () => this.runExport('html'),
      exportHtmlUnstyled: () => this.runExport('html_unstyled'),
      exportDocx: () => this.runExport('docx'),
      exportEpub: () => this.runExport('epub'),
      exportLatex: () => this.runExport('latex'),
      exportRtf: () => this.runExport('rtf'),
      exportRst: () => this.runExport('rst'),
      exportMediaWiki: () => this.runExport('media_wiki'),
      exportPlainText: () => this.runExport('plain_text'),
      exportAstJson: () => this.runExport('ast_json'),

      // Edit
      undo: () => this.wysiwyg.undo(),
      redo: () => this.wysiwyg.redo(),
      cut: () => document.execCommand('cut'),
      copy: () => document.execCommand('copy'),
      paste: async () => {
        const text = await navigator.clipboard?.readText().catch(() => '');
        if (text) this.wysiwyg.insertPlainText(text);
      },
      pastePlain: async () => {
        const text = await navigator.clipboard?.readText().catch(() => '');
        if (text) this.wysiwyg.insertPlainText(text);
      },
      copyMarkdown: () => {
        navigator.clipboard?.writeText(this.getCurrentMarkdown());
        showToast('Copied Markdown to clipboard');
      },
      copyHtml: async () => {
        const html = await bridge.renderDocHtml(this.getCurrentMarkdown());
        navigator.clipboard?.writeText(html);
        showToast('Copied HTML to clipboard');
      },
      copyPlain: () => {
        const txt = this.wysiwyg.getSelectedPlainText() || this.writeEl.innerText;
        navigator.clipboard?.writeText(txt);
        showToast('Copied plain text to clipboard');
      },
      openFind: () => this.findBar.show(false),
      openReplace: () => this.findBar.show(true),
      openGlobalSearch: () => {
        this.settings.sidebar_visible = true;
        this.sidebar.setVisible(true);
        this.sidebar.setTab('search');
      },

      // Paragraph
      h1: () => this.wysiwyg.setHeading(1),
      h2: () => this.wysiwyg.setHeading(2),
      h3: () => this.wysiwyg.setHeading(3),
      h4: () => this.wysiwyg.setHeading(4),
      h5: () => this.wysiwyg.setHeading(5),
      h6: () => this.wysiwyg.setHeading(6),
      p0: () => this.wysiwyg.setHeading(0),
      promoteHeading: () => this.wysiwyg.adjustHeadingLevel(-1),
      demoteHeading: () => this.wysiwyg.adjustHeadingLevel(1),
      insertTable: () => showInsertTableDialog((r, c) => this.wysiwyg.insertTable(r, c)),
      insertCodeFence: () => this.wysiwyg.insertCodeFence('rust'),
      insertMathBlock: () => this.wysiwyg.insertMathBlock(),
      insertMermaid: () => this.wysiwyg.insertMermaidBlock(),
      toggleQuote: () => this.wysiwyg.toggleBlockquote(),
      insertCalloutNote: () => this.wysiwyg.insertCallout('note'),
      insertCalloutTip: () => this.wysiwyg.insertCallout('tip'),
      insertCalloutWarning: () => this.wysiwyg.insertCallout('warning'),
      orderedList: () => this.wysiwyg.toggleOrderedList(),
      bulletList: () => this.wysiwyg.toggleBulletList(),
      taskList: () => this.wysiwyg.insertTaskList(),
      insertHr: () => this.wysiwyg.insertHorizontalRule(),
      insertToc: () => this.wysiwyg.insertToc(),
      insertFrontMatter: () => this.wysiwyg.insertFrontMatter(),
      insertFootnote: () => this.wysiwyg.insertFootnote(),

      // Format
      bold: () => this.wysiwyg.toggleMarkByName('strong'),
      italic: () => this.wysiwyg.toggleMarkByName('em'),
      underline: () => this.wysiwyg.toggleMarkByName('underline'),
      code: () => this.wysiwyg.toggleMarkByName('code'),
      strike: () => this.wysiwyg.toggleMarkByName('strike'),
      highlight: () => this.wysiwyg.toggleMarkByName('highlight'),
      superscript: () => this.wysiwyg.toggleMarkByName('superscript'),
      subscript: () => this.wysiwyg.toggleMarkByName('subscript'),
      inlineMath: () => this.wysiwyg.insertInlineMath(),
      link: () =>
        showInsertLinkDialog(this.wysiwyg.getSelectedPlainText(), (href, text) =>
          this.wysiwyg.insertLink(href, text)
        ),
      image: () =>
        showInsertImageDialog(this.activeTab.path, (src, alt) => this.wysiwyg.insertImage(src, alt)),
      clearFormat: () => this.wysiwyg.clearFormatting(),

      // Table context menu hooks
      tableAddRowBefore: () => this.wysiwyg.tableAddRowBefore(),
      tableAddRowAfter: () => this.wysiwyg.tableAddRowAfter(),
      tableDeleteRow: () => this.wysiwyg.tableDeleteRow(),
      tableAddColBefore: () => this.wysiwyg.tableAddColBefore(),
      tableAddColAfter: () => this.wysiwyg.tableAddColAfter(),
      tableDeleteCol: () => this.wysiwyg.tableDeleteCol(),
      tableDelete: () => this.wysiwyg.tableDelete(),

      // View
      toggleSidebar: () => this.toggleSidebar(),
      showOutlineTab: () => {
        this.settings.sidebar_visible = true;
        this.sidebar.setVisible(true);
        this.sidebar.setTab('outline');
      },
      showFilesTab: () => {
        this.settings.sidebar_visible = true;
        this.sidebar.setVisible(true);
        this.sidebar.setTab('files');
      },
      showArticlesTab: () => {
        this.settings.sidebar_visible = true;
        this.sidebar.setVisible(true);
        this.sidebar.setTab('articles');
      },
      toggleSourceMode: () => this.toggleSourceMode(),
      toggleFocusMode: () => this.toggleFocusMode(),
      toggleTypewriterMode: () => this.toggleTypewriterMode(),
      toggleStatusBar: () => {
        this.settings.show_status_bar = !this.settings.show_status_bar;
        this.applyAppearanceSettings();
        this.persistSettings();
        this.menubar.render();
      },
      toggleHeadingNumber: () => {
        this.settings.heading_auto_number = !this.settings.heading_auto_number;
        this.applyAppearanceSettings();
        this.persistSettings();
        this.menubar.render();
      },
      zoomIn: () => this.setZoom(this.settings.zoom_level + 0.1),
      zoomOut: () => this.setZoom(this.settings.zoom_level - 0.1),
      zoomReset: () => this.setZoom(1.0),
      toggleFullscreen: () => {
        if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
        else document.exitFullscreen?.();
      },

      // Themes
      openThemesFolder: async () => {
        const dir = await bridge.openThemesFolder();
        if (dir) showToast(`Themes folder: ${dir}`);
      },
      reloadThemes: async () => {
        this.themes = await bridge.listThemes();
        this.menubar.render();
        showToast(`Loaded ${this.themes.length} theme(s)`);
      },

      // Help
      showShortcuts: () => {
        this.wysiwyg.hideAllPopovers();
        showShortcutsDialog();
      },
      openWelcomeDoc: () => this.newTab(WELCOME_DOC, 'Welcome.md'),
      showAbout: () => {
        this.wysiwyg.hideAllPopovers();
        showAboutDialog();
      },
    };
  }

  private bindGlobalShortcuts() {
    const actions = this.createActionMap();
    // Capture phase ensures Ctrl+/ toggles Source Mode BEFORE CodeMirror defaultKeymap's toggleComment!
    window.addEventListener(
      'keydown',
      (e) => {
        const mod = e.ctrlKey || e.metaKey;

        if (e.key === 'F8') {
          e.preventDefault();
          actions.toggleFocusMode();
        } else if (e.key === 'F9') {
          e.preventDefault();
          actions.toggleTypewriterMode();
        } else if (e.key === 'F11') {
          e.preventDefault();
          actions.toggleFullscreen();
        } else if (mod && (e.key === '/' || e.code === 'Slash')) {
          e.preventDefault();
          e.stopPropagation();
          actions.toggleSourceMode();
        } else if (mod && e.key === ',') {
          e.preventDefault();
          actions.openPreferences();
        } else if (mod && !e.shiftKey && e.key.toLowerCase() === 'n') {
          e.preventDefault();
          actions.newFile();
        } else if (mod && !e.shiftKey && e.key.toLowerCase() === 'o') {
          e.preventDefault();
          actions.openFile();
        } else if (mod && !e.shiftKey && e.key.toLowerCase() === 's') {
          e.preventDefault();
          actions.saveFile();
        } else if (mod && e.shiftKey && e.key.toLowerCase() === 's') {
          e.preventDefault();
          actions.saveFileAs();
        } else if (mod && !e.shiftKey && e.key.toLowerCase() === 'p') {
          e.preventDefault();
          actions.quickOpen();
        } else if (mod && e.shiftKey && e.key.toLowerCase() === 'p') {
          e.preventDefault();
          actions.exportPdf();
        } else if (mod && !e.shiftKey && e.key.toLowerCase() === 'f') {
          e.preventDefault();
          actions.openFind();
        } else if (mod && !e.shiftKey && e.key.toLowerCase() === 'h') {
          e.preventDefault();
          actions.openReplace();
        } else if (mod && e.shiftKey && e.key.toLowerCase() === 'f') {
          e.preventDefault();
          actions.openGlobalSearch();
        } else if (mod && e.shiftKey && e.key.toLowerCase() === 'l') {
          e.preventDefault();
          actions.toggleSidebar();
        } else if (mod && e.shiftKey && e.key === '1') {
          e.preventDefault();
          actions.showOutlineTab();
        } else if (mod && e.shiftKey && e.key === '2') {
          e.preventDefault();
          actions.showFilesTab();
        } else if (mod && !e.shiftKey && e.key.toLowerCase() === 'k') {
          e.preventDefault();
          actions.link();
        } else if (mod && !e.shiftKey && e.key.toLowerCase() === 't') {
          e.preventDefault();
          actions.insertTable();
        } else if (mod && e.shiftKey && e.key.toLowerCase() === 'k') {
          e.preventDefault();
          actions.insertCodeFence();
        } else if (mod && e.shiftKey && e.key.toLowerCase() === 'm') {
          e.preventDefault();
          actions.insertMathBlock();
        } else if (mod && e.shiftKey && e.key.toLowerCase() === 'q') {
          e.preventDefault();
          actions.toggleQuote();
        } else if (mod && e.shiftKey && e.key.toLowerCase() === 'i') {
          e.preventDefault();
          actions.image();
        } else if (mod && e.key === '\\') {
          e.preventDefault();
          actions.clearFormat();
        } else if (mod && ((e.shiftKey && (e.key === '=' || e.key === '+' || e.code === 'Equal')) || e.code === 'NumpadAdd')) {
          e.preventDefault();
          e.stopPropagation();
          actions.zoomIn();
        } else if (mod && ((e.shiftKey && (e.key === '-' || e.key === '_' || e.code === 'Minus')) || e.code === 'NumpadSubtract')) {
          e.preventDefault();
          e.stopPropagation();
          actions.zoomOut();
        } else if (mod && e.shiftKey && (e.key === '0' || e.key === ')' || e.code === 'Digit0')) {
          e.preventDefault();
          e.stopPropagation();
          actions.zoomReset();
        } else if (mod && !e.shiftKey && e.key === '=') {
          e.preventDefault();
          actions.promoteHeading();
        } else if (mod && !e.shiftKey && e.key === '-') {
          e.preventDefault();
          actions.demoteHeading();
        } else if (mod && !e.shiftKey && e.key.toLowerCase() === 'w') {
          e.preventDefault();
          actions.closeTab();
        }
      },
      true
    );
  }
}

new OpenMdApp().init();
