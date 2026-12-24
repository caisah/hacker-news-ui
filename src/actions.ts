export type PageAction = 'hide' | 'flag' | 'favorite' | 'past';

export type LinkAction = { action: PageAction; favorited: boolean };

export function actionFromLink(
  href: string,
  text: string,
  isHnpast: boolean,
  origin: string,
): LinkAction | null {
  if (isHnpast) {
    return { action: 'past', favorited: false };
  }
  let url: URL;
  try {
    url = new URL(href, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin) {
    return null;
  }
  if (url.pathname === '/hide') {
    return { action: 'hide', favorited: false };
  }
  if (url.pathname === '/flag') {
    return { action: 'flag', favorited: false };
  }
  if (url.pathname === '/fave') {
    return {
      action: 'favorite',
      favorited: url.searchParams.get('un') === 't' || text.trim().toLowerCase() === 'unfavorite',
    };
  }
  return null;
}

export function actionFromAnchor(anchor: HTMLAnchorElement, origin: string): LinkAction | null {
  if (!anchor.closest('.subline, .comhead') || anchor.closest('.navs, .onstory')) {
    return null;
  }
  return actionFromLink(anchor.href, anchor.textContent ?? '', anchor.matches('a.hnpast'), origin);
}

export function favoriteHref(href: string, favorited: boolean, base: string): string {
  const url = new URL(href, base);
  if (favorited) {
    url.searchParams.set('un', 't');
  } else {
    url.searchParams.delete('un');
  }
  return url.href;
}

export function isActionResponseFailed(
  response: Pick<Response, 'ok' | 'redirected' | 'url'>,
): boolean {
  if (!response.ok) {
    return true;
  }
  if (!response.redirected) {
    return false;
  }
  try {
    return new URL(response.url).pathname === '/login';
  } catch {
    return true;
  }
}

export function isSignedInPage(document: Pick<Document, 'querySelector'>): boolean {
  return (
    document.querySelector(
      '#logout, .pagetop a[href^="logout"], .pagetop a[href*="/logout"]',
    ) !== null
  );
}
