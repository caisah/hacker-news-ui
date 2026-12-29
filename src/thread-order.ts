import { SVG_NS } from './dom';
import { isPagePath } from './form-page';
import { TOOLTIP_ATTR } from './tooltip';

export type ThreadOrderTarget = {
  mode: 'item' | 'latest';
  href: string;
  tooltip: string;
};

const addedNodes: Array<Node> = [];

export function threadOrderTarget(pathname: string, search: string): ThreadOrderTarget | null {
  const id = new URLSearchParams(search).get('id') ?? '';
  if (!/^\d+$/u.test(id)) {
    return null;
  }
  if (isPagePath(pathname, '/item')) {
    return {
      mode: 'item',
      href: `latest?id=${id}`,
      tooltip: 'switch to latest',
    };
  }
  if (isPagePath(pathname, '/latest')) {
    return {
      mode: 'latest',
      href: `item?id=${id}`,
      tooltip: 'switch to classic',
    };
  }
  return null;
}

const createSwitchIcon = (): SVGSVGElement => {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('hnui-order-svg');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M7 7h11l-3-3M17 17H6l3 3');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '2');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
};

const createSwitchLink = (target: ThreadOrderTarget): HTMLAnchorElement => {
  const anchor = document.createElement('a');
  anchor.classList.add('hnui-order-switch');
  anchor.setAttribute('href', target.href);
  anchor.setAttribute(TOOLTIP_ATTR, target.tooltip);
  anchor.setAttribute('aria-label', target.tooltip);
  anchor.append(createSwitchIcon());
  return anchor;
};

const findPagetop = (): HTMLElement | null =>
  Array.from(document.querySelectorAll<HTMLElement>('#hnmain .pagetop')).find(
    (element) => element.querySelector('.hnname') !== null,
  ) ?? null;

const removeAddedNodes = () => {
  for (const node of addedNodes) {
    node.parentNode?.removeChild(node);
  }
  addedNodes.length = 0;
};

export function applyThreadOrder(active: boolean): void {
  if (!active) {
    removeAddedNodes();
    return;
  }
  if (document.querySelector('.hnui-order-switch')) {
    return;
  }
  const target = threadOrderTarget(location.pathname, location.search);
  const pagetop = findPagetop();
  if (!target || !pagetop) {
    return;
  }
  const link = createSwitchLink(target);
  if (target.mode === 'latest') {
    const label =
      Array.from(pagetop.querySelectorAll('font')).find(
        (font) => (font.textContent ?? '').trim().toLowerCase() === 'latest',
      ) ?? pagetop.querySelector('font');
    if (!label) {
      return;
    }
    label.append(link);
    addedNodes.push(link);
    return;
  }
  const separator = document.createTextNode(' | ');
  const label = document.createElement('font');
  label.setAttribute('color', '#FFFFFF');
  label.append('classic', link);
  pagetop.append(separator, label);
  addedNodes.push(separator, label);
}
