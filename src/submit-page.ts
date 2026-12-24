import {
  FORM_PAGE_ATTR,
  findFormContainer,
  isPagePath,
  restoreLabelColons,
  stripLabelColons,
} from './form-page';

const PAGE_ATTR = 'data-hnui-submit-page';
const ROW_ATTRS = [
  'data-hnui-submit-field',
  'data-hnui-submit-or',
  'data-hnui-submit-action',
  'data-hnui-submit-note',
  'data-hnui-submit-spacer',
] as const;
const taggedElements = new Set<HTMLElement>();

// Same order, labels and attributes as the header HN renders on section pages.
export const SUBMIT_HEADER_LINKS: ReadonlyArray<{ href: string; label: string; rel?: string }> = [
  { href: 'newest', label: 'new' },
  { href: 'front', label: 'past' },
  { href: 'newcomments', label: 'comments' },
  { href: 'ask', label: 'ask' },
  { href: 'show', label: 'show' },
  { href: 'jobs', label: 'jobs' },
  { href: 'submit', label: 'submit', rel: 'nofollow' },
];
const headerNodes: Array<Node> = [];

const removeHeaderNav = () => {
  for (const node of headerNodes) {
    node.parentNode?.removeChild(node);
  }
  headerNodes.length = 0;
};

// /submit uses HN's short header without the section links.
const addHeaderNav = () => {
  if (headerNodes.length > 0) {
    return;
  }
  const pagetop = Array.from(document.querySelectorAll<HTMLElement>('#hnmain .pagetop')).find(
    (el) => el.querySelector('.hnname') !== null,
  );
  const hnname = pagetop?.querySelector<HTMLElement>('.hnname');
  if (!pagetop || !hnname || pagetop.querySelector('a[href="newest"]') !== null) {
    return;
  }
  const reference = hnname.nextSibling;
  for (const [index, link] of SUBMIT_HEADER_LINKS.entries()) {
    if (index > 0) {
      const separator = document.createTextNode(' | ');
      pagetop.insertBefore(separator, reference);
      headerNodes.push(separator);
    }
    const anchor = document.createElement('a');
    anchor.setAttribute('href', link.href);
    if (link.rel !== undefined) {
      anchor.setAttribute('rel', link.rel);
    }
    anchor.textContent = link.label;
    pagetop.insertBefore(anchor, reference);
    headerNodes.push(anchor);
  }
};

export function isSubmitPath(pathname: string): boolean {
  return isPagePath(pathname, '/submit');
}

export function applySubmitPage(active: boolean): void {
  if (!active) {
    removeHeaderNav();
    for (const element of taggedElements) {
      element.removeAttribute(PAGE_ATTR);
      element.removeAttribute(FORM_PAGE_ATTR);
      for (const attr of ROW_ATTRS) {
        element.removeAttribute(attr);
      }
    }
    taggedElements.clear();
    restoreLabelColons();
    return;
  }
  if (!isSubmitPath(location.pathname)) {
    return;
  }
  addHeaderNav();
  const container = findFormContainer();
  if (!container) {
    return;
  }
  if (!container.hasAttribute(PAGE_ATTR)) {
    container.setAttribute(PAGE_ATTR, '');
    container.setAttribute(FORM_PAGE_ATTR, '');
    taggedElements.add(container);
  }

  const table = container.matches('table') ? container : container.querySelector('table');
  for (const row of Array.from(table?.rows ?? [])) {
    let attr: (typeof ROW_ATTRS)[number];
    if (row.querySelector('input[type="submit"]')) {
      attr = 'data-hnui-submit-action';
    } else {
      const valueCell = Array.from(row.cells).at(-1);
      const hasControl = Boolean(
        valueCell?.querySelector('input:not([type="hidden"]), textarea, select'),
      );
      const text = (row.textContent ?? '').trim();
      if (hasControl) {
        attr = 'data-hnui-submit-field';
      } else if (text.toLowerCase() === 'or') {
        attr = 'data-hnui-submit-or';
      } else if (text !== '') {
        attr = 'data-hnui-submit-note';
      } else {
        attr = 'data-hnui-submit-spacer';
      }
    }
    for (const existing of ROW_ATTRS) {
      row.removeAttribute(existing);
    }
    row.setAttribute(attr, '');
    taggedElements.add(row);
  }
  stripLabelColons(container);
}
