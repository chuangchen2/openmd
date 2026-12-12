import { t } from '../i18n';
import { bridge, isTauri, type ExportFormat } from '../bridge';
import { brandLogoSvg, svgIcon } from './icons';

let toastContainer: HTMLElement | null = null;

export function showToast(message: string, duration = 2400) {
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.className = 'toast-container';
    document.body.appendChild(toastContainer);
  }
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  toastContainer.appendChild(el);
  setTimeout(() => {
    el.classList.add('toast-out');
    setTimeout(() => el.remove(), 180);
  }, duration);
}

export function openModal(title: string, bodyEl: HTMLElement, footerButtons?: HTMLElement[], extraClass = ''): () => void {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';

  const card = document.createElement('div');
  card.className = `modal-card ${extraClass}`.trim();
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-label', title);

  const header = document.createElement('div');
  header.className = 'modal-header';
  const titleSpan = document.createElement('span');
  titleSpan.textContent = title;
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'icon-btn';
  closeBtn.setAttribute('aria-label', t('pref.close'));
  closeBtn.innerHTML = svgIcon('x', 15);

  const close = () => {
    document.removeEventListener('keydown', escHandler);
    backdrop.remove();
  };
  const escHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', escHandler);
  closeBtn.onclick = close;
  backdrop.addEventListener('mousedown', (e) => {
    if (e.target === backdrop) close();
  });

  header.append(titleSpan, closeBtn);
  card.appendChild(header);

  const bodyWrap = document.createElement('div');
  bodyWrap.className = 'modal-body';
  bodyWrap.appendChild(bodyEl);
  card.appendChild(bodyWrap);

  if (footerButtons && footerButtons.length > 0) {
    const footer = document.createElement('div');
    footer.className = 'modal-footer';
    footerButtons.forEach((b) => footer.appendChild(b));
    card.appendChild(footer);
  }

  backdrop.appendChild(card);
  document.body.appendChild(backdrop);
  return close;
}

/** Custom themed Confirm Dialog replacing native window.confirm() */
export function showConfirmDialog(opts: {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    let resolved = false;
    const finish = (val: boolean) => {
      if (resolved) return;
      resolved = true;
      close();
      resolve(val);
    };

    const body = document.createElement('div');
    body.style.fontSize = '13.5px';
    body.style.lineHeight = '1.65';
    body.style.color = 'var(--text-color)';
    body.textContent = opts.message;

    const cancelBtn = document.createElement('button');
    cancelBtn.className = 'secondary-btn';
    cancelBtn.textContent = opts.cancelText || t('common.cancel');
    cancelBtn.onclick = () => finish(false);

    const okBtn = document.createElement('button');
    okBtn.className = opts.danger ? 'danger-btn' : 'primary-btn';
    okBtn.textContent = opts.confirmText || t('common.confirm');
    okBtn.onclick = () => finish(true);

    const close = openModal(opts.title, body, [cancelBtn, okBtn], 'compact-modal');
    setTimeout(() => okBtn.focus(), 20);
  });
}

/** Custom themed Image Edit Dialog replacing native window.prompt() */
export function showEditImageDialog(
  initialSrc: string,
  initialAlt: string,
  onConfirm: (src: string, alt: string) => void
) {
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="form-field">
      <label>${t('dialog.imagePath')}</label>
      <input id="edit-img-src" type="text" placeholder="${t('dialog.imagePathPlaceholder')}" />
    </div>
    <div class="form-field">
      <label>${t('dialog.imageAlt')}</label>
      <input id="edit-img-alt" type="text" placeholder="${t('dialog.imageAltPlaceholder')}" />
    </div>
  `;
  const srcInput = body.querySelector('#edit-img-src') as HTMLInputElement;
  const altInput = body.querySelector('#edit-img-alt') as HTMLInputElement;
  srcInput.value = initialSrc;
  altInput.value = initialAlt;

  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'secondary-btn';
  cancelBtn.textContent = t('common.cancel');

  const okBtn = document.createElement('button');
  okBtn.className = 'primary-btn';
  okBtn.textContent = t('common.confirm');

  const close = openModal(t('fmt.image'), body, [cancelBtn, okBtn]);
  setTimeout(() => srcInput.focus(), 20);

  const submit = () => {
    const src = srcInput.value.trim();
    if (!src) return;
    close();
    onConfirm(src, altInput.value.trim());
  };
  srcInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  altInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  cancelBtn.onclick = close;
  okBtn.onclick = submit;
}

export function showInsertTableDialog(onConfirm: (rows: number, cols: number) => void) {
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="form-field">
      <label>${t('dialog.tableRows')}</label>
      <input id="tbl-rows" type="number" min="2" max="40" value="3" />
    </div>
    <div class="form-field">
      <label>${t('dialog.tableCols')}</label>
      <input id="tbl-cols" type="number" min="1" max="15" value="3" />
    </div>
  `;

  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'secondary-btn';
  cancelBtn.textContent = t('common.cancel');

  const okBtn = document.createElement('button');
  okBtn.className = 'primary-btn';
  okBtn.textContent = t('common.confirm');

  const close = openModal(t('para.table'), body, [cancelBtn, okBtn], 'compact-modal');
  cancelBtn.onclick = close;
  okBtn.onclick = () => {
    const rows = Math.max(2, parseInt((body.querySelector('#tbl-rows') as HTMLInputElement).value, 10) || 3);
    const cols = Math.max(1, parseInt((body.querySelector('#tbl-cols') as HTMLInputElement).value, 10) || 3);
    close();
    onConfirm(rows, cols);
  };
}

