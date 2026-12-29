import { isElement, isTextNode } from './dom';

const QUOTE_CLASS = 'hnui-quote';
const QUOTE_SELECTOR = '.commtext, .toptext';
const QUOTE_PREFIX = /^[ \t]*>[ \t]?/u;
const BLOCK_TAGS = new Set([
  'P',
  'PRE',
  'DIV',
  'BLOCKQUOTE',
  'UL',
  'OL',
  'DL',
  'TABLE',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
]);

const markerOriginals = new Map<Text, string>();

const firstTextNode = (node: Node): Text | null => {
  for (const child of node.childNodes) {
    if (isTextNode(child)) {
      return child;
    }
    if (isElement(child)) {
      const found = firstTextNode(child);
      if (found) {
        return found;
      }
    }
  }
  return null;
};

const leadingInlineNodes = (container: Element): Array<Node> => {
  const nodes: Array<Node> = [];
  for (const child of container.childNodes) {
    if (isElement(child) && BLOCK_TAGS.has(child.tagName)) {
      break;
    }
    nodes.push(child);
  }
  return nodes;
};

const firstTextInNodes = (nodes: Array<Node>): Text | null => {
  for (const node of nodes) {
    if (isTextNode(node)) {
      return node;
    }
    if (isElement(node)) {
      const found = firstTextNode(node);
      if (found) {
        return found;
      }
    }
  }
  return null;
};

const quoteText = (text: Text): boolean => {
  const value = text.nodeValue ?? '';
  if (!QUOTE_PREFIX.test(value)) {
    return false;
  }
  markerOriginals.set(text, value);
  text.nodeValue = value.replace(QUOTE_PREFIX, '');
  return true;
};

const wrapAsQuote = (nodes: Array<Node>, parent: Node): void => {
  const first = nodes[0];
  if (!first) {
    return;
  }
  const quote = document.createElement('blockquote');
  quote.className = QUOTE_CLASS;
  parent.insertBefore(quote, first);
  for (const node of nodes) {
    quote.append(node);
  }
};

const unwrapQuotes = (): void => {
  for (const quote of document.querySelectorAll<HTMLElement>(`.${QUOTE_CLASS}`)) {
    const parent = quote.parentNode;
    if (!parent) {
      continue;
    }
    while (quote.firstChild) {
      parent.insertBefore(quote.firstChild, quote);
    }
    quote.remove();
  }
};

export function applyQuoteParagraphs(active: boolean): void {
  if (!active) {
    unwrapQuotes();
    for (const [node, original] of markerOriginals) {
      node.nodeValue = original;
    }
    markerOriginals.clear();
    return;
  }

  for (const container of document.querySelectorAll<HTMLElement>(QUOTE_SELECTOR)) {
    for (const paragraph of container.querySelectorAll<HTMLParagraphElement>(':scope > p')) {
      const text = firstTextNode(paragraph);
      if (!text || !QUOTE_PREFIX.test(text.nodeValue ?? '')) {
        continue;
      }
      quoteText(text);
      wrapAsQuote([paragraph], container);
    }

    const leading = leadingInlineNodes(container);
    if (leading.length === 0) {
      continue;
    }
    const text = firstTextInNodes(leading);
    if (!text || !QUOTE_PREFIX.test(text.nodeValue ?? '')) {
      continue;
    }
    quoteText(text);
    wrapAsQuote(leading, container);
  }
}
