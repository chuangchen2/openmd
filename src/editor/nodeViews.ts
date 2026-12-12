import type { Node as PMNode } from 'prosemirror-model';
import type { EditorView, NodeView } from 'prosemirror-view';
import katex from 'katex';
import hljs from 'highlight.js';
import mermaid from 'mermaid';
import { bridge, type HeadingItem } from '../bridge';
import { t } from '../i18n';
import { svgIcon, type IconName } from '../ui/icons';
import { showContextMenu } from '../ui/contextMenu';
import { showEditImageDialog } from '../ui/dialogs';

let mermaidCounter = 0;

function readCssVar(name: string, fallback: string): string {
  const val = getComputedStyle(document.body).getPropertyValue(name).trim();
  return val || fallback;
}

function ensureMermaid(isDark: boolean) {
  const bg = readCssVar('--bg-color', isDark ? '#232730' : '#ffffff');
  const cardBg = readCssVar('--code-bg', isDark ? '#1b1f27' : '#f6f8fa');
  const text = readCssVar('--text-color', isDark ? '#d6dce6' : '#24292f');
  const accent = readCssVar('--accent-color', isDark ? '#61afef' : '#0969da');
  const muted = readCssVar('--muted-color', isDark ? '#848e9f' : '#6b7280');
  const border = isDark ? 'rgba(214,220,230,0.22)' : 'rgba(36,41,47,0.2)';

  mermaid.initialize({
    startOnLoad: false,
    theme: 'base',
    themeVariables: {
      darkMode: isDark,
      background: bg,
      primaryColor: cardBg,
      primaryTextColor: text,
      primaryBorderColor: accent,
      secondaryColor: cardBg,
      secondaryTextColor: text,
      secondaryBorderColor: border,
      tertiaryColor: bg,
      tertiaryTextColor: text,
      lineColor: muted,
      textColor: text,
      mainBkg: cardBg,
      nodeBorder: border,
      clusterBkg: cardBg,
      clusterBorder: border,
      edgeLabelBackground: bg,
      fontFamily: readCssVar('--font-ui', 'Inter, system-ui, sans-serif'),
      fontSize: '13.5px',
    },
    securityLevel: 'loose',
  });
}

function ensureCodeLangDatalist() {
  if (document.getElementById('openmd-code-langs')) return;
  const dl = document.createElement('datalist');
  dl.id = 'openmd-code-langs';
  const langs = [
    'rust', 'typescript', 'javascript', 'python', 'go', 'c', 'cpp', 'csharp', 'java', 'kotlin',
    'swift', 'bash', 'powershell', 'sql', 'json', 'yaml', 'toml', 'xml', 'html', 'css', 'scss',
    'markdown', 'dockerfile', 'graphql', 'lua', 'ruby', 'php', 'r', 'matlab', 'mermaid', 'math',
  ];
  langs.forEach((l) => {
    const opt = document.createElement('option');
    opt.value = l;
    dl.appendChild(opt);
  });
  document.body.appendChild(dl);
}

export interface NodeViewContext {
  getDocPath: () => string | null;
  getShowLineNumbers: () => boolean;
  getAutoPairBrackets: () => boolean;
  getOutline: () => HeadingItem[];
  scrollToHeading: (index: number) => void;
  isDarkTheme: () => boolean;
}

// ============================================================================
// 1. Code Fence NodeView (Typora-style: Hover Copy + Bottom-Right Language Pill)
// ============================================================================
export class CodeFenceNodeView implements NodeView {
  dom: HTMLElement;
  private node: PMNode;
  private view: EditorView;
  private getPos: () => number | undefined;
  private ctx: NodeViewContext;
  private textarea: HTMLTextAreaElement;
  private pre: HTMLPreElement;
  private codeEl: HTMLElement;
  private lineNumsEl: HTMLElement;
  private langInput: HTMLInputElement;

