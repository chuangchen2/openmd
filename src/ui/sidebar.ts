import { t } from '../i18n';
import {
  bridge,
  isTauri,
  type ArticleSummary,
  type FileNode,
  type HeadingItem,
  type SearchFileResult,
} from '../bridge';
import { showContextMenu } from './contextMenu';
import { showConfirmDialog, showToast } from './dialogs';
import { svgIcon } from './icons';

export type SidebarTab = 'outline' | 'files' | 'articles' | 'search';

export interface SidebarCallbacks {
  onSelectHeading: (index: number) => void;
  onOpenFile: (path: string, jumpLine?: number) => void;
  onOpenFolder: () => void;
  onWidthChange: (width: number) => void;
  onTabChange: (tab: SidebarTab) => void;
  getCurrentFilePath: () => string | null;
  getCurrentDocumentText?: () => string;
  onJumpToCurrentDocQuery?: (query: string, line: number) => void;
}

interface PendingCreate {
  dirPath: string;
  kind: 'file' | 'folder';
}

export class SidebarPanel {
  public el: HTMLElement;
  public resizer: HTMLElement;
  private cb: SidebarCallbacks;
  private activeTab: SidebarTab = 'outline';
  private outline: HeadingItem[] = [];
  private activeHeadingIdx = -1;
  private collapsedHeadings = new Set<number>();
  private workspaceRoot: string | null = null;
  private fileTree: FileNode | null = null;
  private expandedDirs = new Set<string>();
  private selectedTreePath: string | null = null;
  private pendingCreate: PendingCreate | null = null;
  private pendingRenamePath: string | null = null;
  private untitledSeqByDir = new Map<string, number>();
  private articles: ArticleSummary[] = [];
  private searchResults: SearchFileResult[] = [];
  private searchQuery = '';
  private searchCase = false;
  private searchWord = false;
  private searchRegex = false;
  private contentEl!: HTMLElement;
  private tabsEl!: HTMLElement;
  private segPillEl!: HTMLElement;
  private tabButtons = new Map<SidebarTab, HTMLButtonElement>();
  private innerEl!: HTMLElement;
  private currentWidth = 260;

  constructor(cb: SidebarCallbacks, initialTab: SidebarTab = 'outline', initialWidth = 260) {
    this.cb = cb;
    this.activeTab = initialTab;
    this.currentWidth = Math.max(180, Math.min(480, initialWidth || 260));

    this.el = document.createElement('aside');
    this.el.className = 'sidebar';
    this.el.style.setProperty('--sidebar-width', `${this.currentWidth}px`);
    this.el.tabIndex = -1;

    this.innerEl = document.createElement('div');
    this.innerEl.className = 'sidebar-inner';

    this.tabsEl = document.createElement('div');
    this.tabsEl.className = 'sidebar-header';

    this.contentEl = document.createElement('div');
    this.contentEl.className = 'sidebar-content';

    this.innerEl.append(this.tabsEl, this.contentEl);
    this.el.append(this.innerEl);

    // Keyboard shortcuts inside File Tree: F2 -> inline rename, Delete -> delete confirm
    this.el.addEventListener('keydown', (e) => {
      if (this.activeTab !== 'files' || !this.selectedTreePath || this.pendingCreate || this.pendingRenamePath) {
        return;
      }
      const node = this.findNodeByPath(this.fileTree, this.selectedTreePath);
      if (!node) return;
      if (e.key === 'F2') {
        e.preventDefault();
        this.startInlineRename(node.path);
      } else if (e.key === 'Delete') {
        e.preventDefault();
        this.confirmDelete(node);
      }
    });

    this.resizer = document.createElement('div');
    this.resizer.className = 'sidebar-resizer';
    this.setupResizer();

    this.renderTabs();
    this.renderContent();
  }

