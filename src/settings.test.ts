import { describe, expect, test } from 'bun:test';

import {
  BACKGROUNDS,
  DEFAULT_SETTINGS,
  FONTS,
  NUMERIC_KEYS,
  NUMERIC_SETTINGS,
  SETTING_KEYS,
  VISIBILITY_KEYS,
  formatNumericValue,
  pickSettings,
  sanitizeSettings,
  stepNumericValue,
} from './settings';
import type { Settings } from './settings';

describe('sanitizeSettings', () => {
  test('returns defaults for missing, null and malformed sources', () => {
    expect(sanitizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings('broken')).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings([])).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings({})).toEqual(DEFAULT_SETTINGS);
  });

  test('round trips every stored field', () => {
    const custom: Settings = {
      dark: false,
      original: true,
      tooltips: true,
      background: 'espresso',
      font: 'georgia',
      textSize: 21,
      letterSpacing: 0.07,
      paragraphSpacing: 1.4,
      lineSpacing: 1.9,
      pageWidth: 63,
      upvotes: false,
      rank: false,
      upvoteButton: false,
      creator: false,
      time: false,
      flag: false,
      past: false,
      discuss: false,
      hide: false,
      comments: false,
      commentUpvotes: false,
      commentName: false,
      commentTime: false,
      commentNext: false,
      commentPrevious: false,
      commentCollapse: false,
    };
    const stored = Object.fromEntries(SETTING_KEYS.map((key) => [key, custom[key]]));
    expect(sanitizeSettings(stored)).toEqual(custom);
  });

  test('accepts numeric boundaries and rejects out-of-range or non-finite numbers', () => {
    for (const key of NUMERIC_KEYS) {
      const { min, max } = NUMERIC_SETTINGS[key];
      expect(sanitizeSettings({ [key]: min })[key]).toBe(min);
      expect(sanitizeSettings({ [key]: max })[key]).toBe(max);
      expect(sanitizeSettings({ [key]: min - 0.01 })[key]).toBe(DEFAULT_SETTINGS[key]);
      expect(sanitizeSettings({ [key]: max + 0.01 })[key]).toBe(DEFAULT_SETTINGS[key]);
      expect(sanitizeSettings({ [key]: Number.NaN })[key]).toBe(DEFAULT_SETTINGS[key]);
      expect(sanitizeSettings({ [key]: Number.POSITIVE_INFINITY })[key]).toBe(DEFAULT_SETTINGS[key]);
      expect(sanitizeSettings({ [key]: String(min) })[key]).toBe(DEFAULT_SETTINGS[key]);
    }
  });

  test('exposes the configured numeric bounds', () => {
    expect(NUMERIC_SETTINGS.textSize.min).toBe(12);
    expect(NUMERIC_SETTINGS.textSize.max).toBe(30);
    expect(NUMERIC_SETTINGS.letterSpacing.min).toBe(-0.05);
    expect(NUMERIC_SETTINGS.letterSpacing.max).toBe(0.15);
    expect(NUMERIC_SETTINGS.lineSpacing.min).toBe(0.8);
    expect(NUMERIC_SETTINGS.lineSpacing.max).toBe(2.2);
    expect(NUMERIC_SETTINGS.pageWidth.min).toBe(25);
    expect(NUMERIC_SETTINGS.pageWidth.max).toBe(100);
  });

  test('defaults tooltips to disabled and rejects invalid toggles', () => {
    expect(DEFAULT_SETTINGS.tooltips).toBe(false);
    expect(sanitizeSettings({ tooltips: true }).tooltips).toBe(true);
    expect(sanitizeSettings({ tooltips: 'yes' }).tooltips).toBe(false);
  });

  test('defaults detail and comment visibility to enabled and rejects invalid toggles', () => {
    for (const key of VISIBILITY_KEYS) {
      expect(DEFAULT_SETTINGS[key]).toBe(true);
      expect(sanitizeSettings({ [key]: false })[key]).toBe(false);
      expect(sanitizeSettings({ [key]: 'no' })[key]).toBe(true);
    }
  });

  test('rejects unknown presets and invalid booleans while keeping valid fields', () => {
    const cases: Array<unknown> = [undefined, 1, 'yes', {}, []];
    for (const value of cases) {
      expect(sanitizeSettings({ dark: value }).dark).toBe(DEFAULT_SETTINGS.dark);
      expect(sanitizeSettings({ original: value }).original).toBe(DEFAULT_SETTINGS.original);
    }

    expect(sanitizeSettings({ background: 'hotpink' }).background).toBe(DEFAULT_SETTINGS.background);
    expect(sanitizeSettings({ background: '#ff0000' }).background).toBe(DEFAULT_SETTINGS.background);
    expect(sanitizeSettings({ font: 'comic-sans' }).font).toBe(DEFAULT_SETTINGS.font);

    const partial = sanitizeSettings({
      dark: false,
      background: 'ink',
      font: 'mono',
      textSize: 20,
      letterSpacing: 99,
      unknown: 'kept out',
    });
    expect(partial).toEqual({
      ...DEFAULT_SETTINGS,
      dark: false,
      background: 'ink',
      font: 'mono',
      textSize: 20,
    });
  });

  test('rejects off-step numeric values so sliders, labels and CSS agree', () => {
    expect(sanitizeSettings({ textSize: 16.4 }).textSize).toBe(DEFAULT_SETTINGS.textSize);
    expect(sanitizeSettings({ letterSpacing: 0.075 }).letterSpacing).toBe(
      DEFAULT_SETTINGS.letterSpacing,
    );
    expect(sanitizeSettings({ paragraphSpacing: 1.23 }).paragraphSpacing).toBe(
      DEFAULT_SETTINGS.paragraphSpacing,
    );
    expect(sanitizeSettings({ lineSpacing: 1.55 }).lineSpacing).toBe(
      DEFAULT_SETTINGS.lineSpacing,
    );
    expect(sanitizeSettings({ pageWidth: 85.5 }).pageWidth).toBe(DEFAULT_SETTINGS.pageWidth);

    expect(sanitizeSettings({ textSize: 21 }).textSize).toBe(21);
    expect(sanitizeSettings({ letterSpacing: 0.07 }).letterSpacing).toBe(0.07);
    expect(sanitizeSettings({ paragraphSpacing: 1.4 }).paragraphSpacing).toBe(1.4);
    expect(sanitizeSettings({ lineSpacing: 1.5 }).lineSpacing).toBe(1.5);
    expect(sanitizeSettings({ pageWidth: 63 }).pageWidth).toBe(63);
  });

  test('accepts every declared preset id', () => {
    for (const background of BACKGROUNDS) {
      expect(sanitizeSettings({ background: background.id }).background).toBe(background.id);
    }
    for (const font of FONTS) {
      expect(sanitizeSettings({ font: font.id }).font).toBe(font.id);
    }
  });
});