  constructor(node: PMNode, view: EditorView, getPos: () => number | undefined, ctx: NodeViewContext) {
    this.node = node;
    this.view = view;
    this.getPos = getPos;
    this.ctx = ctx;
    ensureCodeLangDatalist();

    this.dom = document.createElement('div');
    this.dom.className = 'code-fence-widget';
    this.dom.contentEditable = 'false';

    // Hover Copy Button (top-right)
    const copyBtn = document.createElement('button');
    copyBtn.className = 'code-fence-copy-btn';
    copyBtn.innerHTML = svgIcon('copy', 13);
    copyBtn.title = t('code.copy');
    copyBtn.onclick = () => {
      navigator.clipboard?.writeText(this.textarea.value);
      copyBtn.innerHTML = svgIcon('check', 13);
      copyBtn.classList.add('copied');
      setTimeout(() => {
        copyBtn.innerHTML = svgIcon('copy', 13);
        copyBtn.classList.remove('copied');
      }, 1400);
    };

    const body = document.createElement('div');
    body.className = 'code-fence-body';

    this.lineNumsEl = document.createElement('div');
    this.lineNumsEl.className = 'code-line-numbers';

    const editorWrap = document.createElement('div');
    editorWrap.className = 'code-fence-editor-wrap';

    this.pre = document.createElement('pre');
    this.pre.className = 'code-fence-pre';
    this.codeEl = document.createElement('code');
    this.codeEl.className = 'hljs';
    this.pre.appendChild(this.codeEl);

    this.textarea = document.createElement('textarea');
    this.textarea.className = 'code-fence-textarea';
    this.textarea.spellcheck = false;
    this.textarea.value = node.textContent;

    // Sync horizontal scroll between textarea and highlighted pre
    this.textarea.addEventListener('scroll', () => {
      this.pre.scrollLeft = this.textarea.scrollLeft;
    });

    this.textarea.addEventListener('input', () => {
      this.syncToDoc();
      this.renderHighlight();
    });

    this.textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const start = this.textarea.selectionStart;
        const end = this.textarea.selectionEnd;
        const val = this.textarea.value;
        this.textarea.value = val.slice(0, start) + '  ' + val.slice(end);
        this.textarea.selectionStart = this.textarea.selectionEnd = start + 2;
        this.syncToDoc();
        this.renderHighlight();
        return;
      }

      // Code editor Auto-Pair inside fenced code blocks
      if (this.ctx.getAutoPairBrackets() && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const codePairs: Record<string, string> = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'", '`': '`' };
        const closers = new Set(Object.values(codePairs));
        const start = this.textarea.selectionStart;
        const end = this.textarea.selectionEnd;
        const val = this.textarea.value;

        if (e.key === 'Backspace' && start === end && start > 0 && codePairs[val[start - 1]] === val[start]) {
          e.preventDefault();
          this.textarea.value = val.slice(0, start - 1) + val.slice(start + 1);
          this.textarea.selectionStart = this.textarea.selectionEnd = start - 1;
          this.syncToDoc();
          this.renderHighlight();
          return;
        }

        if (start === end && closers.has(e.key) && val[start] === e.key) {
          e.preventDefault();
          this.textarea.selectionStart = this.textarea.selectionEnd = start + 1;
          return;
        }

        if (codePairs[e.key]) {
          const close = codePairs[e.key];
          if (start !== end) {
            e.preventDefault();
            const sel = val.slice(start, end);
            this.textarea.value = val.slice(0, start) + e.key + sel + close + val.slice(end);
            this.textarea.selectionStart = start + 1;
            this.textarea.selectionEnd = end + 1;
            this.syncToDoc();
            this.renderHighlight();
            return;
          }
          const prevChar = start > 0 ? val[start - 1] : '';
          if (!((e.key === "'" || e.key === '"') && /[A-Za-z0-9\\]/.test(prevChar))) {
            e.preventDefault();
            this.textarea.value = val.slice(0, start) + e.key + close + val.slice(end);
            this.textarea.selectionStart = this.textarea.selectionEnd = start + 1;
            this.syncToDoc();
            this.renderHighlight();
            return;
          }
        }
      }

