import { Schema, type NodeSpec, type MarkSpec } from 'prosemirror-model';
import { tableNodes } from 'prosemirror-tables';

const pmTableNodes = tableNodes({
  tableGroup: 'block',
  cellContent: 'block+',
  cellAttributes: {
    align: {
      default: null,
      getFromDOM(dom) {
        return (dom as HTMLElement).style.textAlign || null;
      },
      setDOMAttr(value, attrs) {
        if (value) {
          attrs.style = (attrs.style ? attrs.style + ';' : '') + `text-align:${value}`;
        }
      },
    },
  },
});

const nodes: Record<string, NodeSpec> = {
  doc: {
    content: 'block+',
  },

  paragraph: {
    content: 'inline*',
    group: 'block',
    parseDOM: [{ tag: 'p' }],
    toDOM() {
      return ['p', 0];
    },
  },

  heading: {
    attrs: { level: { default: 1 } },
    content: 'inline*',
    group: 'block',
    defining: true,
    parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({
      tag: `h${level}`,
      attrs: { level },
    })),
    toDOM(node) {
      return [`h${node.attrs.level}`, 0];
    },
  },

  blockquote: {
    content: 'block+',
    group: 'block',
    defining: true,
    parseDOM: [{ tag: 'blockquote' }],
    toDOM() {
      return ['blockquote', 0];
    },
  },

  callout: {
    attrs: { kind: { default: 'note' } },
    content: 'block+',
    group: 'block',
    defining: true,
    parseDOM: [
      {
        tag: 'div.callout-block',
        getAttrs(dom) {
          const el = dom as HTMLElement;
          return { kind: el.dataset.kind || 'note' };
        },
      },
    ],
    toDOM(node) {
      return ['div', { class: `callout-block callout-${node.attrs.kind}`, 'data-kind': node.attrs.kind }, 0];
    },
  },

  horizontal_rule: {
    group: 'block',
    parseDOM: [{ tag: 'hr' }],
    toDOM() {
      return ['hr'];
    },
  },

  code_block: {
    attrs: { lang: { default: '' } },
    content: 'text*',
    marks: '',
    group: 'block',
    code: true,
    defining: true,
    parseDOM: [
      {
        tag: 'pre',
        preserveWhitespace: 'full',
        getAttrs(dom) {
          const el = dom as HTMLElement;
          const code = el.querySelector('code');
          const cls = code?.className || '';
          const match = cls.match(/language-([\w-]+)/);
          return { lang: el.dataset.lang || match?.[1] || '' };
        },
      },
    ],
    toDOM(node) {
      return ['pre', { 'data-lang': node.attrs.lang }, ['code', 0]];
    },
  },

  math_block: {
    attrs: { latex: { default: '' } },
    group: 'block',
    atom: true,
    selectable: true,
    parseDOM: [
      {
        tag: 'div.math-display',
        getAttrs(dom) {
          const txt = (dom as HTMLElement).textContent || '';
          return { latex: txt.replace(/^\$\$|\$\$$/g, '').trim() };
        },
      },
    ],
    toDOM(node) {
      return ['div', { class: 'math-display' }, `$$${node.attrs.latex}$$`];
    },
  },

  mermaid_block: {
    attrs: { code: { default: '' } },
    group: 'block',
    atom: true,
    selectable: true,
    parseDOM: [
      {
        tag: 'div.mermaid',
        getAttrs(dom) {
          return { code: (dom as HTMLElement).textContent || '' };
        },
      },
    ],
    toDOM(node) {
      return ['div', { class: 'mermaid' }, node.attrs.code];
    },
  },

  front_matter: {
    attrs: { yaml: { default: '' } },
    group: 'block',
    atom: true,
    selectable: true,
    parseDOM: [
      {
        tag: 'pre.md-meta-block',
        getAttrs(dom) {
          return { yaml: (dom as HTMLElement).textContent || '' };
        },
      },
    ],
    toDOM(node) {
      return ['pre', { class: 'md-meta-block' }, node.attrs.yaml];
    },
  },

  toc_block: {
    group: 'block',
    atom: true,
    selectable: true,
    parseDOM: [{ tag: 'nav.md-toc' }],
    toDOM() {
      return ['nav', { class: 'md-toc' }, '[TOC]'];
    },
  },

  footnote_def: {
    attrs: { label: { default: '1' } },
    content: 'inline*',
    group: 'block',
    defining: true,
    parseDOM: [
      {
        tag: 'div.footnote-def',
        getAttrs(dom) {
          return { label: (dom as HTMLElement).dataset.label || '1' };
        },
      },
    ],
    toDOM(node) {
      return ['div', { class: 'footnote-def-widget', 'data-label': node.attrs.label }, 0];
    },
  },

  bullet_list: {
    content: 'list_item+',
    group: 'block',
    parseDOM: [{ tag: 'ul:not(.task-list)' }],
    toDOM() {
      return ['ul', 0];
    },
  },

  ordered_list: {
    attrs: { order: { default: 1 } },
    content: 'list_item+',
    group: 'block',
    parseDOM: [
      {
        tag: 'ol',
        getAttrs(dom) {
          const start = (dom as HTMLElement).getAttribute('start');
          return { order: start ? +start : 1 };
        },
      },
    ],
    toDOM(node) {
      return node.attrs.order === 1 ? ['ol', 0] : ['ol', { start: node.attrs.order }, 0];
    },
  },

  list_item: {
    content: 'paragraph block*',
    defining: true,
    parseDOM: [{ tag: 'li:not(.task-item)' }],
    toDOM() {
      return ['li', 0];
    },
  },

  task_list: {
    content: 'task_item+',
    group: 'block',
    parseDOM: [{ tag: 'ul.task-list' }],
    toDOM() {
      return ['ul', { class: 'task-list' }, 0];
    },
  },

  task_item: {
    attrs: { checked: { default: false } },
    content: 'paragraph block*',
    defining: true,
    parseDOM: [
      {
        tag: 'li.task-item',
        getAttrs(dom) {
          return { checked: (dom as HTMLElement).classList.contains('checked') };
        },
      },
    ],
    toDOM(node) {
      return ['li', { class: `task-item${node.attrs.checked ? ' checked' : ''}` }, 0];
    },
  },

  // Inline nodes
  text: {
    group: 'inline',
  },

  hard_break: {
    inline: true,
    group: 'inline',
    selectable: false,
    parseDOM: [{ tag: 'br' }],
    toDOM() {
      return ['br'];
    },
  },

  image: {
    inline: true,
    attrs: {
      src: { default: '' },
      alt: { default: '' },
      title: { default: '' },
      width: { default: null },
    },
    group: 'inline',
    draggable: true,
    parseDOM: [
      {
        tag: 'img[src]',
        getAttrs(dom) {
          const el = dom as HTMLImageElement;
          return {
            src: el.getAttribute('src') || '',
            alt: el.getAttribute('alt') || '',
            title: el.getAttribute('title') || '',
            width: el.getAttribute('width') || null,
          };
        },
      },
    ],
    toDOM(node) {
      const attrs: Record<string, string> = { src: node.attrs.src, alt: node.attrs.alt };
      if (node.attrs.title) attrs.title = node.attrs.title;
      if (node.attrs.width) attrs.width = String(node.attrs.width);
      return ['img', attrs];
    },
  },

  math_inline: {
    inline: true,
    group: 'inline',
    atom: true,
    attrs: { latex: { default: '' } },
    parseDOM: [
      {
        tag: 'span.math-inline',
        getAttrs(dom) {
          const txt = (dom as HTMLElement).textContent || '';
          return { latex: txt.replace(/^\$|\$$/g, '') };
        },
      },
    ],
    toDOM(node) {
      return ['span', { class: 'math-inline' }, `$${node.attrs.latex}$`];
    },
  },

  footnote_ref: {
    inline: true,
    group: 'inline',
    atom: true,
    attrs: { label: { default: '1' } },
    parseDOM: [
      {
        tag: 'sup.footnote-ref',
        getAttrs(dom) {
          return { label: ((dom as HTMLElement).textContent || '1').replace(/[\[\]]/g, '') };
        },
      },
    ],
    toDOM(node) {
      return ['sup', { class: 'footnote-ref' }, `[${node.attrs.label}]`];
    },
  },

  ...pmTableNodes,
};

