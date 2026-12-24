import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { parseTestDocument, setTestNodeFilter } from './dom-test';
import { applyLoginError, isLoginErrorText, LOGIN_HEADING_ATTR, loginHeadingKind } from './login-error';

let originalDocument: typeof document;
let restoreNodeFilter: () => void = () => {};

beforeEach(() => {
  originalDocument = globalThis.document;
});

afterEach(() => {
  applyLoginError(false);
  globalThis.document = originalDocument;
  restoreNodeFilter();
});

describe('isLoginErrorText', () => {
  test('matches the HN bad-login message with surrounding whitespace', () => {
    expect(isLoginErrorText('Bad login.')).toBe(true);
    expect(isLoginErrorText('\n  Bad login.  \n')).toBe(true);
  });

  test('does not match other login page text', () => {
    expect(isLoginErrorText('Forgot your password?')).toBe(false);
    expect(isLoginErrorText('Bad login')).toBe(false);
    expect(isLoginErrorText('')).toBe(false);
  });
});

describe('loginHeadingKind', () => {
  test('identifies the two login form headings by text', () => {
    expect(loginHeadingKind(' Login ')).toBe('login');
    expect(loginHeadingKind('Create Account')).toBe('create');
    expect(loginHeadingKind('Bad login.')).toBeNull();
    expect(loginHeadingKind('')).toBeNull();
  });
});

describe('applyLoginError heading tagging', () => {
  test('tags real headings by text so an extra error element does not shift the card layout', () => {
    const parsed = parseTestDocument(
      `<!doctype html><html><body><b>Bad login.</b><br><br><b>Login</b><br><br><form method="post"><input name="acct"></form><b>Create Account</b><br><br><form method="post"><input type="hidden" name="creating"></form></body></html>`,
    );
    globalThis.document = parsed.document;
    restoreNodeFilter = setTestNodeFilter();

    applyLoginError(true);
    const headings = Array.from(parsed.document.querySelectorAll('body > b'));
    expect(headings[0]?.getAttribute(LOGIN_HEADING_ATTR)).toBeNull();
    expect(headings[0]?.classList.contains('hnui-login-error')).toBe(true);
    expect(headings[1]?.getAttribute(LOGIN_HEADING_ATTR)).toBe('login');
    expect(headings[2]?.getAttribute(LOGIN_HEADING_ATTR)).toBe('create');

    applyLoginError(false);
    expect(headings[0]?.classList.contains('hnui-login-error')).toBe(false);
    expect(headings[1]?.getAttribute(LOGIN_HEADING_ATTR)).toBeNull();
    expect(headings[2]?.getAttribute(LOGIN_HEADING_ATTR)).toBeNull();
  });
});
