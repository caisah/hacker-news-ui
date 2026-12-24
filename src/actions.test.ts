import { describe, expect, test } from 'bun:test';
import { parseHTML } from 'linkedom';

import {
  actionFromAnchor,
  actionFromLink,
  favoriteHref,
  isActionResponseFailed,
  isSignedInPage,
} from './actions';

const ORIGIN = 'https://news.ycombinator.com';

describe('actionFromLink', () => {
  test('detects same-origin HN actions regardless of link text', () => {
    expect(actionFromLink('/hide?id=1', 'hide', false, ORIGIN)).toEqual({
      action: 'hide',
      favorited: false,
    });
    expect(actionFromLink('/flag?id=1', 'flag', false, ORIGIN)).toEqual({
      action: 'flag',
      favorited: false,
    });
    expect(actionFromLink('/fave?id=1', 'favorite', false, ORIGIN)).toEqual({
      action: 'favorite',
      favorited: false,
    });
    expect(actionFromLink('/fave?id=1&un=t', 'unfavorite', false, ORIGIN)).toEqual({
      action: 'favorite',
      favorited: true,
    });
  });

  test('ignores author names, story titles and cross-origin lookalikes', () => {
    expect(actionFromLink('/user?id=favorite', 'favorite', false, ORIGIN)).toBeNull();
    expect(actionFromLink('/item?id=1', 'favorite', false, ORIGIN)).toBeNull();
    expect(
      actionFromLink('https://evil.example/fave?id=1', 'favorite', false, ORIGIN),
    ).toBeNull();
    expect(actionFromLink('/favorites?id=foo', 'favorite', false, ORIGIN)).toBeNull();
  });

  test('uses the hnpast marker for history links', () => {
    expect(
      actionFromLink(
        'https://hn.algolia.com/?query=x',
        'past',
        true,
        ORIGIN,
      ),
    ).toEqual({ action: 'past', favorited: false });
    expect(actionFromLink('/front', 'past', false, ORIGIN)).toBeNull();
  });
});


const anchor = (root: Document, id: string): HTMLAnchorElement => {
  const element = root.querySelector<HTMLAnchorElement>(`#${id}`);
  if (!element) {
    throw new Error(`Missing anchor ${id}`);
  }
  return element;
};

describe('actionFromAnchor', () => {
  test('only decorates metadata action links, not authors, story titles or prose', () => {
    const { document } = parseHTML(
      `<html><body>
        <span class="subline">
          <a id="author" href="user?id=favorite">favorite</a>
          <a id="fav" href="fave?id=1">favorite</a>
          <a id="past" class="hnpast" href="https://hn.algolia.com/?q=x">past</a>
        </span>
        <span class="onstory"><a id="story" href="item?id=2">favorite</a></span>
        <span class="subline"><a id="external" href="https://evil.example/fave?id=1">favorite</a></span>
        <div class="comment"><a id="prose" href="fave?id=1">favorite</a></div>
      </body></html>`,
    );
    expect(actionFromAnchor(anchor(document, 'author'), ORIGIN)).toBeNull();
    expect(actionFromAnchor(anchor(document, 'story'), ORIGIN)).toBeNull();
    expect(actionFromAnchor(anchor(document, 'external'), ORIGIN)).toBeNull();
    expect(actionFromAnchor(anchor(document, 'fav'), ORIGIN)).toEqual({
      action: 'favorite',
      favorited: false,
    });
    expect(actionFromAnchor(anchor(document, 'past'), ORIGIN)).toEqual({
      action: 'past',
      favorited: false,
    });
    expect(actionFromAnchor(anchor(document, 'prose'), ORIGIN)).toBeNull();
  });
});

describe('favoriteHref', () => {
  test('keeps the favorite action URL in sync in both directions', () => {
    const add = favoriteHref('/fave?id=1', true, `${ORIGIN}/item?id=1`);
    expect(add).toBe(`${ORIGIN}/fave?id=1&un=t`);
    expect(actionFromLink(add, 'favorite', false, ORIGIN)).toEqual({
      action: 'favorite',
      favorited: true,
    });
    const remove = favoriteHref(add, false, `${ORIGIN}/item?id=1`);
    expect(remove).toBe(`${ORIGIN}/fave?id=1`);
    expect(actionFromLink(remove, 'favorite', false, ORIGIN)).toEqual({
      action: 'favorite',
      favorited: false,
    });
  });
});

describe('isActionResponseFailed', () => {
  test('treats a followed login redirect as a failed action', () => {
    expect(
      isActionResponseFailed({
        ok: true,
        redirected: true,
        url: `${ORIGIN}/login?goto=item%3Fid%3D1`,
      }),
    ).toBe(true);
  });

  test('accepts same-origin redirects and plain success', () => {
    expect(isActionResponseFailed({ ok: true, redirected: false, url: '' })).toBe(false);
    expect(
      isActionResponseFailed({
        ok: true,
        redirected: true,
        url: `${ORIGIN}/item?id=1`,
      }),
    ).toBe(false);
    expect(isActionResponseFailed({ ok: false, redirected: false, url: '' })).toBe(true);
  });
});

describe('isSignedInPage', () => {
  test('detects a logout link in the header', () => {
    const loggedIn = parseHTML(
      '<html><body><span class="pagetop"><a href="logout?auth=x">logout</a></span></body></html>',
    ).document;
    const loggedInById = parseHTML(
      '<html><body><span class="pagetop"><a id="logout" href="logout?auth=x">logout</a></span></body></html>',
    ).document;
    const loggedOut = parseHTML(
      '<html><body><span class="pagetop"><a href="login?goto=news">login</a></span></body></html>',
    ).document;
    expect(isSignedInPage(loggedIn)).toBe(true);
    expect(isSignedInPage(loggedInById)).toBe(true);
    expect(isSignedInPage(loggedOut)).toBe(false);
  });
});
