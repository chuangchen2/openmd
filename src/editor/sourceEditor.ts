import { EditorState, Compartment } from '@codemirror/state';
import { EditorView, lineNumbers, highlightActiveLine, keymap } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { oneDark } from '@codemirror/theme-one-dark';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';

export class SourceCodeEditor {
  private view: EditorView;
  private themeCompartment = new Compartment();
  private suppressChange = false;
  private onChangeCb: (markdown: string) => void;

  constructor(mount: HTMLElement, initialText: string, isDark: boolean, onChange: (md: string) => void) {
    this.onChangeCb = onChange;

    const state = EditorState.create({
      doc: initialText,
      extensions: [
        lineNumbers(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        history(),
        markdown({ codeLanguages: languages }),
        keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap]),
        EditorView.lineWrapping,
        this.themeCompartment.of(isDark ? oneDark : []),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !this.suppressChange) {
            this.onChangeCb(update.state.doc.toString());
          }
        }),
      ],
    });

    this.view = new EditorView({ state, parent: mount });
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
      effects: this.themeCompartment.reconfigure(isDark ? oneDark : []),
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

  public destroy() {
    this.view.destroy();
  }
}
