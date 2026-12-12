import { EditorState, Plugin, PluginKey, TextSelection, type Command } from 'prosemirror-state';
import { EditorView, Decoration, DecorationSet } from 'prosemirror-view';
import { history, undo, redo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import {
  baseKeymap,
  toggleMark,
  setBlockType,
  wrapIn,
  lift,
  chainCommands,
  exitCode,
} from 'prosemirror-commands';
import {
  wrapInList,
  splitListItem,
  liftListItem,
  sinkListItem,
} from 'prosemirror-schema-list';
import {
  tableEditing,
  columnResizing,
  goToNextCell,
  addRowBefore,
  addRowAfter,
  deleteRow,
  addColumnBefore,
  addColumnAfter,
  deleteColumn,
  deleteTable,
  setCellAttr,
  isInTable,
} from 'prosemirror-tables';
import { dropCursor } from 'prosemirror-dropcursor';
import { gapCursor } from 'prosemirror-gapcursor';

import { typoraSchema } from './schema';
import { parseMarkdownToDoc, serializeDocToMarkdown } from './markdownCodec';
import { buildTyporaInputRules } from './inputRules';
import { createAutoPairPlugin } from './autoPair';
import {
  CodeFenceNodeView,
  MathBlockNodeView,
  MathInlineNodeView,
  MermaidNodeView,
  ImageNodeView,
  TaskItemNodeView,
  CalloutNodeView,
  FrontMatterNodeView,
  TocBlockNodeView,
  FootnoteDefNodeView,
  type NodeViewContext,
} from './nodeViews';
import { bridge, type EmojiEntry, type HeadingItem } from '../bridge';

const S = typoraSchema;

export interface FindState {
  query: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  useRegex: boolean;
  activeIndex: number;
  matches: Array<{ from: number; to: number }>;
}

const findPluginKey = new PluginKey<FindState>('openmd-find');
const focusPluginKey = new PluginKey('openmd-focus-mode');

function computeMatches(doc: EditorState['doc'], opts: Omit<FindState, 'matches' | 'activeIndex'>) {
  const matches: Array<{ from: number; to: number }> = [];
  if (!opts.query) return matches;

  let regex: RegExp;
  try {
    const src = opts.useRegex ? opts.query : opts.query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const wrapped = opts.wholeWord ? `\\b${src}\\b` : src;
    regex = new RegExp(wrapped, opts.caseSensitive ? 'g' : 'gi');
  } catch {
    return matches;
  }

  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(node.text)) !== null) {
      if (m[0].length === 0) {
        regex.lastIndex++;
        continue;
      }
      matches.push({ from: pos + m.index, to: pos + m.index + m[0].length });
    }
  });
  return matches;
}

function createFindPlugin() {
  return new Plugin<FindState>({
    key: findPluginKey,
    state: {
      init(): FindState {
        return { query: '', caseSensitive: false, wholeWord: false, useRegex: false, activeIndex: 0, matches: [] };
      },
      apply(tr, prev, _oldState, newState): FindState {
        const meta = tr.getMeta(findPluginKey);
        if (meta) {
          const next = { ...prev, ...meta };
          const matches = computeMatches(newState.doc, next);
          const activeIndex = matches.length > 0 ? ((next.activeIndex % matches.length) + matches.length) % matches.length : 0;
          return { ...next, matches, activeIndex };
        }
        if (tr.docChanged && prev.query) {
          const matches = computeMatches(newState.doc, prev);
          const activeIndex = Math.min(prev.activeIndex, Math.max(0, matches.length - 1));
          return { ...prev, matches, activeIndex };
        }
        return prev;
      },
    },
    props: {
      decorations(state) {
        const fs = findPluginKey.getState(state);
        if (!fs || fs.matches.length === 0) return DecorationSet.empty;
        const decos = fs.matches.map((m, idx) =>
          Decoration.inline(m.from, m.to, {
            class: idx === fs.activeIndex ? 'pm-find-match-active' : 'pm-find-match',
          })
        );
        return DecorationSet.create(state.doc, decos);
      },
    },
  });
}

