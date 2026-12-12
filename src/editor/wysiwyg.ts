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
import { t } from '../i18n';
import { svgIcon, type IconName } from '../ui/icons';
import { showInsertLinkDialog } from '../ui/dialogs';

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
const placeholderPluginKey = new PluginKey('openmd-placeholder');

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

function createPlaceholderPlugin() {
  return new Plugin({
    key: placeholderPluginKey,
    props: {
      decorations(state) {
        const doc = state.doc;
        if (
          doc.childCount === 1 &&
          doc.firstChild?.type === S.nodes.paragraph &&
          doc.firstChild.content.size === 0
        ) {
          return DecorationSet.create(doc, [
            Decoration.node(0, doc.firstChild.nodeSize, {
              class: 'is-editor-empty',
              'data-placeholder': t('editor.placeholder'),
            }),
          ]);
        }
        return DecorationSet.empty;
      },
    },
  });
}

interface SlashCommandItem {
  id: string;
  icon: IconName;
  labelKey: string;
  hint: string;
  keywords: string;
  run: () => void;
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
  private mermaidViews = new Set<MermaidNodeView>();
  private tableToolbar: HTMLElement;
  private bubbleMenu: HTMLElement;
  private linkPopover: HTMLElement;
  private activeLinkRange: { from: number; to: number; href: string; text: string } | null = null;
  private emojiPopup: HTMLElement;
  private emojiItems: EmojiEntry[] = [];
  private emojiActiveIdx = 0;
  private emojiRange: { from: number; to: number } | null = null;
  private slashPopup: HTMLElement;
  private slashItems: SlashCommandItem[] = [];
  private slashActiveIdx = 0;
  private slashRange: { from: number; to: number } | null = null;
  private suppressChange = false;
  private suppressBubble = false;

