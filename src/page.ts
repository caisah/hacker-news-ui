import { NUMERIC_KEYS, NUMERIC_SETTINGS, VISIBILITY_KEYS } from './settings';
import type { NumericKey, Settings } from './settings';

const PAGE_VARIABLES: Record<NumericKey, string> = {
  textSize: '--hnui-text-size',
  letterSpacing: '--hnui-letter-spacing',
  paragraphSpacing: '--hnui-paragraph-spacing',
  lineSpacing: '--hnui-line-spacing',
  pageWidth: '--hnui-page-width',
};

const PAGE_ATTRIBUTES = [
  'data-hnui-theme',
  'data-hnui-dark',
  'data-hnui-bg',
  'data-hnui-font',
  'data-hnui-hide',
] as const;

export type PageOverrides = {
  attributes: Record<string, string>;
  variables: Record<string, string>;
};

export type PageRoot = {
  getAttribute: (name: string) => string | null;
  hasAttribute: (name: string) => boolean;
  setAttribute: (name: string, value: string) => void;
  removeAttribute: (name: string) => void;
  style: {
    getPropertyValue: (name: string) => string;
    setProperty: (name: string, value: string) => void;
    removeProperty: (name: string) => void;
  };
};

export function pageOverrides(settings: Settings): PageOverrides {
  if (settings.original) {
    return { attributes: {}, variables: {} };
  }

  const attributes: Record<string, string> = {
    'data-hnui-theme': 'on',
    'data-hnui-bg': settings.background,
    'data-hnui-font': settings.font,
  };
  if (settings.dark) {
    attributes['data-hnui-dark'] = 'on';
  }
  const hidden = VISIBILITY_KEYS.filter((key) => !settings[key]);
  if (hidden.length > 0) {
    attributes['data-hnui-hide'] = hidden.join(' ');
  }

  const variables: Record<string, string> = {};
  for (const key of NUMERIC_KEYS) {
    variables[PAGE_VARIABLES[key]] = `${settings[key]}${NUMERIC_SETTINGS[key].unit}`;
  }

  return { attributes, variables };
}

export function clearPageSettings(root: PageRoot): void {
  for (const name of PAGE_ATTRIBUTES) {
    if (root.hasAttribute(name)) {
      root.removeAttribute(name);
    }
  }
  for (const key of NUMERIC_KEYS) {
    const name = PAGE_VARIABLES[key];
    if (root.style.getPropertyValue(name) !== '') {
      root.style.removeProperty(name);
    }
  }
}

export function applyPageSettings(root: PageRoot, settings: Settings): void {
  if (settings.original) {
    clearPageSettings(root);
    return;
  }
  const { attributes, variables } = pageOverrides(settings);
  for (const name of PAGE_ATTRIBUTES) {
    const value = attributes[name];
    if (value === undefined) {
      if (root.hasAttribute(name)) {
        root.removeAttribute(name);
      }
    } else if (root.getAttribute(name) !== value) {
      root.setAttribute(name, value);
    }
  }
  for (const key of NUMERIC_KEYS) {
    const name = PAGE_VARIABLES[key];
    const value = variables[name];
    if (value !== undefined && root.style.getPropertyValue(name) !== value) {
      root.style.setProperty(name, value);
    }
  }
}
