import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { applyChangePassword, isChangePasswordPath } from './change-password';
import { parseTestDocument, setTestLocation } from './dom-test';

let originalDocument: typeof document;
let restoreLocation: () => void = () => {};

beforeEach(() => {
  originalDocument = globalThis.document;
});

afterEach(() => {
  applyChangePassword(false);
  globalThis.document = originalDocument;
  restoreLocation();
});

const setupPage = () => {
  const parsed = parseTestDocument(
    `<!doctype html><html><body><div id="hnmain"><div id="bigbox"><form><table><tbody></tbody></table></form></div></div></body></html>`,
  );
  globalThis.document = parsed.document;
  restoreLocation = setTestLocation('/changepw');
  const tbody = parsed.document.querySelector('tbody');
  const form = parsed.document.querySelector('form');
  if (!tbody || !form) {
    throw new Error('Missing change-password fixture');
  }
  return { tbody, form };
};

describe('isChangePasswordPath', () => {
  test('matches the change password page with or without a trailing slash', () => {
    expect(isChangePasswordPath('/changepw')).toBe(true);
    expect(isChangePasswordPath('/changepw/')).toBe(true);
  });

  test('ignores other pages', () => {
    expect(isChangePasswordPath('/')).toBe(false);
    expect(isChangePasswordPath('/user?id=caisah')).toBe(false);
    expect(isChangePasswordPath('/changepw2')).toBe(false);
  });
});

describe('applyChangePassword parsing race', () => {
  test('strips labels that arrive after the form was first applied', () => {
    const { tbody, form } = setupPage();
    applyChangePassword(true);
    expect(form.getAttribute('data-hnui-changepw')).toBe('');

    const first = tbody.ownerDocument.createElement('tr');
    first.innerHTML = '<td>old password:</td><td><input name="oldpw"></td>';
    tbody.append(first);
    const second = tbody.ownerDocument.createElement('tr');
    second.innerHTML = '<td>new password:</td><td><input name="newpw"></td>';
    tbody.append(second);

    applyChangePassword(true);
    expect(first.querySelector('td')?.textContent).toBe('old password');
    expect(second.querySelector('td')?.textContent).toBe('new password');

    applyChangePassword(false);
    expect(first.querySelector('td')?.textContent).toBe('old password:');
    expect(second.querySelector('td')?.textContent).toBe('new password:');
  });
});
