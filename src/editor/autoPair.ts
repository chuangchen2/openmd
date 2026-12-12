import { Plugin, PluginKey, TextSelection } from 'prosemirror-state';
import { typoraSchema } from './schema';

const S = typoraSchema;

export interface AutoPairOptions {
  getAutoPairBrackets: () => boolean;
  getAutoPairMarkdown: () => boolean;
}

export const BRACKET_PAIRS: Record<string, string> = {
  '(': ')',
  '[': ']',
  '{': '}',
  '"': '"',
  "'": "'",
  '（': '）',
  '【': '】',
  '《': '》',
  '“': '”',
  '‘': '’',
};

export const CLOSING_BRACKETS = new Set(Object.values(BRACKET_PAIRS));

export const MD_SINGLE_PAIRS: Record<string, string> = {
  '*': '*',
  '_': '_',
  '`': '`',
  '~': '~',
  '$': '$',
};

const DOUBLE_EXPANDABLE = new Set(['*', '_', '~', '$']);
const autoPairKey = new PluginKey('openmd-auto-pair');

function isWordChar(ch: string): boolean {
  return /[A-Za-z0-9\u4E00-\u9FFF]/.test(ch);
}

export function createAutoPairPlugin(opts: AutoPairOptions) {
  return new Plugin({
    key: autoPairKey,
    props: {
      handleTextInput(view, from, to, text) {
        if (text.length !== 1) return false;
        const state = view.state;
        const { $from } = state.selection;
        // Skip inside code_block (handled by CodeFenceNodeView)
        if ($from.parent.type === S.nodes.code_block) return false;

        const bracketsOn = opts.getAutoPairBrackets();
        const mdOn = opts.getAutoPairMarkdown();
        const hasSelection = from !== to;

        const parentOffset = $from.parentOffset;
        const parentText = $from.parent.textBetween(0, $from.parent.content.size, '\n', '\0');
        const charBefore = parentOffset > 0 ? parentText[parentOffset - 1] : '';
        const charAfter = parentOffset < parentText.length ? parentText[parentOffset] : '';
        const charAfter2 = parentOffset + 1 < parentText.length ? parentText[parentOffset + 1] : '';

        // ------------------------------------------------------------------
        // 1. Brackets & Quotes Auto-Pair
        // ------------------------------------------------------------------
        if (bracketsOn) {
          // Wrap selection with bracket/quote pair
          if (hasSelection && BRACKET_PAIRS[text]) {
            const close = BRACKET_PAIRS[text];
            const selected = state.doc.textBetween(from, to, '\n');
            const tr = state.tr.insertText(`${text}${selected}${close}`, from, to);
            tr.setSelection(TextSelection.create(tr.doc, from + 1, from + 1 + selected.length));
            view.dispatch(tr);
            return true;
          }

          // Skip over existing closing bracket/quote
          if (!hasSelection && CLOSING_BRACKETS.has(text) && charAfter === text) {
            const isSymmetricQuote = text === '"' || text === "'";
            if (!isSymmetricQuote || charBefore !== '\\') {
              const tr = state.tr.setSelection(TextSelection.create(state.doc, from + 1));
              view.dispatch(tr);
              return true;
            }
          }

          // Insert bracket/quote pair
          if (!hasSelection && BRACKET_PAIRS[text]) {
            const close = BRACKET_PAIRS[text];
            // Avoid auto-pairing apostrophe/quote right after a word char (e.g., don't)
            if ((text === "'" || text === '"') && (isWordChar(charBefore) || charBefore === '\\')) {
              return false;
            }
            const tr = state.tr.insertText(`${text}${close}`, from, to);
            tr.setSelection(TextSelection.create(tr.doc, from + 1));
            view.dispatch(tr);
            return true;
          }
        }

        // ------------------------------------------------------------------
        // 2. Markdown Symbol Auto-Pair (*, _, `, ~, ==, $)
        // ------------------------------------------------------------------
        if (mdOn) {
          // Wrap selection with Markdown symbol
          if (hasSelection && MD_SINGLE_PAIRS[text]) {
            const selected = state.doc.textBetween(from, to, '\n');
            if (text === '*') {
              const tr = state.tr.addMark(from, to, S.marks.em.create());
              view.dispatch(tr);
              return true;
            }
            if (text === '`') {
              const tr = state.tr.addMark(from, to, S.marks.code.create());
              view.dispatch(tr);
              return true;
            }
            if (text === '~') {
              const tr = state.tr.addMark(from, to, S.marks.subscript.create());
              view.dispatch(tr);
              return true;
            }
            if (text === '$') {
              const tr = state.tr.replaceWith(from, to, S.nodes.math_inline.create({ latex: selected }));
              view.dispatch(tr);
              return true;
            }
            const tr = state.tr.insertText(`${text}${selected}${text}`, from, to);
            tr.setSelection(TextSelection.create(tr.doc, from + 1, from + 1 + selected.length));
            view.dispatch(tr);
            return true;
          }

          // Special case: second `=` completes `==|==` highlight pair
          if (!hasSelection && text === '=' && charBefore === '=' && charAfter !== '=') {
            const tr = state.tr.insertText('===', from, to);
            tr.setSelection(TextSelection.create(tr.doc, from + 1));
            view.dispatch(tr);
            return true;
          }

          // Closing `==mark|==` by typing `=` -> convert to highlight mark!
          if (!hasSelection && text === '=' && charAfter === '=' && charAfter2 === '=') {
            const textBefore = parentText.slice(0, parentOffset);
            const openIdx = textBefore.lastIndexOf('==');
            if (openIdx !== -1 && openIdx < parentOffset - 2) {
              const inner = textBefore.slice(openIdx + 2);
              const blockStart = $from.start();
              const tr = state.tr.replaceWith(
                blockStart + openIdx,
                from + 2,
                S.text(inner, [S.marks.highlight.create()])
              );
              tr.removeStoredMark(S.marks.highlight);
              view.dispatch(tr);
              return true;
            }
          }

          if (!hasSelection && MD_SINGLE_PAIRS[text]) {
            // Avoid auto-pairing `_` inside snake_case identifiers
            if (text === '_' && isWordChar(charBefore)) {
              return false;
            }

            // Case A: Inside an EMPTY pair like *|*, _|_, ~|~, $|$ -> expand to **|** / __|__ / ~~|~~ / $$|$$
            if (DOUBLE_EXPANDABLE.has(text) && charBefore === text && charAfter === text) {
              const tr = state.tr.insertText(`${text}${text}`, from, to);
              tr.setSelection(TextSelection.create(tr.doc, from + 1));
              view.dispatch(tr);
              return true;
            }

            // Case B: Cursor right before auto-paired closing symbol(s) with content -> convert to rendered Markdown!
            if (charAfter === text) {
              const textBefore = parentText.slice(0, parentOffset);
              const blockStart = $from.start();

              // Double-delimiter close: **text|**, __text|__, ~~text|~~
              if (charAfter2 === text && (text === '*' || text === '_' || text === '~')) {
                const dbl = text + text;
                const openIdx = textBefore.lastIndexOf(dbl);
                if (openIdx !== -1 && openIdx + 2 < parentOffset) {
                  const inner = textBefore.slice(openIdx + 2);
                  const markType = text === '~' ? S.marks.strike : S.marks.strong;
                  const tr = state.tr.replaceWith(
                    blockStart + openIdx,
                    from + 2,
                    S.text(inner, [markType.create()])
                  );
                  tr.removeStoredMark(markType);
                  view.dispatch(tr);
                  return true;
                }
              }

              // Single-delimiter close: *text|*, _text|_, `code|`, ~sub|~, $math|$
              const openIdx = textBefore.lastIndexOf(text);
              if (openIdx !== -1 && openIdx + 1 < parentOffset && textBefore[openIdx - 1] !== text) {
                const inner = textBefore.slice(openIdx + 1);
                if (text === '$') {
                  const tr = state.tr.replaceWith(
                    blockStart + openIdx,
                    from + 1,
                    S.nodes.math_inline.create({ latex: inner })
                  );
                  view.dispatch(tr);
                  return true;
                }
                const markType =
                  text === '`'
                    ? S.marks.code
                    : text === '~'
                      ? S.marks.subscript
                      : S.marks.em;
                const tr = state.tr.replaceWith(
                  blockStart + openIdx,
                  from + 1,
                  S.text(inner, [markType.create()])
                );
                tr.removeStoredMark(markType);
                view.dispatch(tr);
                return true;
              }

              // Otherwise skip over the closing symbol cleanly
              const tr = state.tr.setSelection(TextSelection.create(state.doc, from + 1));
              view.dispatch(tr);
              return true;
            }

            // Case C: Insert new Markdown symbol pair (e.g. * -> *|*, _ -> _|_, ` -> `|`, ~ -> ~|~, $ -> $|$)
            // Avoid breaking triple-backtick code fence trigger ``` when two backticks already precede cursor
            if (text === '`' && charBefore === '`') {
              return false;
            }
            const tr = state.tr.insertText(`${text}${text}`, from, to);
            tr.setSelection(TextSelection.create(tr.doc, from + 1));
            view.dispatch(tr);
            return true;
          }
        }

        return false;
      },

      handleKeyDown(view, event) {
        if (event.key !== 'Backspace') return false;
        const state = view.state;
        const { from, empty, $from } = state.selection;
        if (!empty || $from.parent.type === S.nodes.code_block) return false;

        const parentOffset = $from.parentOffset;
        const parentText = $from.parent.textBetween(0, $from.parent.content.size, '\n', '\0');
        if (parentOffset === 0 || parentOffset >= parentText.length) return false;

        const charBefore = parentText[parentOffset - 1];
        const charAfter = parentText[parentOffset];

        const isBracketPair = opts.getAutoPairBrackets() && BRACKET_PAIRS[charBefore] === charAfter;
        const isMdPair =
          opts.getAutoPairMarkdown() &&
          (MD_SINGLE_PAIRS[charBefore] === charAfter ||
            (charBefore === '=' && charAfter === '='));

        if (isBracketPair || isMdPair) {
          event.preventDefault();
          view.dispatch(state.tr.delete(from - 1, from + 1));
          return true;
        }
        return false;
      },
    },
  });
}
