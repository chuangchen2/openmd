import { Node as PMNode, Mark, Fragment } from 'prosemirror-model';
import { typoraSchema } from './schema';

const S = typoraSchema;

// ============================================================================
// Markdown -> ProseMirror Document Parser (Full GFM + Typora Extensions)
// ============================================================================

export function parseMarkdownToDoc(markdown: string): PMNode {
  const normalized = markdown.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const blocks: PMNode[] = [];

  let i = 0;

  // 1. YAML Front Matter at document start
  if (lines[0]?.trim() === '---') {
    let endIdx = -1;
    for (let j = 1; j < lines.length; j++) {
      if (lines[j].trim() === '---' || lines[j].trim() === '...') {
        endIdx = j;
        break;
      }
    }
    if (endIdx > 0) {
      const yaml = lines.slice(1, endIdx).join('\n');
      blocks.push(S.nodes.front_matter.create({ yaml }));
      i = endIdx + 1;
    }
  }

  blocks.push(...parseBlockLines(lines.slice(i)));

  if (blocks.length === 0) {
    blocks.push(S.nodes.paragraph.create());
  }

  return S.nodes.doc.create(null, Fragment.fromArray(blocks));
}

function parseBlockLines(lines: string[]): PMNode[] {
  const blocks: PMNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Skip blank lines
    if (trimmed === '') {
      i++;
      continue;
    }

    // [TOC]
    if (/^\[toc\]$/i.test(trimmed)) {
      blocks.push(S.nodes.toc_block.create());
      i++;
      continue;
    }

    // Horizontal Rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed.replace(/\s+/g, ''))) {
      blocks.push(S.nodes.horizontal_rule.create());
      i++;
      continue;
    }

    // Heading (# .. ######)
    const headingMatch = line.match(/^\s{0,3}(#{1,6})(?:\s+(.*))?$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = (headingMatch[2] || '').replace(/\s+#+\s*$/, '');
      const inlineNodes = parseInline(text);
      blocks.push(S.nodes.heading.create({ level }, inlineNodes));
      i++;
      continue;
    }

    // Display Math Block ($$ ... $$)
    if (trimmed.startsWith('$$')) {
      if (trimmed.length > 4 && trimmed.endsWith('$$')) {
        const latex = trimmed.slice(2, -2).trim();
        blocks.push(S.nodes.math_block.create({ latex }));
        i++;
        continue;
      }
      const mathLines: string[] = [];
      const firstRest = trimmed.slice(2).trim();
      if (firstRest) mathLines.push(firstRest);
      i++;
      while (i < lines.length) {
        const cur = lines[i].trim();
        if (cur.endsWith('$$')) {
          const before = cur.slice(0, -2).trim();
          if (before) mathLines.push(before);
          i++;
          break;
        }
        mathLines.push(lines[i]);
        i++;
      }
      blocks.push(S.nodes.math_block.create({ latex: mathLines.join('\n').trim() }));
      continue;
    }

    // Fenced Code Block (``` or ~~~)
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})\s*([^\s`]*)/);
    if (fenceMatch) {
      const fence = fenceMatch[1];
      const fenceChar = fence[0];
      const lang = (fenceMatch[2] || '').trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length) {
        const curTrim = lines[i].trim();
        if (curTrim.startsWith(fenceChar.repeat(fence.length)) && curTrim.replace(new RegExp(`\\${fenceChar}`, 'g'), '') === '') {
          i++;
          break;
        }
        codeLines.push(lines[i]);
        i++;
      }
      const rawCode = codeLines.join('\n');
      if (lang.toLowerCase() === 'mermaid') {
        blocks.push(S.nodes.mermaid_block.create({ code: rawCode }));
      } else if (lang.toLowerCase() === 'math') {
        blocks.push(S.nodes.math_block.create({ latex: rawCode }));
      } else {
        const textNode = rawCode ? [S.text(rawCode)] : [];
        blocks.push(S.nodes.code_block.create({ lang }, textNode));
      }
      continue;
    }

    // GFM Table
    if (isTableHeader(lines, i)) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|')) {
        tableLines.push(lines[i]);
        i++;
      }
      const tableNode = buildTableNode(tableLines);
      if (tableNode) {
        blocks.push(tableNode);
        continue;
      }
    }

    // Blockquote or GitHub/Typora Callout (> [!NOTE])
    if (/^\s{0,3}>/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s{0,3}>/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s{0,3}>\s?/, ''));
        i++;
      }
      const calloutMatch = quoteLines[0]?.trim().match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]$/i);
      if (calloutMatch) {
        const kind = calloutMatch[1].toLowerCase();
        const inner = parseBlockLines(quoteLines.slice(1));
        blocks.push(
          S.nodes.callout.create(
            { kind },
            inner.length > 0 ? inner : [S.nodes.paragraph.create()]
          )
        );
      } else {
        const inner = parseBlockLines(quoteLines);
        blocks.push(
          S.nodes.blockquote.create(
            null,
            inner.length > 0 ? inner : [S.nodes.paragraph.create()]
          )
        );
      }
      continue;
    }

    // Footnote definition ([^label]: text)
    const fnMatch = line.match(/^\[\^([^\]]+)\]:\s*(.*)$/);
    if (fnMatch) {
      const label = fnMatch[1];
      const content = fnMatch[2];
      blocks.push(S.nodes.footnote_def.create({ label }, parseInline(content)));
      i++;
      continue;
    }

    // Task List (- [ ] or - [x])
    if (/^\s*[-*+]\s+\[([ xX])\]\s*/.test(line)) {
      const items: PMNode[] = [];
      while (i < lines.length && /^\s*[-*+]\s+\[([ xX])\]\s*/.test(lines[i])) {
        const m = lines[i].match(/^\s*[-*+]\s+\[([ xX])\]\s*(.*)$/)!;
        const checked = m[1].toLowerCase() === 'x';
        const p = S.nodes.paragraph.create(null, parseInline(m[2]));
        items.push(S.nodes.task_item.create({ checked }, [p]));
        i++;
      }
      blocks.push(S.nodes.task_list.create(null, items));
      continue;
    }

    // Bullet List (- / * / +)
    if (/^\s*[-*+]\s+/.test(line)) {
      const { node, nextIndex } = parseList(lines, i, false);
      blocks.push(node);
      i = nextIndex;
      continue;
    }

    // Ordered List (1. )
    if (/^\s*\d+\.\s+/.test(line)) {
      const { node, nextIndex } = parseList(lines, i, true);
      blocks.push(node);
      i = nextIndex;
      continue;
    }

    // Paragraph (collect contiguous non-special lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^\s{0,3}#{1,6}(\s|$)/.test(lines[i]) &&
      !/^\s{0,3}(`{3,}|~{3,})/.test(lines[i]) &&
      !/^\s{0,3}>/.test(lines[i]) &&
      !lines[i].trim().startsWith('$$') &&
      !/^\[toc\]$/i.test(lines[i].trim()) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim().replace(/\s+/g, '')) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !/^\[\^([^\]]+)\]:/.test(lines[i]) &&
      !isTableHeader(lines, i)
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    const inlineNodes = parseInline(paraLines.join('\n'));
    blocks.push(S.nodes.paragraph.create(null, inlineNodes));
  }

  return blocks;
}