      if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        const pos = this.getPos();
        if (pos !== undefined) {
          const after = pos + this.node.nodeSize;
          const tr = this.view.state.tr;
          if (after >= this.view.state.doc.content.size) {
            tr.insert(after, this.view.state.schema.nodes.paragraph.create());
          }
          this.view.dispatch(tr);
          this.view.focus();
        }
      }
    });

    // Bottom-right discreet Typora language selector pill
    const footer = document.createElement('div');
    footer.className = 'code-fence-footer';

    this.langInput = document.createElement('input');
    this.langInput.className = 'code-fence-lang-pill';
    this.langInput.setAttribute('list', 'openmd-code-langs');
    this.langInput.placeholder = t('code.langPlaceholder');
    this.langInput.value = node.attrs.lang || '';
    this.langInput.addEventListener('change', () => {
      const pos = this.getPos();
      if (pos === undefined) return;
      const newLang = this.langInput.value.trim();
      if (newLang.toLowerCase() === 'mermaid') {
        const mermaidNode = this.view.state.schema.nodes.mermaid_block.create({
          code: this.textarea.value,
        });
        this.view.dispatch(this.view.state.tr.replaceWith(pos, pos + this.node.nodeSize, mermaidNode));
        return;
      }
      this.view.dispatch(
        this.view.state.tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, lang: newLang })
      );
    });

    footer.appendChild(this.langInput);

    editorWrap.append(this.pre, this.textarea);
    body.append(this.lineNumsEl, editorWrap);
    this.dom.append(copyBtn, body, footer);
    this.renderHighlight();
  }

  private syncToDoc() {
    const pos = this.getPos();
    if (pos === undefined) return;
    const text = this.textarea.value;
    if (text === this.node.textContent) return;
    const tr = this.view.state.tr;
    const start = pos + 1;
    const end = pos + this.node.nodeSize - 1;
    if (text.length > 0) {
      tr.replaceWith(start, end, this.view.state.schema.text(text));
    } else {
      tr.delete(start, end);
    }
    this.view.dispatch(tr);
  }

  private renderHighlight() {
    const code = this.textarea.value;
    const lang = (this.node.attrs.lang || '').trim();
    const lines = code.length === 0 ? [''] : code.split('\n');

    this.lineNumsEl.style.display = this.ctx.getShowLineNumbers() ? 'block' : 'none';
    this.lineNumsEl.textContent = lines.map((_, i) => String(i + 1)).join('\n') + '\n';

    try {
      if (lang && hljs.getLanguage(lang)) {
        this.codeEl.innerHTML = hljs.highlight(code, { language: lang, ignoreIllegals: true }).value + '\n';
      } else if (code.trim()) {
        this.codeEl.innerHTML = hljs.highlightAuto(code).value + '\n';
      } else {
        this.codeEl.textContent = ' \n';
      }
    } catch {
      this.codeEl.textContent = code + '\n';
    }
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    if (this.langInput.value !== (node.attrs.lang || '')) {
      this.langInput.value = node.attrs.lang || '';
    }
    if (this.textarea.value !== node.textContent) {
      this.textarea.value = node.textContent;
    }
    this.renderHighlight();
    return true;
  }

  stopEvent(): boolean {
    return true;
  }

  ignoreMutation(): boolean {
    return true;
  }
}

// ============================================================================
// 2. Math Block NodeView (Live KaTeX Preview + Click-to-Edit LaTeX)
// ============================================================================
export class MathBlockNodeView implements NodeView {
  dom: HTMLElement;
  private node: PMNode;
  private view: EditorView;
  private getPos: () => number | undefined;
  private preview: HTMLElement;
  private textarea: HTMLTextAreaElement;