const marks: Record<string, MarkSpec> = {
  link: {
    attrs: {
      href: { default: '' },
      title: { default: '' },
    },
    inclusive: false,
    parseDOM: [
      {
        tag: 'a[href]',
        getAttrs(dom) {
          const el = dom as HTMLAnchorElement;
          return { href: el.getAttribute('href') || '', title: el.getAttribute('title') || '' };
        },
      },
    ],
    toDOM(node) {
      const attrs: Record<string, string> = { href: node.attrs.href };
      if (node.attrs.title) attrs.title = node.attrs.title;
      return ['a', attrs, 0];
    },
  },

  em: {
    parseDOM: [{ tag: 'i' }, { tag: 'em' }, { style: 'font-style=italic' }],
    toDOM() {
      return ['em', 0];
    },
  },

  strong: {
    parseDOM: [
      { tag: 'strong' },
      { tag: 'b' },
      { style: 'font-weight', getAttrs: (v) => (/^(bold(er)?|[5-9]\d{2,})$/.test(String(v)) ? null : false) },
    ],
    toDOM() {
      return ['strong', 0];
    },
  },

  underline: {
    parseDOM: [{ tag: 'u' }, { style: 'text-decoration=underline' }],
    toDOM() {
      return ['u', 0];
    },
  },

  strike: {
    parseDOM: [{ tag: 'del' }, { tag: 's' }, { tag: 'strike' }],
    toDOM() {
      return ['del', 0];
    },
  },

  highlight: {
    parseDOM: [{ tag: 'mark' }],
    toDOM() {
      return ['mark', 0];
    },
  },

  code: {
    excludes: '_',
    parseDOM: [{ tag: 'code' }],
    toDOM() {
      return ['code', 0];
    },
  },

  superscript: {
    excludes: 'subscript',
    parseDOM: [{ tag: 'sup' }],
    toDOM() {
      return ['sup', 0];
    },
  },

  subscript: {
    excludes: 'superscript',
    parseDOM: [{ tag: 'sub' }],
    toDOM() {
      return ['sub', 0];
    },
  },
};

export const typoraSchema = new Schema({ nodes, marks });
