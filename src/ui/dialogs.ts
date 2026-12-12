import { t } from '../i18n';
import { bridge, isTauri, type ExportFormat } from '../bridge';
import { svgIcon } from './icons';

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

  const header = document.createElement('div');
  header.className = 'modal-header';
  const titleSpan = document.createElement('span');
  titleSpan.textContent = title;
  const closeBtn = document.createElement('button');
  closeBtn.className = 'icon-btn';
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

export function showShortcutsDialog() {
  const body = document.createElement('div');
  body.style.fontSize = '13px';
  body.innerHTML = `
    <table class="shortcuts-table">
      <tbody>
        <tr><td><kbd>Ctrl + /</kbd></td><td>${t('view.sourceMode')}</td></tr>
        <tr><td><kbd>F8</kbd> / <kbd>F9</kbd></td><td>${t('view.focusMode')} / ${t('view.typewriterMode')}</td></tr>
        <tr><td><kbd>Ctrl + Shift + L</kbd></td><td>${t('view.sidebar')}</td></tr>
        <tr><td><kbd>Ctrl + P</kbd></td><td>${t('file.quickOpen')}</td></tr>
        <tr><td><kbd>Ctrl + Shift + F</kbd></td><td>${t('edit.searchFiles')}</td></tr>
        <tr><td><kbd>Ctrl + F</kbd> / <kbd>Ctrl + H</kbd></td><td>${t('edit.find')} / ${t('edit.replace')}</td></tr>
        <tr><td><kbd>Ctrl + 1..6</kbd> / <kbd>Ctrl + 0</kbd></td><td>${t('para.h1')}–H6 / ${t('para.normal')}</td></tr>
        <tr><td><kbd>Ctrl + B / I / U / K</kbd></td><td>${t('fmt.bold')} / ${t('fmt.italic')} / ${t('fmt.underline')} / ${t('fmt.link')}</td></tr>
        <tr><td><kbd>Ctrl + T</kbd> / <kbd>Ctrl + Shift + K / M</kbd></td><td>${t('para.table')} / ${t('para.codeFence')} / ${t('para.mathBlock')}</td></tr>
        <tr><td><kbd>Ctrl + Wheel</kbd></td><td>${t('view.zoomIn')} / ${t('view.zoomOut')}</td></tr>
        <tr><td><kbd>/</kbd></td><td>${t('slash.title')}</td></tr>
        <tr><td><kbd>F2</kbd></td><td>${t('sidebar.rename')}</td></tr>
      </tbody>
    </table>
  `;
  const okBtn = document.createElement('button');
  okBtn.className = 'primary-btn';
  okBtn.textContent = t('pref.close');
  const close = openModal(t('help.guide'), body, [okBtn]);
  okBtn.onclick = close;
}

export function showAboutDialog() {
  const body = document.createElement('div');
  body.style.lineHeight = '1.7';
  body.innerHTML = `
    <div style="text-align:center;padding:12px 0 16px">
      <div style="display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;border-radius:12px;background:linear-gradient(145deg,#1d4ed8,#0f172a);color:#fff;font-size:22px;font-weight:800;margin-bottom:10px;box-shadow:0 6px 18px rgba(15,23,42,0.18)">O</div>
      <div style="font-size:26px;font-weight:700;letter-spacing:-0.02em;color:var(--heading-color)">OpenMD</div>
      <div style="font-size:12.5px;color:var(--muted-color);margin-top:2px">v1.3.0 — Rust + Tauri v2 + ProseMirror + CodeMirror 6</div>
    </div>
    <p style="font-size:13.5px;margin:0 0 10px;color:var(--text-color)">
      A fast, refined, Typora-compatible Markdown editor crafted in Rust with seamless live preview,
      Source Code Mode, KaTeX math, Mermaid diagrams, multi-encoding support, Auto Pair,
      and pure-Rust multi-format export (HTML, PDF, DOCX, EPUB, LaTeX, RTF, RST, MediaWiki, Plain Text, AST JSON).
    </p>
  `;
  const okBtn = document.createElement('button');
  okBtn.className = 'primary-btn';
  okBtn.textContent = t('pref.close');
  const close = openModal(t('help.about'), body, [okBtn], 'compact-modal');
  okBtn.onclick = close;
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