  constructor(node: PMNode, view: EditorView, getPos: () => number | undefined) {
    this.node = node;
    this.view = view;
    this.getPos = getPos;

    this.dom = document.createElement('div');
    this.dom.className = 'math-block-widget';
    this.dom.contentEditable = 'false';

    this.preview = document.createElement('div');
    this.preview.className = 'math-block-preview';

    const editor = document.createElement('div');
    editor.className = 'math-block-editor';

    const label = document.createElement('div');
    label.className = 'math-editor-label';
    label.innerHTML = '<span>$$ LaTeX</span><span>Ctrl+Enter / Esc</span>';

    this.textarea = document.createElement('textarea');
    this.textarea.className = 'math-block-textarea';
    this.textarea.placeholder = '\\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}';
    this.textarea.value = node.attrs.latex || '';

    this.preview.addEventListener('click', () => {
      this.dom.classList.add('editing');
      this.textarea.focus();
    });

    this.textarea.addEventListener('input', () => {
      this.renderLatex(this.textarea.value);
      const pos = this.getPos();
      if (pos !== undefined) {
        this.view.dispatch(
          this.view.state.tr.setNodeMarkup(pos, undefined, { latex: this.textarea.value })
        );
      }
    });

    this.textarea.addEventListener('blur', () => {
      this.dom.classList.remove('editing');
    });

    this.textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        this.dom.classList.remove('editing');
        this.view.focus();
      }
    });

    editor.append(label, this.textarea);
    this.dom.append(this.preview, editor);

    if (!node.attrs.latex) {
      this.dom.classList.add('editing');
    }
    this.renderLatex(node.attrs.latex || '');
  }

  private renderLatex(tex: string) {
    if (!tex.trim()) {
      this.preview.innerHTML = '<span style="color:var(--muted-color);font-style:italic">$$ LaTeX $$</span>';
      return;
    }
    try {
      this.preview.innerHTML = katex.renderToString(tex, {
        displayMode: true,
        throwOnError: false,
      });
    } catch (err) {
      this.preview.textContent = String(err);
    }
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    if (this.textarea.value !== (node.attrs.latex || '')) {
      this.textarea.value = node.attrs.latex || '';
    }
    this.renderLatex(node.attrs.latex || '');
    return true;
  }

  stopEvent(): boolean {
    return true;
  }

  ignoreMutation(): boolean {
    return true;
  }
}

// ============================================================================
// 3. Inline Math NodeView
// ============================================================================
export class MathInlineNodeView implements NodeView {
  dom: HTMLElement;
  private node: PMNode;
  private view: EditorView;
  private getPos: () => number | undefined;
  private rendered: HTMLSpanElement;
  private input: HTMLInputElement;

  constructor(node: PMNode, view: EditorView, getPos: () => number | undefined) {
    this.node = node;
    this.view = view;
    this.getPos = getPos;

    this.dom = document.createElement('span');
    this.dom.className = 'math-inline-widget';
    this.dom.contentEditable = 'false';

    this.rendered = document.createElement('span');
    this.input = document.createElement('input');
    this.input.className = 'math-inline-input';
    this.input.style.display = 'none';
    this.input.value = node.attrs.latex || '';

    this.rendered.addEventListener('click', () => {
      this.rendered.style.display = 'none';
      this.input.style.display = 'inline-block';
      this.input.focus();
      this.input.select();
    });

    const finish = () => {
      this.input.style.display = 'none';
      this.rendered.style.display = 'inline';
      const pos = this.getPos();
      if (pos !== undefined && this.input.value !== this.node.attrs.latex) {
        this.view.dispatch(
          this.view.state.tr.setNodeMarkup(pos, undefined, { latex: this.input.value })
        );
      }
      this.renderLatex(this.input.value);
    };

    this.input.addEventListener('blur', finish);
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        finish();
        this.view.focus();
      }
    });

    this.dom.append(this.rendered, this.input);
    this.renderLatex(node.attrs.latex || '');
  }

  private renderLatex(tex: string) {
    if (!tex.trim()) {
      this.rendered.textContent = '$…$';
      return;
    }
    try {
      this.rendered.innerHTML = katex.renderToString(tex, {
        displayMode: false,
        throwOnError: false,
      });
    } catch {
      this.rendered.textContent = `$${tex}$`;
    }
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.input.value = node.attrs.latex || '';
    this.renderLatex(node.attrs.latex || '');
    return true;
  }

  stopEvent(): boolean {
    return true;
  }

  ignoreMutation(): boolean {
    return true;
  }
}

// ============================================================================
// 4. Mermaid Diagram NodeView (Clean Hover Edit + Live Theme Re-render!)
// ============================================================================
export class MermaidNodeView implements NodeView {
  dom: HTMLElement;
  private node: PMNode;
  private view: EditorView;
  private getPos: () => number | undefined;
  private ctx: NodeViewContext;
  private preview: HTMLElement;
  private textarea: HTMLTextAreaElement;
  private onDestroyCb?: () => void;

