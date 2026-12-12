import { getCurrentWindow } from '@tauri-apps/api/window';
import { t } from '../i18n';
import { isTauri, type AppSettings, type ThemeInfo } from '../bridge';
import { brandLogoSvg, svgIcon } from './icons';

export interface MenuEntry {
  label?: string;
  shortcut?: string;
  checked?: boolean;
  separator?: boolean;
  section?: string;
  action?: () => void;
}

export interface MenubarContext {
  getSettings: () => AppSettings;
  getThemes: () => ThemeInfo[];
  actions: Record<string, () => void>;
  onSelectTheme: (themeId: string) => void;
  onOpenRecent: (path: string) => void;
}

export class TopMenuBar {
  public el: HTMLElement;
  private ctx: MenubarContext;
  private openMenuEl: HTMLElement | null = null;
  private openTriggerEl: HTMLElement | null = null;
  private titleEl: HTMLElement | null = null;
  private currentTitle = '';

  constructor(ctx: MenubarContext) {
    this.ctx = ctx;
    this.el = document.createElement('header');
    this.el.className = 'topbar';
    this.render();

    document.addEventListener('mousedown', (e) => {
      if (
        this.openMenuEl &&
        !this.openMenuEl.contains(e.target as Node) &&
        !this.el.contains(e.target as Node)
      ) {
        this.closeDropdown();
      }
    });
  }

  public setDocumentTitle(title: string) {
    this.currentTitle = title;
    if (this.titleEl) this.titleEl.textContent = title;
  }

  public render() {
    this.el.innerHTML = '';

    const left = document.createElement('div');
    left.className = 'topbar-left';

    const brand = document.createElement('span');
    brand.className = 'topbar-brand';
    brand.innerHTML = brandLogoSvg(20);
    brand.title = 'OpenMD';
    left.appendChild(brand);

    const bar = document.createElement('div');
    bar.className = 'menubar';

    const menus: Array<[string, () => MenuEntry[]]> = [
      [t('menu.file'), () => this.fileMenu()],
      [t('menu.edit'), () => this.editMenu()],
      [t('menu.paragraph'), () => this.paragraphMenu()],
      [t('menu.format'), () => this.formatMenu()],
      [t('menu.view'), () => this.viewMenu()],
      [t('menu.themes'), () => this.themesMenu()],
      [t('menu.help'), () => this.helpMenu()],
    ];

    for (const [label, builder] of menus) {
      const btn = document.createElement('button');
      btn.className = 'menu-trigger';
      btn.textContent = label;
      btn.onclick = (e) => {
        e.stopPropagation();
        if (this.openTriggerEl === btn) {
          this.closeDropdown();
        } else {
          this.openDropdown(btn, builder());
        }
      };
      btn.onmouseenter = () => {
        if (this.openMenuEl && this.openTriggerEl !== btn) {
          this.openDropdown(btn, builder());
        }
      };
      bar.appendChild(btn);
    }

    left.appendChild(bar);

    // Center drag region with quiet active file title
    const dragRegion = document.createElement('div');
    dragRegion.className = 'topbar-drag';
    dragRegion.setAttribute('data-tauri-drag-region', '');
    this.titleEl = document.createElement('span');
    this.titleEl.className = 'topbar-doc-title';
    this.titleEl.textContent = this.currentTitle;
    this.titleEl.setAttribute('data-tauri-drag-region', '');
    dragRegion.appendChild(this.titleEl);

    if (isTauri()) {
      dragRegion.addEventListener('dblclick', () => {
        getCurrentWindow().toggleMaximize().catch(() => {});
      });
    }

    // Right: clean non-duplicated actions (Quick Open + Preferences + native window controls)
    const right = document.createElement('div');
    right.className = 'topbar-right';

    const searchBtn = document.createElement('button');
    searchBtn.className = 'icon-btn';
    searchBtn.innerHTML = svgIcon('search', 14);
    searchBtn.title = `${t('file.quickOpen')} (Ctrl+P)`;
    searchBtn.onclick = this.ctx.actions.quickOpen;

    const prefBtn = document.createElement('button');
    prefBtn.className = 'icon-btn';
    prefBtn.innerHTML = svgIcon('settings', 14);
    prefBtn.title = `${t('file.preferences')} (Ctrl+,)`;
    prefBtn.onclick = this.ctx.actions.openPreferences;

    right.append(searchBtn, prefBtn);

    if (isTauri()) {
      const winControls = document.createElement('div');
      winControls.className = 'window-controls';

      const minBtn = document.createElement('button');
      minBtn.className = 'win-ctrl-btn';
      minBtn.innerHTML = svgIcon('minus', 14);
      minBtn.onclick = () => getCurrentWindow().minimize().catch(() => {});

      const maxBtn = document.createElement('button');
      maxBtn.className = 'win-ctrl-btn';
      maxBtn.innerHTML = svgIcon('square', 12);
      maxBtn.onclick = () => getCurrentWindow().toggleMaximize().catch(() => {});

      const closeBtn = document.createElement('button');
      closeBtn.className = 'win-ctrl-btn win-ctrl-close';
      closeBtn.innerHTML = svgIcon('x', 14);
      closeBtn.onclick = () => getCurrentWindow().close().catch(() => {});

      winControls.append(minBtn, maxBtn, closeBtn);
      right.appendChild(winControls);
    }

    this.el.append(left, dragRegion, right);
  }

