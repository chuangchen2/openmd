import { t } from '../i18n';
import { bridge, isTauri, type ExportFormat } from '../bridge';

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
  setTimeout(() => el.remove(), duration);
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
  closeBtn.textContent = '✕';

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

  const close = openModal(t('para.table'), body, [cancelBtn, okBtn]);
  cancelBtn.onclick = close;
  okBtn.onclick = () => {
    const rows = Math.max(2, parseInt((body.querySelector('#tbl-rows') as HTMLInputElement).value, 10) || 3);
    const cols = Math.max(1, parseInt((body.querySelector('#tbl-cols') as HTMLInputElement).value, 10) || 3);
    close();
    onConfirm(rows, cols);
  };
}

export function showInsertLinkDialog(initialText: string, onConfirm: (href: string, text: string) => void) {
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

  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'secondary-btn';
  cancelBtn.textContent = t('common.cancel');

  const okBtn = document.createElement('button');
  okBtn.className = 'primary-btn';
  okBtn.textContent = t('common.confirm');

  const close = openModal(t('fmt.link'), body, [cancelBtn, okBtn]);
  const hrefInput = body.querySelector('#lnk-href') as HTMLInputElement;
  setTimeout(() => hrefInput.focus(), 20);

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

  const close = openModal(t('fmt.image'), body, [cancelBtn, okBtn]);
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
    <table style="width:100%;border-collapse:collapse">
      <tbody>
        <tr><td style="padding:5px"><strong>Ctrl + /</strong></td><td style="padding:5px">Toggle Source Code Mode (WYSIWYG ↔ Raw Markdown)</td></tr>
        <tr><td style="padding:5px"><strong>F8</strong></td><td style="padding:5px">Toggle Focus Mode (dim surrounding paragraphs)</td></tr>
        <tr><td style="padding:5px"><strong>F9</strong></td><td style="padding:5px">Toggle Typewriter Mode (keep cursor centered)</td></tr>
        <tr><td style="padding:5px"><strong>Ctrl + Shift + L</strong></td><td style="padding:5px">Toggle Sidebar (Outline / Files / Articles / Search)</td></tr>
        <tr><td style="padding:5px"><strong>Ctrl + P</strong></td><td style="padding:5px">Quick Open file in workspace</td></tr>
        <tr><td style="padding:5px"><strong>Ctrl + Shift + F</strong></td><td style="padding:5px">Global Full-Text Search across workspace</td></tr>
        <tr><td style="padding:5px"><strong>Ctrl + F / Ctrl + H</strong></td><td style="padding:5px">Find / Find & Replace in current document</td></tr>
        <tr><td style="padding:5px"><strong>Ctrl + 1..6 / Ctrl + 0</strong></td><td style="padding:5px">Heading 1–6 / Normal Paragraph</td></tr>
        <tr><td style="padding:5px"><strong>Ctrl + B / I / U / K</strong></td><td style="padding:5px">Bold / Italic / Underline / Hyperlink</td></tr>
        <tr><td style="padding:5px"><strong>Alt + Shift + 5</strong></td><td style="padding:5px">Strikethrough</td></tr>
        <tr><td style="padding:5px"><strong>Ctrl + Shift + \`</strong></td><td style="padding:5px">Inline Code</td></tr>
        <tr><td style="padding:5px"><strong>Ctrl + Shift + K / M</strong></td><td style="padding:5px">Insert Code Fence / Math Block (LaTeX)</td></tr>
        <tr><td style="padding:5px"><strong>Ctrl + T</strong></td><td style="padding:5px">Insert Table</td></tr>
        <tr><td style="padding:5px"><strong>Ctrl + ,</strong></td><td style="padding:5px">Open Preferences</td></tr>
        <tr><td style="padding:5px"><strong>Live Input Rules</strong></td><td style="padding:5px"><code># </code>, <code>**b**</code>, <code>*i*</code>, <code>==mark==</code>, <code>$math$</code>, <code>$$ </code>, <code>\`\`\`lang </code>, <code>- [ ] </code>, <code>:emoji</code></td></tr>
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
    <div style="text-align:center;padding:10px 0 14px">
      <div style="font-size:34px;font-weight:800;letter-spacing:-0.02em;color:var(--accent-color)">OpenMD</div>
      <div style="font-size:13px;color:var(--muted-color)">v1.1.0 — Rust + Tauri v2 + ProseMirror + CodeMirror 6</div>
    </div>
    <p style="font-size:13.5px;margin:0 0 10px">
      A high-performance Rust Markdown editor (Typora-compatible) featuring seamless live-preview WYSIWYG editing,
      Source Code Mode, Focus & Typewriter modes, KaTeX math, Mermaid diagrams, interactive tables,
      CJK-aware statistics, live file watching, custom CSS themes, and pure-Rust multi-format export
      (HTML, PDF, DOCX, EPUB, LaTeX, RTF, RST, MediaWiki, Plain Text, AST JSON).
    </p>
  `;
  const okBtn = document.createElement('button');
  okBtn.className = 'primary-btn';
  okBtn.textContent = t('pref.close');
  const close = openModal(t('help.about'), body, [okBtn]);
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