  constructor(
    node: PMNode,
    view: EditorView,
    getPos: () => number | undefined,
    ctx: NodeViewContext,
    onDestroy?: () => void
  ) {
    this.node = node;
    this.view = view;
    this.getPos = getPos;
    this.ctx = ctx;
    this.onDestroyCb = onDestroy;

    this.dom = document.createElement('div');
    this.dom.className = 'mermaid-widget';
    this.dom.contentEditable = 'false';

    const topBar = document.createElement('div');
    topBar.className = 'mermaid-topbar';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'mermaid-edit-btn';
    const syncBtnLabel = () => {
      const isEditing = this.dom.classList.contains('editing');
      editBtn.innerHTML = `${svgIcon(isEditing ? 'check' : 'code2', 12)}<span>${isEditing ? t('mermaid.done') : t('mermaid.edit')}</span>`;
    };
    syncBtnLabel();
    editBtn.onclick = () => {
      this.dom.classList.toggle('editing');
      syncBtnLabel();
      if (this.dom.classList.contains('editing')) {
        this.textarea.focus();
      }
    };
    topBar.appendChild(editBtn);

    this.preview = document.createElement('div');
    this.preview.className = 'mermaid-preview';
    this.preview.addEventListener('dblclick', () => {
      this.dom.classList.toggle('editing');
      syncBtnLabel();
    });

    const editor = document.createElement('div');
    editor.className = 'mermaid-editor';
    this.textarea = document.createElement('textarea');
    this.textarea.className = 'mermaid-textarea';
    this.textarea.value = node.attrs.code || '';

    let timer: number | undefined;
    this.textarea.addEventListener('input', () => {
      const code = this.textarea.value;
      const pos = this.getPos();
      if (pos !== undefined) {
        this.view.dispatch(this.view.state.tr.setNodeMarkup(pos, undefined, { code }));
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => this.renderDiagram(code), 260);
    });

    editor.appendChild(this.textarea);
    this.dom.append(topBar, this.preview, editor);

    this.renderDiagram(node.attrs.code || '');
  }

  public rerenderForTheme() {
    this.renderDiagram(this.textarea.value || this.node.attrs.code || '');
  }

  private async renderDiagram(code: string) {
    if (!code.trim()) {
      this.preview.innerHTML = '<span style="color:var(--muted-color);font-size:13px">Mermaid Diagram</span>';
      return;
    }
    try {
      ensureMermaid(this.ctx.isDarkTheme());
      const id = `openmd-mermaid-${++mermaidCounter}`;
      const { svg } = await mermaid.render(id, code);
      this.preview.innerHTML = svg;
    } catch (err) {
      this.preview.innerHTML = `<pre style="color:#dc2626;font-size:12px;margin:0">Mermaid syntax error:\n${String(err)}</pre>`;
    }
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    if (this.textarea.value !== (node.attrs.code || '')) {
      this.textarea.value = node.attrs.code || '';
      this.renderDiagram(node.attrs.code || '');
    }
    return true;
  }

  destroy() {
    this.onDestroyCb?.();
  }

  stopEvent(): boolean {
    return true;
  }

  ignoreMutation(): boolean {
    return true;
  }
}

// ============================================================================
// 5. Image NodeView (Custom Modal Edit — Zero window.prompt!)
// ============================================================================
export class ImageNodeView implements NodeView {
  dom: HTMLElement;
  private node: PMNode;
  private view: EditorView;
  private getPos: () => number | undefined;
  private ctx: NodeViewContext;
  private img: HTMLImageElement;
  private caption: HTMLElement;

  constructor(node: PMNode, view: EditorView, getPos: () => number | undefined, ctx: NodeViewContext) {
    this.node = node;
    this.view = view;
    this.getPos = getPos;
    this.ctx = ctx;

    this.dom = document.createElement('span');
    this.dom.className = 'md-image-widget';
    this.dom.contentEditable = 'false';

    this.img = document.createElement('img');
    this.img.alt = node.attrs.alt || '';
    if (node.attrs.title) this.img.title = node.attrs.title;
    if (node.attrs.width) this.img.style.width = `${node.attrs.width}%`;

    const bar = document.createElement('div');
    bar.className = 'md-image-bar';

    const makeZoom = (label: string, w: string | null) => {
      const b = document.createElement('button');
      b.className = 'table-tb-btn';
      b.textContent = label;
      b.onclick = () => this.setWidth(w);
      return b;
    };

    const editBtn = document.createElement('button');
    editBtn.className = 'table-tb-btn';
    editBtn.innerHTML = svgIcon('pencil', 13);
    editBtn.title = t('fmt.image');
    editBtn.onclick = () => {
      showEditImageDialog(this.node.attrs.src || '', this.node.attrs.alt || '', (nextSrc, nextAlt) => {
        const pos = this.getPos();
        if (pos !== undefined) {
          this.view.dispatch(
            this.view.state.tr.setNodeMarkup(pos, undefined, {
              ...this.node.attrs,
              src: nextSrc,
              alt: nextAlt,
            })
          );
        }
      });
    };

    bar.append(makeZoom('50%', '50'), makeZoom('75%', '75'), makeZoom('100%', null), editBtn);

    this.caption = document.createElement('div');
    this.caption.className = 'md-image-caption';
    this.caption.textContent = node.attrs.alt || '';
    this.caption.style.display = node.attrs.alt ? 'block' : 'none';

    this.dom.append(this.img, bar, this.caption);
    this.resolveSrc(node.attrs.src || '');
  }