export function showInsertLinkDialog(
  initialText: string,
  onConfirm: (href: string, text: string) => void,
  initialHref = ''
) {
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="form-field">
      <label>${t('dialog.linkText')}</label>
      <input id="lnk-text" type="text" placeholder="${t('dialog.linkTextPlaceholder')}" />
    </div>
    <div class="form-field">
      <label>${t('dialog.linkUrl')}</label>
      <input id="lnk-href" type="text" placeholder="${t('dialog.linkUrlPlaceholder')}" />
    </div>
  `;
  (body.querySelector('#lnk-text') as HTMLInputElement).value = initialText;
  const hrefInput = body.querySelector('#lnk-href') as HTMLInputElement;
  hrefInput.value = initialHref;

  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'secondary-btn';
  cancelBtn.textContent = t('common.cancel');

  const okBtn = document.createElement('button');
  okBtn.className = 'primary-btn';
  okBtn.textContent = t('common.confirm');

  const close = openModal(t('fmt.link'), body, [cancelBtn, okBtn], 'compact-modal');
  setTimeout(() => {
    hrefInput.focus();
    hrefInput.select();
  }, 20);

  const submit = () => {
    const href = hrefInput.value.trim();
    const text = (body.querySelector('#lnk-text') as HTMLInputElement).value.trim();
    if (!href) return;
    close();
    onConfirm(href, text || href);
  };

  hrefInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submit();
  });
  cancelBtn.onclick = close;
  okBtn.onclick = submit;
}

export function showInsertImageDialog(
  docPath: string | null,
  onConfirm: (src: string, alt: string) => void
) {
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="form-field">
      <label>${t('dialog.imagePath')}</label>
      <div style="display:flex;gap:6px">
        <input id="img-src" type="text" placeholder="${t('dialog.imagePathPlaceholder')}" style="flex:1" />
        <button id="img-browse" class="secondary-btn" type="button">${t('dialog.imageBrowse')}</button>
      </div>
    </div>
    <div class="form-field">
      <label>${t('dialog.imageAlt')}</label>
      <input id="img-alt" type="text" placeholder="${t('dialog.imageAltPlaceholder')}" />
    </div>
  `;

  const srcInput = body.querySelector('#img-src') as HTMLInputElement;
  const altInput = body.querySelector('#img-alt') as HTMLInputElement;
  const browseBtn = body.querySelector('#img-browse') as HTMLButtonElement;

  browseBtn.onclick = async () => {
    if (isTauri()) {
      const picked = await bridge.openImageDialog();
      if (picked) {
        try {
          const imported = await bridge.importImageFile(docPath, picked);
          srcInput.value = imported.markdown_path;
          if (!altInput.value) {
            const name = picked.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '') || '';
            altInput.value = name;
          }
        } catch (err) {
          showToast(String(err));
        }
      }
    } else {
      const fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.accept = 'image/*';
      fileInput.onchange = () => {
        const f = fileInput.files?.[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => {
          srcInput.value = String(reader.result || '');
          if (!altInput.value) altInput.value = f.name.replace(/\.[^.]+$/, '');
        };
        reader.readAsDataURL(f);
      };
      fileInput.click();
    }
  };

  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'secondary-btn';
  cancelBtn.textContent = t('common.cancel');

  const okBtn = document.createElement('button');
  okBtn.className = 'primary-btn';
  okBtn.textContent = t('common.confirm');

  const close = openModal(t('fmt.image'), body, [cancelBtn, okBtn], 'compact-modal');
  setTimeout(() => srcInput.focus(), 20);
  cancelBtn.onclick = close;
  okBtn.onclick = () => {
    const src = srcInput.value.trim();
    if (!src) return;
    close();
    onConfirm(src, altInput.value.trim());
  };
}

