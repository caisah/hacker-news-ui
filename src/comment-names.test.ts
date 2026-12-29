import { describe, expect, test } from 'bun:test';
import { applyCommentNameColors, commentNameHue, isGreenColor } from './comment-names';
import { parseTestDocument } from './dom-test';

const HUES = new Set([350, 15, 30, 45, 185, 205, 225, 245, 265, 285, 305, 325]);

describe('commentNameHue', () => {
  test('assigns a stable hue to the same name', () => {
    expect(commentNameHue('pg')).toBe(commentNameHue('pg'));
    expect(commentNameHue(' pg ')).toBe(commentNameHue('pg'));
    expect(HUES.has(commentNameHue('pg'))).toBe(true);
  });

  test('differs across names', () => {
    const names = ['pg', 'dang', 'tptacek', 'patio11', 'Vinnl', 'Nextgrid', 'autoexec'];
    expect(new Set(names.map(commentNameHue)).size).toBeGreaterThan(1);
  });
});

describe('applyCommentNameColors', () => {
  test('tags green author names and removes the tag when disabled', () => {
    const parsed = parseTestDocument(
      `<!doctype html><html><body><div class="comhead"><a href="user?id=pg" style="color:#5a9e5a">pg</a> <a href="user?id=dang">dang</a></div><div class="subline"><a href="user?id=green" style="color:#3c963c">green</a> <a href="user?id=normal">normal</a></div></body></html>`,
    );
    const originalDocument = globalThis.document;
    globalThis.document = parsed.document;
    try {
      applyCommentNameColors(true);
      const green = parsed.document.querySelector('a[href="user?id=pg"]');
      const normal = parsed.document.querySelector('a[href="user?id=dang"]');
      const submitter = parsed.document.querySelector('a[href="user?id=green"]');
      const plainSubmitter = parsed.document.querySelector('a[href="user?id=normal"]');
      expect(green?.nextElementSibling?.textContent).toBe('new user');
      expect(normal?.nextElementSibling?.textContent).not.toBe('new user');
      expect(submitter?.nextElementSibling?.textContent).toBe('new user');
      expect(plainSubmitter?.nextElementSibling?.textContent).not.toBe('new user');
      expect(plainSubmitter?.classList.contains('hnui-comment-name')).toBe(false);

      applyCommentNameColors(true);
      expect(parsed.document.querySelectorAll('.hnui-new-user-tag').length).toBe(2);

      applyCommentNameColors(false);
      expect(parsed.document.querySelectorAll('.hnui-new-user-tag').length).toBe(0);
    } finally {
      applyCommentNameColors(false);
      globalThis.document = originalDocument;
    }
  });
});

describe('isGreenColor', () => {
  test('detects the HN green author color in rgb and hex', () => {
    expect(isGreenColor('rgb(90, 158, 90)')).toBe(true);
    expect(isGreenColor('#5a9e5a')).toBe(true);
    expect(isGreenColor('#0f0')).toBe(true);
  });

  test('ignores muted, text and accent colors', () => {
    expect(isGreenColor('rgb(130, 139, 150)')).toBe(false);
    expect(isGreenColor('#cfd6dd')).toBe(false);
    expect(isGreenColor('rgb(166, 61, 0)')).toBe(false);
    expect(isGreenColor('transparent')).toBe(false);
  });
});
