import { describe, expect, test } from 'bun:test';

import { createGatedApply } from './page-ready';

describe('createGatedApply', () => {
  test('defers DOM transforms until the page is ready, then applies the ready state', () => {
    const applied: Array<string> = [];
    const gated = createGatedApply<string>((state) => {
      applied.push(state);
    });

    gated.apply('partial-parse-1');
    gated.apply('partial-parse-2');
    expect(applied).toEqual([]);

    gated.markReady('ready-state');
    expect(applied).toEqual(['ready-state']);

    gated.apply('later-change');
    expect(applied).toEqual(['ready-state', 'later-change']);
  });
});