function renderKeyCombo(keys: string[]): string {
  return keys.map((k) => `<kbd>${k}</kbd>`).join('<span class="kbd-plus">+</span>');
}

export function showShortcutsDialog() {
  const wrap = document.createElement('div');
  wrap.className = 'guide-modal-wrap';

  const tabBar = document.createElement('div');
  tabBar.className = 'guide-tabs';

  const tabSyntaxBtn = document.createElement('button');
  tabSyntaxBtn.type = 'button';
  tabSyntaxBtn.className = 'guide-tab-btn active';
  tabSyntaxBtn.innerHTML = `${svgIcon('bookOpen', 14)}<span>${t('guide.tab.syntax')}</span>`;

  const tabShortBtn = document.createElement('button');
  tabShortBtn.type = 'button';
  tabShortBtn.className = 'guide-tab-btn';
  tabShortBtn.innerHTML = `${svgIcon('keyboard', 14)}<span>${t('guide.tab.shortcuts')}</span>`;

  tabBar.append(tabSyntaxBtn, tabShortBtn);

  const panel = document.createElement('div');
  panel.className = 'guide-panel';

  const clean = (s: string) => s.replace(/\.{3}$|…$/, '');

  const renderSyntax = () => {
    const rows: Array<[string, string]> = [
      ['# H1  /  ## H2  /  ### H3', `${t('para.h1')} ~ ${t('para.h3')}`],
      ['**bold**   *italic*   ~~strike~~', `${t('fmt.bold')} / ${t('fmt.italic')} / ${t('fmt.strike')}`],
      ['==highlight==   <u>underline</u>', `${t('fmt.highlight')} / ${t('fmt.underline')}`],
      ['`inline code`   ^sup^   ~sub~', `${t('fmt.code')} / ${t('fmt.sup')} / ${t('fmt.sub')}`],
      ['[text](url)   ![alt](image.png)', `${clean(t('fmt.link'))} / ${clean(t('fmt.image'))}`],
      ['- [ ] Task   /   - [x] Done', t('para.taskList')],
      ['> [!TIP] / [!NOTE] / [!WARNING]', t('slash.callout')],
      ['```rust ... ```', t('para.codeFence')],
      ['$E=mc^2$   /   $$\\int f(x)dx$$', `${t('fmt.inlineMath')} / ${t('para.mathBlock')}`],
      ['```mermaid ... ```', t('para.mermaid')],
      ['[TOC]   /   --- (YAML)   /   [^1]:', `${t('para.toc')} / Front Matter / ${t('para.footnote')}`],
      ['/', t('slash.title')],
    ];
    panel.innerHTML = `
      <div class="guide-grid">
        ${rows
          .map(
            ([syn, desc]) =>
              `<div class="guide-syntax-row"><code class="guide-syntax-code">${syn
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')}</code><span class="guide-syntax-desc">${desc}</span></div>`
          )
          .join('')}
      </div>
    `;
  };

  const renderShortcuts = () => {
    const sections: Array<[string, Array<[string[], string]>]> = [
      [
        t('guide.cat.file'),
        [
          [['Ctrl', 'N'], t('file.new')],
          [['Ctrl', 'O'], clean(t('file.open'))],
          [['Ctrl', 'S'], t('file.save')],
          [['Ctrl', 'P'], clean(t('file.quickOpen'))],
          [['Ctrl', 'Shift', 'F'], clean(t('edit.searchFiles'))],
          [['Ctrl', ','], clean(t('file.preferences'))],
          [['F2'], t('sidebar.rename')],
        ],
      ],
      [
        t('guide.cat.edit'),
        [
          [['Ctrl', 'F'], clean(t('edit.find'))],
          [['Ctrl', 'H'], clean(t('edit.replace'))],
          [['Ctrl', 'B'], t('fmt.bold')],
          [['Ctrl', 'I'], t('fmt.italic')],
          [['Ctrl', 'U'], t('fmt.underline')],
          [['Ctrl', 'K'], clean(t('fmt.link'))],
          [['Ctrl', '\\'], t('fmt.clear')],
        ],
      ],
      [
        t('guide.cat.block'),
        [
          [['Ctrl', '1–6'], `${t('para.h1')}–${t('para.h6')}`],
          [['Ctrl', '0'], t('para.normal')],
          [['Ctrl', 'T'], clean(t('para.table'))],
          [['Ctrl', 'Shift', 'K'], t('para.codeFence')],
          [['Ctrl', 'Shift', 'M'], t('para.mathBlock')],
          [['/'], t('slash.title')],
        ],
      ],
      [
        t('guide.cat.view'),
        [
          [['Ctrl', '/'], t('view.sourceMode')],
          [['Ctrl', 'Shift', 'L'], t('view.sidebar')],
          [['F8'], t('view.focusMode')],
          [['F9'], t('view.typewriterMode')],
          [['Ctrl', 'Shift', '+ / −'], `${t('view.zoomIn')} / ${t('view.zoomOut')}`],
          [['Ctrl', 'Wheel'], `${t('view.zoomIn')} / ${t('view.zoomOut')}`],
        ],
      ],
    ];

    panel.innerHTML = sections
      .map(
        ([secTitle, items]) => `
        <div class="guide-section">
          <div class="guide-section-title">${secTitle}</div>
          <div class="guide-shortcuts-list">
            ${items
              .map(
                ([keys, desc]) =>
                  `<div class="guide-shortcut-row"><span>${desc}</span><span class="guide-kbd-group">${renderKeyCombo(keys)}</span></div>`
              )
              .join('')}
          </div>
        </div>`
      )
      .join('');
  };

  tabSyntaxBtn.onclick = () => {
    tabSyntaxBtn.classList.add('active');
    tabShortBtn.classList.remove('active');
    renderSyntax();
  };
  tabShortBtn.onclick = () => {
    tabShortBtn.classList.add('active');
    tabSyntaxBtn.classList.remove('active');
    renderShortcuts();
  };

  wrap.append(tabBar, panel);
  renderSyntax();
  openModal(t('help.guide'), wrap, undefined, 'guide-modal');
}

export function showAboutDialog() {
  const body = document.createElement('div');
  body.className = 'about-modal-body';
  body.innerHTML = `
    <div class="about-hero">
      <div class="about-logo-wrap">${brandLogoSvg(60)}</div>
      <div class="about-title">OpenMD</div>
      <div class="about-version-pill">v1.4.0</div>
      <div class="about-tagline">${t('about.tagline')}</div>
    </div>
    <p class="about-desc">${t('about.desc')}</p>
    <div class="about-meta-links">
      <a class="about-link-pill" href="https://github.com/chuangchen2/openmd" target="_blank" rel="noreferrer">${svgIcon('externalLink', 12)}<span>${t('about.github')}</span></a>
      <span class="about-meta-chip">Rust · Tauri v2 · ProseMirror · CodeMirror 6</span>
      <span class="about-meta-chip">${t('about.license')}</span>
    </div>
  `;
  openModal(t('help.about'), body, undefined, 'compact-modal about-modal');
}

export interface ExportSpec {
  format: ExportFormat;
  label: string;
  ext: string;
  filterName: string;
}

export const EXPORT_SPECS: ExportSpec[] = [
  { format: 'html', label: 'HTML (Styled)', ext: 'html', filterName: 'HTML Document' },
  { format: 'html_unstyled', label: 'HTML (Without Styles)', ext: 'html', filterName: 'HTML Document' },
  { format: 'docx', label: 'Word (.docx)', ext: 'docx', filterName: 'Microsoft Word' },
  { format: 'epub', label: 'EPUB 3 (.epub)', ext: 'epub', filterName: 'EPUB E-Book' },
  { format: 'latex', label: 'LaTeX (.tex)', ext: 'tex', filterName: 'LaTeX Document' },
  { format: 'rtf', label: 'RTF (.rtf)', ext: 'rtf', filterName: 'Rich Text Format' },
  { format: 'rst', label: 'reStructuredText (.rst)', ext: 'rst', filterName: 'reStructuredText' },
  { format: 'media_wiki', label: 'MediaWiki (.wiki)', ext: 'wiki', filterName: 'MediaWiki' },
  { format: 'plain_text', label: 'Plain Text (.txt)', ext: 'txt', filterName: 'Plain Text' },
  { format: 'ast_json', label: 'Markdown AST (.json)', ext: 'json', filterName: 'JSON AST' },
];