describe('pickSettings', () => {
  test('picks only the requested keys', () => {
    expect(pickSettings({ ...DEFAULT_SETTINGS, dark: false }, new Set(['dark', 'textSize']))).toEqual({
      dark: false,
      textSize: DEFAULT_SETTINGS.textSize,
    });
    expect(pickSettings(DEFAULT_SETTINGS, new Set())).toEqual({});
  });
});

describe('formatNumericValue', () => {
  test('formats values with their units and trims insignificant zeros', () => {
    expect(formatNumericValue('textSize', 16)).toBe('16px');
    expect(formatNumericValue('letterSpacing', 0)).toBe('0em');
    expect(formatNumericValue('letterSpacing', 0.05)).toBe('0.05em');
    expect(formatNumericValue('letterSpacing', -0.05)).toBe('-0.05em');
    expect(formatNumericValue('paragraphSpacing', 0.8)).toBe('0.8em');
    expect(formatNumericValue('paragraphSpacing', 1.5)).toBe('1.5em');
    expect(formatNumericValue('lineSpacing', 1.5)).toBe('1.5');
    expect(formatNumericValue('lineSpacing', 2)).toBe('2');
    expect(formatNumericValue('pageWidth', 85)).toBe('85%');
  });
});

describe('stepNumericValue', () => {
  test('steps by the configured step and clamps at each boundary', () => {
    expect(stepNumericValue('textSize', 16, 1)).toBe(17);
    expect(stepNumericValue('textSize', 16, -1)).toBe(15);
    expect(stepNumericValue('textSize', 30, 1)).toBe(30);
    expect(stepNumericValue('textSize', 12, -1)).toBe(12);
    expect(stepNumericValue('letterSpacing', -0.05, 1)).toBe(-0.04);
    expect(stepNumericValue('letterSpacing', 0, -1)).toBe(-0.01);
    expect(stepNumericValue('letterSpacing', -0.05, -1)).toBe(-0.05);
    expect(stepNumericValue('paragraphSpacing', 0.8, 1)).toBe(0.9);
    expect(stepNumericValue('paragraphSpacing', 0.8, -1)).toBe(0.7);
    expect(stepNumericValue('lineSpacing', 0.8, -1)).toBe(0.8);
    expect(stepNumericValue('lineSpacing', 1.5, 1)).toBe(1.6);
    expect(stepNumericValue('pageWidth', 100, 1)).toBe(100);
    expect(stepNumericValue('pageWidth', 25, -1)).toBe(25);
  });
});
