import { Plugin, PluginKey, TextSelection, type EditorState } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import type { MarkType } from 'prosemirror-model';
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

interface InlineMdToken {
  kind: 'strong' | 'em' | 'strike' | 'highlight' | 'code' | 'math';
  from: number; // absolute doc pos of opening marker start
  to: number;   // absolute doc pos of closing marker end
  delimLen: number;
  inner: string;
}

const INLINE_PATTERNS: Array<{
  kind: InlineMdToken['kind'];
  delimLen: number;
  regex: RegExp;
}> = [
  { kind: 'strong', delimLen: 2, regex: /\*\*([^\s*](?:[^*\n]*?[^\s*])?)\*\*/g },
  { kind: 'strong', delimLen: 2, regex: /__([^\s_](?:[^_\n]*?[^\s_])?)__/g },
  { kind: 'strike', delimLen: 2, regex: /~~([^\s~](?:[^~\n]*?[^\s~])?)~~/g },
  { kind: 'highlight', delimLen: 2, regex: /==([^\s=](?:[^=\n]*?[^\s=])?)==/g },
  { kind: 'code', delimLen: 1, regex: /`([^`\n]+)`/g },
  { kind: 'math', delimLen: 1, regex: /(?<!\$)\$([^\s$](?:[^$\n]*?[^\s$])?)\$(?!\$)/g },
  { kind: 'em', delimLen: 1, regex: /(?<!\*)\*([^\s*](?:[^*\n]*?[^\s*])?)\*(?!\*)/g },
  { kind: 'em', delimLen: 1, regex: /(?<![A-Za-z0-9_])_([^\s_](?:[^_\n]*?[^\s_])?)_(?![A-Za-z0-9_])/g },
];

/**
 * Scan raw text nodes in the document (excluding code blocks and inline-code-marked text)
 * for completed inline Markdown tokens such as **bold**, *italic*, ~~strike~~, ==mark==, `code`, $math$.
 */
function findInlineMdTokens(doc: EditorState['doc']): InlineMdToken[] {
  const tokens: InlineMdToken[] = [];

  doc.descendants((node, pos) => {
    if (node.type === S.nodes.code_block) return false;
    if (!node.isText || !node.text) return;
    if (node.marks.some((m) => m.type === S.marks.code)) return;

    const text = node.text;
    const occupied: Array<[number, number]> = [];

    for (const pat of INLINE_PATTERNS) {
      pat.regex.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = pat.regex.exec(text)) !== null) {
        const start = m.index;
        const end = start + m[0].length;
        const inner = m[1];
        if (!inner) continue;
        // Skip overlaps with already-matched higher-priority tokens (e.g. **bold** vs *italic*)
        if (occupied.some(([s, e]) => start < e && end > s)) continue;
        occupied.push([start, end]);
        tokens.push({
          kind: pat.kind,
          from: pos + start,
          to: pos + end,
          delimLen: pat.delimLen,
          inner,
        });
      }
    }
  });

  tokens.sort((a, b) => a.from - b.from);
  return tokens;
}

function getMarkForKind(kind: InlineMdToken['kind']): MarkType | null {
  switch (kind) {
    case 'strong':
      return S.marks.strong;
    case 'em':
      return S.marks.em;
    case 'strike':
      return S.marks.strike;
    case 'highlight':
      return S.marks.highlight;
    case 'code':
      return S.marks.code;
    default:
      return null;
  }
}

function convertTokenInTr(
  tr: EditorState['tr'],
  token: InlineMdToken,
  placeCursorAfter: boolean
): void {
  if (token.kind === 'math') {
    const mathNode = S.nodes.math_inline.create({ latex: token.inner });
    tr.replaceWith(token.from, token.to, mathNode);
    if (placeCursorAfter) {
      tr.setSelection(TextSelection.create(tr.doc, token.from + mathNode.nodeSize));
    }
    return;
  }

  const markType = getMarkForKind(token.kind);
  if (!markType) return;
  const textNode = S.text(token.inner, [markType.create()]);
  tr.replaceWith(token.from, token.to, textNode);
  tr.removeStoredMark(markType);
  if (placeCursorAfter) {
    tr.setSelection(TextSelection.create(tr.doc, token.from + token.inner.length));
    tr.setStoredMarks([]);
  }
}

export function createAutoPairPlugin(opts: AutoPairOptions) {
  return new Plugin({
    key: autoPairKey,

    // Convert any completed inline Markdown token (like **bold**) automatically once the cursor leaves it
    appendTransaction(transactions, _oldState, newState) {
      // Never mutate while IME composition is active (handled right after composition finishes)
      if (transactions.some((tr) => tr.getMeta('composition'))) return null;
      const changedOrMoved = transactions.some((tr) => tr.docChanged || tr.selectionSet);
      if (!changedOrMoved) return null;

      const tokens = findInlineMdTokens(newState.doc);
      if (tokens.length === 0) return null;

      const { from: selFrom, to: selTo } = newState.selection;
      // Convert tokens where cursor is strictly outside [token.from, token.to]
      const ready = tokens.filter((tok) => selTo < tok.from || selFrom > tok.to);
      if (ready.length === 0) return null;

      const tr = newState.tr;
      // Apply in reverse order so earlier positions stay valid
      for (let i = ready.length - 1; i >= 0; i--) {
        convertTokenInTr(tr, ready[i], false);
      }
      tr.setStoredMarks([]);
      return tr;
    },

    props: {
      // Typora-style live visual preview while typing inside **bold**, *italic*, ~~strike~~, ==mark==, `code`, $math$!
      decorations(state) {
        const tokens = findInlineMdTokens(state.doc);
        if (tokens.length === 0) return DecorationSet.empty;

        const decos: Decoration[] = [];
        for (const tok of tokens) {
          const innerFrom = tok.from + tok.delimLen;
          const innerTo = tok.to - tok.delimLen;
          if (innerFrom >= innerTo) continue;

          decos.push(
            Decoration.inline(tok.from, innerFrom, { class: 'md-syntax-marker' }),
            Decoration.inline(innerFrom, innerTo, { class: `md-live-${tok.kind}` }),
            Decoration.inline(innerTo, tok.to, { class: 'md-syntax-marker' })
          );
        }
        return DecorationSet.create(state.doc, decos);
      },

      handleTextInput(view, from, to, text) {
        if (text.length !== 1) return false;
        const state = view.state;
        const { $from } = state.selection;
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
          if (hasSelection && BRACKET_PAIRS[text]) {
            const close = BRACKET_PAIRS[text];
            const selected = state.doc.textBetween(from, to, '\n');
            const tr = state.tr.insertText(`${text}${selected}${close}`, from, to);
            tr.setSelection(TextSelection.create(tr.doc, from + 1, from + 1 + selected.length));
            view.dispatch(tr);
            return true;
          }

          if (!hasSelection && CLOSING_BRACKETS.has(text) && charAfter === text) {
            const isSymmetricQuote = text === '"' || text === "'";
            if (!isSymmetricQuote || charBefore !== '\\') {
              const tr = state.tr.setSelection(TextSelection.create(state.doc, from + 1));
              view.dispatch(tr);
              return true;
            }
          }

          if (!hasSelection && BRACKET_PAIRS[text]) {
            const close = BRACKET_PAIRS[text];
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
          if (hasSelection && MD_SINGLE_PAIRS[text]) {
            const selected = state.doc.textBetween(from, to, '\n');
            if (text === '*') {
              view.dispatch(state.tr.addMark(from, to, S.marks.em.create()));
              return true;
            }
            if (text === '`') {
              view.dispatch(state.tr.addMark(from, to, S.marks.code.create()));
              return true;
            }
            if (text === '~') {
              view.dispatch(state.tr.addMark(from, to, S.marks.subscript.create()));
              return true;
            }
            if (text === '$') {
              view.dispatch(state.tr.replaceWith(from, to, S.nodes.math_inline.create({ latex: selected })));
              return true;
            }
            const tr = state.tr.insertText(`${text}${selected}${text}`, from, to);
            tr.setSelection(TextSelection.create(tr.doc, from + 1, from + 1 + selected.length));
            view.dispatch(tr);
            return true;
          }

          // Second `=` completes `==|==` highlight pair
          if (!hasSelection && text === '=' && charBefore === '=' && charAfter !== '=') {
            const tr = state.tr.insertText('===', from, to);
            tr.setSelection(TextSelection.create(tr.doc, from + 1));
            view.dispatch(tr);
            return true;
          }

          // Closing `==mark|==` by typing `=` -> convert to highlight mark
          if (!hasSelection && text === '=' && charAfter === '=' && charAfter2 === '=') {
            const tokens = findInlineMdTokens(state.doc);
            const hit = tokens.find((tok) => tok.kind === 'highlight' && tok.to === from + 2);
            if (hit) {
              const tr = state.tr;
              convertTokenInTr(tr, hit, true);
              view.dispatch(tr);
              return true;
            }
          }

          if (!hasSelection && MD_SINGLE_PAIRS[text]) {
            if (text === '_' && isWordChar(charBefore)) {
              return false;
            }

            // Inside EMPTY pair *|*, _|_, ~|~, $|$ -> expand to **|**, __|__, ~~|~~, $$|$$
            if (DOUBLE_EXPANDABLE.has(text) && charBefore === text && charAfter === text) {
              const tr = state.tr.insertText(`${text}${text}`, from, to);
              tr.setSelection(TextSelection.create(tr.doc, from + 1));
              view.dispatch(tr);
              return true;
            }

            // Right before closing delimiter(s) of a filled token (e.g. **bold|** + `*`) -> convert immediately!
            if (charAfter === text) {
              const tokens = findInlineMdTokens(state.doc);
              const dblHit =
                charAfter2 === text
                  ? tokens.find((tok) => tok.delimLen === 2 && tok.to === from + 2)
                  : undefined;
              if (dblHit) {
                const tr = state.tr;
                convertTokenInTr(tr, dblHit, true);
                view.dispatch(tr);
                return true;
              }
              const singleHit = tokens.find((tok) => tok.delimLen === 1 && tok.to === from + 1);
              if (singleHit) {
                const tr = state.tr;
                convertTokenInTr(tr, singleHit, true);
                view.dispatch(tr);
                return true;
              }
              const tr = state.tr.setSelection(TextSelection.create(state.doc, from + 1));
              view.dispatch(tr);
              return true;
            }

            // Insert new single Markdown symbol pair (*|*, _|_, `|`, ~|~, $|$)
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
        const state = view.state;
        const { from, empty, $from } = state.selection;
        if (!empty || $from.parent.type === S.nodes.code_block) return false;

        // Pressing Right Arrow right before closing delimiter of **bold|** / *italic|* / etc. converts and exits cleanly!
        if (event.key === 'ArrowRight' && !event.shiftKey && !event.ctrlKey && !event.altKey) {
          const tokens = findInlineMdTokens(state.doc);
          const hit = tokens.find((tok) => from === tok.to - tok.delimLen);
          if (hit) {
            event.preventDefault();
            const tr = state.tr;
            convertTokenInTr(tr, hit, true);
            view.dispatch(tr);
            return true;
          }
        }

        // Pressing Enter while inside a completed token converts it cleanly before creating the new paragraph
        if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.altKey) {
          const tokens = findInlineMdTokens(state.doc);
          const hit = tokens.find((tok) => from >= tok.from && from <= tok.to);
          if (hit) {
            const tr = state.tr;
            convertTokenInTr(tr, hit, true);
            view.dispatch(tr);
            // Allow default Enter handler to split the paragraph right after conversion
            return false;
          }
        }

        // Smart Backspace pair deletion
        if (event.key === 'Backspace') {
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
        }

        return false;
      },
    },
  });
}
