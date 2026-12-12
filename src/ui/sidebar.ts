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
import { showToast } from './dialogs';

export type SidebarTab = 'outline' | 'files' | 'articles' | 'search';

export interface SidebarCallbacks {
  onSelectHeading: (index: number) => void;
  onOpenFile: (path: string, jumpLine?: number) => void;
  onOpenFolder: () => void;
  onWidthChange: (width: number) => void;
  onTabChange: (tab: SidebarTab) => void;
  getCurrentFilePath: () => string | null;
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
  private workspaceRoot: string | null = null;
  private fileTree: FileNode | null = null;
  private expandedDirs = new Set<string>();
  private pendingCreate: PendingCreate | null = null;
  private untitledSeqByDir = new Map<string, number>();
  private articles: ArticleSummary[] = [];
  private searchResults: SearchFileResult[] = [];
  private searchQuery = '';
  private searchCase = false;
  private searchWord = false;
  private searchRegex = false;
  private contentEl!: HTMLElement;
  private tabsEl!: HTMLElement;

  constructor(cb: SidebarCallbacks, initialTab: SidebarTab = 'outline', initialWidth = 260) {
    this.cb = cb;
    this.activeTab = initialTab;

    this.el = document.createElement('aside');
    this.el.className = 'sidebar';
    this.el.style.width = `${initialWidth}px`;

    this.tabsEl = document.createElement('div');
    this.tabsEl.className = 'sidebar-tabs';

    this.contentEl = document.createElement('div');
    this.contentEl.className = 'sidebar-content';

    this.el.append(this.tabsEl, this.contentEl);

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
    });
    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const w = Math.max(180, Math.min(480, e.clientX));
      this.el.style.width = `${w}px`;
    });
    window.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      this.resizer.classList.remove('dragging');
      const w = parseInt(this.el.style.width, 10) || 260;
      this.cb.onWidthChange(w);
    });
  }

  public setVisible(visible: boolean) {
    this.el.classList.toggle('hidden', !visible);
    this.resizer.style.display = visible ? 'block' : 'none';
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

  public async setWorkspace(root: string | null) {
    this.workspaceRoot = root;
    this.pendingCreate = null;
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
    this.tabsEl.innerHTML = '';
    const tabs: Array<[SidebarTab, string]> = [
      ['outline', t('sidebar.outline')],
      ['files', t('sidebar.files')],
      ['articles', t('sidebar.articles')],
      ['search', t('sidebar.search')],
    ];
    for (const [id, label] of tabs) {
      const btn = document.createElement('button');
      btn.className = `sidebar-tab-btn${this.activeTab === id ? ' active' : ''}`;
      btn.textContent = label;
      btn.onclick = () => this.setTab(id);
      this.tabsEl.appendChild(btn);
    }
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
      this.contentEl.innerHTML = `<div class="sidebar-empty">${t('sidebar.emptyOutline')}</div>`;
      return;
    }
    this.outline.forEach((h, idx) => {
      const btn = document.createElement('button');
      btn.className = `outline-item outline-lvl-${Math.min(6, Math.max(1, h.level))}`;
      btn.textContent = h.text;
      btn.title = h.text;
      btn.onclick = () => this.cb.onSelectHeading(idx);
      this.contentEl.appendChild(btn);
    });
  }

  private findDirNode(node: FileNode | null, targetPath: string): FileNode | null {
    if (!node) return null;
    if (node.path === targetPath) return node;
    for (const child of node.children) {
      if (child.is_dir) {
        const found = this.findDirNode(child, targetPath);
        if (found) return found;
      }
    }
    return null;
  }

  private computeNextUntitled(dirPath: string, kind: 'file' | 'folder'): { seq: number; name: string } {
    const dirNode = this.findDirNode(this.fileTree, dirPath);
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
    this.expandedDirs.add(dirPath);
    this.pendingCreate = { dirPath, kind };
    this.renderContent();
  }

  private renderInlineCreateRow(dirPath: string, kind: 'file' | 'folder', depth: number, container: HTMLElement) {
    const row = document.createElement('div');
    row.className = 'tree-row tree-inline-create-row';
    row.style.paddingLeft = `${8 + depth * 14}px`;

    const icon = document.createElement('span');
    icon.className = 'tree-chevron';
    icon.textContent = kind === 'folder' ? '📁' : '📄';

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

    input.addEventListener('blur', () => {
      cancel();
    });

    row.append(icon, input);
    container.appendChild(row);
    requestAnimationFrame(() => {
      input.focus();
      input.scrollIntoView({ block: 'nearest' });
    });
  }

  private renderFileTree() {
    if (!this.workspaceRoot || !this.fileTree) {
      const empty = document.createElement('div');
      empty.className = 'sidebar-empty';
      empty.innerHTML = `<p style="margin:0 0 12px">${t('sidebar.openFolderPrompt')}</p>`;
      const btn = document.createElement('button');
      btn.className = 'primary-btn';
      btn.textContent = t('sidebar.openFolderBtn');
      btn.onclick = () => this.cb.onOpenFolder();
      empty.appendChild(btn);
      this.contentEl.appendChild(empty);
      return;
    }

    const toolbar = document.createElement('div');
    toolbar.className = 'sidebar-toolbar';
    const nameSpan = document.createElement('span');
    nameSpan.className = 'sidebar-folder-name';
    nameSpan.textContent = this.fileTree.name;
    nameSpan.title = this.workspaceRoot;

    const actions = document.createElement('div');
    actions.style.display = 'flex';
    actions.style.gap = '2px';

    const newFileBtn = document.createElement('button');
    newFileBtn.className = 'icon-btn';
    newFileBtn.textContent = '+📄';
    newFileBtn.title = t('sidebar.newFile');
    newFileBtn.onclick = () => this.startInlineCreate(this.workspaceRoot!, 'file');

    const newDirBtn = document.createElement('button');
    newDirBtn.className = 'icon-btn';
    newDirBtn.textContent = '+📁';
    newDirBtn.title = t('sidebar.newFolder');
    newDirBtn.onclick = () => this.startInlineCreate(this.workspaceRoot!, 'folder');

    const refreshBtn = document.createElement('button');
    refreshBtn.className = 'icon-btn';
    refreshBtn.textContent = '↻';
    refreshBtn.title = t('sidebar.refresh');
    refreshBtn.onclick = () => this.refreshWorkspace();

    actions.append(newFileBtn, newDirBtn, refreshBtn);
    toolbar.append(nameSpan, actions);
    this.contentEl.appendChild(toolbar);

    const treeWrap = document.createElement('div');
    if (this.pendingCreate && this.pendingCreate.dirPath === this.workspaceRoot) {
      this.renderInlineCreateRow(this.workspaceRoot, this.pendingCreate.kind, 0, treeWrap);
    }
    this.fileTree.children.forEach((child) => this.renderTreeNode(child, 0, treeWrap));
    this.contentEl.appendChild(treeWrap);
  }

  private renderTreeNode(node: FileNode, depth: number, container: HTMLElement) {
    const row = document.createElement('div');
    const isCurrent = this.cb.getCurrentFilePath() === node.path;
    row.className = `tree-row${isCurrent ? ' active' : ''}`;
    row.style.paddingLeft = `${8 + depth * 14}px`;

    const isExpanded = this.expandedDirs.has(node.path);
    const chevron = document.createElement('span');
    chevron.className = 'tree-chevron';
    chevron.textContent = node.is_dir ? (isExpanded ? '▾' : '▸') : '📄';

    const name = document.createElement('span');
    name.className = 'tree-name';
    name.textContent = node.name;

    row.append(chevron, name);
    row.onclick = () => {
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
      const items = [];
      if (node.is_dir) {
        items.push(
          { label: t('sidebar.newFile'), action: () => this.startInlineCreate(node.path, 'file') },
          { label: t('sidebar.newFolder'), action: () => this.startInlineCreate(node.path, 'folder') },
          { separator: true }
        );
      }
      items.push(
        { label: t('sidebar.rename'), action: () => this.promptRename(node) },
        { label: t('sidebar.revealInExplorer'), action: () => bridge.revealInExplorer(node.path) },
        { separator: true },
        { label: t('sidebar.delete'), action: () => this.promptDelete(node) }
      );
      showContextMenu(e.clientX, e.clientY, items);
    });

    container.appendChild(row);

    if (node.is_dir && isExpanded) {
      if (this.pendingCreate && this.pendingCreate.dirPath === node.path) {
        this.renderInlineCreateRow(node.path, this.pendingCreate.kind, depth + 1, container);
      }
      node.children.forEach((c) => this.renderTreeNode(c, depth + 1, container));
    }
  }

  private async promptRename(node: FileNode) {
    const next = window.prompt(t('sidebar.renamePrompt'), node.name);
    if (!next || next === node.name) return;
    try {
      await bridge.renameWorkspaceItem(node.path, next);
      await this.refreshWorkspace();
    } catch (err) {
      showToast(String(err));
    }
  }

  private async promptDelete(node: FileNode) {
    if (!window.confirm(t('sidebar.deleteConfirm', { name: node.name }))) return;
    try {
      await bridge.deleteWorkspaceItem(node.path);
      await this.refreshWorkspace();
    } catch (err) {
      showToast(String(err));
    }
  }

  private renderArticles() {
    if (!this.workspaceRoot) {
      const empty = document.createElement('div');
      empty.className = 'sidebar-empty';
      empty.innerHTML = `<p style="margin:0 0 12px">${t('sidebar.openFolderPrompt')}</p>`;
      const btn = document.createElement('button');
      btn.className = 'primary-btn';
      btn.textContent = t('sidebar.openFolderBtn');
      btn.onclick = () => this.cb.onOpenFolder();
      empty.appendChild(btn);
      this.contentEl.appendChild(empty);
      return;
    }

    const filterInput = document.createElement('input');
    filterInput.className = 'sidebar-input';
    filterInput.placeholder = t('sidebar.filterArticles');
    filterInput.style.marginBottom = '8px';
    let timer: number | undefined;
    filterInput.oninput = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => this.loadArticles(filterInput.value), 180);
    };
    this.contentEl.appendChild(filterInput);

    if (this.articles.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'sidebar-empty';
      empty.textContent = t('sidebar.noMatches');
      this.contentEl.appendChild(empty);
      return;
    }

    this.articles.forEach((art) => {
      const card = document.createElement('div');
      card.className = `article-card${this.cb.getCurrentFilePath() === art.path ? ' active' : ''}`;
      card.innerHTML = `
        <div class="article-title">${art.title}</div>
        <div class="article-snippet">${art.snippet || art.file_name}</div>
        <div class="article-meta"><span>${art.relative_path}</span><span>${art.word_count} ${t('status.words')}</span></div>
      `;
      card.onclick = () => this.cb.onOpenFile(art.path);
      this.contentEl.appendChild(card);
    });
  }

  private renderSearch() {
    if (!this.workspaceRoot) {
      const empty = document.createElement('div');
      empty.className = 'sidebar-empty';
      empty.innerHTML = `<p style="margin:0 0 12px">${t('sidebar.openFolderPrompt')}</p>`;
      const btn = document.createElement('button');
      btn.className = 'primary-btn';
      btn.textContent = t('sidebar.openFolderBtn');
      btn.onclick = () => this.cb.onOpenFolder();
      empty.appendChild(btn);
      this.contentEl.appendChild(empty);
      return;
    }

    const input = document.createElement('input');
    input.id = 'ws-search-input';
    input.className = 'sidebar-input';
    input.placeholder = t('sidebar.searchPlaceholder');
    input.value = this.searchQuery;

    const flags = document.createElement('div');
    flags.className = 'search-flags';

    const makeFlag = (label: string, title: string, active: boolean, toggle: () => void) => {
      const b = document.createElement('button');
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
      timer = window.setTimeout(() => this.runWorkspaceSearch(), 220);
    };

    this.contentEl.append(input, flags, resultsBox);

    if (this.searchQuery && this.searchResults.length === 0) {
      resultsBox.innerHTML = `<div class="sidebar-empty">${t('sidebar.noMatches')}</div>`;
      return;
    }

    for (const fileRes of this.searchResults) {
      const group = document.createElement('div');
      group.className = 'search-file-group';
      group.innerHTML = `<div class="search-file-header"><span>📄 ${fileRes.file_name}</span><span>${fileRes.matches.length}</span></div>`;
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
    if (!this.workspaceRoot || !isTauri() || !this.searchQuery.trim()) {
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