  private setWidth(w: string | null) {
    const pos = this.getPos();
    if (pos === undefined) return;
    this.view.dispatch(
      this.view.state.tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, width: w })
    );
  }

  private async resolveSrc(src: string) {
    if (!src) return;
    if (src.startsWith('http://') || src.startsWith('https://') || src.startsWith('data:')) {
      this.img.src = src;
      return;
    }
    try {
      const dataUrl = await bridge.readLocalImageDataUrl(this.ctx.getDocPath(), src);
      this.img.src = dataUrl || src;
    } catch {
      this.img.src = src;
    }
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.img.alt = node.attrs.alt || '';
    this.img.style.width = node.attrs.width ? `${node.attrs.width}%` : '';
    this.caption.textContent = node.attrs.alt || '';
    this.caption.style.display = node.attrs.alt ? 'block' : 'none';
    this.resolveSrc(node.attrs.src || '');
    return true;
  }

  stopEvent(): boolean {
    return true;
  }

  ignoreMutation(): boolean {
    return true;
  }
}

// ============================================================================
// 6. Task List Item NodeView (Custom Crisp Vector Rounded Checkbox)
// ============================================================================
export class TaskItemNodeView implements NodeView {
  dom: HTMLElement;
  contentDOM: HTMLElement;
  private node: PMNode;
  private view: EditorView;
  private getPos: () => number | undefined;
  private checkbox: HTMLButtonElement;

  constructor(node: PMNode, view: EditorView, getPos: () => number | undefined) {
    this.node = node;
    this.view = view;
    this.getPos = getPos;

    this.dom = document.createElement('li');
    this.dom.className = `task-item${node.attrs.checked ? ' checked' : ''}`;

    this.checkbox = document.createElement('button');
    this.checkbox.type = 'button';
    this.checkbox.className = 'task-checkbox';
    this.checkbox.setAttribute('role', 'checkbox');
    this.checkbox.contentEditable = 'false';
    this.syncChecked(Boolean(node.attrs.checked));
    this.checkbox.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const next = !this.node.attrs.checked;
      const pos = this.getPos();
      if (pos !== undefined) {
        this.view.dispatch(this.view.state.tr.setNodeMarkup(pos, undefined, { checked: next }));
      }
    });

    this.contentDOM = document.createElement('div');
    this.contentDOM.className = 'task-item-content';

    this.dom.append(this.checkbox, this.contentDOM);
  }

  private syncChecked(checked: boolean) {
    this.checkbox.setAttribute('aria-checked', checked ? 'true' : 'false');
    this.checkbox.classList.toggle('checked', checked);
    this.checkbox.innerHTML = checked ? svgIcon('check', 11) : '';
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.syncChecked(Boolean(node.attrs.checked));
    this.dom.className = `task-item${node.attrs.checked ? ' checked' : ''}`;
    return true;
  }
}

// ============================================================================
// 7. Callout Block NodeView (Semantic-Colored Compact Popover + Chevron)
// ============================================================================
const CALLOUT_META: Record<string, { icon: IconName; label: string; color: string }> = {
  note: { icon: 'info', label: 'Note', color: '#2563eb' },
  tip: { icon: 'lightbulb', label: 'Tip', color: '#16a34a' },
  important: { icon: 'alertCircle', label: 'Important', color: '#9333ea' },
  warning: { icon: 'alertTriangle', label: 'Warning', color: '#d97706' },
  caution: { icon: 'flame', label: 'Caution', color: '#dc2626' },
};

