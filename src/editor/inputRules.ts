import {
  inputRules,
  wrappingInputRule,
  textblockTypeInputRule,
  InputRule,
} from 'prosemirror-inputrules';
import { typoraSchema } from './schema';
import type { MarkType } from 'prosemirror-model';

const S = typoraSchema;

function inlineMarkRule(regex: RegExp, markType: MarkType): InputRule {
  return new InputRule(regex, (state, match, start, end) => {
    const content = match[1];
    if (!content) return null;
    const tr = state.tr;
    tr.replaceWith(start, end, S.text(content, [markType.create()]));
    tr.removeStoredMark(markType);
    return tr;
  });
}

export function buildTyporaInputRules(smartPunctuation = false) {
  const rules: InputRule[] = [
    // Headings: # .. ###### + space
    textblockTypeInputRule(/^(#{1,6})\s$/, S.nodes.heading, (match) => ({
      level: match[1].length,
    })),

    // Blockquote: > + space
    wrappingInputRule(/^\s*>\s$/, S.nodes.blockquote),

    // Callout: [!NOTE] + space
    new InputRule(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s$/i, (state, match, start, end) => {
      const kind = match[1].toLowerCase();
      const $start = state.doc.resolve(start);
      const tr = state.tr.delete(start, end);
      const callout = S.nodes.callout.create({ kind }, [S.nodes.paragraph.create()]);
      return tr.replaceRangeWith($start.before($start.depth), $start.after($start.depth), callout);
    }),

    // Task list: - [ ] or - [x] + space
    new InputRule(/^[-*+]\s\[([ xX])\]\s$/, (state, match, start, end) => {
      const checked = match[1].toLowerCase() === 'x';
      const $start = state.doc.resolve(start);
      const taskList = S.nodes.task_list.create(null, [
        S.nodes.task_item.create({ checked }, [S.nodes.paragraph.create()]),
      ]);
      const tr = state.tr.replaceRangeWith(
        $start.before($start.depth),
        $start.after($start.depth),
        taskList
      );
      return tr;
    }),

    // Bullet list: - / * / + + space
    wrappingInputRule(/^\s*([-+*])\s$/, S.nodes.bullet_list),

    // Ordered list: 1. + space
    wrappingInputRule(
      /^(\d+)\.\s$/,
      S.nodes.ordered_list,
      (match) => ({ order: +match[1] }),
      (match, node) => node.childCount + node.attrs.order === +match[1]
    ),

    // Horizontal rule: --- or *** or ___ + space
    new InputRule(/^(?:---|\*\*\*|___)\s$/, (state, _match, start, end) => {
      const tr = state.tr.replaceWith(start - 1, end, [
        S.nodes.horizontal_rule.create(),
        S.nodes.paragraph.create(),
      ]);
      return tr;
    }),

    // Code fence or Mermaid block: ```lang + space/enter
    new InputRule(/^```([a-zA-Z0-9_+-]*)\s$/, (state, match, start, end) => {
      const lang = (match[1] || '').trim();
      const $start = state.doc.resolve(start);
      if (lang.toLowerCase() === 'mermaid') {
        const node = S.nodes.mermaid_block.create({
          code: 'graph TD\n    A[Start] --> B[End]',
        });
        return state.tr.replaceRangeWith($start.before($start.depth), $start.after($start.depth), node);
      }
      if (lang.toLowerCase() === 'math') {
        const node = S.nodes.math_block.create({ latex: 'E = mc^2' });
        return state.tr.replaceRangeWith($start.before($start.depth), $start.after($start.depth), node);
      }
      const node = S.nodes.code_block.create({ lang });
      return state.tr.replaceRangeWith($start.before($start.depth), $start.after($start.depth), node);
    }),

    // Display Math Block: $$ + space
    new InputRule(/^\$\$\s$/, (state, _match, start) => {
      const $start = state.doc.resolve(start);
      const node = S.nodes.math_block.create({ latex: '' });
      return state.tr.replaceRangeWith($start.before($start.depth), $start.after($start.depth), node);
    }),

    // [TOC] + space
    new InputRule(/^\[TOC\]\s$/i, (state, _match, start) => {
      const $start = state.doc.resolve(start);
      const node = S.nodes.toc_block.create();
      return state.tr.replaceRangeWith($start.before($start.depth), $start.after($start.depth), node);
    }),

    // Inline formatting input rules (Typora seamless live conversion!)
    inlineMarkRule(/\*\*([^*\n]+)\*\*$/, S.marks.strong),
    inlineMarkRule(/__([^_\n]+)__$/, S.marks.strong),
    inlineMarkRule(/(?:^|[^*])\*([^*\n]+)\*$/, S.marks.em),
    inlineMarkRule(/~~([^~\n]+)~~$/, S.marks.strike),
    inlineMarkRule(/==([^=\n]+)==$/, S.marks.highlight),
    inlineMarkRule(/`([^`\n]+)`$/, S.marks.code),
    inlineMarkRule(/\^([^\s^\n]+)\^$/, S.marks.superscript),
    inlineMarkRule(/(?:^|[^~])~([^\s~\n]+)~$/, S.marks.subscript),

    // Inline Math: $expr$
    new InputRule(/(?:^|[^$])\$([^\s$][^$\n]*?)\$$/, (state, match, start, end) => {
      const full = match[0];
      const offset = full.startsWith('$') ? 0 : 1;
      return state.tr.replaceWith(
        start + offset,
        end,
        S.nodes.math_inline.create({ latex: match[1] })
      );
    }),

    // Inline Link: [label](url)
    new InputRule(/(?:^|[^!])\[([^\]]+)\]\(([^)\s]+)\)$/, (state, match, start, end) => {
      const full = match[0];
      const offset = full.startsWith('[') ? 0 : 1;
      const linkMark = S.marks.link.create({ href: match[2], title: '' });
      return state.tr.replaceWith(start + offset, end, S.text(match[1], [linkMark]));
    }),

    // Inline Image: ![alt](src)
    new InputRule(/!\[([^\]]*)\]\(([^)\s]+)\)$/, (state, match, start, end) => {
      return state.tr.replaceWith(
        start,
        end,
        S.nodes.image.create({ alt: match[1], src: match[2], title: '' })
      );
    }),
  ];

  if (smartPunctuation) {
    rules.push(
      new InputRule(/---$/, (state, _m, start, end) => state.tr.insertText('—', start, end)),
      new InputRule(/--$/, (state, _m, start, end) => state.tr.insertText('–', start, end)),
      new InputRule(/\.\.\.$/, (state, _m, start, end) => state.tr.insertText('…', start, end))
    );
  }

  return inputRules({ rules });
}
