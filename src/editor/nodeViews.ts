import type { Node as PMNode } from 'prosemirror-model';
import type { EditorView, NodeView } from 'prosemirror-view';
import katex from 'katex';
import hljs from 'highlight.js';
import mermaid from 'mermaid';
import { bridge, type HeadingItem } from '../bridge';

let mermaidInitialized = false;
let mermaidCounter = 0;

function ensureMermaid(isDark: boolean) {
  mermaid.initialize({
    startOnLoad: false,
    theme: isDark ? 'dark' : 'default',
    securityLevel: 'loose',
  });
  mermaidInitialized = true;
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
// 1. Code Fence NodeView (Syntax Highlighting + Language Picker + Line Numbers + Copy)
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

    this.dom = document.createElement('div');
    this.dom.className = 'code-fence-widget';
    this.dom.contentEditable = 'false';

    const header = document.createElement('div');
    header.className = 'code-fence-header';

    this.langInput = document.createElement('input');
    this.langInput.className = 'code-fence-lang-input';
    this.langInput.placeholder = 'language (e.g. rust, ts, python)';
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

    const actions = document.createElement('div');
    actions.className = 'code-fence-actions';

    const copyBtn = document.createElement('button');
    copyBtn.className = 'icon-btn';
    copyBtn.textContent = 'Copy';
    copyBtn.onclick = () => {
      navigator.clipboard?.writeText(this.textarea.value);
      copyBtn.textContent = 'Copied!';
      setTimeout(() => (copyBtn.textContent = 'Copy'), 1300);
    };

    actions.appendChild(copyBtn);
    header.appendChild(this.langInput);
    header.appendChild(actions);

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

    editorWrap.appendChild(this.pre);
    editorWrap.appendChild(this.textarea);
    body.appendChild(this.lineNumsEl);
    body.appendChild(editorWrap);

    this.dom.appendChild(header);
    this.dom.appendChild(body);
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
    const lines = code.split('\n');

    this.lineNumsEl.style.display = this.ctx.getShowLineNumbers() ? 'block' : 'none';
    this.lineNumsEl.textContent = lines.map((_, i) => String(i + 1)).join('\n');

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
    this.preview.title = 'Click to edit LaTeX formula';

    const editor = document.createElement('div');
    editor.className = 'math-block-editor';

    const label = document.createElement('div');
    label.className = 'math-editor-label';
    label.innerHTML = '<span>$$ LaTeX Math Block</span><span>Ctrl+Enter / Esc to close</span>';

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

    editor.appendChild(label);
    editor.appendChild(this.textarea);
    this.dom.appendChild(this.preview);
    this.dom.appendChild(editor);

    if (!node.attrs.latex) {
      this.dom.classList.add('editing');
    }
    this.renderLatex(node.attrs.latex || '');
  }

  private renderLatex(tex: string) {
    if (!tex.trim()) {
      this.preview.innerHTML = '<span style="color:var(--muted-color);font-style:italic">Empty Math Block (click to edit)</span>';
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
// 3. Inline Math NodeView (Live KaTeX + Inline Click-to-Edit)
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

    this.dom.appendChild(this.rendered);
    this.dom.appendChild(this.input);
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
// 4. Mermaid Diagram NodeView (Live SVG Diagram + Toggle Source Editor)
// ============================================================================
export class MermaidNodeView implements NodeView {
  dom: HTMLElement;
  private node: PMNode;
  private view: EditorView;
  private getPos: () => number | undefined;
  private ctx: NodeViewContext;
  private preview: HTMLElement;
  private textarea: HTMLTextAreaElement;

  constructor(node: PMNode, view: EditorView, getPos: () => number | undefined, ctx: NodeViewContext) {
    this.node = node;
    this.view = view;
    this.getPos = getPos;
    this.ctx = ctx;

    this.dom = document.createElement('div');
    this.dom.className = 'mermaid-widget';
    this.dom.contentEditable = 'false';

    const header = document.createElement('div');
    header.className = 'mermaid-header';
    header.innerHTML = '<span>Mermaid Diagram</span>';

    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'icon-btn';
    toggleBtn.textContent = 'Edit Source';
    toggleBtn.onclick = () => {
      this.dom.classList.toggle('editing');
      if (this.dom.classList.contains('editing')) {
        this.textarea.focus();
      }
    };
    header.appendChild(toggleBtn);

    this.preview = document.createElement('div');
    this.preview.className = 'mermaid-preview';
    this.preview.addEventListener('dblclick', () => {
      this.dom.classList.toggle('editing');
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
    this.dom.appendChild(header);
    this.dom.appendChild(this.preview);
    this.dom.appendChild(editor);

    this.renderDiagram(node.attrs.code || '');
  }

  private async renderDiagram(code: string) {
    if (!code.trim()) {
      this.preview.innerHTML = '<span style="color:var(--muted-color)">Empty Mermaid Diagram</span>';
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

  stopEvent(): boolean {
    return true;
  }

  ignoreMutation(): boolean {
    return true;
  }
}

// ============================================================================
// 5. Image NodeView (Local Path Resolution + Zoom + Caption/Alt Edit)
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

    const zoom50 = document.createElement('button');
    zoom50.className = 'table-tb-btn';
    zoom50.textContent = '50%';
    zoom50.onclick = () => this.setWidth('50');

    const zoom75 = document.createElement('button');
    zoom75.className = 'table-tb-btn';
    zoom75.textContent = '75%';
    zoom75.onclick = () => this.setWidth('75');

    const zoom100 = document.createElement('button');
    zoom100.className = 'table-tb-btn';
    zoom100.textContent = '100%';
    zoom100.onclick = () => this.setWidth(null);

    const editBtn = document.createElement('button');
    editBtn.className = 'table-tb-btn';
    editBtn.textContent = 'Edit';
    editBtn.onclick = () => {
      const nextSrc = window.prompt('Image URL / Path:', this.node.attrs.src || '');
      if (nextSrc === null) return;
      const nextAlt = window.prompt('Alt / Caption:', this.node.attrs.alt || '');
      const pos = this.getPos();
      if (pos !== undefined) {
        this.view.dispatch(
          this.view.state.tr.setNodeMarkup(pos, undefined, {
            ...this.node.attrs,
            src: nextSrc,
            alt: nextAlt ?? this.node.attrs.alt,
          })
        );
      }
    };

    bar.append(zoom50, zoom75, zoom100, editBtn);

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
// 6. Task List Item NodeView (Interactive Checkbox)
// ============================================================================
export class TaskItemNodeView implements NodeView {
  dom: HTMLElement;
  contentDOM: HTMLElement;
  private node: PMNode;
  private view: EditorView;
  private getPos: () => number | undefined;
  private checkbox: HTMLInputElement;

  constructor(node: PMNode, view: EditorView, getPos: () => number | undefined) {
    this.node = node;
    this.view = view;
    this.getPos = getPos;

    this.dom = document.createElement('li');
    this.dom.className = `task-item${node.attrs.checked ? ' checked' : ''}`;

    this.checkbox = document.createElement('input');
    this.checkbox.type = 'checkbox';
    this.checkbox.checked = Boolean(node.attrs.checked);
    this.checkbox.contentEditable = 'false';
    this.checkbox.addEventListener('change', () => {
      const pos = this.getPos();
      if (pos !== undefined) {
        this.view.dispatch(
          this.view.state.tr.setNodeMarkup(pos, undefined, { checked: this.checkbox.checked })
        );
      }
    });

    this.contentDOM = document.createElement('div');
    this.contentDOM.className = 'task-item-content';
    this.contentDOM.style.flex = '1';

    this.dom.append(this.checkbox, this.contentDOM);
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.checkbox.checked = Boolean(node.attrs.checked);
    this.dom.className = `task-item${node.attrs.checked ? ' checked' : ''}`;
    return true;
  }
}

// ============================================================================
// 7. Callout Block NodeView (Typora / GitHub Alerts with Type Switcher)
// ============================================================================
export class CalloutNodeView implements NodeView {
  dom: HTMLElement;
  contentDOM: HTMLElement;
  private node: PMNode;
  private select: HTMLSelectElement;

  constructor(node: PMNode, view: EditorView, getPos: () => number | undefined) {
    this.node = node;
    this.dom = document.createElement('div');
    this.dom.className = `callout-block callout-${node.attrs.kind || 'note'}`;

    const header = document.createElement('div');
    header.className = 'callout-header';
    header.contentEditable = 'false';

    this.select = document.createElement('select');
    this.select.className = 'callout-type-select';
    for (const [val, label] of [
      ['note', 'ℹ️ NOTE'],
      ['tip', '💡 TIP'],
      ['important', '❗ IMPORTANT'],
      ['warning', '⚠️ WARNING'],
      ['caution', '🔥 CAUTION'],
    ]) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = label;
      if (val === (node.attrs.kind || 'note')) opt.selected = true;
      this.select.appendChild(opt);
    }

    this.select.addEventListener('change', () => {
      const pos = getPos();
      if (pos !== undefined) {
        view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { kind: this.select.value }));
      }
    });

    header.appendChild(this.select);
    this.contentDOM = document.createElement('div');
    this.dom.append(header, this.contentDOM);
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.dom.className = `callout-block callout-${node.attrs.kind || 'note'}`;
    this.select.value = node.attrs.kind || 'note';
    return true;
  }
}

// ============================================================================
// 8. Front Matter NodeView (Editable YAML Card)
// ============================================================================
export class FrontMatterNodeView implements NodeView {
  dom: HTMLElement;
  private node: PMNode;
  private textarea: HTMLTextAreaElement;

  constructor(node: PMNode, view: EditorView, getPos: () => number | undefined) {
    this.node = node;
    this.dom = document.createElement('div');
    this.dom.className = 'frontmatter-widget';
    this.dom.contentEditable = 'false';

    const header = document.createElement('div');
    header.className = 'frontmatter-header';
    header.innerHTML = '<span>YAML Front Matter</span>';

    this.textarea = document.createElement('textarea');
    this.textarea.className = 'frontmatter-textarea';
    this.textarea.value = node.attrs.yaml || '';
    this.textarea.placeholder = 'title: My Document\nauthor: Name\ntags: [markdown, rust]';
    const autoSize = () => {
      const lineCount = Math.max(2, (this.textarea.value || '').split('\n').length);
      this.textarea.rows = lineCount;
    };
    autoSize();
    this.textarea.addEventListener('input', () => {
      autoSize();
      const pos = getPos();
      if (pos !== undefined) {
        view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { yaml: this.textarea.value }));
      }
    });

    this.dom.append(header, this.textarea);
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    if (this.textarea.value !== (node.attrs.yaml || '')) {
      this.textarea.value = node.attrs.yaml || '';
      this.textarea.rows = Math.max(2, (this.textarea.value || '').split('\n').length);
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
// 9. Live [TOC] Block NodeView
// ============================================================================
export class TocBlockNodeView implements NodeView {
  dom: HTMLElement;
  private ctx: NodeViewContext;
  private listEl: HTMLElement;
  private onDestroyCb?: () => void;

  constructor(ctx: NodeViewContext, onDestroy?: () => void) {
    this.ctx = ctx;
    this.onDestroyCb = onDestroy;
    this.dom = document.createElement('div');
    this.dom.className = 'toc-widget';
    this.dom.contentEditable = 'false';

    const title = document.createElement('div');
    title.className = 'toc-widget-title';
    title.textContent = 'Table of Contents';

    this.listEl = document.createElement('div');
    this.dom.append(title, this.listEl);
    this.refresh();
  }

  refresh() {
    const headings = this.ctx.getOutline();
    this.listEl.innerHTML = '';
    if (headings.length === 0) {
      this.listEl.innerHTML = '<div style="color:var(--muted-color);font-size:12.5px">Add headings (# Heading) to populate TOC</div>';
      return;
    }
    headings.forEach((h, idx) => {
      const a = document.createElement('a');
      a.className = 'toc-widget-item';
      a.style.paddingLeft = `${(h.level - 1) * 16 + 4}px`;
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
