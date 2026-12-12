import { t } from '../i18n';
import { bridge, isTauri, type QuickOpenEntry } from '../bridge';
import { svgIcon } from './icons';

export function showQuickOpenModal(
  workspaceRoot: string | null,
  recentFiles: string[],
  onSelectFile: (path: string) => void,
  onOpenFolder?: () => void
) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';

  const card = document.createElement('div');
  card.className = 'modal-card quick-open-card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-label', t('file.quickOpen'));

  const header = document.createElement('div');
  header.className = 'quick-open-header';
  const searchIcon = document.createElement('span');
  searchIcon.className = 'quick-open-search-icon';
  searchIcon.innerHTML = svgIcon('search', 16);

  const input = document.createElement('input');
  input.className = 'quick-open-input';
  input.placeholder = workspaceRoot
    ? t('quickOpen.placeholder')
    : t('quickOpen.noFolder');

  header.append(searchIcon, input);

  const list = document.createElement('div');
  list.className = 'quick-open-list';

  const footer = document.createElement('div');
  footer.className = 'quick-open-footer';
  footer.innerHTML = `
    <span><kbd>↑</kbd><kbd>↓</kbd> ${t('quickOpen.hintNav').replace(/^↑↓\s*/, '')}</span>
    <span><kbd>Enter</kbd> ${t('quickOpen.hintOpen').replace(/^Enter\s*/, '')}</span>
    <span><kbd>Esc</kbd> ${t('quickOpen.hintClose').replace(/^Esc\s*/, '')}</span>
  `;

  card.append(header, list, footer);
  backdrop.appendChild(card);
  document.body.appendChild(backdrop);

  let entries: QuickOpenEntry[] = [];
  let activeIdx = 0;

  const close = () => backdrop.remove();
  backdrop.addEventListener('mousedown', (e) => {
    if (e.target === backdrop) close();
  });

  const render = () => {
    list.innerHTML = '';
    if (entries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'quick-open-empty';
      if (!workspaceRoot && !input.value.trim()) {
        empty.innerHTML = `<p>${t('quickOpen.emptyNoFolder')}</p>`;
        if (onOpenFolder) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'sidebar-empty-btn';
          btn.innerHTML = `${svgIcon('folderOpen', 13)}<span>${t('sidebar.openFolderBtn')}</span>`;
          btn.onclick = () => {
            close();
            onOpenFolder();
          };
          empty.appendChild(btn);
        }
      } else {
        empty.innerHTML = `<p>${t('quickOpen.empty')}</p>`;
      }
      list.appendChild(empty);
      return;
    }
    entries.forEach((entry, idx) => {
      const row = document.createElement('div');
      row.className = `quick-open-item${idx === activeIdx ? ' active' : ''}`;
      row.innerHTML = `<span style="display:inline-flex;align-items:center;gap:8px">${svgIcon('fileText', 14)}<span>${entry.name}</span></span><span class="quick-open-rel">${entry.relative_path}</span>`;
      row.onclick = () => {
        close();
        onSelectFile(entry.path);
      };
      list.appendChild(row);
    });
  };

  const queryFiles = async (q: string) => {
    if (workspaceRoot && isTauri()) {
      try {
        entries = await bridge.quickOpen(workspaceRoot, q);
      } catch {
        entries = [];
      }
    } else {
      const qlc = q.toLowerCase();
      entries = recentFiles
        .filter((f) => f.toLowerCase().includes(qlc))
        .map((p) => ({
          name: p.split(/[\\/]/).pop() || p,
          path: p,
          relative_path: p,
          score: 10,
        }));
    }
    activeIdx = 0;
    render();
  };

  input.addEventListener('input', () => queryFiles(input.value));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      activeIdx = (activeIdx + 1) % Math.max(1, entries.length);
      render();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeIdx = (activeIdx - 1 + entries.length) % Math.max(1, entries.length);
      render();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = entries[activeIdx];
      if (chosen) {
        close();
        onSelectFile(chosen.path);
      }
    }
  });

  input.focus();
  queryFiles('');
}
