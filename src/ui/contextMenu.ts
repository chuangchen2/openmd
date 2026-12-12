import { t } from '../i18n';
import { svgIcon } from './icons';

export interface ContextMenuItem {
  label?: string;
  shortcut?: string;
  checked?: boolean;
  separator?: boolean;
  action?: () => void;
}

export interface ContextMenuOptions {
  compact?: boolean;
  anchorRect?: DOMRect;
}

let activeMenu: HTMLElement | null = null;
let activeCleanup: (() => void) | null = null;

export function closeContextMenu() {
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }
  if (activeMenu) {
    activeMenu.remove();
    activeMenu = null;
  }
}

export function showContextMenu(
  x: number,
  y: number,
  items: ContextMenuItem[],
  opts?: ContextMenuOptions
) {
  closeContextMenu();
  const menu = document.createElement('div');
  menu.className = `menu-dropdown${opts?.compact ? ' compact' : ''}`;
  const hasChecks = items.some((it) => it.checked !== undefined);

  for (const item of items) {
    if (item.separator) {
      const sep = document.createElement('div');
      sep.className = 'menu-sep';
      menu.appendChild(sep);
      continue;
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `menu-item${item.checked ? ' active' : ''}`;
    const checkHtml = hasChecks
      ? `<span class="menu-check">${item.checked ? svgIcon('check', 13) : ''}</span>`
      : '';
    btn.innerHTML = `<span class="menu-item-left">${checkHtml}${item.label || ''}</span>${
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
  const statusClearance = 36;
  const left = Math.max(8, Math.min(x, window.innerWidth - rect.width - 10));
  let top = y;
  if (top + rect.height > window.innerHeight - statusClearance) {
    // Flip upward cleanly above anchor or cursor
    top = opts?.anchorRect
      ? Math.max(8, opts.anchorRect.top - rect.height - 4)
      : Math.max(8, y - rect.height - 4);
  }
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;

  activeMenu = menu;

  const dismissMouse = (e: MouseEvent) => {
    if (!menu.contains(e.target as Node)) {
      closeContextMenu();
    }
  };
  const dismissKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeContextMenu();
    }
  };
  const timer = window.setTimeout(() => {
    document.addEventListener('mousedown', dismissMouse);
    window.addEventListener('keydown', dismissKey, true);
  }, 0);

  activeCleanup = () => {
    window.clearTimeout(timer);
    document.removeEventListener('mousedown', dismissMouse);
    window.removeEventListener('keydown', dismissKey, true);
  };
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
      { label: t('table.addRowBefore'), action: actions.tableAddRowBefore },
      { label: t('table.addRowAfter'), action: actions.tableAddRowAfter },
      { label: t('table.deleteRow'), action: actions.tableDeleteRow },
      { label: t('table.addColBefore'), action: actions.tableAddColBefore },
      { label: t('table.addColAfter'), action: actions.tableAddColAfter },
      { label: t('table.deleteCol'), action: actions.tableDeleteCol },
      { label: t('table.deleteTable'), action: actions.tableDelete }
    );
  }

  return items;
}