  private openDropdown(trigger: HTMLElement, entries: MenuEntry[]) {
    this.closeDropdown();
    trigger.classList.add('open');
    this.openTriggerEl = trigger;

    const dd = document.createElement('div');
    dd.className = 'menu-dropdown';
    const rect = trigger.getBoundingClientRect();
    dd.style.left = `${rect.left}px`;
    dd.style.top = `${rect.bottom + 4}px`;

    for (const entry of entries) {
      if (entry.separator) {
        const sep = document.createElement('div');
        sep.className = 'menu-sep';
        dd.appendChild(sep);
        continue;
      }
      if (entry.section) {
        const sec = document.createElement('div');
        sec.className = 'menu-section-label';
        sec.textContent = entry.section;
        dd.appendChild(sec);
        continue;
      }
      const btn = document.createElement('button');
      btn.className = 'menu-item';
      const check = entry.checked
        ? `<span class="menu-check">${svgIcon('check', 13)}</span>`
        : '<span class="menu-check"></span>';
      btn.innerHTML = `<span class="menu-item-left">${check}<span>${entry.label || ''}</span></span>${
        entry.shortcut ? `<span class="menu-shortcut">${entry.shortcut}</span>` : ''
      }`;
      btn.onclick = () => {
        this.closeDropdown();
        entry.action?.();
      };
      dd.appendChild(btn);
    }

    document.body.appendChild(dd);
    const ddRect = dd.getBoundingClientRect();
    if (ddRect.right > window.innerWidth - 8) {
      dd.style.left = `${Math.max(8, window.innerWidth - ddRect.width - 8)}px`;
    }
    this.openMenuEl = dd;
  }

  public closeDropdown() {
    this.openMenuEl?.remove();
    this.openMenuEl = null;
    this.openTriggerEl?.classList.remove('open');
    this.openTriggerEl = null;
  }

  private fileMenu(): MenuEntry[] {
    const a = this.ctx.actions;
    const recent = this.ctx.getSettings().recent_files || [];
    const entries: MenuEntry[] = [
      { label: t('file.new'), shortcut: 'Ctrl+N', action: a.newFile },
      { label: t('file.open'), shortcut: 'Ctrl+O', action: a.openFile },
      { label: t('file.openFolder'), action: a.openFolder },
      { label: t('file.quickOpen'), shortcut: 'Ctrl+P', action: a.quickOpen },
      { separator: true },
      { label: t('file.save'), shortcut: 'Ctrl+S', action: a.saveFile },
      { label: t('file.saveAs'), shortcut: 'Ctrl+Shift+S', action: a.saveFileAs },
      { label: t('file.formatDoc'), action: a.formatDocument },
      { separator: true },
      { section: t('file.export') },
      { label: t('file.exportPdf'), action: a.exportPdf },
      { label: t('file.exportHtml'), action: a.exportHtml },
      { label: t('file.exportHtmlPlain'), action: a.exportHtmlUnstyled },
      { label: t('file.exportDocx'), action: a.exportDocx },
      { label: t('file.exportEpub'), action: a.exportEpub },
      { label: t('file.exportLatex'), action: a.exportLatex },
      { label: t('file.exportRtf'), action: a.exportRtf },
      { label: t('file.exportRst'), action: a.exportRst },
      { label: t('file.exportMediaWiki'), action: a.exportMediaWiki },
      { label: t('file.exportText'), action: a.exportPlainText },
      { label: t('file.exportAst'), action: a.exportAstJson },
      { label: t('file.print'), shortcut: 'Ctrl+Shift+P', action: a.exportPdf },
      { separator: true },
      { label: t('file.preferences'), shortcut: 'Ctrl+,', action: a.openPreferences },
      { label: t('file.closeTab'), shortcut: 'Ctrl+W', action: a.closeTab },
    ];

    if (recent.length > 0) {
      entries.push({ separator: true }, { section: t('file.recentFiles') });
      recent.slice(0, 6).forEach((p) => {
        const name = p.split(/[\\/]/).pop() || p;
        entries.push({ label: name, action: () => this.ctx.onOpenRecent(p) });
      });
    }
    return entries;
  }

