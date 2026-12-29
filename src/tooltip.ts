import tooltipCss from './tooltip.css?inline';
import { isElement } from './dom';

export const TOOLTIP_ATTR = 'data-hnui-tooltip';

const GAP = 8;
const VIEWPORT_MARGIN = 8;
const TOOLTIP_ID = 'hnui-tooltip';
const HIDE_DELAY = 120;

type Box = { bottom: number; left: number; right: number; top: number };
type Size = { height: number; width: number };
type Position = { left: number; top: number };

export function positionTooltip(target: Box, tooltip: Size, viewport: Size): Position {
  const maxLeft = Math.max(VIEWPORT_MARGIN, viewport.width - tooltip.width - VIEWPORT_MARGIN);
  const left = Math.min(
    Math.max(target.left + (target.right - target.left) / 2 - tooltip.width / 2, VIEWPORT_MARGIN),
    maxLeft,
  );
  const above = target.top - tooltip.height - GAP;
  const below = target.bottom + GAP;
  let top: number;
  if (above >= VIEWPORT_MARGIN) {
    top = above;
  } else if (below + tooltip.height <= viewport.height - VIEWPORT_MARGIN) {
    top = below;
  } else {
    top = Math.max(VIEWPORT_MARGIN, viewport.height - tooltip.height - VIEWPORT_MARGIN);
  }
  return { left, top };
}

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && 'nodeType' in value && 'contains' in value;

const hasRelatedTarget = (
  event: Event,
): event is Event & { relatedTarget: EventTarget | null } => 'relatedTarget' in event;

const findTooltipTarget = (value: unknown): HTMLElement | null =>
  isElement(value) ? value.closest<HTMLElement>(`[${TOOLTIP_ATTR}]`) : null;

let host: HTMLElement | null = null;
let hostText: HTMLElement | null = null;
let activeTarget: HTMLElement | null = null;
let enabled = false;
let describedTarget: HTMLElement | null = null;
let previousDescribedBy: string | null = null;
let hideTimer: ReturnType<typeof setTimeout> | undefined;
let hoveredTarget: HTMLElement | null = null;
let tooltipHovered = false;
const attachedRoots = new Set<Document | ShadowRoot>();

const clearHideTimer = (): void => {
  if (hideTimer !== undefined) {
    clearTimeout(hideTimer);
    hideTimer = undefined;
  }
};

const getHost = (): HTMLElement => {
  if (!host) {
    host = document.createElement('hn-ui-tooltip');
    host.id = TOOLTIP_ID;
    host.setAttribute('role', 'tooltip');
    host.hidden = true;
    const shadow = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = tooltipCss;
    const text = document.createElement('span');
    text.className = 'text';
    text.setAttribute('aria-hidden', 'true');
    shadow.append(style, text);
    hostText = text;
  }
  return host;
};

const containerFor = (target: HTMLElement): Element => {
  const dialog = target.closest<HTMLDialogElement>('dialog');
  if (dialog?.open) {
    return dialog;
  }
  return document.body;
};

const hasActiveElement = (node: Node): node is Document | ShadowRoot =>
  'activeElement' in node;

const hasFocus = (target: HTMLElement): boolean => {
  const root = target.getRootNode();
  return hasActiveElement(root) && root.activeElement === target;
};

const requestHide = (): void => {
  clearHideTimer();
  hideTimer = setTimeout(() => {
    hideTimer = undefined;
    if (!activeTarget) {
      return;
    }
    if (hoveredTarget === activeTarget || tooltipHovered || hasFocus(activeTarget)) {
      return;
    }
    hideTooltip();
  }, HIDE_DELAY);
};

export function setTooltipsEnabled(next: boolean): void {
  enabled = next;
  if (!enabled) {
    hideTooltip();
  }
}

const showTooltip = (target: HTMLElement): void => {
  clearHideTimer();
  if (!enabled) {
    hideTooltip();
    return;
  }
  const text = target.getAttribute(TOOLTIP_ATTR)?.trim();
  if (!text) {
    hideTooltip();
    return;
  }
  if (activeTarget === target) {
    if (hostText && hostText.textContent !== text) {
      hostText.textContent = text;
    }
    if (host && host.getAttribute('aria-label') !== text) {
      host.setAttribute('aria-label', text);
    }
    return;
  }
  hideTooltip();
  const element = getHost();
  element.setAttribute('aria-label', text);
  if (hostText) {
    hostText.textContent = text;
  }
  element.style.left = '0';
  element.style.top = '0';
  element.hidden = false;
  containerFor(target).append(element);
  const hostRect = element.getBoundingClientRect();
  const position = positionTooltip(
    target.getBoundingClientRect(),
    { height: hostRect.height, width: hostRect.width },
    {
      height: window.innerHeight,
      width: document.documentElement.clientWidth || window.innerWidth,
    },
  );
  element.style.left = `${position.left}px`;
  element.style.top = `${position.top}px`;
  activeTarget = target;
  const label = target.getAttribute('aria-label');
  if (element.getRootNode() === target.getRootNode() && label?.trim() !== text) {
    describedTarget = target;
    previousDescribedBy = target.getAttribute('aria-describedby');
    target.setAttribute(
      'aria-describedby',
      previousDescribedBy ? `${previousDescribedBy} ${TOOLTIP_ID}` : TOOLTIP_ID,
    );
  }
};

