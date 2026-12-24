import { describe, expect, test } from 'bun:test';

import { applyPageSettings, clearPageSettings, pageOverrides } from './page';
import type { PageRoot } from './page';
import { DEFAULT_SETTINGS } from './settings';

describe('pageOverrides', () => {
  test('maps default settings to page attributes and CSS variables', () => {
    expect(pageOverrides(DEFAULT_SETTINGS)).toEqual({
      attributes: {
        'data-hnui-theme': 'on',
        'data-hnui-dark': 'on',
        'data-hnui-bg': 'graphite',
        'data-hnui-font': 'system',
      },
      variables: {
        '--hnui-text-size': '18px',
        '--hnui-letter-spacing': '0em',
        '--hnui-paragraph-spacing': '0.8em',
        '--hnui-line-spacing': '1.5',
        '--hnui-page-width': '85%',
      },
    });
  });

  test('omits dark mode and maps selected presets', () => {
    expect(pageOverrides({ ...DEFAULT_SETTINGS, dark: false, background: 'slate', font: 'georgia' })).toEqual({
      attributes: {
        'data-hnui-theme': 'on',
        'data-hnui-bg': 'slate',
        'data-hnui-font': 'georgia',
      },
      variables: {
        '--hnui-text-size': '18px',
        '--hnui-letter-spacing': '0em',
        '--hnui-paragraph-spacing': '0.8em',
        '--hnui-line-spacing': '1.5',
        '--hnui-page-width': '85%',
      },
    });
  });

  test('removes every override in Original mode', () => {
    expect(pageOverrides({ ...DEFAULT_SETTINGS, original: true })).toEqual({
      attributes: {},
      variables: {},
    });
  });

  test('serializes disabled details into a hide token list', () => {
    expect(
      pageOverrides({ ...DEFAULT_SETTINGS, rank: false, flag: false, hide: false, comments: false })
        .attributes['data-hnui-hide'],
    ).toBe('rank flag hide comments');
  });

  test('serializes disabled comment details into the hide token list', () => {
    expect(
      pageOverrides({
        ...DEFAULT_SETTINGS,
        commentUpvotes: false,
        commentName: false,
        commentTime: false,
        commentNext: false,
        commentPrevious: false,
        commentCollapse: false,
      }).attributes['data-hnui-hide'],
    ).toBe('commentUpvotes commentName commentTime commentNext commentPrevious commentCollapse');
  });

  test('serializes min and max numeric values with CSS units', () => {
    expect(
      pageOverrides({
        ...DEFAULT_SETTINGS,
        textSize: 30,
        letterSpacing: -0.05,
        paragraphSpacing: 2,
        lineSpacing: 0.8,
        pageWidth: 25,
      }).variables,
    ).toEqual({
      '--hnui-text-size': '30px',
      '--hnui-letter-spacing': '-0.05em',
      '--hnui-paragraph-spacing': '2em',
      '--hnui-line-spacing': '0.8',
      '--hnui-page-width': '25%',
    });
  });
});

const createRoot = () => {
  const attributes = new Map<string, string>();
  const variables = new Map<string, string>();
  const calls = { setAttribute: 0, removeAttribute: 0, setProperty: 0, removeProperty: 0 };
  const root: PageRoot = {
    getAttribute: (name: string) => attributes.get(name) ?? null,
    hasAttribute: (name: string) => attributes.has(name),
    setAttribute: (name: string, value: string) => {
      calls.setAttribute += 1;
      attributes.set(name, value);
    },
    removeAttribute: (name: string) => {
      calls.removeAttribute += 1;
      attributes.delete(name);
    },
    style: {
      getPropertyValue: (name: string) => variables.get(name) ?? '',
      setProperty: (name: string, value: string) => {
        calls.setProperty += 1;
        variables.set(name, value);
      },
      removeProperty: (name: string) => {
        calls.removeProperty += 1;
        variables.delete(name);
      },
    },
  };
  const resetCalls = () => {
    calls.setAttribute = 0;
    calls.removeAttribute = 0;
    calls.setProperty = 0;
    calls.removeProperty = 0;
  };
  return { root, attributes, variables, calls, resetCalls };
};

describe('applyPageSettings', () => {
  test('updates only changed root attributes and variables', () => {
    const fixture = createRoot();
    applyPageSettings(fixture.root, DEFAULT_SETTINGS);
    expect([...fixture.attributes]).toEqual([
      ['data-hnui-theme', 'on'],
      ['data-hnui-dark', 'on'],
      ['data-hnui-bg', 'graphite'],
      ['data-hnui-font', 'system'],
    ]);
    expect([...fixture.variables]).toEqual([
      ['--hnui-text-size', '18px'],
      ['--hnui-letter-spacing', '0em'],
      ['--hnui-paragraph-spacing', '0.8em'],
      ['--hnui-line-spacing', '1.5'],
      ['--hnui-page-width', '85%'],
    ]);

    fixture.resetCalls();
    applyPageSettings(fixture.root, DEFAULT_SETTINGS);
    expect(fixture.calls).toEqual({
      setAttribute: 0,
      removeAttribute: 0,
      setProperty: 0,
      removeProperty: 0,
    });

    fixture.resetCalls();
    applyPageSettings(fixture.root, { ...DEFAULT_SETTINGS, textSize: 20 });
    expect(fixture.calls).toEqual({
      setAttribute: 0,
      removeAttribute: 0,
      setProperty: 1,
      removeProperty: 0,
    });
    expect(fixture.variables.get('--hnui-text-size')).toBe('20px');

    fixture.resetCalls();
    applyPageSettings(fixture.root, { ...DEFAULT_SETTINGS, textSize: 20, dark: false });
    expect(fixture.calls).toEqual({
      setAttribute: 0,
      removeAttribute: 1,
      setProperty: 0,
      removeProperty: 0,
    });
    expect(fixture.attributes.has('data-hnui-dark')).toBe(false);
  });

  test('clears all owned overrides for Original HN and stops rewriting them', () => {
    const fixture = createRoot();
    applyPageSettings(fixture.root, DEFAULT_SETTINGS);
    fixture.resetCalls();
    const original = { ...DEFAULT_SETTINGS, original: true };
    applyPageSettings(fixture.root, original);
    expect(fixture.attributes.size).toBe(0);
    expect(fixture.variables.size).toBe(0);
    expect(fixture.calls.removeAttribute).toBe(4);
    expect(fixture.calls.removeProperty).toBe(5);

    fixture.resetCalls();
    applyPageSettings(fixture.root, original);
    expect(fixture.calls).toEqual({
      setAttribute: 0,
      removeAttribute: 0,
      setProperty: 0,
      removeProperty: 0,
    });
  });

  test('clearPageSettings removes all owned attributes and variables', () => {
    const fixture = createRoot();
    applyPageSettings(fixture.root, DEFAULT_SETTINGS);
    fixture.resetCalls();
    clearPageSettings(fixture.root);
    expect(fixture.attributes.size).toBe(0);
    expect(fixture.variables.size).toBe(0);
    expect(fixture.calls.removeAttribute).toBe(4);
    expect(fixture.calls.removeProperty).toBe(5);
  });
});
