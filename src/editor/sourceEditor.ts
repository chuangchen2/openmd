import { EditorState, Compartment, StateField, StateEffect } from '@codemirror/state';
import {
  EditorView,
  Decoration,
  type DecorationSet,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { oneDark } from '@codemirror/theme-one-dark';
import { highlightSelectionMatches } from '@codemirror/search';
import { BRACKET_PAIRS, CLOSING_BRACKETS, MD_SINGLE_PAIRS } from './autoPair';

const lightMarkdownHighlight = HighlightStyle.define([
  { tag: t.heading1, color: '#0550ae', fontWeight: '700', fontSize: '1.16em' },
  { tag: t.heading2, color: '#0550ae', fontWeight: '650', fontSize: '1.1em' },
  { tag: t.heading3, color: '#0969da', fontWeight: '600', fontSize: '1.04em' },
  { tag: [t.heading4, t.heading5, t.heading6, t.heading], color: '#0969da', fontWeight: '600' },
  { tag: [t.processingInstruction, t.punctuation, t.meta], color: '#8b949e' },
  { tag: t.strong, color: '#953800', fontWeight: '700' },
  { tag: t.emphasis, color: '#8250df', fontStyle: 'italic' },
  { tag: t.strikethrough, color: '#6e7781', textDecoration: 'line-through' },
  { tag: t.link, color: '#0969da', textDecoration: 'none' },
  { tag: t.url, color: '#0a7c66', textDecoration: 'underline' },
  { tag: t.monospace, color: '#24292f', backgroundColor: 'rgba(15, 23, 42, 0.045)', borderRadius: '3px' },
  { tag: t.quote, color: '#116329', fontStyle: 'italic' },
  { tag: t.list, color: '#bc4c00', fontWeight: '600' },
  { tag: t.contentSeparator, color: '#8b949e', fontWeight: '600' },
  // Nested code fence language highlighting
  { tag: [t.keyword, t.operatorKeyword, t.controlKeyword, t.definitionKeyword], color: '#cf222e', fontWeight: '600' },
  { tag: [t.string, t.special(t.string)], color: '#0a3069' },
  { tag: [t.comment, t.lineComment, t.blockComment], color: '#6e7781', fontStyle: 'italic' },
  { tag: [t.number, t.bool, t.atom], color: '#0550ae' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: '#8250df' },
  { tag: [t.typeName, t.className, t.namespace], color: '#953800' },
  { tag: [t.propertyName, t.attributeName], color: '#0550ae' },
  { tag: t.tagName, color: '#116329' },
  { tag: t.operator, color: '#57606a' },
]);

const darkMarkdownHighlight = HighlightStyle.define([
  { tag: t.heading1, color: '#61afef', fontWeight: '700', fontSize: '1.16em' },
  { tag: t.heading2, color: '#61afef', fontWeight: '650', fontSize: '1.1em' },
  { tag: t.heading3, color: '#56b6c2', fontWeight: '600', fontSize: '1.04em' },
  { tag: [t.heading4, t.heading5, t.heading6, t.heading], color: '#56b6c2', fontWeight: '600' },
  { tag: [t.processingInstruction, t.punctuation, t.meta], color: '#6b7280' },
  { tag: t.strong, color: '#e5c07b', fontWeight: '700' },
  { tag: t.emphasis, color: '#c678dd', fontStyle: 'italic' },
  { tag: t.strikethrough, color: '#7f848e', textDecoration: 'line-through' },
  { tag: t.link, color: '#61afef', textDecoration: 'none' },
  { tag: t.url, color: '#56b6c2', textDecoration: 'underline' },
  { tag: t.monospace, color: '#d6dce6', backgroundColor: 'rgba(255, 255, 255, 0.06)', borderRadius: '3px' },
  { tag: t.quote, color: '#98c379', fontStyle: 'italic' },
  { tag: t.list, color: '#d19a66', fontWeight: '600' },
  { tag: t.contentSeparator, color: '#5c6370', fontWeight: '600' },
  // Nested code fence language highlighting
  { tag: [t.keyword, t.operatorKeyword, t.controlKeyword, t.definitionKeyword], color: '#c678dd', fontWeight: '600' },
  { tag: [t.string, t.special(t.string)], color: '#98c379' },
  { tag: [t.comment, t.lineComment, t.blockComment], color: '#5c6370', fontStyle: 'italic' },
  { tag: [t.number, t.bool, t.atom], color: '#d19a66' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: '#61afef' },
  { tag: [t.typeName, t.className, t.namespace], color: '#e5c07b' },
  { tag: [t.propertyName, t.attributeName], color: '#e06c75' },
  { tag: t.tagName, color: '#e06c75' },
  { tag: t.operator, color: '#56b6c2' },
]);

const sharedEditorLayoutTheme = EditorView.theme({
  '&': {
    backgroundColor: 'var(--bg-color)',
    color: 'var(--text-color)',
  },
  '.cm-gutters': {
    backgroundColor: 'var(--side-bar-bg)',
    color: 'var(--muted-color)',
    borderRight: '1px solid var(--border-subtle)',
    paddingRight: '6px',
  },
  '.cm-lineNumbers .cm-gutterElement': {
    padding: '0 8px 0 14px',
    minWidth: '40px',
    opacity: '0.68',
  },
  '.cm-content': {
    padding: '16px 24px 80px 18px',
  },
  '.cm-activeLine': {
    backgroundColor: 'var(--hover-bg)',
  },
  '.cm-activeLineGutter': {
    backgroundColor: 'var(--hover-bg)',
    color: 'var(--heading-color)',
    fontWeight: '600',
    opacity: '1',
  },
  '.cm-cursor': {
    borderLeftColor: 'var(--accent-color)',
    borderLeftWidth: '2px',
  },
});

const setFindDecorations = StateEffect.define<DecorationSet>();
const findDecorationField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decos, tr) {
    decos = decos.map(tr.changes);
    for (const eff of tr.effects) {
      if (eff.is(setFindDecorations)) return eff.value;
    }
    return decos;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export class SourceCodeEditor {
  private view: EditorView;
  private themeCompartment = new Compartment();
  private suppressChange = false;
  private onChangeCb: (markdown: string) => void;
  private autoPairBrackets = true;
  private autoPairMarkdown = true;
  private findMatches: Array<{ from: number; to: number }> = [];
  private findActiveIdx = 0;
  private lastFindOpts = { query: '', caseSensitive: false, wholeWord: false, useRegex: false };

  constructor(
    mount: HTMLElement,
    initialText: string,
    isDark: boolean,
    onChange: (md: string) => void,
    autoPairBrackets = true,
    autoPairMarkdown = true
  ) {
    this.onChangeCb = onChange;
    this.autoPairBrackets = autoPairBrackets;
    this.autoPairMarkdown = autoPairMarkdown;

    const autoPairInputHandler = EditorView.inputHandler.of((view, from, to, text) => {
      if (text.length !== 1) return false;
      const doc = view.state.doc;
      const hasSel = from !== to;
      const charBefore = from > 0 ? doc.sliceString(from - 1, from) : '';
      const charAfter = to < doc.length ? doc.sliceString(to, to + 1) : '';
      const isWord = (c: string) => /[A-Za-z0-9\u4E00-\u9FFF]/.test(c);

      // 1. Brackets & Quotes Auto-Pair
      if (this.autoPairBrackets) {
        if (hasSel && BRACKET_PAIRS[text]) {
          const close = BRACKET_PAIRS[text];
          const sel = doc.sliceString(from, to);
          view.dispatch({
            changes: { from, to, insert: `${text}${sel}${close}` },
            selection: { anchor: from + 1, head: from + 1 + sel.length },
          });
          return true;
        }
        if (!hasSel && CLOSING_BRACKETS.has(text) && charAfter === text) {
          if (!((text === '"' || text === "'") && charBefore === '\\')) {
            view.dispatch({ selection: { anchor: from + 1 } });
            return true;
          }
        }
        if (!hasSel && BRACKET_PAIRS[text]) {
          if ((text === "'" || text === '"') && (isWord(charBefore) || charBefore === '\\')) {
            return false;
          }
          const close = BRACKET_PAIRS[text];
          view.dispatch({
            changes: { from, to, insert: `${text}${close}` },
            selection: { anchor: from + 1 },
          });
          return true;
        }
      }

      // 2. Markdown Symbols Auto-Pair (*, _, `, ~, ==, $)
      if (this.autoPairMarkdown) {
        if (hasSel && MD_SINGLE_PAIRS[text]) {
          const sel = doc.sliceString(from, to);
          view.dispatch({
            changes: { from, to, insert: `${text}${sel}${text}` },
            selection: { anchor: from + 1, head: from + 1 + sel.length },
          });
          return true;
        }
        if (!hasSel && text === '=' && charBefore === '=' && charAfter !== '=') {
          view.dispatch({
            changes: { from, to, insert: '===' },
            selection: { anchor: from + 1 },
          });
          return true;
        }
        if (!hasSel && MD_SINGLE_PAIRS[text]) {
          if (text === '_' && isWord(charBefore)) return false;
          // Inside empty pair like *|*, _|_, ~|~, $|$ -> expand to **|**, __|__, ~~|~~, $$|$$
          if ((text === '*' || text === '_' || text === '~' || text === '$') && charBefore === text && charAfter === text) {
            view.dispatch({
              changes: { from, to, insert: `${text}${text}` },
              selection: { anchor: from + 1 },
            });
            return true;
          }
          if (charAfter === text) {
            view.dispatch({ selection: { anchor: from + 1 } });
            return true;
          }
          if (text === '`' && charBefore === '`') return false;
          view.dispatch({
            changes: { from, to, insert: `${text}${text}` },
            selection: { anchor: from + 1 },
          });
          return true;
        }
      }

      return false;
    });

    const smartBackspaceKeymap = keymap.of([
      {
        key: 'Backspace',
        run: (view) => {
          const sel = view.state.selection.main;
          if (!sel.empty || sel.from === 0 || sel.from >= view.state.doc.length) return false;
          const before = view.state.doc.sliceString(sel.from - 1, sel.from);
          const after = view.state.doc.sliceString(sel.from, sel.from + 1);
          const isBracket = this.autoPairBrackets && BRACKET_PAIRS[before] === after;
          const isMd =
            this.autoPairMarkdown &&
            (MD_SINGLE_PAIRS[before] === after || (before === '=' && after === '='));
          if (isBracket || isMd) {
            view.dispatch({ changes: { from: sel.from - 1, to: sel.from + 1, insert: '' } });
            return true;
          }
          return false;
        },
      },
    ]);

    const state = EditorState.create({
      doc: initialText,
      extensions: [
        lineNumbers(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        highlightSelectionMatches(),
        history(),
        markdown({ base: markdownLanguage, codeLanguages: languages }),
        smartBackspaceKeymap,
        keymap.of([...defaultKeymap, ...historyKeymap]),
        autoPairInputHandler,
        EditorView.lineWrapping,
        findDecorationField,
        this.themeCompartment.of(this.buildThemeExtensions(isDark)),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !this.suppressChange) {
            this.onChangeCb(update.state.doc.toString());
          }
        }),
      ],
    });

    this.view = new EditorView({ state, parent: mount });
  }

  public setAutoPairOptions(brackets: boolean, markdownSymbols: boolean) {
    this.autoPairBrackets = brackets;
    this.autoPairMarkdown = markdownSymbols;
  }

  private buildThemeExtensions(isDark: boolean) {
    return isDark
      ? [oneDark, sharedEditorLayoutTheme, syntaxHighlighting(darkMarkdownHighlight)]
      : [sharedEditorLayoutTheme, syntaxHighlighting(lightMarkdownHighlight)];
  }

  public getMarkdown(): string {
    return this.view.state.doc.toString();
  }

  public setMarkdown(text: string) {
    if (this.view.state.doc.toString() === text) return;
    this.suppressChange = true;
    this.view.dispatch({
      changes: { from: 0, to: this.view.state.doc.length, insert: text },
    });
    this.suppressChange = false;
  }

  public setDarkTheme(isDark: boolean) {
    this.view.dispatch({
      effects: this.themeCompartment.reconfigure(this.buildThemeExtensions(isDark)),
    });
  }

  public focus() {
    this.view.focus();
  }

  public scrollToLine(lineNo: number) {
    const safeLine = Math.max(1, Math.min(lineNo, this.view.state.doc.lines));
    const line = this.view.state.doc.line(safeLine);
    this.view.dispatch({
      selection: { anchor: line.from },
      scrollIntoView: true,
    });
    this.view.focus();
  }

  // Find & Replace API (mirrors WysiwygEditor so Ctrl+F / Ctrl+H works seamlessly in Source Code Mode)
  public setFindQuery(
    query: string,
    caseSensitive: boolean,
    wholeWord: boolean,
    useRegex: boolean
  ): { total: number; current: number } {
    this.lastFindOpts = { query, caseSensitive, wholeWord, useRegex };
    this.recomputeMatches();
    this.findActiveIdx = 0;
    return this.applyFindDecorations(true);
  }

  public findNext(delta = 1): { total: number; current: number } {
    if (this.findMatches.length === 0) return { total: 0, current: 0 };
    this.findActiveIdx =
      (this.findActiveIdx + delta + this.findMatches.length) % this.findMatches.length;
    return this.applyFindDecorations(true);
  }

  public replaceCurrent(replacement: string): { total: number; current: number } {
    if (this.findMatches.length === 0) return { total: 0, current: 0 };
    const m = this.findMatches[this.findActiveIdx];
    if (!m) return { total: 0, current: 0 };
    this.view.dispatch({
      changes: { from: m.from, to: m.to, insert: replacement },
    });
    this.recomputeMatches();
    this.findActiveIdx = Math.min(this.findActiveIdx, Math.max(0, this.findMatches.length - 1));
    return this.applyFindDecorations(true);
  }

  public replaceAll(replacement: string): number {
    if (this.findMatches.length === 0) return 0;
    const count = this.findMatches.length;
    const changes = this.findMatches.map((m) => ({ from: m.from, to: m.to, insert: replacement }));
    this.view.dispatch({ changes });
    this.recomputeMatches();
    this.findActiveIdx = 0;
    this.applyFindDecorations(false);
    return count;
  }

  public clearFind() {
    this.findMatches = [];
    this.findActiveIdx = 0;
    this.view.dispatch({ effects: setFindDecorations.of(Decoration.none) });
  }

  private recomputeMatches() {
    this.findMatches = [];
    const { query, caseSensitive, wholeWord, useRegex } = this.lastFindOpts;
    if (!query) return;
    let regex: RegExp;
    try {
      const src = useRegex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const wrapped = wholeWord ? `\\b${src}\\b` : src;
      regex = new RegExp(wrapped, caseSensitive ? 'g' : 'gi');
    } catch {
      return;
    }
    const text = this.view.state.doc.toString();
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      if (m[0].length === 0) {
        regex.lastIndex++;
        continue;
      }
      this.findMatches.push({ from: m.index, to: m.index + m[0].length });
    }
  }

  private applyFindDecorations(scroll: boolean): { total: number; current: number } {
    if (this.findMatches.length === 0) {
      this.view.dispatch({ effects: setFindDecorations.of(Decoration.none) });
      return { total: 0, current: 0 };
    }
    const marks = this.findMatches.map((m, idx) =>
      Decoration.mark({
        class: idx === this.findActiveIdx ? 'pm-find-match-active' : 'pm-find-match',
      }).range(m.from, m.to)
    );
    const active = this.findMatches[this.findActiveIdx];
    this.view.dispatch({
      effects: setFindDecorations.of(Decoration.set(marks)),
      selection: scroll && active ? { anchor: active.from, head: active.to } : undefined,
      scrollIntoView: scroll,
    });
    return { total: this.findMatches.length, current: this.findActiveIdx + 1 };
  }

  public destroy() {
    this.view.destroy();
  }
}