function parseList(
  lines: string[],
  startIdx: number,
  ordered: boolean
): { node: PMNode; nextIndex: number } {
  const baseIndent = lines[startIdx].match(/^(\s*)/)![1].length;
  const startOrderMatch = ordered ? lines[startIdx].match(/^\s*(\d+)\.\s+/) : null;
  const order = startOrderMatch ? parseInt(startOrderMatch[1], 10) : 1;

  const items: PMNode[] = [];
  let i = startIdx;
  const itemRegex = ordered ? /^(\s*)\d+\.\s+(.*)$/ : /^(\s*)[-*+]\s+(.*)$/;

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') {
      if (i + 1 < lines.length) {
        const nextMatch = lines[i + 1].match(itemRegex);
        if (nextMatch && nextMatch[1].length === baseIndent) {
          i++;
          continue;
        }
      }
      break;
    }

    const m = line.match(itemRegex);
    if (!m || m[1].length !== baseIndent) {
      break;
    }
    // Don't swallow task items into a regular bullet list
    if (!ordered && /^\[([ xX])\]\s*/.test(m[2])) {
      break;
    }

    const itemText = m[2];
    const itemChildren: PMNode[] = [S.nodes.paragraph.create(null, parseInline(itemText))];
    i++;

    // Collect nested indented sub-lists
    const subLines: string[] = [];
    while (i < lines.length) {
      const nextLine = lines[i];
      if (nextLine.trim() === '') break;
      const nextIndent = nextLine.match(/^(\s*)/)![1].length;
      if (nextIndent > baseIndent) {
        subLines.push(nextLine.slice(baseIndent + 2));
        i++;
      } else {
        break;
      }
    }
    if (subLines.length > 0) {
      itemChildren.push(...parseBlockLines(subLines));
    }

    items.push(S.nodes.list_item.create(null, itemChildren));
  }

  const listNode = ordered
    ? S.nodes.ordered_list.create({ order }, items)
    : S.nodes.bullet_list.create(null, items);

  return { node: listNode, nextIndex: i };
}

