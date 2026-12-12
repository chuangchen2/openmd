import { t } from '../i18n';

export interface ContextMenuItem {
  label?: string;
  shortcut?: string;
  separator?: boolean;
  action?: () => void;
}

let activeMenu: HTMLElement | null = null;

export function closeContextMenu() {
  if (activeMenu) {
    activeMenu.remove();
    activeMenu = null;
  }
}

export function showContextMenu(x: number, y: number, items: ContextMenuItem[]) {
  closeContextMenu();
  const menu = document.createElement('div');
  menu.className = 'menu-dropdown';

  for (const item of items) {
    if (item.separator) {
      const sep = document.createElement('div');
      sep.className = 'menu-sep';
      menu.appendChild(sep);
      continue;
    }
    const btn = document.createElement('button');
    btn.className = 'menu-item';
    btn.innerHTML = `<span class="menu-item-left">${item.label || ''}</span>${
      item.shortcut ? `<span class="menu-shortcut">${item.shortcut}</span>` : ''
    }`;
    btn.onclick = () => {
      closeContextMenu();
      item.action?.();
    };
    menu.appendChild(btn);
  }

  document.body.appendChild(menu);
  const rect = menu.getBoundingClientRect();
  const left = Math.min(x, window.innerWidth - rect.width - 10);
  const top = Math.min(y, window.innerHeight - rect.height - 10);
  menu.style.left = `${Math.max(6, left)}px`;
  menu.style.top = `${Math.max(6, top)}px`;

  activeMenu = menu;

  const dismiss = (e: MouseEvent) => {
    if (!menu.contains(e.target as Node)) {
      closeContextMenu();
      document.removeEventListener('mousedown', dismiss);
    }
  };
  setTimeout(() => document.addEventListener('mousedown', dismiss), 0);
}

export function buildEditorContextMenuItems(
  inTable: boolean,
  actions: Record<string, () => void>
): ContextMenuItem[] {
  const items: ContextMenuItem[] = [
    { label: t('edit.cut'), shortcut: 'Ctrl+X', action: actions.cut },
    { label: t('edit.copy'), shortcut: 'Ctrl+C', action: actions.copy },
    { label: t('edit.paste'), shortcut: 'Ctrl+V', action: actions.paste },
    { label: t('edit.pastePlain'), shortcut: 'Ctrl+Shift+V', action: actions.pastePlain },
    { separator: true },
    { label: t('edit.copyMarkdown'), action: actions.copyMarkdown },
    { label: t('edit.copyHtml'), action: actions.copyHtml },
    { label: t('edit.copyPlain'), action: actions.copyPlain },
    { separator: true },
    { label: t('fmt.bold'), shortcut: 'Ctrl+B', action: actions.bold },
    { label: t('fmt.italic'), shortcut: 'Ctrl+I', action: actions.italic },
    { label: t('fmt.code'), shortcut: 'Ctrl+Shift+`', action: actions.code },
    { label: t('fmt.highlight'), action: actions.highlight },
    { label: t('fmt.link'), shortcut: 'Ctrl+K', action: actions.link },
    { label: t('fmt.image'), shortcut: 'Ctrl+Shift+I', action: actions.image },
    { label: t('fmt.clear'), shortcut: 'Ctrl+\\', action: actions.clearFormat },
  ];

  if (inTable) {
    items.push(
      { separator: true },
      { label: 'Table: Insert Row Above', action: actions.tableAddRowBefore },
      { label: 'Table: Insert Row Below', action: actions.tableAddRowAfter },
      { label: 'Table: Delete Row', action: actions.tableDeleteRow },
      { label: 'Table: Insert Column Left', action: actions.tableAddColBefore },
      { label: 'Table: Insert Column Right', action: actions.tableAddColAfter },
      { label: 'Table: Delete Column', action: actions.tableDeleteCol },
      { label: 'Table: Delete Table', action: actions.tableDelete }
    );
  }

  return items;
}
