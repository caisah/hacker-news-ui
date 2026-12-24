import { describe, expect, test } from 'bun:test';
import { commentNameHue, isGreenColor } from './comment-names';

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