  private editMenu(): MenuEntry[] {
    const a = this.ctx.actions;
    return [
      { label: t('edit.undo'), shortcut: 'Ctrl+Z', action: a.undo },
      { label: t('edit.redo'), shortcut: 'Ctrl+Y', action: a.redo },
      { separator: true },
      { label: t('edit.cut'), shortcut: 'Ctrl+X', action: a.cut },
      { label: t('edit.copy'), shortcut: 'Ctrl+C', action: a.copy },
      { label: t('edit.paste'), shortcut: 'Ctrl+V', action: a.paste },
      { label: t('edit.pastePlain'), shortcut: 'Ctrl+Shift+V', action: a.pastePlain },
      { separator: true },
      { label: t('edit.copyMarkdown'), action: a.copyMarkdown },
      { label: t('edit.copyHtml'), action: a.copyHtml },
      { label: t('edit.copyPlain'), action: a.copyPlain },
      { separator: true },
      { label: t('edit.find'), shortcut: 'Ctrl+F', action: a.openFind },
      { label: t('edit.replace'), shortcut: 'Ctrl+H', action: a.openReplace },
      { label: t('edit.searchFiles'), shortcut: 'Ctrl+Shift+F', action: a.openGlobalSearch },
    ];
  }

  private paragraphMenu(): MenuEntry[] {
    const a = this.ctx.actions;
    return [
      { label: t('para.h1'), shortcut: 'Ctrl+1', action: a.h1 },
      { label: t('para.h2'), shortcut: 'Ctrl+2', action: a.h2 },
      { label: t('para.h3'), shortcut: 'Ctrl+3', action: a.h3 },
      { label: t('para.h4'), shortcut: 'Ctrl+4', action: a.h4 },
      { label: t('para.h5'), shortcut: 'Ctrl+5', action: a.h5 },
      { label: t('para.h6'), shortcut: 'Ctrl+6', action: a.h6 },
      { label: t('para.normal'), shortcut: 'Ctrl+0', action: a.p0 },
      { label: t('para.promote'), shortcut: 'Ctrl+=', action: a.promoteHeading },
      { label: t('para.demote'), shortcut: 'Ctrl+-', action: a.demoteHeading },
      { separator: true },
      { label: t('para.table'), shortcut: 'Ctrl+T', action: a.insertTable },
      { label: t('para.codeFence'), shortcut: 'Ctrl+Shift+K', action: a.insertCodeFence },
      { label: t('para.mathBlock'), shortcut: 'Ctrl+Shift+M', action: a.insertMathBlock },
      { label: t('para.mermaid'), action: a.insertMermaid },
      { separator: true },
      { label: t('para.quote'), shortcut: 'Ctrl+Shift+Q', action: a.toggleQuote },
      { label: t('para.calloutNote'), action: a.insertCalloutNote },
      { label: t('para.calloutTip'), action: a.insertCalloutTip },
      { label: t('para.calloutWarning'), action: a.insertCalloutWarning },
      { separator: true },
      { label: t('para.orderedList'), shortcut: 'Ctrl+Shift+[', action: a.orderedList },
      { label: t('para.bulletList'), shortcut: 'Ctrl+Shift+]', action: a.bulletList },
      { label: t('para.taskList'), action: a.taskList },
      { separator: true },
      { label: t('para.hr'), action: a.insertHr },
      { label: t('para.toc'), action: a.insertToc },
      { label: t('para.frontMatter'), action: a.insertFrontMatter },
      { label: t('para.footnote'), action: a.insertFootnote },
    ];
  }