export class CalloutNodeView implements NodeView {
  dom: HTMLElement;
  contentDOM: HTMLElement;
  private node: PMNode;
  private headerBtn: HTMLButtonElement;

  constructor(node: PMNode, view: EditorView, getPos: () => number | undefined) {
    this.node = node;
    this.dom = document.createElement('div');
    this.dom.className = `callout-block callout-${node.attrs.kind || 'note'}`;

    const header = document.createElement('div');
    header.className = 'callout-header';
    header.contentEditable = 'false';

    this.headerBtn = document.createElement('button');
    this.headerBtn.type = 'button';
    this.headerBtn.className = 'callout-title-btn';
    this.renderHeader(node.attrs.kind || 'note');

    this.headerBtn.onclick = (e) => {
      e.stopPropagation();
      const rect = this.headerBtn.getBoundingClientRect();
      const activeKind = this.node.attrs.kind || 'note';
      showContextMenu(
        rect.left,
        rect.bottom + 4,
        Object.entries(CALLOUT_META).map(([kind, meta]) => ({
          label: `<span style="color:${meta.color};display:inline-flex;align-items:center">${svgIcon(meta.icon, 14)}</span><span>${meta.label}</span>`,
          checked: kind === activeKind,
          action: () => {
            const pos = getPos();
            if (pos !== undefined) {
              view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { kind }));
            }
          },
        })),
        { compact: true, anchorRect: rect }
      );
    };

    header.appendChild(this.headerBtn);
    this.contentDOM = document.createElement('div');
    this.contentDOM.className = 'callout-body';
    this.dom.append(header, this.contentDOM);
  }

  private renderHeader(kind: string) {
    const meta = CALLOUT_META[kind] || CALLOUT_META.note;
    this.headerBtn.innerHTML = `${svgIcon(meta.icon, 15)}<span>${meta.label}</span><span class="callout-caret">${svgIcon('chevronDown', 12)}</span>`;
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    const kind = node.attrs.kind || 'note';
    this.dom.className = `callout-block callout-${kind}`;
    this.renderHeader(kind);
    return true;
  }
}

// ============================================================================
// 8. Front Matter NodeView (Crisp YAML Key/Value Highlight + Collapsible)
// ============================================================================
function highlightYamlHtml(raw: string): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return (
    raw
      .split('\n')
      .map((line) => {
        if (/^\s*#/.test(line)) {
          return `<span class="yaml-comment">${esc(line)}</span>`;
        }
        const kv = line.match(/^(\s*[\w.-]+)(\s*:\s*)(.*)$/);
        if (kv) {
          return `<span class="yaml-key">${esc(kv[1])}</span><span class="yaml-punct">${esc(kv[2])}</span><span class="yaml-val">${esc(kv[3])}</span>`;
        }
        return `<span class="yaml-val">${esc(line)}</span>`;
      })
      .join('\n') + '\n'
  );
}

export class FrontMatterNodeView implements NodeView {
  dom: HTMLElement;
  private node: PMNode;
  private textarea: HTMLTextAreaElement;
  private previewPre: HTMLPreElement;
  private collapsed = false;

