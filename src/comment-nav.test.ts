import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import {
  applyCommentNavIcons,
  commentToggleLabel,
  refreshCommentNavToggle,
} from './comment-nav';
import { parseTestDocument } from './dom-test';

const markup = `<!doctype html><html><body><table><tbody>
<tr class="athing comtr" id="r1"><td><span class="comhead"><span class="navs"><a class="togg clicky" id="1" n="3" href="javascript:void(0)">[–]</a></span></span></td></tr>
<tr class="athing comtr coll" id="r2"><td><span class="comhead"><span class="navs"><a class="togg clicky" id="2" n="2" href="javascript:void(0)">[2 more]</a><a href="#1">parent</a></span></span></td></tr>
<tr class="athing comtr" id="r3"><td><span class="comhead"><span class="navs"><a class="togg clicky" id="3" n="0" href="javascript:void(0)">[–]</a><a href="#x" aria-hidden="true">next</a><a href="#y" aria-hidden="true">prev</a></span></span></td></tr>
</tbody></table></body></html>`;

let originalDocument: typeof document;

beforeEach(() => {
  originalDocument = globalThis.document;
  globalThis.document = parseTestDocument(markup).document;
});

afterEach(() => {
  applyCommentNavIcons(false);
  globalThis.document = originalDocument;
});

const anchor = (id: string): HTMLAnchorElement => {
  const element = document.querySelector<HTMLAnchorElement>(`#${id}`);
  if (!element) {
    throw new Error(`Missing anchor ${id}`);
  }
  return element;
};

describe('commentToggleLabel', () => {
  test('includes the collapsed count and handles singular/plural', () => {
    expect(commentToggleLabel(false, '3')).toBe('Collapse comments');
    expect(commentToggleLabel(true, '3')).toBe('Expand 3 comments');
    expect(commentToggleLabel(true, '1')).toBe('Expand 1 comment');
    expect(commentToggleLabel(true, '')).toBe('Expand comments');
  });
});

describe('applyCommentNavIcons', () => {
  test('renders icons with count-aware labels and does not rebuild unchanged anchors', () => {
    applyCommentNavIcons(true);
    const expanded = anchor('1');
    const collapsed = anchor('2');
    expect(expanded.getAttribute('aria-label')).toBe('Collapse comments');
    expect(collapsed.getAttribute('aria-label')).toBe('Expand 2 comments');
    expect(collapsed.textContent).toContain('2 more');
    const icon = expanded.querySelector('.hnui-nav-svg');
    expect(icon).not.toBeNull();

    applyCommentNavIcons(true);
    expect(expanded.querySelector('.hnui-nav-svg')).toBe(icon);
    expect(anchor('2').querySelector('.hnui-nav-svg')).not.toBeNull();
  });

  test('restores captured original labels even when the n attribute is missing', () => {
    applyCommentNavIcons(true);
    anchor('2').removeAttribute('n');
    applyCommentNavIcons(false);
    expect(anchor('2').textContent).toBe('[2 more]');
    expect(anchor('2').classList.contains('hnui-nav-icon')).toBe(false);
    expect(anchor('2').getAttribute('aria-label')).toBeNull();
    expect(anchor('1').textContent).toBe('[–]');
    const next = document.querySelector<HTMLAnchorElement>('#r3 .navs a[href="#x"]');
    expect(next?.textContent).toBe('next');
    expect(next?.getAttribute('aria-hidden')).toBe('true');
  });

  test('refreshes only the clicked toggle after HN rewrites its label', () => {
    applyCommentNavIcons(true);
    const toggle = anchor('2');
    const row = toggle.closest('tr');
    row?.classList.remove('coll');
    toggle.textContent = '[–]';
    refreshCommentNavToggle(toggle);
    expect(toggle.getAttribute('aria-label')).toBe('Collapse comments');
    expect(toggle.querySelector('.hnui-nav-svg')).not.toBeNull();

    row?.classList.add('coll');
    toggle.textContent = '[2 more]';
    refreshCommentNavToggle(toggle);
    expect(toggle.getAttribute('aria-label')).toBe('Expand 2 comments');
    expect(toggle.textContent).toContain('2 more');
  });
});
