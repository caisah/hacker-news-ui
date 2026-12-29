import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { parseTestDocument, setTestLocation } from './dom-test';
import { TOOLTIP_ATTR } from './tooltip';
import { applyThreadOrder, threadOrderTarget } from './thread-order';

const itemMarkup = `<!doctype html><html><body><div id="hnmain">
<span class="pagetop"><b class="hnname"><a href="news">Hacker News</a></b><a href="newest">new</a> | <a href="submit" rel="nofollow">submit</a></span>
<span class="pagetop"><a href="login">login</a></span>
</div></body></html>`;

const latestMarkup = `<!doctype html><html><body><div id="hnmain">
<span class="pagetop"><b class="hnname"><a href="news">Hacker News</a></b><a href="newest">new</a> | <a href="submit" rel="nofollow">submit</a> | <font color="#FFFFFF">latest</font></span>
</div></body></html>`;

let originalDocument: typeof document;
let restoreLocation: () => void = () => {};

const setupPage = (markup: string, pathname: string, search: string) => {
  globalThis.document = parseTestDocument(markup).document;
  restoreLocation = setTestLocation(pathname, search);
};

beforeEach(() => {
  originalDocument = globalThis.document;
});

afterEach(() => {
  applyThreadOrder(false);
  globalThis.document = originalDocument;
  restoreLocation();
});

describe('threadOrderTarget', () => {
  test('links item pages to latest and latest pages to item, preserving the id', () => {
    expect(threadOrderTarget('/item', '?id=42009039')).toEqual({
      mode: 'item',
      href: 'latest?id=42009039',
      tooltip: 'switch to latest',
    });
    expect(threadOrderTarget('/latest', '?id=42021015')).toEqual({
      mode: 'latest',
      href: 'item?id=42021015',
      tooltip: 'switch to classic',
    });
    expect(threadOrderTarget('/item/', '?id=42009039')?.href).toBe('latest?id=42009039');
  });

  test('ignores other pages and missing or invalid ids', () => {
    expect(threadOrderTarget('/news', '?id=1')).toBeNull();
    expect(threadOrderTarget('/item', '')).toBeNull();
    expect(threadOrderTarget('/latest', '?id=abc')).toBeNull();
    expect(threadOrderTarget('/item', '?id=1x')).toBeNull();
  });
});

describe('applyThreadOrder', () => {
  test('adds classic label and switch icon next to it on comments pages', () => {
    setupPage(itemMarkup, '/item', '?id=42009039');
    applyThreadOrder(true);
    const link = document.querySelector<HTMLAnchorElement>('.hnui-order-switch');
    expect(link).not.toBeNull();
    expect(link?.getAttribute('href')).toBe('latest?id=42009039');
    expect(link?.getAttribute(TOOLTIP_ATTR)).toBe('switch to latest');
    expect(link?.getAttribute('aria-label')).toBe('switch to latest');
    expect(link?.querySelector('.hnui-order-svg')).not.toBeNull();
    const label = link?.closest('font');
    expect(label?.textContent).toBe('classic');
    expect(label?.previousSibling?.textContent).toBe(' | ');

    applyThreadOrder(true);
    expect(document.querySelectorAll('.hnui-order-switch')).toHaveLength(1);
    expect(document.querySelector('.hnui-order-switch')).toBe(link);

    applyThreadOrder(false);
    expect(document.querySelector('.hnui-order-switch')).toBeNull();
    expect(document.querySelector('font')).toBeNull();
    expect(document.querySelector('.pagetop')?.textContent).toContain('submit');
  });

  test('adds the switch icon next to latest on latest pages', () => {
    setupPage(latestMarkup, '/latest', '?id=42021015');
    applyThreadOrder(true);
    const link = document.querySelector<HTMLAnchorElement>('.hnui-order-switch');
    expect(link).not.toBeNull();
    expect(link?.getAttribute('href')).toBe('item?id=42021015');
    expect(link?.getAttribute(TOOLTIP_ATTR)).toBe('switch to classic');
    expect(link?.getAttribute('aria-label')).toBe('switch to classic');
    const label = link?.closest('font');
    expect(label?.getAttribute('color')).toBe('#FFFFFF');
    expect(label?.textContent).toBe('latest');

    applyThreadOrder(false);
    expect(document.querySelector('.hnui-order-switch')).toBeNull();
    expect(document.querySelector('font')?.textContent).toBe('latest');
  });

  test('does nothing on other pages', () => {
    setupPage(itemMarkup, '/news', '');
    applyThreadOrder(true);
    expect(document.querySelector('.hnui-order-switch')).toBeNull();
  });
});