  private formatMenu(): MenuEntry[] {
    const a = this.ctx.actions;
    return [
      { label: t('fmt.bold'), shortcut: 'Ctrl+B', action: a.bold },
      { label: t('fmt.italic'), shortcut: 'Ctrl+I', action: a.italic },
      { label: t('fmt.underline'), shortcut: 'Ctrl+U', action: a.underline },
      { label: t('fmt.code'), shortcut: 'Ctrl+Shift+`', action: a.code },
      { label: t('fmt.strike'), shortcut: 'Alt+Shift+5', action: a.strike },
      { label: t('fmt.highlight'), action: a.highlight },
      { label: t('fmt.sup'), action: a.superscript },
      { label: t('fmt.sub'), action: a.subscript },
      { label: t('fmt.inlineMath'), action: a.inlineMath },
      { separator: true },
      { label: t('fmt.link'), shortcut: 'Ctrl+K', action: a.link },
      { label: t('fmt.image'), shortcut: 'Ctrl+Shift+I', action: a.image },
      { separator: true },
      { label: t('fmt.clear'), shortcut: 'Ctrl+\\', action: a.clearFormat },
    ];
  }

  private viewMenu(): MenuEntry[] {
    const s = this.ctx.getSettings();
    const a = this.ctx.actions;
    return [
      { label: t('view.sidebar'), shortcut: 'Ctrl+Shift+L', checked: s.sidebar_visible, action: a.toggleSidebar },
      { label: t('view.outline'), shortcut: 'Ctrl+Shift+1', action: a.showOutlineTab },
      { label: t('view.files'), shortcut: 'Ctrl+Shift+2', action: a.showFilesTab },
      { label: t('view.articles'), action: a.showArticlesTab },
      { label: t('view.search'), shortcut: 'Ctrl+Shift+F', action: a.openGlobalSearch },
      { separator: true },
      { label: t('view.sourceMode'), shortcut: 'Ctrl+/', checked: s.source_mode, action: a.toggleSourceMode },
      { label: t('view.focusMode'), shortcut: 'F8', checked: s.focus_mode, action: a.toggleFocusMode },
      { label: t('view.typewriterMode'), shortcut: 'F9', checked: s.typewriter_mode, action: a.toggleTypewriterMode },
      { separator: true },
      { label: t('view.statusBar'), checked: s.show_status_bar, action: a.toggleStatusBar },
      { label: t('view.headingNumber'), checked: s.heading_auto_number, action: a.toggleHeadingNumber },
      { separator: true },
      { label: t('view.zoomIn'), shortcut: 'Ctrl+Shift+=', action: a.zoomIn },
      { label: t('view.zoomOut'), shortcut: 'Ctrl+Shift+-', action: a.zoomOut },
      { label: t('view.zoomReset'), action: a.zoomReset },
      { label: t('view.fullscreen'), shortcut: 'F11', action: a.toggleFullscreen },
    ];
  }

  private themesMenu(): MenuEntry[] {
    const s = this.ctx.getSettings();
    const themes = this.ctx.getThemes();
    const entries: MenuEntry[] = themes.map((th) => ({
      label: th.name,
      checked: s.theme === th.id,
      action: () => this.ctx.onSelectTheme(th.id),
    }));
    entries.push(
      { separator: true },
      { label: t('themes.openFolder'), action: this.ctx.actions.openThemesFolder },
      { label: t('themes.reload'), action: this.ctx.actions.reloadThemes }
    );
    return entries;
  }

  private helpMenu(): MenuEntry[] {
    const a = this.ctx.actions;
    return [
      { label: t('help.guide'), action: a.showShortcuts },
      { label: t('help.welcome'), action: a.openWelcomeDoc },
      { separator: true },
      { label: t('help.about'), action: a.showAbout },
    ];
  }
}
