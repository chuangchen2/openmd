import { bridge, isTauri, type QuickOpenEntry } from '../bridge';

export function showQuickOpenModal(
  workspaceRoot: string | null,
  recentFiles: string[],
  onSelectFile: (path: string) => void
) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';

  const card = document.createElement('div');
  card.className = 'modal-card quick-open-card';

  const input = document.createElement('input');
  input.className = 'quick-open-input';
  input.placeholder = workspaceRoot
    ? 'Type file name to Quick Open...'
    : 'Open a folder first, or select from recent files...';

  const list = document.createElement('div');
  list.className = 'quick-open-list';

  card.append(input, list);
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
      list.innerHTML = '<div class="sidebar-empty">No matching Markdown files</div>';
      return;
    }
    entries.forEach((entry, idx) => {
      const row = document.createElement('div');
      row.className = `quick-open-item${idx === activeIdx ? ' active' : ''}`;
      row.innerHTML = `<span>📄 ${entry.name}</span><span class="quick-open-rel">${entry.relative_path}</span>`;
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