function createFocusModePlugin() {
  return new Plugin({
    key: focusPluginKey,
    props: {
      decorations(state) {
        const { $from } = state.selection;
        if ($from.depth < 1) return DecorationSet.empty;
        const start = $from.before(1);
        const end = $from.after(1);
        return DecorationSet.create(state.doc, [
          Decoration.node(start, end, { class: 'has-focus' }),
        ]);
      },
    },
  });
}

export interface WysiwygOptions {
  mount: HTMLElement;
  scrollContainer: HTMLElement;
  initialMarkdown: string;
  smartPunctuation: boolean;
  getDocPath: () => string | null;
  getShowLineNumbers: () => boolean;
  getAutoPairBrackets: () => boolean;
  getAutoPairMarkdown: () => boolean;
  isDarkTheme: () => boolean;
  isTypewriterMode: () => boolean;
  onChange: (markdown: string) => void;
  onOutlineChange: (headings: HeadingItem[]) => void;
  onContextMenu: (e: MouseEvent, inTable: boolean) => void;
  onLinkClick: (href: string) => void;
}

export class WysiwygEditor {
  public view: EditorView;
  private opts: WysiwygOptions;
  private outline: HeadingItem[] = [];
  private tocViews = new Set<TocBlockNodeView>();
  private tableToolbar: HTMLElement;
  private emojiPopup: HTMLElement;
  private emojiItems: EmojiEntry[] = [];
  private emojiActiveIdx = 0;
  private emojiRange: { from: number; to: number } | null = null;
  private suppressChange = false;

  constructor(opts: WysiwygOptions) {
    this.opts = opts;

    this.tableToolbar = this.createTableToolbar();
    document.body.appendChild(this.tableToolbar);

    this.emojiPopup = document.createElement('div');
    this.emojiPopup.className = 'emoji-popup';
    document.body.appendChild(this.emojiPopup);

    const doc = parseMarkdownToDoc(opts.initialMarkdown);
    this.outline = this.extractHeadingsFromDoc(doc);
    const state = this.createState(doc, opts.smartPunctuation);

    const nvCtx: NodeViewContext = {
      getDocPath: () => this.opts.getDocPath(),
      getShowLineNumbers: () => this.opts.getShowLineNumbers(),
      getAutoPairBrackets: () => this.opts.getAutoPairBrackets(),
      getOutline: () => this.outline,
      scrollToHeading: (idx) => this.scrollToHeading(idx),
      isDarkTheme: () => this.opts.isDarkTheme(),
    };

    this.view = new EditorView(opts.mount, {
      state,
      nodeViews: {
        code_block: (node, view, getPos) => new CodeFenceNodeView(node, view, getPos, nvCtx),
        math_block: (node, view, getPos) => new MathBlockNodeView(node, view, getPos),
        math_inline: (node, view, getPos) => new MathInlineNodeView(node, view, getPos),
        mermaid_block: (node, view, getPos) => new MermaidNodeView(node, view, getPos, nvCtx),
        image: (node, view, getPos) => new ImageNodeView(node, view, getPos, nvCtx),
        task_item: (node, view, getPos) => new TaskItemNodeView(node, view, getPos),
        callout: (node, view, getPos) => new CalloutNodeView(node, view, getPos),
        front_matter: (node, view, getPos) => new FrontMatterNodeView(node, view, getPos),
        toc_block: () => {
          const tv = new TocBlockNodeView(nvCtx, () => this.tocViews.delete(tv));
          this.tocViews.add(tv);
          return tv;
        },
        footnote_def: (node) => new FootnoteDefNodeView(node),
      },
      dispatchTransaction: (tr) => {
        const newState = this.view.state.apply(tr);
        this.view.updateState(newState);

        if (tr.docChanged && !this.suppressChange) {
          this.refreshOutline();
          this.opts.onChange(this.getMarkdown());
        }

        this.updateTableToolbar();
        this.checkEmojiTrigger();

        if (this.opts.isTypewriterMode() && (tr.selectionSet || tr.docChanged)) {
          this.centerCursorTypewriter();
        }
      },
      handleDOMEvents: {
        contextmenu: (_view, event) => {
          event.preventDefault();
          this.opts.onContextMenu(event, isInTable(this.view.state));
          return true;
        },
        click: (_view, event) => {
          const target = event.target as HTMLElement | null;
          const anchor = target?.closest('a') as HTMLAnchorElement | null;
          if (anchor && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            const href = anchor.getAttribute('href');
            if (href) this.opts.onLinkClick(href);
            return true;
          }
          return false;
        },
        keydown: (_view, event) => {
          if (this.emojiPopup.classList.contains('visible')) {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              this.emojiActiveIdx = (this.emojiActiveIdx + 1) % Math.max(1, this.emojiItems.length);
              this.renderEmojiPopup();
              return true;
            }
            if (event.key === 'ArrowUp') {
              event.preventDefault();
              this.emojiActiveIdx =
                (this.emojiActiveIdx - 1 + this.emojiItems.length) % Math.max(1, this.emojiItems.length);
              this.renderEmojiPopup();
              return true;
            }
            if (event.key === 'Enter' || event.key === 'Tab') {
              event.preventDefault();
              const chosen = this.emojiItems[this.emojiActiveIdx];
              if (chosen) this.insertChosenEmoji(chosen);
              return true;
            }
            if (event.key === 'Escape') {
              this.hideEmojiPopup();
              return true;
            }
          }
          return false;
        },
        paste: (_view, event) => {
          const items = event.clipboardData?.items;
          if (items) {
            for (const item of Array.from(items)) {
              if (item.type.startsWith('image/')) {
                event.preventDefault();
                const file = item.getAsFile();
                if (file) this.handleImageFileUpload(file);
                return true;
              }
            }
          }
          return false;
        },
        drop: (_view, event) => {
          const files = event.dataTransfer?.files;
          if (files && files.length > 0) {
            const imgFiles = Array.from(files).filter((f) => f.type.startsWith('image/'));
            if (imgFiles.length > 0) {
              event.preventDefault();
              imgFiles.forEach((f) => this.handleImageFileUpload(f));
              return true;
            }
          }
          return false;
        },
      },
    });

