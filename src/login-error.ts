import { isTextNode } from './dom';

const ERROR_CLASS = 'hnui-login-error';
const ERROR_TEXT = 'Bad login.';
export const LOGIN_HEADING_ATTR = 'data-hnui-login-heading';

export type LoginHeading = 'login' | 'create';

const wrappedTexts = new Map<HTMLSpanElement, Text>();
const styledElements = new Set<HTMLElement>();
const headingElements = new Set<HTMLElement>();
let scanned = false;

export const isLoginErrorText = (value: string): boolean => value.trim() === ERROR_TEXT;

export function loginHeadingKind(value: string): LoginHeading | null {
  const text = value.trim().toLowerCase();
  if (text === 'login') {
    return 'login';
  }
  if (text === 'create account') {
    return 'create';
  }
  return null;
}

function tagLoginHeadings(): void {
  for (const heading of document.querySelectorAll<HTMLElement>('body > b')) {
    const kind = loginHeadingKind(heading.textContent ?? '');
    if (!kind) {
      continue;
    }
    heading.setAttribute(LOGIN_HEADING_ATTR, kind);
    headingElements.add(heading);
  }
}

function clearLoginHeadings(): void {
  for (const heading of headingElements) {
    heading.removeAttribute(LOGIN_HEADING_ATTR);
  }
  headingElements.clear();
}

export function applyLoginError(active: boolean): void {
  if (!active) {
    for (const [span, text] of wrappedTexts) {
      if (span.isConnected) {
        span.replaceWith(text);
      }
    }
    wrappedTexts.clear();
    for (const element of styledElements) {
      element.classList.remove(ERROR_CLASS);
    }
    styledElements.clear();
    clearLoginHeadings();
    scanned = false;
    return;
  }
  if (scanned) {
    return;
  }
  if (!document.querySelector('body > form input[name="acct"]')) {
    return;
  }
  tagLoginHeadings();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const matches: Array<Text> = [];
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (isTextNode(node) && isLoginErrorText(node.nodeValue ?? '')) {
      matches.push(node);
    }
  }
  for (const text of matches) {
    const parent = text.parentElement;
    if (!parent) {
      continue;
    }
    if (parent === document.body) {
      const span = document.createElement('span');
      span.className = ERROR_CLASS;
      text.replaceWith(span);
      span.append(text);
      wrappedTexts.set(span, text);
    } else if (!parent.classList.contains(ERROR_CLASS)) {
      parent.classList.add(ERROR_CLASS);
      styledElements.add(parent);
    }
  }
  scanned = true;
}
