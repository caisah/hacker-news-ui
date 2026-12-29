import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { join } from 'node:path';

import { applyDownvotedTags, isDownvotedComment } from './downvoted';
import { parseTestDocument } from './dom-test';

const markup = `<!doctype html><html><body><table><tbody>
<tr class="comtr"><td><table><tbody><tr><td class="default">
<span class="comhead"><a href="user?id=normal">normal</a></span>
<div class="commtext c00">Normal comment</div>
</td></tr></tbody></table></td></tr>
<tr class="comtr"><td><table><tbody><tr><td class="default">
<span class="comhead"><a href="user?id=down">down</a></span>
<div class="commtext c5A">Downvoted comment</div>
</td></tr></tbody></table></td></tr>
<tr class="comtr"><td><table><tbody><tr><td class="default">
<span class="comhead"><a href="user?id=verydown">verydown</a><span class="hnui-new-user-tag">new user</span></span>
<div class="commtext cDD">Very downvoted comment</div>
</td></tr></tbody></table></td></tr>
<tr class="comtr"><td><table><tbody><tr><td class="default">
<div class="commtext c73">No author here</div>
</td></tr></tbody></table></td></tr>
<tr class="comtr"><td><table><tbody><tr><td class="default">
<span class="comhead"><a href="user?id=other">other</a></span>
<div class="commtext c9C">Another downvoted comment</div>
</td></tr></tbody></table></td></tr>
</tbody></table></body></html>`;

let originalDocument: typeof document;

beforeEach(() => {
  originalDocument = globalThis.document;
  globalThis.document = parseTestDocument(markup).document;
});

afterEach(() => {
  applyDownvotedTags(false);
  globalThis.document = originalDocument;
});

describe('isDownvotedComment', () => {
  test('matches downvoted commtext classes case-insensitively', () => {
    const down = document.createElement('div');
    down.className = 'commtext c5A';
    const normal = document.createElement('div');
    normal.className = 'commtext c00';
    const other = document.createElement('div');
    other.className = 'c73';
    expect(isDownvotedComment(down)).toBe(true);
    expect(isDownvotedComment(normal)).toBe(false);
    expect(isDownvotedComment(other)).toBe(false);
  });
});

describe('applyDownvotedTags', () => {
  test('tags each downvoted comment next to its author and stays idempotent', () => {
    applyDownvotedTags(true);
    const tags = Array.from(document.querySelectorAll('.hnui-downvoted-tag'));
    expect(tags).toHaveLength(3);
    expect(tags.every((tag) => tag.textContent === 'downvoted')).toBe(true);

    const down = document.querySelector('a[href="user?id=down"]');
    expect(down?.nextElementSibling?.textContent).toBe('downvoted');
    const veryDown = document.querySelector('a[href="user?id=verydown"]');
    expect(veryDown?.nextElementSibling?.textContent).toBe('new user');
    expect(veryDown?.nextElementSibling?.nextElementSibling?.textContent).toBe('downvoted');
    const normal = document.querySelector('a[href="user?id=normal"]');
    expect(normal?.nextElementSibling).toBeNull();

    applyDownvotedTags(true);
    expect(document.querySelectorAll('.hnui-downvoted-tag')).toHaveLength(3);
  });

  test('removes tags for comments that are no longer downvoted', () => {
    applyDownvotedTags(true);
    const comment = document.querySelector('.c5A');
    if (!comment) {
      throw new Error('Missing fixture');
    }
    comment.setAttribute('class', 'commtext c00');
    applyDownvotedTags(true);
    expect(document.querySelectorAll('.hnui-downvoted-tag')).toHaveLength(2);
    expect(document.querySelector('a[href="user?id=down"]')?.nextElementSibling).toBeNull();
  });

  test('removes all tags when disabled', () => {
    applyDownvotedTags(true);
    applyDownvotedTags(false);
    expect(document.querySelectorAll('.hnui-downvoted-tag')).toHaveLength(0);
  });
});

describe('downvoted styles', () => {
  test('dims HN downvoted classes in both themes and keeps their links dimmed', async () => {
    const css = await Bun.file(join(import.meta.dir, 'page.css')).text();
    expect(css).not.toMatch(/html\[data-hnui-theme\]\[data-hnui-dark\] \.c73/u);
    expect(css).toContain("html[data-hnui-theme] .commtext[class~='c5a' i]");
    expect(css).toContain("html[data-hnui-theme] .commtext[class~='cdd' i]");
    expect(css).toMatch(
      /color: color-mix\(in srgb, var\(--hnui-text\) 75%, var\(--hnui-downvoted-dim\)\);/u,
    );
    expect(css).toContain('--hnui-downvoted-dim: color-mix(in srgb, var(--hnui-text) 81%, var(--hnui-bg));');
    expect(css).toContain('--hnui-downvoted-dim: color-mix(in srgb, var(--hnui-text) 57%, var(--hnui-bg));');
    expect(css).toMatch(/\.commtext:is\([\s\S]*?\[class~='cdd' i\][\s\S]*?\) a \{\n {2}color: inherit;\n\}/u);
    expect(css).toContain('html[data-hnui-theme] .comhead .hnui-downvoted-tag');
  });
});
