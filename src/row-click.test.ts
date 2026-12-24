import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { submissionFromClickedRow } from './row-click';
import { parseTestDocument } from './dom-test';

const markup = `<!doctype html><html><body><table><tbody>
<tr class="athing submission" id="101"><td class="title">Story</td></tr>
<tr id="detail"><td class="subtext">details</td></tr>
<tr class="athing submission" id="102"><td class="title">Story 2</td></tr>
</tbody></table>
<table class="fatitem"><tbody><tr class="athing submission" id="201"><td class="title">Topic</td></tr><tr id="topic-detail"><td class="subtext">topic details</td></tr></tbody></table>
<table><tbody><tr id="plain"><td>plain</td></tr></tbody></table>
</body></html>`;

let originalDocument: typeof document;

beforeEach(() => {
  originalDocument = globalThis.document;
  globalThis.document = parseTestDocument(markup).document;
});

afterEach(() => {
  globalThis.document = originalDocument;
});

describe('submissionFromClickedRow', () => {
  test('maps submission rows and their detail rows to the story', () => {
    expect(submissionFromClickedRow(document.getElementById('101'))?.id).toBe('101');
    expect(submissionFromClickedRow(document.getElementById('detail'))?.id).toBe('101');
  });

  test('ignores the item-page topic block inside .fatitem', () => {
    expect(submissionFromClickedRow(document.getElementById('201'))).toBeNull();
    expect(submissionFromClickedRow(document.getElementById('topic-detail'))).toBeNull();
  });

  test('ignores unrelated rows', () => {
    expect(submissionFromClickedRow(document.getElementById('plain'))).toBeNull();
    expect(submissionFromClickedRow(null)).toBeNull();
  });
});