  private setupResizer() {
    let dragging = false;
    this.resizer.addEventListener('mousedown', (e) => {
      e.preventDefault();
      dragging = true;
      this.resizer.classList.add('dragging');
      this.el.classList.add('resizing');
    });
    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const w = Math.max(180, Math.min(480, e.clientX));
      this.currentWidth = w;
      this.el.style.setProperty('--sidebar-width', `${w}px`);
    });
    window.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      this.resizer.classList.remove('dragging');
      this.el.classList.remove('resizing');
      this.cb.onWidthChange(this.currentWidth);
    });
  }

  public setVisible(visible: boolean) {
    this.el.classList.toggle('hidden', !visible);
    this.el.setAttribute('aria-hidden', visible ? 'false' : 'true');
    this.resizer.classList.toggle('hidden', !visible);
  }

  public setTab(tab: SidebarTab) {
    this.activeTab = tab;
    this.cb.onTabChange(tab);
    this.renderTabs();
    this.renderContent();
    if (tab === 'articles' && this.workspaceRoot) {
      this.loadArticles();
    }
    if (tab === 'search') {
      const input = this.contentEl.querySelector<HTMLInputElement>('#ws-search-input');
      input?.focus();
    }
  }

  public setOutline(headings: HeadingItem[]) {
    this.outline = headings;
    if (this.activeTab === 'outline') {
      this.renderContent();
    }
  }

  /** ScrollSpy: highlight currently visible heading in the Outline sidebar */
  public setActiveHeadingIndex(idx: number) {
    if (idx === this.activeHeadingIdx) return;
    this.activeHeadingIdx = idx;
    if (this.activeTab !== 'outline') return;
    const items = this.contentEl.querySelectorAll<HTMLElement>('.outline-row');
    items.forEach((row) => {
      const hIdx = Number(row.dataset.index);
      const isAct = hIdx === idx;
      row.classList.toggle('active', isAct);
      if (isAct) {
        row.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  public async setWorkspace(root: string | null) {
    this.workspaceRoot = root;
    this.pendingCreate = null;
    this.pendingRenamePath = null;
    if (root) {
      this.expandedDirs.add(root);
      await this.refreshWorkspace();
    } else {
      this.fileTree = null;
      this.articles = [];
      this.renderContent();
    }
  }

  public async refreshWorkspace() {
    if (!this.workspaceRoot || !isTauri()) {
      this.renderContent();
      return;
    }
    try {
      this.fileTree = await bridge.scanWorkspaceTree(this.workspaceRoot, true);
      if (this.activeTab === 'articles') {
        await this.loadArticles();
      } else {
        this.renderContent();
      }
    } catch (err) {
      showToast(String(err));
    }
  }

  private async loadArticles(filter?: string) {
    if (!this.workspaceRoot || !isTauri()) return;
    try {
      this.articles = await bridge.listWorkspaceArticles(this.workspaceRoot, filter);
      if (this.activeTab === 'articles') this.renderContent();
    } catch {
      this.articles = [];
    }
  }

  public refreshLabels() {
    this.renderTabs();
    this.renderContent();
  }

  private renderTabs() {
    const tabs: Array<[SidebarTab, string]> = [
      ['outline', t('sidebar.outline')],
      ['files', t('sidebar.files')],
      ['articles', t('sidebar.articles')],
      ['search', t('sidebar.search')],
    ];

    if (!this.segPillEl) {
      this.tabsEl.innerHTML = '';
      const seg = document.createElement('div');
      seg.className = 'sidebar-segmented';

      this.segPillEl = document.createElement('div');
      this.segPillEl.className = 'sidebar-seg-pill';
      seg.appendChild(this.segPillEl);

      for (const [id, label] of tabs) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sidebar-tab-btn';
        btn.textContent = label;
        btn.onclick = () => this.setTab(id);
        this.tabButtons.set(id, btn);
        seg.appendChild(btn);
      }
      this.tabsEl.appendChild(seg);
    }

    let activeIdx = 0;
    tabs.forEach(([id, label], idx) => {
      const btn = this.tabButtons.get(id);
      if (btn) {
        btn.textContent = label;
        btn.classList.toggle('active', this.activeTab === id);
      }
      if (this.activeTab === id) activeIdx = idx;
    });
    this.segPillEl.style.transform = `translateX(${activeIdx * 100}%)`;
  }

  private renderEmptyState(
    icon: 'folderOpen' | 'listTree' | 'search' | 'fileStack',
    text: string,
    withOpenBtn = false
  ): HTMLElement {
    const empty = document.createElement('div');
    empty.className = 'sidebar-empty';

    const badge = document.createElement('div');
    badge.className = 'sidebar-empty-icon';
    badge.innerHTML = svgIcon(icon, 18);

    const p = document.createElement('p');
    p.className = 'sidebar-empty-text';
    p.textContent = text;

    empty.append(badge, p);

    if (withOpenBtn) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sidebar-empty-btn';
      btn.innerHTML = `${svgIcon('folder', 13)}<span>${t('sidebar.openFolderBtn')}</span>`;
      btn.onclick = () => this.cb.onOpenFolder();
      empty.appendChild(btn);
    }
    return empty;
  }

  private renderContent() {
    this.contentEl.innerHTML = '';
    if (this.activeTab === 'outline') {
      this.renderOutline();
    } else if (this.activeTab === 'files') {
      this.renderFileTree();
    } else if (this.activeTab === 'articles') {
      this.renderArticles();
    } else {
      this.renderSearch();
    }
  }

  private renderOutline() {
    if (this.outline.length === 0) {
      this.contentEl.appendChild(this.renderEmptyState('listTree', t('sidebar.emptyOutline')));
      return;
    }

    const list = document.createElement('div');
    list.className = 'outline-list';

    let hiddenBelowLevel: number | null = null;

    this.outline.forEach((h, idx) => {
      if (hiddenBelowLevel !== null) {
        if (h.level > hiddenBelowLevel) return;
        hiddenBelowLevel = null;
      }

      const next = this.outline[idx + 1];
      const hasChildren = Boolean(next && next.level > h.level);
      const isCollapsed = hasChildren && this.collapsedHeadings.has(idx);
      if (isCollapsed) hiddenBelowLevel = h.level;

      const row = document.createElement('div');
      row.className = `outline-row outline-lvl-${Math.min(6, Math.max(1, h.level))}${idx === this.activeHeadingIdx ? ' active' : ''}${isCollapsed ? ' collapsed' : ''}`;
      row.dataset.index = String(idx);

      const label = document.createElement('span');
      label.className = 'outline-text';
      label.textContent = h.text;
      label.title = h.text;

      row.appendChild(label);

      if (hasChildren) {
        const toggle = document.createElement('span');
        toggle.className = `outline-chevron${isCollapsed ? ' visible' : ''}`;
        toggle.innerHTML = svgIcon(isCollapsed ? 'chevronRight' : 'chevronDown', 12);
        toggle.onclick = (e) => {
          e.stopPropagation();
          if (isCollapsed) this.collapsedHeadings.delete(idx);
          else this.collapsedHeadings.add(idx);
          this.renderContent();
        };
        row.appendChild(toggle);
      }

      row.onclick = () => {
        this.setActiveHeadingIndex(idx);
        this.cb.onSelectHeading(idx);
      };
      list.appendChild(row);
    });

    this.contentEl.appendChild(list);
  }

  private findNodeByPath(node: FileNode | null, targetPath: string): FileNode | null {
    if (!node) return null;
    if (node.path === targetPath) return node;
    for (const child of node.children) {
      const found = this.findNodeByPath(child, targetPath);
      if (found) return found;
    }
    return null;
  }

  private computeNextUntitled(dirPath: string, kind: 'file' | 'folder'): { seq: number; name: string } {
    const dirNode = this.findNodeByPath(this.fileTree, dirPath);
    let maxExisting = 0;
    if (dirNode) {
      for (const child of dirNode.children) {
        const m = child.name.match(/^Untitled-(\d+)(\.[^.]+)?$/i);
        if (m) {
          const n = parseInt(m[1], 10);
          if (n > maxExisting) maxExisting = n;
        }
      }
    }
    const key = `${dirPath}::${kind}`;
    const prevSeq = this.untitledSeqByDir.get(key) || 0;
    const nextSeq = Math.max(maxExisting, prevSeq) + 1;
    const name = kind === 'file' ? `Untitled-${nextSeq}.md` : `Untitled-${nextSeq}`;
    return { seq: nextSeq, name };
  }

  private startInlineCreate(dirPath: string, kind: 'file' | 'folder') {
    this.pendingRenamePath = null;
    this.expandedDirs.add(dirPath);
    this.pendingCreate = { dirPath, kind };
    this.renderContent();
  }

  private startInlineRename(nodePath: string) {
    this.pendingCreate = null;
    this.pendingRenamePath = nodePath;
    this.renderContent();
  }

  private renderInlineCreateRow(dirPath: string, kind: 'file' | 'folder', container: HTMLElement) {
    const row = document.createElement('div');
    row.className = 'tree-row tree-inline-create-row';

    const chevron = document.createElement('span');
    chevron.className = 'tree-chevron';

    const icon = document.createElement('span');
    icon.className = 'tree-icon';
    icon.innerHTML = svgIcon(kind === 'folder' ? 'folder' : 'fileText', 14);

    const { seq, name: defaultName } = this.computeNextUntitled(dirPath, kind);

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'tree-inline-input';
    input.placeholder =
      kind === 'file'
        ? t('sidebar.newFilePlaceholder', { name: defaultName })
        : t('sidebar.newFolderPlaceholder', { name: defaultName });

    let handled = false;
    const cancel = () => {
      if (handled) return;
      handled = true;
      this.pendingCreate = null;
      this.renderContent();
    };

    const commit = async () => {
      if (handled) return;
      handled = true;
      const raw = input.value.trim();
      let finalName: string;
      if (!raw) {
        finalName = defaultName;
        this.untitledSeqByDir.set(`${dirPath}::${kind}`, seq);
      } else if (kind === 'file') {
        finalName = raw.includes('.') ? raw : `${raw}.md`;
      } else {
        finalName = raw;
      }

      this.pendingCreate = null;
      try {
        if (kind === 'file') {
          const created = await bridge.createWorkspaceFile(dirPath, finalName);
          await this.refreshWorkspace();
          this.cb.onOpenFile(created);
        } else {
          const created = await bridge.createWorkspaceFolder(dirPath, finalName);
          this.expandedDirs.add(created);
          await this.refreshWorkspace();
        }
      } catch (err) {
        showToast(String(err));
        this.renderContent();
      }
    };

    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        commit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        cancel();
      }
    });
    input.addEventListener('blur', cancel);

    row.append(chevron, icon, input);
    container.appendChild(row);
    requestAnimationFrame(() => {
      input.focus();
      input.scrollIntoView({ block: 'nearest' });
    });
  }

  private renderFileTree() {
    if (!this.workspaceRoot || !this.fileTree) {
      this.contentEl.appendChild(this.renderEmptyState('folderOpen', t('sidebar.openFolderPrompt'), true));
      return;
    }

    const toolbar = document.createElement('div');
    toolbar.className = 'sidebar-section-header';
    const nameSpan = document.createElement('span');
    nameSpan.className = 'sidebar-folder-name';
    nameSpan.textContent = this.fileTree.name;
    nameSpan.title = this.workspaceRoot;

    const actions = document.createElement('div');
    actions.className = 'sidebar-section-actions';

    const newFileBtn = document.createElement('button');
    newFileBtn.className = 'icon-btn sidebar-action-btn';
    newFileBtn.innerHTML = svgIcon('filePlus', 14);
    newFileBtn.title = t('sidebar.newFile');
    newFileBtn.onclick = () => this.startInlineCreate(this.workspaceRoot!, 'file');

    const newDirBtn = document.createElement('button');
    newDirBtn.className = 'icon-btn sidebar-action-btn';
    newDirBtn.innerHTML = svgIcon('folderPlus', 14);
    newDirBtn.title = t('sidebar.newFolder');
    newDirBtn.onclick = () => this.startInlineCreate(this.workspaceRoot!, 'folder');

    const refreshBtn = document.createElement('button');
    refreshBtn.className = 'icon-btn sidebar-action-btn';
    refreshBtn.innerHTML = svgIcon('refreshCw', 13);
    refreshBtn.title = t('sidebar.refresh');
    refreshBtn.onclick = () => this.refreshWorkspace();

    actions.append(newFileBtn, newDirBtn, refreshBtn);
    toolbar.append(nameSpan, actions);
    this.contentEl.appendChild(toolbar);

    const treeWrap = document.createElement('div');
    treeWrap.className = 'tree-root';
    if (this.pendingCreate && this.pendingCreate.dirPath === this.workspaceRoot) {
      this.renderInlineCreateRow(this.workspaceRoot, this.pendingCreate.kind, treeWrap);
    }
    this.fileTree.children.forEach((child) => this.renderTreeNode(child, treeWrap));
    this.contentEl.appendChild(treeWrap);
  }

  private renderTreeNode(node: FileNode, container: HTMLElement) {
    const row = document.createElement('div');
    const isCurrent = this.cb.getCurrentFilePath() === node.path;
    const isSelected = this.selectedTreePath === node.path;
    row.className = `tree-row${isCurrent ? ' active' : ''}${isSelected ? ' selected' : ''}`;

    const isExpanded = this.expandedDirs.has(node.path);

    const chevron = document.createElement('span');
    chevron.className = 'tree-chevron';
    if (node.is_dir) {
      chevron.innerHTML = svgIcon(isExpanded ? 'chevronDown' : 'chevronRight', 12);
    }

    const iconEl = document.createElement('span');
    iconEl.className = 'tree-icon';
    iconEl.innerHTML = svgIcon(node.is_dir ? (isExpanded ? 'folderOpen' : 'folder') : 'fileText', 14);

    // Inline rename mode (replaces window.prompt!)
    if (this.pendingRenamePath === node.path) {
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'tree-inline-input';
      input.value = node.name;

      let handled = false;
      const cancel = () => {
        if (handled) return;
        handled = true;
        this.pendingRenamePath = null;
        this.renderContent();
      };
      const commit = async () => {
        if (handled) return;
        handled = true;
        const next = input.value.trim();
        this.pendingRenamePath = null;
        if (!next || next === node.name) {
          this.renderContent();
          return;
        }
        try {
          await bridge.renameWorkspaceItem(node.path, next);
          await this.refreshWorkspace();
        } catch (err) {
          showToast(String(err));
          this.renderContent();
        }
      };

      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          cancel();
        }
      });
      input.addEventListener('blur', cancel);

      row.append(chevron, iconEl, input);
      container.appendChild(row);
      requestAnimationFrame(() => {
        input.focus();
        const dotIdx = node.is_dir ? -1 : node.name.lastIndexOf('.');
        input.setSelectionRange(0, dotIdx > 0 ? dotIdx : node.name.length);
      });
      return;
    }

    const name = document.createElement('span');
    name.className = 'tree-name';
    name.textContent = node.name;

    row.append(chevron, iconEl, name);
    row.onclick = () => {
      this.selectedTreePath = node.path;
      this.el.focus();
      if (node.is_dir) {
        if (isExpanded) this.expandedDirs.delete(node.path);
        else this.expandedDirs.add(node.path);
        this.renderContent();
      } else {
        this.cb.onOpenFile(node.path);
      }
    };

    row.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.selectedTreePath = node.path;
      const items = [];
      if (node.is_dir) {
        items.push(
          { label: t('sidebar.newFile'), action: () => this.startInlineCreate(node.path, 'file') },
          { label: t('sidebar.newFolder'), action: () => this.startInlineCreate(node.path, 'folder') },
          { separator: true }
        );
      }
      items.push(
        { label: t('sidebar.rename'), shortcut: 'F2', action: () => this.startInlineRename(node.path) },
        { label: t('sidebar.revealInExplorer'), action: () => bridge.revealInExplorer(node.path) },
        { separator: true },
        { label: t('sidebar.delete'), shortcut: 'Del', action: () => this.confirmDelete(node) }
      );
      showContextMenu(e.clientX, e.clientY, items);
    });

    container.appendChild(row);

    if (node.is_dir && isExpanded) {
      const childrenWrap = document.createElement('div');
      childrenWrap.className = 'tree-children';
      if (this.pendingCreate && this.pendingCreate.dirPath === node.path) {
        this.renderInlineCreateRow(node.path, this.pendingCreate.kind, childrenWrap);
      }
      node.children.forEach((c) => this.renderTreeNode(c, childrenWrap));
      container.appendChild(childrenWrap);
    }
  }

  private async confirmDelete(node: FileNode) {
    const ok = await showConfirmDialog({
      title: t('sidebar.deleteTitle'),
      message: t('sidebar.deleteConfirm', { name: node.name }),
      confirmText: t('sidebar.delete'),
      danger: true,
    });
    if (!ok) return;
    try {
      await bridge.deleteWorkspaceItem(node.path);
      await this.refreshWorkspace();
    } catch (err) {
      showToast(String(err));
    }
  }

  private renderArticles() {
    if (!this.workspaceRoot) {
      this.contentEl.appendChild(this.renderEmptyState('fileStack', t('sidebar.emptyArticles'), true));
      return;
    }

    const searchBox = document.createElement('div');
    searchBox.className = 'sidebar-search-box';
    searchBox.innerHTML = svgIcon('search', 13, 'sidebar-search-icon');

    const filterInput = document.createElement('input');
    filterInput.className = 'sidebar-input';
    filterInput.placeholder = t('sidebar.filterArticles');
    let timer: number | undefined;
    filterInput.oninput = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => this.loadArticles(filterInput.value), 180);
    };
    searchBox.appendChild(filterInput);
    this.contentEl.appendChild(searchBox);

    if (this.articles.length === 0) {
      this.contentEl.appendChild(this.renderEmptyState('search', t('sidebar.noMatches')));
      return;
    }

    const list = document.createElement('div');
    list.className = 'article-list';
    this.articles.forEach((art) => {
      const card = document.createElement('div');
      card.className = `article-card${this.cb.getCurrentFilePath() === art.path ? ' active' : ''}`;
      card.innerHTML = `
        <div class="article-title">${art.title}</div>
        <div class="article-snippet">${art.snippet || art.file_name}</div>
        <div class="article-meta"><span>${art.relative_path}</span><span>${art.word_count} ${t('status.words')}</span></div>
      `;
      card.onclick = () => this.cb.onOpenFile(art.path);
      list.appendChild(card);
    });
    this.contentEl.appendChild(list);
  }

  private renderSearch() {
    const searchBox = document.createElement('div');
    searchBox.className = 'sidebar-search-box';
    searchBox.innerHTML = svgIcon('search', 13, 'sidebar-search-icon');

    const input = document.createElement('input');
    input.id = 'ws-search-input';
    input.className = 'sidebar-input';
    input.placeholder = this.workspaceRoot
      ? t('sidebar.searchPlaceholder')
      : t('sidebar.searchInDocPlaceholder');
    input.value = this.searchQuery;
    searchBox.appendChild(input);

    const flags = document.createElement('div');
    flags.className = 'search-flags';

    const makeFlag = (label: string, title: string, active: boolean, toggle: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `flag-btn${active ? ' active' : ''}`;
      b.textContent = label;
      b.title = title;
      b.onclick = () => {
        toggle();
        this.runWorkspaceSearch();
      };
      return b;
    };

    flags.append(
      makeFlag('Aa', t('find.case'), this.searchCase, () => (this.searchCase = !this.searchCase)),
      makeFlag('W', t('find.word'), this.searchWord, () => (this.searchWord = !this.searchWord)),
      makeFlag('.*', t('find.regex'), this.searchRegex, () => (this.searchRegex = !this.searchRegex))
    );

    const resultsBox = document.createElement('div');

    let timer: number | undefined;
    input.oninput = () => {
      this.searchQuery = input.value;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => this.runWorkspaceSearch(), 180);
    };

    this.contentEl.append(searchBox, flags, resultsBox);

    if (!this.workspaceRoot) {
      // Allow live searching the active document even when no folder is open!
      const q = this.searchQuery.trim();
      if (!q) {
        const hint = document.createElement('div');
        hint.className = 'sidebar-search-hint';
        hint.innerHTML = `<p>${t('sidebar.searchInDocHint')}</p>`;
        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'sidebar-empty-btn';
        openBtn.innerHTML = `${svgIcon('folderOpen', 13)}<span>${t('sidebar.openFolderBtn')}</span>`;
        openBtn.onclick = () => this.cb.onOpenFolder();
        hint.appendChild(openBtn);
        resultsBox.appendChild(hint);
        return;
      }

      const docText = this.cb.getCurrentDocumentText?.() || '';
      const matches: Array<{ line: number; text: string }> = [];
      try {
        const src = this.searchRegex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const wrapped = this.searchWord ? `\\b${src}\\b` : src;
        const re = new RegExp(wrapped, this.searchCase ? '' : 'i');
        docText.split('\n').forEach((lineText, idx) => {
          if (re.test(lineText)) matches.push({ line: idx + 1, text: lineText.trim() });
        });
      } catch {
        // invalid regex
      }

      if (matches.length === 0) {
        resultsBox.appendChild(this.renderEmptyState('search', t('sidebar.noMatches')));
        return;
      }

      const group = document.createElement('div');
      group.className = 'search-file-group';
      group.innerHTML = `<div class="search-file-header"><span style="display:inline-flex;align-items:center;gap:5px">${svgIcon('fileText', 13)} ${t('sidebar.searchInDocLabel')}</span><span>${matches.length}</span></div>`;
      matches.slice(0, 60).forEach((m) => {
        const item = document.createElement('div');
        item.className = 'search-match-item';
        item.textContent = `L${m.line}: ${m.text}`;
        item.onclick = () => this.cb.onJumpToCurrentDocQuery?.(q, m.line);
        group.appendChild(item);
      });
      resultsBox.appendChild(group);
      return;
    }

    if (this.searchQuery && this.searchResults.length === 0) {
      resultsBox.appendChild(this.renderEmptyState('search', t('sidebar.noMatches')));
      return;
    }

    for (const fileRes of this.searchResults) {
      const group = document.createElement('div');
      group.className = 'search-file-group';
      group.innerHTML = `<div class="search-file-header"><span style="display:inline-flex;align-items:center;gap:5px">${svgIcon('fileText', 13)} ${fileRes.file_name}</span><span>${fileRes.matches.length}</span></div>`;
      for (const m of fileRes.matches) {
        const item = document.createElement('div');
        item.className = 'search-match-item';
        item.textContent = `L${m.line}: ${m.line_text.trim()}`;
        item.onclick = () => this.cb.onOpenFile(fileRes.path, m.line);
        group.appendChild(item);
      }
      resultsBox.appendChild(group);
    }
  }

  private async runWorkspaceSearch() {
    if (!this.workspaceRoot) {
      this.renderContent();
      const input = this.contentEl.querySelector<HTMLInputElement>('#ws-search-input');
      if (input) {
        input.focus();
        input.selectionStart = input.selectionEnd = input.value.length;
      }
      return;
    }
    if (!isTauri() || !this.searchQuery.trim()) {
      this.searchResults = [];
      this.renderContent();
      return;
    }
    try {
      this.searchResults = await bridge.searchInWorkspace(
        this.workspaceRoot,
        this.searchQuery,
        this.searchCase,
        this.searchWord,
        this.searchRegex
      );
      this.renderContent();
      const input = this.contentEl.querySelector<HTMLInputElement>('#ws-search-input');
      if (input) {
        input.focus();
        input.selectionStart = input.selectionEnd = input.value.length;
      }
    } catch (err) {
      showToast(String(err));
    }
  }
}
