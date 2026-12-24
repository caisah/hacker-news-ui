import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { parseTestDocument } from './dom-test';

import {
  applyUserProfile,
  formatKarma,
  isFormatHelpLink,
  membershipDuration,
  profileActionFromHref,
} from './user-profile';

let originalDocument: typeof document;

beforeEach(() => {
  originalDocument = globalThis.document;
});

afterEach(() => {
  if (globalThis.document) {
    applyUserProfile(false);
  }
  globalThis.document = originalDocument;
});

const DAY_SECONDS = 86_400;
const NOW = 1_700_000_000_000;
const ago = (days: number) =>
  membershipDuration(Math.round((NOW - days * DAY_SECONDS * 1000) / 1000), NOW);

describe('formatKarma', () => {
  test('groups thousands with commas', () => {
    expect(formatKarma(14_884)).toBe('14,884');
    expect(formatKarma(157_316)).toBe('157,316');
    expect(formatKarma(0)).toBe('0');
  });
});

describe('membershipDuration', () => {
  test('formats years with one decimal until ten years', () => {
    expect(ago(365)).toBe('1 year');
    expect(ago(1570)).toBe('4.3 years');
    expect(ago(3653)).toBe('10 years');
    expect(ago(7305)).toBe('20 years');
  });

  test('formats months, days and same-day accounts', () => {
    expect(ago(29)).toBe('29 days');
    expect(ago(30)).toBe('30 days');
    expect(ago(31)).toBe('1 month');
    expect(ago(45)).toBe('1 month');
    expect(ago(180)).toBe('5 months');
    expect(ago(1)).toBe('1 day');
    expect(ago(12)).toBe('12 days');
    expect(ago(0)).toBe('today');
  });

  test('clamps future timestamps to today', () => {
    expect(membershipDuration(Math.round(NOW / 1000) + DAY_SECONDS, NOW)).toBe('today');
  });
});

describe('profileActionFromHref', () => {
  test('maps public and logged-in profile links', () => {
    expect(profileActionFromHref('https://news.ycombinator.com/submitted?id=caisah')).toBe('submitted');
    expect(profileActionFromHref('https://news.ycombinator.com/threads?id=caisah')).toBe('threads');
    expect(profileActionFromHref('https://news.ycombinator.com/favorites?id=caisah')).toBe('favorites');
    expect(profileActionFromHref('https://news.ycombinator.com/changepw')).toBe('changepw');
    expect(profileActionFromHref('https://news.ycombinator.com/hidden?id=caisah')).toBe('hidden');
    expect(profileActionFromHref('https://news.ycombinator.com/flagged?id=caisah&comments=t')).toBe('flagged');
    expect(profileActionFromHref('https://news.ycombinator.com/upvoted?id=caisah')).toBe('upvoted');
  });

  test('ignores other links and external origins', () => {
    expect(profileActionFromHref('https://news.ycombinator.com/formatdoc')).toBeNull();
    expect(profileActionFromHref('https://news.ycombinator.com/user?id=caisah')).toBeNull();
    expect(profileActionFromHref('https://evil.example/favorites?id=caisah')).toBeNull();
    expect(profileActionFromHref('//evil.example/favorites?id=caisah')).toBeNull();
  });
});

describe('isFormatHelpLink', () => {
  test('matches only the exact HN formatdoc path and origin', () => {
    expect(isFormatHelpLink('https://news.ycombinator.com/formatdoc')).toBe(true);
    expect(isFormatHelpLink('/formatdoc')).toBe(true);
    expect(isFormatHelpLink('https://evil.example/formatdoc')).toBe(false);
    expect(isFormatHelpLink('https://news.ycombinator.com/formatdocx')).toBe(false);
    expect(isFormatHelpLink('https://news.ycombinator.com/?formatdoc')).toBe(false);
  });
});

const profileTable = (aboutHtml: string): string =>
  `<!doctype html><html op="user"><body><table><tbody><tr id="bigbox"><td><table><tbody>
  <tr><td>user:</td><td timestamp="1700000000"><a href="user?id=alice">alice</a></td></tr>
  <tr><td>about:</td><td>${aboutHtml}</td></tr>
  </tbody></table></td></tr></tbody></table></body></html>`;

describe('applyUserProfile', () => {
  test('does not relabel arbitrary public bio links containing formatdoc', () => {
    const parsed = parseTestDocument(
      profileTable('<a href="https://evil.example/?formatdoc=1">my docs</a>'),
    );
    globalThis.document = parsed.document;
    applyUserProfile(true);
    const link = parsed.document.querySelector('a[href*="formatdoc"]');
    expect(link?.textContent).toBe('my docs');
  });

  test('relabels the owning profile edit form help link', () => {
    const parsed = parseTestDocument(
      profileTable('<textarea></textarea><a href="/formatdoc">help</a>'),
    );
    globalThis.document = parsed.document;
    applyUserProfile(true);
    const link = parsed.document.querySelector('a[href="/formatdoc"]');
    expect(link?.textContent).toBe('Formatting help');
  });

  test('clearUserProfile leaves content action icons untouched', () => {
    const parsed = parseTestDocument(
      '<!doctype html><html><body><a id="act" class="hnui-action-icon" data-hnui-action="favorite" href="/fave?id=1">favorite</a></body></html>',
    );
    globalThis.document = parsed.document;
    applyUserProfile(false);
    const action = parsed.document.getElementById('act');
    expect(action?.getAttribute('data-hnui-action')).toBe('favorite');
    expect(action?.classList.contains('hnui-action-icon')).toBe(true);
  });
});

