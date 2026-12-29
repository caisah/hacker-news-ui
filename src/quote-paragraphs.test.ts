import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { parseTestDocument } from './dom-test';
import { applyQuoteParagraphs } from './quote-paragraphs';

const markup = `<!doctype html><html><body>
<div class="commtext c00">> quoted first paragraph<p>Reply text</p><p>> quoted second paragraph</p><p>Not a quote > midline</p></div>
<div class="commtext c00">Normal first<p>Another</p></div>
<div class="toptext">> story quote</div>
</body></html>`;

let originalDocument: typeof document;

beforeEach(() => {
  originalDocument = globalThis.document;
  globalThis.document = parseTestDocument(markup).document;
});

afterEach(() => {
  applyQuoteParagraphs(false);
  globalThis.document = originalDocument;
});

describe('applyQuoteParagraphs', () => {
  test('wraps paragraphs starting with > as blockquotes and strips the marker', () => {
    applyQuoteParagraphs(true);
    const quotes = document.querySelectorAll<HTMLElement>('blockquote.hnui-quote');
    expect(quotes).toHaveLength(3);
    expect(Array.from(quotes, (quote) => quote.textContent)).toEqual([
      'quoted first paragraph',
      'quoted second paragraph',
      'story quote',
    ]);
    expect(document.body.textContent).not.toContain('> quoted');
    expect(document.body.textContent).not.toContain('> story');
    expect(document.body.textContent).toContain('Not a quote > midline');
  });

  test('is idempotent and restores the original paragraphs and marker text', () => {
    const body = document.body;
    applyQuoteParagraphs(true);
    applyQuoteParagraphs(true);
    expect(body.querySelectorAll('blockquote.hnui-quote')).toHaveLength(3);

    applyQuoteParagraphs(false);
    expect(body.querySelector('blockquote.hnui-quote')).toBeNull();
    expect(body.textContent).toContain('> quoted first paragraph');
    expect(body.textContent).toContain('> quoted second paragraph');
    expect(body.textContent).toContain('> story quote');
    expect(body.querySelectorAll('.commtext > p')).toHaveLength(4);
  });
});