function isTableHeader(lines: string[], idx: number): boolean {
  if (idx + 1 >= lines.length) return false;
  const header = lines[idx].trim();
  const sep = lines[idx + 1].trim();
  if (!header.includes('|') || !sep.includes('|')) return false;
  return /^[|\s:-]+$/.test(sep) && sep.includes('-');
}

function splitTableRow(row: string): string[] {
  const trimmed = row.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (trimmed[i] === '|') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += trimmed[i];
    }
  }
  cells.push(cur.trim());
  return cells;
}

function buildTableNode(lines: string[]): PMNode | null {
  if (lines.length < 2) return null;
  const headerCells = splitTableRow(lines[0]);
  const sepCells = splitTableRow(lines[1]);
  const colCount = Math.max(headerCells.length, sepCells.length);
  if (colCount === 0) return null;

  const aligns: (string | null)[] = [];
  for (let c = 0; c < colCount; c++) {
    const s = (sepCells[c] || '').trim();
    const left = s.startsWith(':');
    const right = s.endsWith(':');
    if (left && right) aligns.push('center');
    else if (right) aligns.push('right');
    else if (left) aligns.push('left');
    else aligns.push(null);
  }

  const rows: PMNode[] = [];
  // Header row
  const thCells: PMNode[] = [];
  for (let c = 0; c < colCount; c++) {
    const p = S.nodes.paragraph.create(null, parseInline(headerCells[c] || ''));
    thCells.push(S.nodes.table_header.create({ align: aligns[c] }, [p]));
  }
  rows.push(S.nodes.table_row.create(null, thCells));

  // Body rows
  for (let r = 2; r < lines.length; r++) {
    const rowCells = splitTableRow(lines[r]);
    const tdCells: PMNode[] = [];
    for (let c = 0; c < colCount; c++) {
      const p = S.nodes.paragraph.create(null, parseInline(rowCells[c] || ''));
      tdCells.push(S.nodes.table_cell.create({ align: aligns[c] }, [p]));
    }
    rows.push(S.nodes.table_row.create(null, tdCells));
  }

  return S.nodes.table.create(null, rows);
}