    this.refreshOutline();
  }

  private createState(doc: EditorState['doc'], smartPunctuation: boolean): EditorState {
    const hardBreakCmd: Command = chainCommands(exitCode, (state, dispatch) => {
      dispatch?.(state.tr.replaceSelectionWith(S.nodes.hard_break.create()).scrollIntoView());
      return true;
    });

    return EditorState.create({
      doc,
      plugins: [
        createAutoPairPlugin({
          getAutoPairBrackets: () => this.opts.getAutoPairBrackets(),
          getAutoPairMarkdown: () => this.opts.getAutoPairMarkdown(),
        }),
        buildTyporaInputRules(smartPunctuation),
        keymap({
          'Mod-z': undo,
          'Mod-y': redo,
          'Mod-Shift-z': redo,
          'Mod-b': toggleMark(S.marks.strong),
          'Mod-i': toggleMark(S.marks.em),
          'Mod-u': toggleMark(S.marks.underline),
          'Mod-Shift-`': toggleMark(S.marks.code),
          'Alt-Shift-5': toggleMark(S.marks.strike),
          'Mod-1': setBlockType(S.nodes.heading, { level: 1 }),
          'Mod-2': setBlockType(S.nodes.heading, { level: 2 }),
          'Mod-3': setBlockType(S.nodes.heading, { level: 3 }),
          'Mod-4': setBlockType(S.nodes.heading, { level: 4 }),
          'Mod-5': setBlockType(S.nodes.heading, { level: 5 }),
          'Mod-6': setBlockType(S.nodes.heading, { level: 6 }),
          'Mod-0': setBlockType(S.nodes.paragraph),
          'Shift-Enter': hardBreakCmd,
          Enter: chainCommands(splitListItem(S.nodes.list_item), splitListItem(S.nodes.task_item)),
          Tab: chainCommands(goToNextCell(1), sinkListItem(S.nodes.list_item), sinkListItem(S.nodes.task_item)),
          'Shift-Tab': chainCommands(goToNextCell(-1), liftListItem(S.nodes.list_item), liftListItem(S.nodes.task_item)),
        }),
        keymap(baseKeymap),
        history(),
        columnResizing(),
        tableEditing(),
        dropCursor(),
        gapCursor(),
        createFocusModePlugin(),
        createFindPlugin(),
      ],
    });
  }

  public getMarkdown(): string {
    return serializeDocToMarkdown(this.view.state.doc);
  }

  public setMarkdown(markdown: string, smartPunctuation = false) {
    this.suppressChange = true;
    const doc = parseMarkdownToDoc(markdown);
    this.view.updateState(this.createState(doc, smartPunctuation));
    this.suppressChange = false;
    this.refreshOutline();
  }

  public focus() {
    this.view.focus();
  }

  public undo() {
    undo(this.view.state, this.view.dispatch);
    this.view.focus();
  }

  public redo() {
    redo(this.view.state, this.view.dispatch);
    this.view.focus();
  }

  public toggleMarkByName(name: string) {
    const mark = S.marks[name];
    if (!mark) return;
    toggleMark(mark)(this.view.state, this.view.dispatch);
    this.view.focus();
  }

  public clearFormatting() {
    const { from, to, empty } = this.view.state.selection;
    const tr = this.view.state.tr;
    if (!empty) {
      Object.values(S.marks).forEach((m) => tr.removeMark(from, to, m));
    }
    tr.setStoredMarks([]);
    this.view.dispatch(tr);
    this.view.focus();
  }

  public setHeading(level: number) {
    if (level === 0) {
      setBlockType(S.nodes.paragraph)(this.view.state, this.view.dispatch);
    } else {
      setBlockType(S.nodes.heading, { level })(this.view.state, this.view.dispatch);
    }
    this.view.focus();
  }

  public adjustHeadingLevel(delta: number) {
    const { $from } = this.view.state.selection;
    const cur = $from.parent;
    if (cur.type === S.nodes.heading) {
      const next = Math.min(6, Math.max(0, Number(cur.attrs.level) + delta));
      this.setHeading(next);
    } else if (delta < 0) {
      this.setHeading(1);
    }
  }

  public toggleBlockquote() {
    const { $from } = this.view.state.selection;
    let inQuote = false;
    for (let d = $from.depth; d > 0; d--) {
      if ($from.node(d).type === S.nodes.blockquote) inQuote = true;
    }
    if (inQuote) lift(this.view.state, this.view.dispatch);
    else wrapIn(S.nodes.blockquote)(this.view.state, this.view.dispatch);
    this.view.focus();
  }

  public insertCallout(kind: 'note' | 'tip' | 'important' | 'warning' | 'caution') {
    const node = S.nodes.callout.create({ kind }, [
      S.nodes.paragraph.create(null, [S.text('Write your callout content here...')]),
    ]);
    this.insertBlockNode(node);
  }

  public toggleBulletList() {
    wrapInList(S.nodes.bullet_list)(this.view.state, this.view.dispatch);
    this.view.focus();
  }

  public toggleOrderedList() {
    wrapInList(S.nodes.ordered_list)(this.view.state, this.view.dispatch);
    this.view.focus();
  }

  public insertTaskList() {
    const list = S.nodes.task_list.create(null, [
      S.nodes.task_item.create({ checked: false }, [S.nodes.paragraph.create()]),
    ]);
    this.insertBlockNode(list);
  }

  public insertCodeFence(lang = '') {
    const node = S.nodes.code_block.create({ lang });
    this.insertBlockNode(node);
  }

  public insertMathBlock(latex = '\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}') {
    const node = S.nodes.math_block.create({ latex });
    this.insertBlockNode(node);
  }

  public insertInlineMath(latex = 'x^2 + y^2 = z^2') {
    const node = S.nodes.math_inline.create({ latex });
    this.view.dispatch(this.view.state.tr.replaceSelectionWith(node).scrollIntoView());
    this.view.focus();
  }

  public insertMermaidBlock(code = 'graph LR\n    A[Markdown] --> B[OpenMD]\n    B --> C[Live Preview]') {
    const node = S.nodes.mermaid_block.create({ code });
    this.insertBlockNode(node);
  }

  public insertHorizontalRule() {
    const tr = this.view.state.tr.replaceSelectionWith(S.nodes.horizontal_rule.create());
    this.view.dispatch(tr.scrollIntoView());
    this.view.focus();
  }

  public insertToc() {
    this.insertBlockNode(S.nodes.toc_block.create());
  }

  public insertFrontMatter() {
    const first = this.view.state.doc.firstChild;
    if (first && first.type === S.nodes.front_matter) return;
    const fm = S.nodes.front_matter.create({
      yaml: 'title: Untitled\ndate: ' + new Date().toISOString().slice(0, 10) + '\ntags: []',
    });
    this.view.dispatch(this.view.state.tr.insert(0, fm).scrollIntoView());
    this.view.focus();
  }

  public insertFootnote() {
    const label = String(Math.floor(Math.random() * 90 + 1));
    const ref = S.nodes.footnote_ref.create({ label });
    const def = S.nodes.footnote_def.create({ label }, [S.text('Footnote description')]);
    let tr = this.view.state.tr.replaceSelectionWith(ref);
    tr = tr.insert(tr.doc.content.size, def);
    this.view.dispatch(tr.scrollIntoView());
    this.view.focus();
  }

  public insertTable(rows = 3, cols = 3) {
    const rowNodes = [];
    for (let r = 0; r < rows; r++) {
      const cells = [];
      for (let c = 0; c < cols; c++) {
        const cellType = r === 0 ? S.nodes.table_header : S.nodes.table_cell;
        const text = r === 0 ? `Header ${c + 1}` : '';
        cells.push(
          cellType.create(null, [
            S.nodes.paragraph.create(null, text ? [S.text(text)] : []),
          ])
        );
      }
      rowNodes.push(S.nodes.table_row.create(null, cells));
    }
    const table = S.nodes.table.create(null, rowNodes);
    this.insertBlockNode(table);
  }

  public insertLink(href: string, text?: string) {
    const { from, to, empty } = this.view.state.selection;
    const mark = S.marks.link.create({ href, title: '' });
    if (empty) {
      const label = text || href;
      this.view.dispatch(this.view.state.tr.replaceSelectionWith(S.text(label, [mark]), false));
    } else {
      this.view.dispatch(this.view.state.tr.addMark(from, to, mark));
    }
    this.view.focus();
  }

  public insertImage(src: string, alt = '') {
    const node = S.nodes.image.create({ src, alt, title: '' });
    this.view.dispatch(this.view.state.tr.replaceSelectionWith(node).scrollIntoView());
    this.view.focus();
  }

  public insertPlainText(text: string) {
    this.view.dispatch(this.view.state.tr.insertText(text).scrollIntoView());
    this.view.focus();
  }

  public getSelectedPlainText(): string {
    const { from, to } = this.view.state.selection;
    return this.view.state.doc.textBetween(from, to, '\n');
  }

  private insertBlockNode(node: EditorState['doc']) {
    const { $to } = this.view.state.selection;
    const pos = $to.after(1);
    const tr = this.view.state.tr.insert(pos, node);
    this.view.dispatch(tr.scrollIntoView());
    this.view.focus();
  }

  // Table commands
  public tableAddRowBefore = () => { addRowBefore(this.view.state, this.view.dispatch); this.view.focus(); };
  public tableAddRowAfter = () => { addRowAfter(this.view.state, this.view.dispatch); this.view.focus(); };
  public tableDeleteRow = () => { deleteRow(this.view.state, this.view.dispatch); this.view.focus(); };
  public tableAddColBefore = () => { addColumnBefore(this.view.state, this.view.dispatch); this.view.focus(); };
  public tableAddColAfter = () => { addColumnAfter(this.view.state, this.view.dispatch); this.view.focus(); };
  public tableDeleteCol = () => { deleteColumn(this.view.state, this.view.dispatch); this.view.focus(); };
  public tableDelete = () => { deleteTable(this.view.state, this.view.dispatch); this.view.focus(); };
  public tableAlign = (align: 'left' | 'center' | 'right') => {
    setCellAttr('align', align)(this.view.state, this.view.dispatch);
    this.view.focus();
  };

  // Find & Replace API
  public setFindQuery(query: string, caseSensitive: boolean, wholeWord: boolean, useRegex: boolean): { total: number; current: number } {
    const tr = this.view.state.tr.setMeta(findPluginKey, {
      query,
      caseSensitive,
      wholeWord,
      useRegex,
      activeIndex: 0,
    });
    this.view.dispatch(tr);
    return this.scrollToActiveMatch();
  }

  public findNext(delta = 1): { total: number; current: number } {
    const fs = findPluginKey.getState(this.view.state);
    if (!fs || fs.matches.length === 0) return { total: 0, current: 0 };
    const nextIdx = (fs.activeIndex + delta + fs.matches.length) % fs.matches.length;
    this.view.dispatch(this.view.state.tr.setMeta(findPluginKey, { activeIndex: nextIdx }));
    return this.scrollToActiveMatch();
  }

  public replaceCurrent(replacement: string): { total: number; current: number } {
    const fs = findPluginKey.getState(this.view.state);
    if (!fs || fs.matches.length === 0) return { total: 0, current: 0 };
    const match = fs.matches[fs.activeIndex];
    if (!match) return { total: 0, current: 0 };
    this.view.dispatch(this.view.state.tr.insertText(replacement, match.from, match.to).scrollIntoView());
    return this.scrollToActiveMatch();
  }

  public replaceAll(replacement: string): number {
    const fs = findPluginKey.getState(this.view.state);
    if (!fs || fs.matches.length === 0) return 0;
    const count = fs.matches.length;
    let tr = this.view.state.tr;
    // Apply in reverse order so positions stay valid
    for (let i = fs.matches.length - 1; i >= 0; i--) {
      const m = fs.matches[i];
      tr = tr.insertText(replacement, m.from, m.to);
    }
    this.view.dispatch(tr);
    return count;
  }

  public clearFind() {
    this.view.dispatch(this.view.state.tr.setMeta(findPluginKey, { query: '' }));
  }

  private scrollToActiveMatch(): { total: number; current: number } {
    const fs = findPluginKey.getState(this.view.state);
    if (!fs || fs.matches.length === 0) return { total: 0, current: 0 };
    const m = fs.matches[fs.activeIndex];
    if (m) {
      const tr = this.view.state.tr.setSelection(TextSelection.create(this.view.state.doc, m.from, m.to)).scrollIntoView();
      this.view.dispatch(tr);
    }
    return { total: fs.matches.length, current: fs.activeIndex + 1 };
  }

  // Outline & Heading Jump
  private extractHeadingsFromDoc(doc: EditorState['doc']): HeadingItem[] {
    const headings: HeadingItem[] = [];
    let line = 1;
    doc.descendants((node) => {
      if (node.type === S.nodes.heading) {
        const text = node.textContent.trim() || '(Untitled Heading)';
        const slug = text
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s-]/gu, '')
          .trim()
          .replace(/\s+/g, '-');
        headings.push({ level: Number(node.attrs.level), text, slug, line });
      }
      if (node.isBlock) line++;
    });
    return headings;
  }

  public refreshOutline() {
    this.outline = this.extractHeadingsFromDoc(this.view.state.doc);
    this.opts.onOutlineChange(this.outline);
    this.tocViews.forEach((tv) => tv.refresh());
  }

  public scrollToHeading(index: number) {
    const headingEls = this.opts.mount.querySelectorAll('h1, h2, h3, h4, h5, h6');
    const el = headingEls[index] as HTMLElement | undefined;
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  private centerCursorTypewriter() {
    try {
      const coords = this.view.coordsAtPos(this.view.state.selection.head);
      const rect = this.opts.scrollContainer.getBoundingClientRect();
      const targetY = rect.top + rect.height * 0.45;
      const diff = coords.top - targetY;
      if (Math.abs(diff) > 28) {
        this.opts.scrollContainer.scrollBy({ top: diff, behavior: 'auto' });
      }
    } catch {
      // Ignore if coordinates unavailable
    }
  }

  private createTableToolbar(): HTMLElement {
    const bar = document.createElement('div');
    bar.className = 'table-floating-toolbar';
    const btns: Array<[string, string, () => void]> = [
      ['+Row↑', 'Add row above', this.tableAddRowBefore],
      ['+Row↓', 'Add row below', this.tableAddRowAfter],
      ['-Row', 'Delete row', this.tableDeleteRow],
      ['+Col←', 'Add col left', this.tableAddColBefore],
      ['+Col→', 'Add col right', this.tableAddColAfter],
      ['-Col', 'Delete col', this.tableDeleteCol],
      ['⫷', 'Align Left', () => this.tableAlign('left')],
      ['☰', 'Align Center', () => this.tableAlign('center')],
      ['⫸', 'Align Right', () => this.tableAlign('right')],
      ['🗑', 'Delete Table', this.tableDelete],
    ];
    for (const [label, title, fn] of btns) {
      const b = document.createElement('button');
      b.className = 'table-tb-btn';
      b.textContent = label;
      b.title = title;
      b.onmousedown = (e) => {
        e.preventDefault();
        fn();
      };
      bar.appendChild(b);
    }
    return bar;
  }

  private updateTableToolbar() {
    if (!isInTable(this.view.state)) {
      this.tableToolbar.classList.remove('visible');
      return;
    }
    try {
      const coords = this.view.coordsAtPos(this.view.state.selection.from);
      this.tableToolbar.style.left = `${Math.max(12, Math.min(window.innerWidth - 420, coords.left))}px`;
      this.tableToolbar.style.top = `${Math.max(72, coords.top - 42)}px`;
      this.tableToolbar.classList.add('visible');
    } catch {
      this.tableToolbar.classList.remove('visible');
    }
  }

  private async checkEmojiTrigger() {
    const { $from, empty } = this.view.state.selection;
    if (!empty || !$from.parent.isTextblock) {
      this.hideEmojiPopup();
      return;
    }
    const textBefore = $from.parent.textBetween(0, $from.parentOffset, '\n', '\0');
    const m = textBefore.match(/(?:^|\s):([a-zA-Z0-9_+-]{2,20})$/);
    if (!m) {
      this.hideEmojiPopup();
      return;
    }
    const query = m[1];
    const items = await bridge.searchEmojis(query);
    if (items.length === 0) {
      this.hideEmojiPopup();
      return;
    }
    this.emojiItems = items;
    this.emojiActiveIdx = 0;
    this.emojiRange = { from: $from.pos - query.length - 1, to: $from.pos };

    try {
      const coords = this.view.coordsAtPos($from.pos);
      this.emojiPopup.style.left = `${Math.min(window.innerWidth - 260, coords.left)}px`;
      this.emojiPopup.style.top = `${Math.min(window.innerHeight - 250, coords.bottom + 6)}px`;
      this.emojiPopup.classList.add('visible');
      this.renderEmojiPopup();
    } catch {
      this.hideEmojiPopup();
    }
  }

  private renderEmojiPopup() {
    this.emojiPopup.innerHTML = '';
    this.emojiItems.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = `emoji-option${idx === this.emojiActiveIdx ? ' active' : ''}`;
      row.innerHTML = `<span style="font-size:16px">${item.emoji}</span><span>:${item.shortcode}:</span>`;
      row.onmousedown = (e) => {
        e.preventDefault();
        this.insertChosenEmoji(item);
      };
      this.emojiPopup.appendChild(row);
    });
  }

  private insertChosenEmoji(item: EmojiEntry) {
    if (!this.emojiRange) return;
    this.view.dispatch(
      this.view.state.tr.insertText(item.emoji, this.emojiRange.from, this.emojiRange.to)
    );
    this.hideEmojiPopup();
    this.view.focus();
  }

  private hideEmojiPopup() {
    this.emojiPopup.classList.remove('visible');
    this.emojiRange = null;
  }

  private handleImageFileUpload(file: File) {
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      const ext = file.name.split('.').pop() || 'png';
      try {
        const saved = await bridge.savePastedImage(this.opts.getDocPath(), dataUrl, ext);
        this.insertImage(saved.markdown_path, file.name.replace(/\.[^.]+$/, ''));
      } catch {
        this.insertImage(dataUrl, file.name);
      }
    };
    reader.readAsDataURL(file);
  }

  public destroy() {
    this.tableToolbar.remove();
    this.emojiPopup.remove();
    this.view.destroy();
  }
}