  constructor(opts: WysiwygOptions) {
    this.opts = opts;

    this.tableToolbar = this.createTableToolbar();
    document.body.appendChild(this.tableToolbar);

    this.bubbleMenu = this.createBubbleMenu();
    document.body.appendChild(this.bubbleMenu);

    this.linkPopover = document.createElement('div');
    this.linkPopover.className = 'link-popover';
    document.body.appendChild(this.linkPopover);

    this.emojiPopup = document.createElement('div');
    this.emojiPopup.className = 'emoji-popup';
    document.body.appendChild(this.emojiPopup);

    this.slashPopup = document.createElement('div');
    this.slashPopup.className = 'slash-popup';
    document.body.appendChild(this.slashPopup);

    // Dismiss or reposition floating popovers on outside click, scroll, or window resize
    opts.scrollContainer.addEventListener(
      'scroll',
      () => {
        this.hideLinkPopover();
        this.hideBubbleMenu();
        this.updateTableToolbar();
      },
      { passive: true }
    );
    window.addEventListener('resize', () => this.hideAllPopovers());
    document.addEventListener('mousedown', (e) => {
      const target = e.target as Node;
      if (!this.linkPopover.contains(target) && !this.opts.mount.contains(target)) {
        this.hideLinkPopover();
      }
      if (!this.slashPopup.contains(target) && !this.opts.mount.contains(target)) {
        this.hideSlashPopup();
      }
      if (!this.tableToolbar.contains(target) && !this.opts.mount.contains(target)) {
        this.tableToolbar.classList.remove('visible');
      }
      if (!this.bubbleMenu.contains(target) && !this.opts.mount.contains(target)) {
        this.hideBubbleMenu();
      }
    });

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
        mermaid_block: (node, view, getPos) => {
          const mv = new MermaidNodeView(node, view, getPos, nvCtx, () => this.mermaidViews.delete(mv));
          this.mermaidViews.add(mv);
          return mv;
        },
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
        this.updateBubbleMenu();
        this.checkEmojiTrigger();
        this.checkSlashTrigger();

        if (this.opts.isTypewriterMode() && (tr.selectionSet || tr.docChanged)) {
          this.centerCursorTypewriter();
        }
      },
      handleDOMEvents: {
        contextmenu: (_view, event) => {
          event.preventDefault();
          this.hideBubbleMenu();
          this.opts.onContextMenu(event, isInTable(this.view.state));
          return true;
        },
        click: (_view, event) => {
          const target = event.target as HTMLElement | null;
          const anchor = target?.closest('a') as HTMLAnchorElement | null;
          if (anchor && !anchor.closest('.toc-widget')) {
            const href = anchor.getAttribute('href') || '';
            if (event.ctrlKey || event.metaKey) {
              event.preventDefault();
              if (href) this.opts.onLinkClick(href);
              return true;
            }
            event.preventDefault();
            this.showLinkPopoverForAnchor(anchor, href);
            return false;
          }
          this.hideLinkPopover();
          return false;
        },
        keydown: (_view, event) => {
          // Slash Command navigation
          if (this.slashPopup.classList.contains('visible')) {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              this.slashActiveIdx = (this.slashActiveIdx + 1) % Math.max(1, this.slashItems.length);
              this.renderSlashPopup();
              return true;
            }
            if (event.key === 'ArrowUp') {
              event.preventDefault();
              this.slashActiveIdx =
                (this.slashActiveIdx - 1 + this.slashItems.length) % Math.max(1, this.slashItems.length);
              this.renderSlashPopup();
              return true;
            }
            if (event.key === 'Enter' || event.key === 'Tab') {
              event.preventDefault();
              const chosen = this.slashItems[this.slashActiveIdx];
              if (chosen) this.executeSlashCommand(chosen);
              return true;
            }
            if (event.key === 'Escape') {
              event.preventDefault();
              this.hideSlashPopup();
              return true;
            }
          }

          // Emoji autocomplete navigation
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
        createPlaceholderPlugin(),
        createFindPlugin(),
      ],
    });
  }

  public hideAllPopovers() {
    this.tableToolbar.classList.remove('visible');
    this.hideBubbleMenu();
    this.hideLinkPopover();
    this.hideSlashPopup();
    this.hideEmojiPopup();
  }

  public refreshTheme() {
    this.mermaidViews.forEach((mv) => mv.rerenderForTheme());
  }

  public refreshLabels() {
    this.tableToolbar.remove();
    this.tableToolbar = this.createTableToolbar();
    document.body.appendChild(this.tableToolbar);

    this.bubbleMenu.remove();
    this.bubbleMenu = this.createBubbleMenu();
    document.body.appendChild(this.bubbleMenu);

    // Refresh empty placeholder text
    this.view.dispatch(this.view.state.tr);
  }

  public getMarkdown(): string {
    return serializeDocToMarkdown(this.view.state.doc);
  }

  public setMarkdown(markdown: string, smartPunctuation = false) {
    this.hideAllPopovers();
    this.suppressChange = true;
    const doc = parseMarkdownToDoc(markdown);
    this.outline = this.extractHeadingsFromDoc(doc);
    let state = this.createState(doc, smartPunctuation);
    // Avoid landing initial selection on leading atom nodes (e.g. front_matter / toc_block)
    let firstTextPos: number | null = null;
    doc.descendants((node, pos) => {
      if (firstTextPos !== null) return false;
      if (node.isTextblock && node.type !== S.nodes.code_block) {
        firstTextPos = pos + 1;
        return false;
      }
    });
    if (firstTextPos !== null) {
      try {
        state = state.apply(state.tr.setSelection(TextSelection.create(doc, firstTextPos)));
      } catch {
        // fallback to default selection
      }
    }
    this.view.updateState(state);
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
    const { from, to, empty } = this.view.state.selection;
    const selected = empty ? latex : this.view.state.doc.textBetween(from, to, ' ');
    const node = S.nodes.math_inline.create({ latex: selected || latex });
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
      this.suppressBubble = true;
      const tr = this.view.state.tr.setSelection(TextSelection.create(this.view.state.doc, m.from, m.to)).scrollIntoView();
      this.view.dispatch(tr);
      this.suppressBubble = false;
      this.hideBubbleMenu();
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

  // ============================================================================
  // Vector-Icon Table Floating Toolbar
  // ============================================================================
  private createTableToolbar(): HTMLElement {
    const bar = document.createElement('div');
    bar.className = 'table-floating-toolbar';
    const btns: Array<[IconName, string, () => void, boolean?, string?]> = [
      ['rowBefore', t('table.addRowBefore'), this.tableAddRowBefore],
      ['rowAfter', t('table.addRowAfter'), this.tableAddRowAfter],
      ['rowDelete', t('table.deleteRow'), this.tableDeleteRow],
      ['colBefore', t('table.addColBefore'), this.tableAddColBefore],
      ['colAfter', t('table.addColAfter'), this.tableAddColAfter],
      ['colDelete', t('table.deleteCol'), this.tableDeleteCol],
      ['alignLeft', t('table.alignLeft'), () => this.tableAlign('left'), false, 'left'],
      ['alignCenter', t('table.alignCenter'), () => this.tableAlign('center'), false, 'center'],
      ['alignRight', t('table.alignRight'), () => this.tableAlign('right'), false, 'right'],
      ['trash2', t('table.deleteTable'), this.tableDelete, true],
    ];
    btns.forEach(([ic, title, fn, danger, alignKey], idx) => {
      if (idx === 3 || idx === 6 || idx === 9) {
        const div = document.createElement('span');
        div.className = 'tb-divider';
        bar.appendChild(div);
      }
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `table-tb-btn${danger ? ' danger' : ''}`;
      if (alignKey) b.dataset.align = alignKey;
      b.innerHTML = svgIcon(ic, 14);
      b.title = title;
      b.onmousedown = (e) => {
        e.preventDefault();
        fn();
      };
      bar.appendChild(b);
    });
    return bar;
  }

  private updateTableToolbar() {
    if (!isInTable(this.view.state)) {
      this.tableToolbar.classList.remove('visible');
      return;
    }
    try {
      const { $from } = this.view.state.selection;
      let cellAlign: string | null = null;
      for (let d = $from.depth; d > 0; d--) {
        const n = $from.node(d);
        if (n.type === S.nodes.table_cell || n.type === S.nodes.table_header) {
          cellAlign = n.attrs.align || 'left';
          break;
        }
      }
      this.tableToolbar.querySelectorAll<HTMLButtonElement>('[data-align]').forEach((b) => {
        b.classList.toggle('active', b.dataset.align === cellAlign);
      });

      const domNode = this.view.domAtPos($from.pos).node;
      const el = domNode instanceof HTMLElement ? domNode : domNode.parentElement;
      const tableEl = el?.closest('table');
      const scrollRect = this.opts.scrollContainer.getBoundingClientRect();
      if (!tableEl) {
        this.tableToolbar.classList.remove('visible');
        return;
      }
      const tableRect = tableEl.getBoundingClientRect();
      // Hide toolbar cleanly if the table has scrolled out of the editor viewport
      if (tableRect.bottom < scrollRect.top + 16 || tableRect.top > scrollRect.bottom - 16) {
        this.tableToolbar.classList.remove('visible');
        return;
      }

      this.tableToolbar.classList.add('visible');
      const barRect = this.tableToolbar.getBoundingClientRect();
      const centerX = tableRect.left + tableRect.width / 2 - barRect.width / 2;
      const left = Math.max(
        scrollRect.left + 10,
        Math.min(scrollRect.right - barRect.width - 10, centerX)
      );
      // Anchor cleanly ABOVE the table header (never overlapping header cells!), or below if table top is scrolled above viewport
      let top = tableRect.top - barRect.height - 8;
      if (top < scrollRect.top + 6) {
        top = Math.min(scrollRect.bottom - barRect.height - 8, tableRect.bottom + 8);
      }
      this.tableToolbar.style.left = `${left}px`;
      this.tableToolbar.style.top = `${top}px`;
    } catch {
      this.tableToolbar.classList.remove('visible');
    }
  }

  // ============================================================================
  // Selection Floating Bubble Menu (划词格式胶囊条)
  // ============================================================================
  private createBubbleMenu(): HTMLElement {
    const bar = document.createElement('div');
    bar.className = 'selection-bubble-menu';
    const items: Array<[string, IconName, string, () => void]> = [
      ['strong', 'bold', `${t('fmt.bold')} (Ctrl+B)`, () => this.toggleMarkByName('strong')],
      ['em', 'italic', `${t('fmt.italic')} (Ctrl+I)`, () => this.toggleMarkByName('em')],
      ['underline', 'underline', `${t('fmt.underline')} (Ctrl+U)`, () => this.toggleMarkByName('underline')],
      ['strike', 'strikethrough', `${t('fmt.strike')} (Alt+Shift+5)`, () => this.toggleMarkByName('strike')],
      ['code', 'code', `${t('fmt.code')} (Ctrl+Shift+\`)`, () => this.toggleMarkByName('code')],
      ['highlight', 'highlighter', t('fmt.highlight'), () => this.toggleMarkByName('highlight')],
      ['link', 'link', `${t('fmt.link')} (Ctrl+K)`, () => {
        showInsertLinkDialog(this.getSelectedPlainText(), (href, text) => this.insertLink(href, text));
      }],
      ['math', 'sigma', t('fmt.inlineMath'), () => this.insertInlineMath()],
    ];

    items.forEach(([markKey, ic, title, fn], idx) => {
      if (idx === 4 || idx === 6) {
        const div = document.createElement('span');
        div.className = 'bubble-divider';
        bar.appendChild(div);
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bubble-btn';
      btn.dataset.mark = markKey;
      btn.innerHTML = svgIcon(ic, 14);
      btn.title = title;
      btn.onmousedown = (e) => {
        e.preventDefault();
        fn();
      };
      bar.appendChild(btn);
    });
    return bar;
  }

  private updateBubbleMenu() {
    if (this.suppressBubble) {
      this.hideBubbleMenu();
      return;
    }
    const { from, to, empty } = this.view.state.selection;
    if (empty || to - from < 1 || isInTable(this.view.state)) {
      this.hideBubbleMenu();
      return;
    }
    // Skip if inside code block
    if (this.view.state.selection.$from.parent.type === S.nodes.code_block) {
      this.hideBubbleMenu();
      return;
    }
    try {
      const start = this.view.coordsAtPos(from);
      const end = this.view.coordsAtPos(to);
      const centerX = (start.left + end.right) / 2;
      const topY = Math.min(start.top, end.top) - 44;

      // Highlight active marks
      const buttons = this.bubbleMenu.querySelectorAll<HTMLButtonElement>('.bubble-btn');
      buttons.forEach((b) => {
        const mk = b.dataset.mark;
        const markType = mk ? S.marks[mk] : undefined;
        const active = markType ? this.view.state.doc.rangeHasMark(from, to, markType) : false;
        b.classList.toggle('active', active);
      });

      this.bubbleMenu.classList.add('visible');
      const rect = this.bubbleMenu.getBoundingClientRect();
      this.bubbleMenu.style.left = `${Math.max(12, Math.min(window.innerWidth - rect.width - 12, centerX - rect.width / 2))}px`;
      this.bubbleMenu.style.top = `${Math.max(76, topY)}px`;
    } catch {
      this.hideBubbleMenu();
    }
  }

  private hideBubbleMenu() {
    this.bubbleMenu.classList.remove('visible');
  }

  // ============================================================================
  // Inline Link Popover (Open / Edit / Unlink)
  // ============================================================================
  private showLinkPopoverForAnchor(anchor: HTMLAnchorElement, href: string) {
    const pos = this.view.posAtDOM(anchor, 0);
    const $pos = this.view.state.doc.resolve(Math.min(pos + 1, this.view.state.doc.content.size));
    const linkMark = $pos.marks().find((m) => m.type === S.marks.link);

    // Find full link range
    let from = pos;
    let to = pos + (anchor.textContent?.length || 0);
    if (linkMark) {
      const parentStart = $pos.start();
      const parent = $pos.parent;
      let offset = 0;
      parent.forEach((child) => {
        const cFrom = parentStart + offset;
        const cTo = cFrom + child.nodeSize;
        if (cFrom <= pos + 1 && cTo >= pos && child.marks.some((m) => m.eq(linkMark))) {
          from = cFrom;
          to = cTo;
        }
        offset += child.nodeSize;
      });
    }
    const text = anchor.textContent || href;
    this.activeLinkRange = { from, to, href, text };

    this.linkPopover.innerHTML = '';
    const urlSpan = document.createElement('span');
    urlSpan.className = 'link-popover-url';
    urlSpan.textContent = href;
    urlSpan.title = href;

    const openBtn = document.createElement('button');
    openBtn.className = 'table-tb-btn';
    openBtn.innerHTML = svgIcon('externalLink', 13);
    openBtn.title = t('link.open');
    openBtn.onclick = () => {
      this.hideLinkPopover();
      this.opts.onLinkClick(href);
    };

    const editBtn = document.createElement('button');
    editBtn.className = 'table-tb-btn';
    editBtn.innerHTML = svgIcon('pencil', 13);
    editBtn.title = t('link.edit');
    editBtn.onclick = () => {
      const range = this.activeLinkRange;
      this.hideLinkPopover();
      if (!range) return;
      showInsertLinkDialog(
        range.text,
        (newHref, newText) => {
          const mark = S.marks.link.create({ href: newHref, title: '' });
          this.view.dispatch(
            this.view.state.tr.replaceWith(range.from, range.to, S.text(newText, [mark]))
          );
          this.view.focus();
        },
        range.href
      );
    };

    const unlinkBtn = document.createElement('button');
    unlinkBtn.className = 'table-tb-btn danger';
    unlinkBtn.innerHTML = svgIcon('unlink', 13);
    unlinkBtn.title = t('link.unlink');
    unlinkBtn.onclick = () => {
      const range = this.activeLinkRange;
      this.hideLinkPopover();
      if (!range) return;
      this.view.dispatch(this.view.state.tr.removeMark(range.from, range.to, S.marks.link));
      this.view.focus();
    };

    this.linkPopover.append(urlSpan, openBtn, editBtn, unlinkBtn);
    const rect = anchor.getBoundingClientRect();
    this.linkPopover.style.left = `${Math.max(12, Math.min(window.innerWidth - 320, rect.left))}px`;
    this.linkPopover.style.top = `${Math.min(window.innerHeight - 60, rect.bottom + 6)}px`;
    this.linkPopover.classList.add('visible');
  }

  private hideLinkPopover() {
    this.linkPopover.classList.remove('visible');
    this.activeLinkRange = null;
  }

  // ============================================================================
  // Slash Command Menu (`/` 快捷插入菜单)
  // ============================================================================
  private getAllSlashCommands(): SlashCommandItem[] {
    return [
      { id: 'h1', icon: 'heading1', labelKey: 'slash.h1', hint: '#', keywords: 'h1 heading 标题 1', run: () => this.setHeading(1) },
      { id: 'h2', icon: 'heading2', labelKey: 'slash.h2', hint: '##', keywords: 'h2 heading 标题 2', run: () => this.setHeading(2) },
      { id: 'h3', icon: 'heading3', labelKey: 'slash.h3', hint: '###', keywords: 'h3 heading 标题 3', run: () => this.setHeading(3) },
      { id: 'table', icon: 'table', labelKey: 'slash.table', hint: '| |', keywords: 'table 表格', run: () => this.insertTable(3, 3) },
      { id: 'code', icon: 'code2', labelKey: 'slash.code', hint: '```', keywords: 'code fence 代码块', run: () => this.insertCodeFence('rust') },
      { id: 'math', icon: 'sigma', labelKey: 'slash.math', hint: '$$', keywords: 'math latex 公式', run: () => this.insertMathBlock() },
      { id: 'mermaid', icon: 'gitBranch', labelKey: 'slash.mermaid', hint: 'graph', keywords: 'mermaid diagram 图表 流程图', run: () => this.insertMermaidBlock() },
      { id: 'callout', icon: 'lightbulb', labelKey: 'slash.callout', hint: '[!TIP]', keywords: 'callout alert tip note 提示', run: () => this.insertCallout('tip') },
      { id: 'quote', icon: 'quote', labelKey: 'slash.quote', hint: '>', keywords: 'quote blockquote 引用', run: () => this.toggleBlockquote() },
      { id: 'task', icon: 'checkSquare', labelKey: 'slash.task', hint: '- [ ]', keywords: 'task todo checkbox 任务', run: () => this.insertTaskList() },
      { id: 'toc', icon: 'listTree', labelKey: 'slash.toc', hint: '[TOC]', keywords: 'toc contents 目录', run: () => this.insertToc() },
      { id: 'hr', icon: 'minus', labelKey: 'slash.hr', hint: '---', keywords: 'hr divider line 分割线', run: () => this.insertHorizontalRule() },
    ];
  }

  private checkSlashTrigger() {
    const { $from, empty } = this.view.state.selection;
    if (!empty || $from.parent.type !== S.nodes.paragraph) {
      this.hideSlashPopup();
      return;
    }
    const textBefore = $from.parent.textBetween(0, $from.parentOffset, '\n', '\0');
    const m = textBefore.match(/^\/([a-zA-Z0-9\u4E00-\u9FFF]*)$/);
    if (!m) {
      this.hideSlashPopup();
      return;
    }
    const q = m[1].toLowerCase();
    const filtered = this.getAllSlashCommands().filter(
      (item) =>
        !q ||
        item.keywords.toLowerCase().includes(q) ||
        t(item.labelKey).toLowerCase().includes(q)
    );
    if (filtered.length === 0) {
      this.hideSlashPopup();
      return;
    }
    this.slashItems = filtered;
    this.slashActiveIdx = 0;
    this.slashRange = { from: $from.pos - m[0].length, to: $from.pos };

    try {
      const coords = this.view.coordsAtPos($from.pos);
      this.slashPopup.style.left = `${Math.min(window.innerWidth - 250, coords.left)}px`;
      this.slashPopup.style.top = `${Math.min(window.innerHeight - 280, coords.bottom + 6)}px`;
      this.slashPopup.classList.add('visible');
      this.renderSlashPopup();
    } catch {
      this.hideSlashPopup();
    }
  }

  private renderSlashPopup() {
    this.slashPopup.innerHTML = '';
    this.slashItems.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = `slash-option${idx === this.slashActiveIdx ? ' active' : ''}`;
      row.innerHTML = `<span class="slash-option-icon">${svgIcon(item.icon, 14)}</span><span class="slash-option-label">${t(item.labelKey)}</span><span class="slash-option-hint">${item.hint}</span>`;
      row.onmousedown = (e) => {
        e.preventDefault();
        this.executeSlashCommand(item);
      };
      this.slashPopup.appendChild(row);
      if (idx === this.slashActiveIdx) {
        row.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  private executeSlashCommand(item: SlashCommandItem) {
    if (this.slashRange) {
      this.view.dispatch(this.view.state.tr.delete(this.slashRange.from, this.slashRange.to));
    }
    this.hideSlashPopup();
    item.run();
  }

  private hideSlashPopup() {
    this.slashPopup.classList.remove('visible');
    this.slashRange = null;
  }

  // ============================================================================
  // Emoji Autocomplete
  // ============================================================================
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
    this.bubbleMenu.remove();
    this.linkPopover.remove();
    this.emojiPopup.remove();
    this.slashPopup.remove();
    this.view.destroy();
  }
}