// Inline Markdown tokenizer
export function parseInline(text: string, activeMarks: readonly Mark[] = []): PMNode[] {
  const nodes: PMNode[] = [];
  let i = 0;
  let plain = '';

  const flushPlain = () => {
    if (plain.length > 0) {
      nodes.push(S.text(plain, activeMarks));
      plain = '';
    }
  };

  while (i < text.length) {
    const rest = text.slice(i);

    // Escaped character
    if (rest[0] === '\\' && rest.length > 1 && /[\\`*_{}[\]()#+\-.!~^=$|]/.test(rest[1])) {
      plain += rest[1];
      i += 2;
      continue;
    }

    // Hard break (two trailing spaces + \n or <br>)
    if (rest.startsWith('  \n')) {
      flushPlain();
      nodes.push(S.nodes.hard_break.create());
      i += 3;
      continue;
    }
    const brMatch = rest.match(/^<br\s*\/?>/i);
    if (brMatch) {
      flushPlain();
      nodes.push(S.nodes.hard_break.create());
      i += brMatch[0].length;
      continue;
    }

    // Inline Code (`code`)
    const codeMatch = rest.match(/^`([^`\n]+)`/);
    if (codeMatch) {
      flushPlain();
      nodes.push(S.text(codeMatch[1], [S.marks.code.create()]));
      i += codeMatch[0].length;
      continue;
    }

    // Inline Math ($latex$)
    const mathMatch = rest.match(/^\$([^\s$][^$\n]*?[^\s$]|[^\s$])\$/);
    if (mathMatch && !rest.startsWith('$$')) {
      flushPlain();
      nodes.push(S.nodes.math_inline.create({ latex: mathMatch[1] }));
      i += mathMatch[0].length;
      continue;
    }

    // Image ![alt](src "title")
    const imgMatch = rest.match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/);
    if (imgMatch) {
      flushPlain();
      nodes.push(
        S.nodes.image.create({
          alt: imgMatch[1],
          src: imgMatch[2],
          title: imgMatch[3] || '',
        })
      );
      i += imgMatch[0].length;
      continue;
    }

    // Footnote reference [^label]
    const fnRefMatch = rest.match(/^\[\^([^\]]+)\]/);
    if (fnRefMatch) {
      flushPlain();
      nodes.push(S.nodes.footnote_ref.create({ label: fnRefMatch[1] }));
      i += fnRefMatch[0].length;
      continue;
    }

    // Link [text](href "title")
    const linkMatch = rest.match(/^\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/);
    if (linkMatch) {
      flushPlain();
      const linkMark = S.marks.link.create({
        href: linkMatch[2],
        title: linkMatch[3] || '',
      });
      nodes.push(...parseInline(linkMatch[1], [...activeMarks, linkMark]));
      i += linkMatch[0].length;
      continue;
    }

    // Bold+Italic (***text***)
    const boldItalic = rest.match(/^\*\*\*([^*]+?)\*\*\*/);
    if (boldItalic) {
      flushPlain();
      nodes.push(
        ...parseInline(boldItalic[1], [
          ...activeMarks,
          S.marks.strong.create(),
          S.marks.em.create(),
        ])
      );
      i += boldItalic[0].length;
      continue;
    }

    // Bold (**text** or __text__)
    const boldMatch = rest.match(/^(\*\*|__)([\s\S]+?)\1/);
    if (boldMatch) {
      flushPlain();
      nodes.push(...parseInline(boldMatch[2], [...activeMarks, S.marks.strong.create()]));
      i += boldMatch[0].length;
      continue;
    }

    // Strikethrough (~~text~~)
    const strikeMatch = rest.match(/^~~([^~\n]+?)~~/);
    if (strikeMatch) {
      flushPlain();
      nodes.push(...parseInline(strikeMatch[1], [...activeMarks, S.marks.strike.create()]));
      i += strikeMatch[0].length;
      continue;
    }

    // Highlight (==text==)
    const markMatch = rest.match(/^==([^=\n]+?)==/);
    if (markMatch) {
      flushPlain();
      nodes.push(...parseInline(markMatch[1], [...activeMarks, S.marks.highlight.create()]));
      i += markMatch[0].length;
      continue;
    }

    // Underline (<u>text</u>)
    const uMatch = rest.match(/^<u>([\s\S]+?)<\/u>/i);
    if (uMatch) {
      flushPlain();
      nodes.push(...parseInline(uMatch[1], [...activeMarks, S.marks.underline.create()]));
      i += uMatch[0].length;
      continue;
    }

    // Superscript (^text^ or <sup>text</sup>)
    const supMatch = rest.match(/^(?:\^([^\s^\n]+?)\^|<sup>([\s\S]+?)<\/sup>)/i);
    if (supMatch) {
      flushPlain();
      const inner = supMatch[1] ?? supMatch[2];
      nodes.push(...parseInline(inner, [...activeMarks, S.marks.superscript.create()]));
      i += supMatch[0].length;
      continue;
    }

    // Subscript (~text~ or <sub>text</sub>)
    const subMatch = rest.match(/^(?:~([^\s~\n]+?)~|<sub>([\s\S]+?)<\/sub>)/i);
    if (subMatch && !rest.startsWith('~~')) {
      flushPlain();
      const inner = subMatch[1] ?? subMatch[2];
      nodes.push(...parseInline(inner, [...activeMarks, S.marks.subscript.create()]));
      i += subMatch[0].length;
      continue;
    }

    // Italic (*text* or _text_)
    const emMatch = rest.match(/^(\*|_)([^\s*_][^*\n_]*?[^\s*_]|[^\s*_])\1/);
    if (emMatch && !rest.startsWith('**') && !rest.startsWith('__')) {
      flushPlain();
      nodes.push(...parseInline(emMatch[2], [...activeMarks, S.marks.em.create()]));
      i += emMatch[0].length;
      continue;
    }

    plain += rest[0];
    i++;
  }

  flushPlain();
  return nodes;
}

// ============================================================================
// ProseMirror Document -> Canonical Markdown Serializer
// ============================================================================

export function serializeDocToMarkdown(doc: PMNode): string {
  const parts: string[] = [];
  doc.forEach((child) => {
    parts.push(serializeBlock(child, ''));
  });
  return parts.join('\n\n').replace(/\n{3,}/g, '\n\n') + '\n';
}

function serializeBlock(node: PMNode, indent: string): string {
  switch (node.type.name) {
    case 'front_matter':
      return `---\n${node.attrs.yaml}\n---`;

    case 'toc_block':
      return '[TOC]';

    case 'heading':
      return `${'#'.repeat(node.attrs.level)} ${serializeInline(node)}`;

    case 'paragraph':
      return serializeInline(node);

    case 'horizontal_rule':
      return '---';

    case 'code_block': {
      const lang = node.attrs.lang || '';
      return `\`\`\`${lang}\n${node.textContent}\n\`\`\``;
    }

    case 'math_block':
      return `$$\n${node.attrs.latex}\n$$`;

    case 'mermaid_block':
      return `\`\`\`mermaid\n${node.attrs.code}\n\`\`\``;

    case 'footnote_def':
      return `[^${node.attrs.label}]: ${serializeInline(node)}`;

    case 'blockquote': {
      const inner: string[] = [];
      node.forEach((child) => inner.push(serializeBlock(child, '')));
      return inner
        .join('\n\n')
        .split('\n')
        .map((l) => (l ? `> ${l}` : '>'))
        .join('\n');
    }

    case 'callout': {
      const kind = String(node.attrs.kind || 'note').toUpperCase();
      const inner: string[] = [];
      node.forEach((child) => inner.push(serializeBlock(child, '')));
      const bodyLines = inner
        .join('\n\n')
        .split('\n')
        .map((l) => (l ? `> ${l}` : '>'));
      return [`> [!${kind}]`, ...bodyLines].join('\n');
    }

    case 'bullet_list': {
      const lines: string[] = [];
      node.forEach((item) => {
        lines.push(serializeListItem(item, indent, '- '));
      });
      return lines.join('\n');
    }

    case 'ordered_list': {
      const lines: string[] = [];
      let num = Number(node.attrs.order) || 1;
      node.forEach((item) => {
        lines.push(serializeListItem(item, indent, `${num}. `));
        num++;
      });
      return lines.join('\n');
    }

    case 'task_list': {
      const lines: string[] = [];
      node.forEach((item) => {
        const prefix = item.attrs.checked ? '- [x] ' : '- [ ] ';
        lines.push(serializeListItem(item, indent, prefix));
      });
      return lines.join('\n');
    }

    case 'table':
      return serializeTable(node);

    default:
      return serializeInline(node);
  }
}

function serializeListItem(item: PMNode, indent: string, marker: string): string {
  const parts: string[] = [];
  item.forEach((child, _offset, idx) => {
    if (idx === 0) {
      parts.push(`${indent}${marker}${serializeBlock(child, indent + '  ')}`);
    } else if (
      child.type.name === 'bullet_list' ||
      child.type.name === 'ordered_list' ||
      child.type.name === 'task_list'
    ) {
      parts.push(serializeBlock(child, indent + '  '));
    } else {
      parts.push(`${indent}  ${serializeBlock(child, indent + '  ')}`);
    }
  });
  return parts.join('\n');
}

function serializeTable(table: PMNode): string {
  const rows: string[][] = [];
  const aligns: (string | null)[] = [];

  table.forEach((row, _o, rowIdx) => {
    const cells: string[] = [];
    row.forEach((cell) => {
      if (rowIdx === 0) {
        aligns.push(cell.attrs.align || null);
      }
      const txt = serializeInline(cell).replace(/\|/g, '\\|').replace(/\n/g, '<br>');
      cells.push(txt);
    });
    rows.push(cells);
  });

  if (rows.length === 0) return '';
  const colCount = rows[0].length;
  const widths = new Array(colCount).fill(3);
  for (const r of rows) {
    for (let c = 0; c < colCount; c++) {
      widths[c] = Math.max(widths[c], (r[c] || '').length);
    }
  }

  const lines: string[] = [];
  rows.forEach((r, ri) => {
    const formatted = r.map((cell, ci) => cell.padEnd(widths[ci], ' '));
    lines.push(`| ${formatted.join(' | ')} |`);
    if (ri === 0) {
      const seps = aligns.map((a, ci) => {
        const w = Math.max(widths[ci], 3);
        if (a === 'center') return `:${'-'.repeat(Math.max(1, w - 2))}:`;
        if (a === 'right') return `${'-'.repeat(Math.max(2, w - 1))}:`;
        if (a === 'left') return `:${'-'.repeat(Math.max(2, w - 1))}`;
        return '-'.repeat(w);
      });
      lines.push(`| ${seps.join(' | ')} |`);
    }
  });

  return lines.join('\n');
}

export function serializeInline(parent: PMNode): string {
  let out = '';
  parent.forEach((child) => {
    if (child.isText) {
      let text = child.text || '';
      const marks = child.marks;
      if (marks.some((m) => m.type.name === 'code')) {
        out += `\`${text}\``;
        return;
      }
      // Wrap marks cleanly
      const linkMark = marks.find((m) => m.type.name === 'link');
      if (marks.some((m) => m.type.name === 'strong')) text = `**${text}**`;
      if (marks.some((m) => m.type.name === 'em')) text = `*${text}*`;
      if (marks.some((m) => m.type.name === 'strike')) text = `~~${text}~~`;
      if (marks.some((m) => m.type.name === 'highlight')) text = `==${text}==`;
      if (marks.some((m) => m.type.name === 'underline')) text = `<u>${text}</u>`;
      if (marks.some((m) => m.type.name === 'superscript')) text = `^${text}^`;
      if (marks.some((m) => m.type.name === 'subscript')) text = `~${text}~`;
      if (linkMark) {
        const title = linkMark.attrs.title ? ` "${linkMark.attrs.title}"` : '';
        text = `[${text}](${linkMark.attrs.href}${title})`;
      }
      out += text;
    } else if (child.type.name === 'hard_break') {
      out += '  \n';
    } else if (child.type.name === 'image') {
      const title = child.attrs.title ? ` "${child.attrs.title}"` : '';
      out += `![${child.attrs.alt || ''}](${child.attrs.src || ''}${title})`;
    } else if (child.type.name === 'math_inline') {
      out += `$${child.attrs.latex || ''}$`;
    } else if (child.type.name === 'footnote_ref') {
      out += `[^${child.attrs.label || '1'}]`;
    } else if (child.type.name === 'paragraph') {
      out += serializeInline(child);
    }
  });
  return out;
}
