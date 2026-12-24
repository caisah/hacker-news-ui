import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { parseTestDocument, setTestLocation } from './dom-test';
import { createGatedApply } from './page-ready';

import { applySubmitPage, isSubmitPath, SUBMIT_HEADER_LINKS } from './submit-page';

let originalDocument: typeof document;
let restoreLocation: () => void = () => {};

beforeEach(() => {
  originalDocument = globalThis.document;
});

afterEach(() => {
  applySubmitPage(false);
  globalThis.document = originalDocument;
  restoreLocation();
});

const setupPage = () => {
  const parsed = parseTestDocument(
    `<!doctype html><html><body><div id="hnmain"><div id="bigbox"><form><table><tbody></tbody></table></form></div></div></body></html>`,
  );
  globalThis.document = parsed.document;
  restoreLocation = setTestLocation('/submit');
  const tbody = parsed.document.querySelector('tbody');
  const form = parsed.document.querySelector('form');
  if (!tbody || !form) {
    throw new Error('Missing submit fixture');
  }
  return { document: parsed.document, tbody, form };
};

const addRow = (tbody: Element, html: string): Element => {
  const template = tbody.ownerDocument.createElement('tbody');
  template.innerHTML = html;
  const row = template.firstElementChild;
  if (!row) {
    throw new Error('Missing row fixture');
  }
  tbody.append(row);
  return row;
};

describe('isSubmitPath', () => {
  test('matches the submit page with or without a trailing slash', () => {
    expect(isSubmitPath('/submit')).toBe(true);
    expect(isSubmitPath('/submit/')).toBe(true);
  });

  test('ignores other pages', () => {
    expect(isSubmitPath('/')).toBe(false);
    expect(isSubmitPath('/submitlink')).toBe(false);
    expect(isSubmitPath('/changepw')).toBe(false);
  });
});

describe('SUBMIT_HEADER_LINKS', () => {
  test('matches the HN header navigation in order', () => {
    expect(SUBMIT_HEADER_LINKS.map(({ href, label }) => [href, label])).toEqual([
      ['newest', 'new'],
      ['front', 'past'],
      ['newcomments', 'comments'],
      ['ask', 'ask'],
      ['show', 'show'],
      ['jobs', 'jobs'],
      ['submit', 'submit'],
    ]);
    expect(SUBMIT_HEADER_LINKS.at(-1)?.rel).toBe('nofollow');
  });
});

describe('applySubmitPage parsing race', () => {
  test('re-tags rows that arrive after the form was first applied', () => {
    const { tbody, form } = setupPage();
    applySubmitPage(true);
    expect(form.getAttribute('data-hnui-submit-page')).toBe('');

    const field = addRow(
      tbody,
      '<tr id="field"><td>title:</td><td><input name="title"></td></tr>',
    );
    const submit = addRow(
      tbody,
      '<tr id="submit"><td></td><td><input type="submit"></td></tr>',
    );
    const empty = addRow(tbody, '<tr id="empty"></tr>');
    const orRow = addRow(tbody, '<tr id="or"><td></td><td>or</td></tr>');
    const note = addRow(tbody, '<tr id="note"><td></td><td>Leave url blank.</td></tr>');

    applySubmitPage(true);
    expect(field.getAttribute('data-hnui-submit-field')).toBe('');
    expect(submit.getAttribute('data-hnui-submit-action')).toBe('');
    expect(empty.getAttribute('data-hnui-submit-spacer')).toBe('');
    expect(empty.getAttribute('data-hnui-submit-field')).toBeNull();
    expect(orRow.getAttribute('data-hnui-submit-or')).toBe('');
    expect(note.getAttribute('data-hnui-submit-note')).toBe('');
    expect(field.querySelector('td')?.textContent).toBe('title');

    applySubmitPage(false);
    expect(field.getAttribute('data-hnui-submit-field')).toBeNull();
    expect(field.querySelector('td')?.textContent).toBe('title:');
  });

  test('defers a storage-driven apply until rows arrive instead of latching an empty form', () => {
    const { tbody, form } = setupPage();
    const gated = createGatedApply((active: boolean) => {
      applySubmitPage(active);
    });
    gated.apply(true);
    expect(form.getAttribute('data-hnui-submit-page')).toBeNull();

    const field = addRow(
      tbody,
      '<tr id="field"><td>title:</td><td><input name="title"></td></tr>',
    );
    gated.markReady(true);
    expect(form.getAttribute('data-hnui-submit-page')).toBe('');
    expect(field.getAttribute('data-hnui-submit-field')).toBe('');
  });
});