export function hideTooltip(): void {
  clearHideTimer();
  if (host) {
    host.hidden = true;
  }
  if (describedTarget) {
    if (previousDescribedBy === null) {
      describedTarget.removeAttribute('aria-describedby');
    } else {
      describedTarget.setAttribute('aria-describedby', previousDescribedBy);
    }
    describedTarget = null;
    previousDescribedBy = null;
  }
  activeTarget = null;
  hoveredTarget = null;
  tooltipHovered = false;
}

const onPointerOver = (event: Event): void => {
  if (event.target === host) {
    tooltipHovered = true;
    clearHideTimer();
    return;
  }
  const target = findTooltipTarget(event.target);
  if (!target) {
    return;
  }
  const related = hasRelatedTarget(event) ? event.relatedTarget : null;
  if (isNode(related) && target.contains(related)) {
    return;
  }
  hoveredTarget = target;
  showTooltip(target);
};

const onPointerOut = (event: Event): void => {
  if (event.target === host) {
    tooltipHovered = false;
    const related = hasRelatedTarget(event) ? event.relatedTarget : null;
    if (
      isNode(related) &&
      activeTarget &&
      (related === activeTarget || activeTarget.contains(related))
    ) {
      hoveredTarget = activeTarget;
      clearHideTimer();
    } else {
      requestHide();
    }
    return;
  }
  const target = findTooltipTarget(event.target);
  if (!target || target !== activeTarget) {
    return;
  }
  const related = hasRelatedTarget(event) ? event.relatedTarget : null;
  if (isNode(related) && target.contains(related)) {
    return;
  }
  if (hoveredTarget === target) {
    hoveredTarget = null;
  }
  requestHide();
};

const onFocusIn = (event: Event): void => {
  const target = findTooltipTarget(event.target);
  if (target?.matches(':focus-visible')) {
    showTooltip(target);
  }
};

const onFocusOut = (event: Event): void => {
  const target = findTooltipTarget(event.target);
  if (!target || target !== activeTarget) {
    return;
  }
  const related = hasRelatedTarget(event) ? event.relatedTarget : null;
  if (isNode(related) && target.contains(related)) {
    return;
  }
  requestHide();
};

const onKeyDown = (event: Event): void => {
  if ('key' in event && event.key === 'Escape') {
    hideTooltip();
  }
};

export function attachTooltips(root: Document | ShadowRoot): () => void {
  attachedRoots.add(root);
  const view = (root.ownerDocument ?? root).defaultView ?? window;

  root.addEventListener('pointerover', onPointerOver);
  root.addEventListener('pointerout', onPointerOut);
  root.addEventListener('focusin', onFocusIn);
  root.addEventListener('focusout', onFocusOut);
  root.addEventListener('keydown', onKeyDown);
  root.addEventListener('click', hideTooltip);
  root.addEventListener('pointerdown', hideTooltip);
  root.addEventListener('scroll', hideTooltip, { capture: true, passive: true });
  view.addEventListener('resize', hideTooltip);

  return () => {
    attachedRoots.delete(root);
    root.removeEventListener('pointerover', onPointerOver);
    root.removeEventListener('pointerout', onPointerOut);
    root.removeEventListener('focusin', onFocusIn);
    root.removeEventListener('focusout', onFocusOut);
    root.removeEventListener('keydown', onKeyDown);
    root.removeEventListener('click', hideTooltip);
    root.removeEventListener('pointerdown', hideTooltip);
    root.removeEventListener('scroll', hideTooltip, true);
    view.removeEventListener('resize', hideTooltip);
    if (activeTarget && root.contains(activeTarget)) {
      hideTooltip();
    }
    if (attachedRoots.size === 0) {
      clearHideTimer();
      hideTooltip();
      host?.remove();
      host = null;
      hostText = null;
    }
  };
}