  constructor(node: PMNode, view: EditorView, getPos: () => number | undefined) {
    this.node = node;
    this.dom = document.createElement('div');
    this.dom.className = 'frontmatter-widget';
    this.dom.contentEditable = 'false';

    const header = document.createElement('div');
    header.className = 'frontmatter-header';

    const badgeBtn = document.createElement('button');
    badgeBtn.type = 'button';
    badgeBtn.className = 'frontmatter-badge-btn';
    const syncToggle = () => {
      badgeBtn.innerHTML = `${svgIcon(this.collapsed ? 'chevronRight' : 'chevronDown', 11)}<span>YAML</span>`;
      this.dom.classList.toggle('collapsed', this.collapsed);
    };
    badgeBtn.onclick = () => {
      this.collapsed = !this.collapsed;
      syncToggle();
    };
    header.appendChild(badgeBtn);

    const editorWrap = document.createElement('div');
    editorWrap.className = 'frontmatter-editor-wrap';

    this.previewPre = document.createElement('pre');
    this.previewPre.className = 'frontmatter-pre';

    this.textarea = document.createElement('textarea');
    this.textarea.className = 'frontmatter-textarea';
    this.textarea.spellcheck = false;
    this.textarea.value = node.attrs.yaml || '';
    this.textarea.placeholder = 'title: My Document\nauthor: Name\ntags: [markdown, rust]';

    const syncHighlight = () => {
      const val = this.textarea.value || '';
      const lineCount = Math.max(2, val.split('\n').length);
      this.textarea.rows = lineCount;
      this.previewPre.innerHTML = val ? highlightYamlHtml(val) : '';
    };
    syncHighlight();

    this.textarea.addEventListener('input', () => {
      syncHighlight();
      const pos = getPos();
      if (pos !== undefined) {
        view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { yaml: this.textarea.value }));
      }
    });

    editorWrap.append(this.previewPre, this.textarea);
    this.dom.append(header, editorWrap);
    syncToggle();
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    if (this.textarea.value !== (node.attrs.yaml || '')) {
      this.textarea.value = node.attrs.yaml || '';
      const val = this.textarea.value || '';
      this.textarea.rows = Math.max(2, val.split('\n').length);
      this.previewPre.innerHTML = val ? highlightYamlHtml(val) : '';
    }
    return true;
  }

  stopEvent(): boolean {
    return true;
  }

  ignoreMutation(): boolean {
    return true;
  }
}

// ============================================================================
// 9. Live [TOC] Block NodeView (Book-Index Editorial Style)
// ============================================================================
export class TocBlockNodeView implements NodeView {
  dom: HTMLElement;
  private ctx: NodeViewContext;
  private listEl: HTMLElement;
  private onDestroyCb?: () => void;

  constructor(ctx: NodeViewContext, onDestroy?: () => void) {
    this.ctx = ctx;
    this.onDestroyCb = onDestroy;
    this.dom = document.createElement('nav');
    this.dom.className = 'toc-widget';
    this.dom.contentEditable = 'false';

    const title = document.createElement('div');
    title.className = 'toc-widget-title';
    title.textContent = 'CONTENTS';

    this.listEl = document.createElement('div');
    this.listEl.className = 'toc-widget-list';
    this.dom.append(title, this.listEl);
    this.refresh();
  }

  refresh() {
    const headings = this.ctx.getOutline();
    this.listEl.innerHTML = '';
    if (headings.length === 0) {
      this.listEl.innerHTML = `<div class="toc-empty">${t('sidebar.emptyOutline')}</div>`;
      return;
    }
    headings.forEach((h, idx) => {
      const a = document.createElement('a');
      a.className = `toc-widget-item toc-lvl-${Math.min(6, h.level)}`;
      a.style.paddingLeft = `${(h.level - 1) * 14 + 8}px`;
      a.textContent = h.text;
      a.onclick = (e) => {
        e.preventDefault();
        this.ctx.scrollToHeading(idx);
      };
      this.listEl.appendChild(a);
    });
  }

  update(): boolean {
    this.refresh();
    return true;
  }

  destroy() {
    this.onDestroyCb?.();
  }

  stopEvent(): boolean {
    return true;
  }

  ignoreMutation(): boolean {
    return true;
  }
}

// ============================================================================
// 10. Footnote Definition NodeView
// ============================================================================
export class FootnoteDefNodeView implements NodeView {
  dom: HTMLElement;
  contentDOM: HTMLElement;
  private labelEl: HTMLSpanElement;

  constructor(node: PMNode) {
    this.dom = document.createElement('div');
    this.dom.className = 'footnote-def-widget';

    this.labelEl = document.createElement('span');
    this.labelEl.className = 'footnote-def-label';
    this.labelEl.contentEditable = 'false';
    this.labelEl.textContent = `[^${node.attrs.label || '1'}]:`;

    this.contentDOM = document.createElement('div');
    this.contentDOM.style.flex = '1';
    this.dom.append(this.labelEl, this.contentDOM);
  }

  update(node: PMNode): boolean {
    if (node.type.name !== 'footnote_def') return false;
    this.labelEl.textContent = `[^${node.attrs.label || '1'}]:`;
    return true;
  }
}
