import { SVG_NS } from './dom';
import { TOOLTIP_ATTR } from './tooltip';

type NavIcon = 'next' | 'prev' | 'collapse' | 'expand';

type NavOriginal = {
  text: string;
  title: string | null;
  aria: string | null;
  ariaHidden: string | null;
};

const originals = new WeakMap<HTMLAnchorElement, NavOriginal>();
const rendered = new WeakMap<HTMLAnchorElement, string>();
const decorated = new Set<HTMLAnchorElement>();

const createNavIcon = (kind: NavIcon): SVGSVGElement => {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('hnui-nav-svg');
  const path = document.createElementNS(SVG_NS, 'path');
  if (kind === 'next') {
    path.setAttribute('d', 'M6 9l6 6 6-6');
  } else if (kind === 'prev') {
    path.setAttribute('d', 'M6 15l6-6 6 6');
  } else if (kind === 'collapse') {
    path.setAttribute('d', 'M5 12h14');
  } else {
    path.setAttribute('d', 'M12 5v14M5 12h14');
  }
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '2');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
};

export function commentToggleLabel(collapsed: boolean, count: string): string {
  if (!collapsed) {
    return 'Collapse comments';
  }
  if (count === '') {
    return 'Expand comments';
  }
  return `Expand ${count} ${count === '1' ? 'comment' : 'comments'}`;
}

const captureOriginal = (anchor: HTMLAnchorElement): NavOriginal => {
  const existing = originals.get(anchor);
  if (existing) {
    return existing;
  }
  const original: NavOriginal = {
    text: anchor.textContent ?? '',
    title: anchor.getAttribute('title'),
    aria: anchor.getAttribute('aria-label'),
    ariaHidden: anchor.getAttribute('aria-hidden'),
  };
  originals.set(anchor, original);
  return original;
};

const renderCommentNavAnchor = (anchor: HTMLAnchorElement): void => {
  const text = (anchor.textContent ?? '').trim().toLowerCase();
  const hasIcon = anchor.querySelector(':scope > .hnui-nav-svg') !== null;
  if (anchor.classList.contains('togg')) {
    const collapsed = anchor.closest('tr.coll') !== null || (!hasIcon && text.includes('more'));
    const count = text.match(/\d+/u)?.[0] ?? anchor.getAttribute('n') ?? '';
    const signature = `toggle:${collapsed}:${count}`;
    if (hasIcon && rendered.get(anchor) === signature) {
      return;
    }
    const original = captureOriginal(anchor);
    if (!hasIcon) {
      original.text = anchor.textContent ?? '';
    } else if (rendered.has(anchor)) {
      original.text = collapsed ? `[${count} more]` : '[–]';
    }
    rendered.set(anchor, signature);
    decorated.add(anchor);
    anchor.classList.add('hnui-nav-icon', 'hnui-nav-toggle');
    const label = commentToggleLabel(collapsed, count);
    anchor.setAttribute(TOOLTIP_ATTR, label);
    anchor.setAttribute('aria-label', label);
    anchor.replaceChildren(createNavIcon(collapsed ? 'expand' : 'collapse'));
    if (collapsed && count !== '') {
      anchor.append(` ${count} more`);
    }
    return;
  }
  if (text === 'next' || text === 'prev') {
    const signature = text;
    if (hasIcon && rendered.get(anchor) === signature) {
      return;
    }
    if (!hasIcon) {
      captureOriginal(anchor);
    }
    rendered.set(anchor, signature);
    decorated.add(anchor);
    const isNext = text === 'next';
    const label = isNext ? 'Next comment' : 'Previous comment';
    anchor.classList.add('hnui-nav-icon', isNext ? 'hnui-nav-next' : 'hnui-nav-prev');
    anchor.setAttribute(TOOLTIP_ATTR, label);
    anchor.setAttribute('aria-label', label);
    anchor.removeAttribute('aria-hidden');
    anchor.replaceChildren(createNavIcon(isNext ? 'next' : 'prev'));
  }
};

const restoreAnchor = (anchor: HTMLAnchorElement): void => {
  const original = originals.get(anchor);
  const isToggle = anchor.classList.contains('hnui-nav-toggle');
  const isPrev = anchor.classList.contains('hnui-nav-prev');
  anchor.classList.remove('hnui-nav-icon', 'hnui-nav-toggle', 'hnui-nav-next', 'hnui-nav-prev');
  anchor.removeAttribute(TOOLTIP_ATTR);
  if (original) {
    anchor.textContent = original.text;
    if (original.title === null) {
      anchor.removeAttribute('title');
    } else {
      anchor.setAttribute('title', original.title);
    }
    if (original.aria === null) {
      anchor.removeAttribute('aria-label');
    } else {
      anchor.setAttribute('aria-label', original.aria);
    }
    if (original.ariaHidden === null) {
      anchor.removeAttribute('aria-hidden');
    } else {
      anchor.setAttribute('aria-hidden', original.ariaHidden);
    }
  } else {
    anchor.removeAttribute('title');
    anchor.removeAttribute('aria-label');
    if (isToggle) {
      const count = anchor.getAttribute('n') ?? '';
      anchor.textContent = anchor.closest('tr.coll') ? `[${count} more]` : '[–]';
    } else {
      anchor.textContent = isPrev ? 'prev' : 'next';
      anchor.setAttribute('aria-hidden', 'true');
    }
  }
  originals.delete(anchor);
  rendered.delete(anchor);
};

export function refreshCommentNavToggle(anchor: HTMLAnchorElement): void {
  if (anchor.isConnected && anchor.classList.contains('togg')) {
    renderCommentNavAnchor(anchor);
  }
}

export function applyCommentNavIcons(active: boolean): void {
  if (!active) {
    for (const anchor of decorated) {
      if (anchor.isConnected) {
        restoreAnchor(anchor);
      }
    }
    decorated.clear();
    return;
  }
  for (const anchor of document.querySelectorAll<HTMLAnchorElement>('.comtr .navs a')) {
    renderCommentNavAnchor(anchor);
  }
}
